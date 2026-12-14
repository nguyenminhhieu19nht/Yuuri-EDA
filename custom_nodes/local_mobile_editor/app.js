const $ = selector => document.querySelector(selector);
const STORAGE_KEY = "qwen-editor-workspaces-v2";
const SETTINGS_KEY = "qwen-editor-settings-v1";
const PENDING_KEY = "qwen-editor-pending-jobs-v1";
const MODEL_SLOTS = 16;
// v1.0.6 Album Engine: one album tab can hold any number of source images.
// Jobs run inside a sliding window instead of a hard five-job queue cap.
// Only cleanups (not uploads) are bounded, so a 400-image album cannot fill
// sessionStorage with bitmaps.
const ALBUM_RELOAD_LIMIT = 400;
const ALBUM_PAGE = 60;
const ALBUM_THUMB = 128;
const BATCH_STATES = ["waiting", "queued", "drawing", "done", "skipped", "stopped", "error"];
const clientId = sessionStorage.getItem("qwen-editor-client-v2") || crypto.randomUUID();
sessionStorage.setItem("qwen-editor-client-v2", clientId);
// Headless end-to-end tests drive the same UI; ?e2e=1 skips the human
// confirmation sheets so a synthetic click can change a setting.
const E2E = new URLSearchParams(location.search).has("e2e");

// v1.0.5: two opt-in locks. A token (localStorage) or any saved password
// (short-lived session in sessionStorage) opens the editor from another device.
// Loopback keeps working without one, so the desktop app and CDP tests never see the gate.
const AUTH_KEY = "lcim-auth-token-v1";
const AUTH_SESSION_KEY = "lcim-auth-session-v1";
let authToken = "";
let authSession = "";
let authRequired = false;
let authState = {
    enabled: false, token_enabled: false, password_enabled: false,
    password_count: 0, auth_env_locked: false, local: true,
};
function captureAuthToken() {
    try {
        const hash = new URLSearchParams(location.hash.replace(/^#/, ""));
        const query = new URLSearchParams(location.search);
        const incoming = hash.get("token") || query.get("token");
        if (incoming) {
            authToken = incoming.trim();
            localStorage.setItem(AUTH_KEY, authToken);
            hash.delete("token");
            query.delete("token");
            const rest = hash.toString();
            const search = query.toString();
            history.replaceState(null, "", `${location.pathname}${search ? `?${search}` : ""}${rest ? `#${rest}` : ""}`);
        } else {
            authToken = localStorage.getItem(AUTH_KEY) || "";
        }
    } catch {
        authToken = "";
    }
    try { authSession = sessionStorage.getItem(AUTH_SESSION_KEY) || ""; } catch { authSession = ""; }
}
captureAuthToken();
function effectiveToken() {
    return authSession || authToken;
}
function authHeaders() {
    const token = effectiveToken();
    return token ? { Authorization: `Bearer ${token}` } : {};
}
// <img> and WebSocket URLs cannot carry a header, so they get ?token= instead.
function withToken(url) {
    const token = effectiveToken();
    if (!token) return url;
    try {
        const parsed = new URL(url, location.href);
        if (parsed.origin !== location.origin) return url;
        if (!parsed.searchParams.has("token")) parsed.searchParams.set("token", token);
        return parsed.pathname + parsed.search;
    } catch {
        return url;
    }
}

const DEFAULT_SETTINGS = {
    language: "vi", theme: "light", themeId: "qwen", customTheme: null, avatar: "",
    resolution: 768, speed: "balanced", quality: true, exportFormat: "png", exportQuality: 92, showCost: true,
    vlm: true, vlmRoles: true, thinking: true, translate: true, preset: "balanced", forecast: true,
    approve: false, vibrate: true, compact: false,
    featureMask: true, featureOutpaint: true, brush: 40, offset: true, offsetSize: 34, tolerance: 28, maskSnap: true,
    outpaint: "auto", denoise: 70, tips: true, multiPaste: true,
    background: true, notify: false, learn: false, autoReview: false,
    editMode: "manual", habits: {},
    // v1.0.3
    colorLock: true, chromaBlend: "off", maskDraft: true, vramHandshake: true,
    controlnet: true, controlStrength: 0.55, autoDeleteInputs: false, autoCleanTemp: true,
    noPromptLog: false, offlineMode: false, networkLog: true, hardwareTier: "auto",
    tierApplied: false, recipeScore: 80, confirmChanges: true,
    // v1.0.6 Album Engine: slide or wave a window of images, and pace the two
    // lanes that `security.py` rate-limits (uploads and heavy GPU routes).
    // v1.0.7: batchMode picks Classic (sequential, window 1) or Album (window);
    // the album default window drops to 2 as a safe pick for 6 GB VRAM.
    batchMode: "album", batchWindow: 2, batchStrategy: "sliding", batchPace: "auto",
    feather: 16, lineGuide: false, lightLock: true, skinLock: true, garmentLock: true,
    modules: [],
    // App background: the image/GIF itself lives in IndexedDB, not localStorage.
    appBg: false, bgOpacity: 55, bgBlur: 6, bgDim: 35, bgFit: "cover", bgPosition: "center", bgScroll: false,
    bgX: 0, bgY: 0, bgZoom: 100,
};

// Settings that change privacy, GPU cost or behaviour ask for confirmation,
// with the reason written out instead of a bare checkbox flip.
const CONFIRM_SETTINGS = {
    vlm: {
        title: "Bật/tắt phân tích VLM",
        body: "Tắt VLM: Qwen chỉ nhận prompt của bạn, không có analyst/planner/critic. Bật: phân tích kỹ hơn nhưng chiếm GPU và chậm hơn trên máy 6 GB.",
        detail: "Dự đoán kết quả (forecast) vẫn chạy độc lập nếu bạn bật riêng.",
    },
    forecast: {
        title: "Bật/tắt dự đoán trước khi chạy",
        body: "Dự đoán gọi VLM mỗi khi bạn ngừng chỉnh 1,6 giây, nên tốn GPU. Tắt nếu máy đang nóng hoặc bạn cần chạy nhanh.",
        detail: "Đây chỉ là dự đoán, không thay đổi ảnh.",
    },
    approve: {
        title: "Dừng để duyệt trước khi vẽ",
        body: "Khi bật, app chạy VLM trước rồi dừng cho bạn sửa prompt cuối. Tốn thêm 1 lượt VLM và bạn phải bấm thêm một lần.",
        detail: "Phù hợp khi ảnh quan trọng; tắt khi cần chạy nhanh.",
    },
    autoReview: {
        title: "Tự đánh giá sau khi vẽ",
        body: "Mỗi ảnh xong sẽ chạy thêm 3 lượt VLM (khoảng 20–30 giây) để chấm lỗi. Trên 6 GB, việc này chiếm GPU ngay sau render.",
        detail: "Bạn luôn có thể bấm “Đánh giá ảnh” thủ công.",
    },
    learn: {
        title: "Nhớ lựa chọn lặp lại",
        body: "App lưu 5 lựa chọn gần nhất cho một số thiết lập và tự áp dụng khi 3 lần cuối trùng nhau. Dữ liệu chỉ nằm trong trình duyệt này.",
        detail: "Không gửi đi đâu; xóa được ở mục Dữ liệu.",
    },
    notify: {
        title: "Thông báo khi xong",
        body: "Cần quyền thông báo của trình duyệt. Thông báo chỉ hiện khi tab đang ẩn; không phải push từ server.",
        detail: "Bạn có thể thu hồi quyền trong cài đặt trang.",
    },
    background: {
        title: "Nhớ lượt đang chạy",
        body: "Lưu prompt_id vào localStorage để đối chiếu /history khi mở lại. Không lưu ảnh hay prompt nếu bạn bật chế độ không ghi prompt.",
        detail: "Hữu ích khi điện thoại bị đóng tab giữa lượt chạy.",
    },
};

const CONFIRM_SETTINGS_EN = {
    vlm: { title: "Turn VLM analysis on or off",
        body: "Off: Qwen only gets your prompt, with no analyst/planner/critic. On: deeper analysis, but it uses the GPU and is slower on a 6 GB card.",
        detail: "The forecast stays independent if you enable it separately." },
    forecast: { title: "Turn the preflight forecast on or off",
        body: "The forecast calls the VLM 1.6 s after you stop editing, so it costs GPU. Turn it off on a hot machine or when you need speed.",
        detail: "It is only a prediction and never changes the image." },
    approve: { title: "Stop for approval before drawing",
        body: "The VLM runs first, then the app waits while you edit the final prompt. It costs one extra VLM pass and one extra tap.",
        detail: "Use it for important images; turn it off for speed." },
    autoReview: { title: "Review finished images automatically",
        body: "Every finished image adds three VLM passes (about 20–30 s) to score defects, using the GPU right after a render.",
        detail: "You can always tap Check quality yourself." },
    learn: { title: "Remember repeated choices",
        body: "The app keeps the last five values for a few settings and reuses one when the last three match. Stored only in this browser.",
        detail: "Nothing is uploaded; clear it under Data." },
    notify: { title: "Notify when a render finishes",
        body: "Needs browser notification permission. Notifications only appear while this tab is hidden; this is not server push.",
        detail: "You can revoke the permission in site settings." },
    background: { title: "Remember running jobs",
        body: "Saves the prompt_id in localStorage to check /history when the app reopens. No image or prompt is stored when prompt logging is off.",
        detail: "Useful when the phone closes the tab mid-run." },
};

function loadSettings() {
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem(SETTINGS_KEY)) || {}; } catch { saved = {}; }
    const settings = { ...DEFAULT_SETTINGS, ...saved };
    if (!saved.language) {
        const stored = localStorage.getItem("qwen-editor-language");
        settings.language = stored === "en" || stored === "zh" ? stored : "vi";
    }
    if (!saved.theme) settings.theme = localStorage.getItem("qwen-editor-theme") === "dark" ? "dark" : "light";
    if (!saved.speed) settings.speed = saved.quality === false ? "fast" : "balanced";
    if (!saved.themeId) settings.themeId = "qwen";
    // v1.0.3 renamed the fourth mode from "create" to "text" (badge T).
    if (settings.editMode === "create") settings.editMode = "text";
    // v1.0.7 introduced batchMode; upgrade once from the v1.0.6 window of 16
    // to the safer Album default of 2 (6 GB VRAM).
    if (!saved.batchMode) {
        settings.batchMode = "album";
        settings.batchWindow = 2;
    }
    if (typeof settings.lineGuide !== "boolean") settings.lineGuide = false;
    if (typeof settings.feather !== "number") settings.feather = 16;
    if (!Array.isArray(settings.modules)) settings.modules = [];
    return settings;
}

/* ---------- Theme library ----------
   Each theme stores the six colours that actually decide a palette. The rest of the
   app tokens are derived from those six so every theme keeps its own character
   without hand-editing dozens of values. Both a light and a dark palette are required. */
const THEMES = [
    { id: "qwen", name: "Studio", light: { bg: "#f5f5f7", surface: "#ffffff", text: "#1d1d1f", muted: "#636369", border: "#dedee3", primary: "#0066cc" }, dark: { bg: "#000000", surface: "#1c1c1e", text: "#f5f5f7", muted: "#afafb5", border: "#39393d", primary: "#66b4ff" } },
    { id: "catppuccin", name: "Catppuccin", light: { bg: "#eff1f5", surface: "#ffffff", text: "#4c4f69", muted: "#6c6f85", border: "#ccd0da", primary: "#8839ef" }, dark: { bg: "#1e1e2e", surface: "#313244", text: "#cdd6f4", muted: "#a6adc8", border: "#45475a", primary: "#cba6f7" } },
    { id: "dracula", name: "Dracula", light: { bg: "#f8f8f2", surface: "#ffffff", text: "#282a36", muted: "#6272a4", border: "#d8d8e0", primary: "#7c5cc4" }, dark: { bg: "#282a36", surface: "#343746", text: "#f8f8f2", muted: "#a8b3cf", border: "#44475a", primary: "#bd93f9" } },
    { id: "nord", name: "Nord", light: { bg: "#eceff4", surface: "#ffffff", text: "#2e3440", muted: "#4c566a", border: "#d8dee9", primary: "#5e81ac" }, dark: { bg: "#2e3440", surface: "#3b4252", text: "#eceff4", muted: "#a3b1c6", border: "#4c566a", primary: "#88c0d0" } },
    { id: "gruvbox", name: "Gruvbox", light: { bg: "#f9f5d7", surface: "#fbf1c7", text: "#3c3836", muted: "#7c6f64", border: "#d5c4a1", primary: "#b57614" }, dark: { bg: "#282828", surface: "#3c3836", text: "#ebdbb2", muted: "#a89984", border: "#504945", primary: "#fabd2f" } },
    { id: "solarized", name: "Solarized", light: { bg: "#fdf6e3", surface: "#fffbf0", text: "#073642", muted: "#586e75", border: "#eee8d5", primary: "#268bd2" }, dark: { bg: "#002b36", surface: "#073642", text: "#eee8d5", muted: "#93a1a1", border: "#0f4c5c", primary: "#2aa198" } },
    { id: "tokyonight", name: "Tokyo Night", light: { bg: "#e1e2e7", surface: "#ffffff", text: "#3760bf", muted: "#6172b0", border: "#d0d5e3", primary: "#2e7de9" }, dark: { bg: "#24283b", surface: "#292e42", text: "#c0caf5", muted: "#a9b1d6", border: "#3b4261", primary: "#7aa2f7" } },
    { id: "onedark", name: "One Dark Pro", light: { bg: "#fafafa", surface: "#ffffff", text: "#383a42", muted: "#696c77", border: "#d7d9e0", primary: "#4078f2" }, dark: { bg: "#282c34", surface: "#21252b", text: "#abb2bf", muted: "#8b93a1", border: "#3b4048", primary: "#61afef" } },
    { id: "github", name: "GitHub", light: { bg: "#f6f8fa", surface: "#ffffff", text: "#24292f", muted: "#57606a", border: "#d0d7de", primary: "#0969da" }, dark: { bg: "#0d1117", surface: "#161b22", text: "#e6edf3", muted: "#8b949e", border: "#30363d", primary: "#2f81f7" } },
    { id: "material", name: "Material", light: { bg: "#fafafa", surface: "#ffffff", text: "#212121", muted: "#757575", border: "#e0e0e0", primary: "#1976d2" }, dark: { bg: "#121212", surface: "#1e1e1e", text: "#eceff1", muted: "#9e9e9e", border: "#333333", primary: "#90caf9" } },
    { id: "monokai", name: "Monokai", light: { bg: "#faf4f2", surface: "#ffffff", text: "#2c292d", muted: "#7a7576", border: "#e6dfdc", primary: "#1e7bb8" }, dark: { bg: "#2d2a2e", surface: "#3a3638", text: "#fcfcfa", muted: "#a59fa1", border: "#4a4547", primary: "#ffd866" } },
    { id: "ayu", name: "Ayu", light: { bg: "#fafafa", surface: "#ffffff", text: "#5c6773", muted: "#828e9e", border: "#e0e3e7", primary: "#f29718" }, dark: { bg: "#0b0e14", surface: "#11151c", text: "#bfbdb6", muted: "#7d8590", border: "#242936", primary: "#e6b450" } },
    { id: "rosepine", name: "Rosé Pine", light: { bg: "#faf4ed", surface: "#fffaf3", text: "#575279", muted: "#797593", border: "#e4ded8", primary: "#907aa9" }, dark: { bg: "#232136", surface: "#2a273f", text: "#e0def4", muted: "#908caa", border: "#393552", primary: "#c4a7e7" } },
    { id: "everforest", name: "Everforest", light: { bg: "#fdf6e3", surface: "#fffbef", text: "#5c6a72", muted: "#829181", border: "#e6e2cc", primary: "#8da101" }, dark: { bg: "#2d353b", surface: "#343f44", text: "#d3c6aa", muted: "#9da9a0", border: "#475258", primary: "#a7c080" } },
    { id: "kanagawa", name: "Kanagawa", light: { bg: "#f2ecbc", surface: "#fff9e8", text: "#545464", muted: "#8a8980", border: "#dcd7ba", primary: "#4d699b" }, dark: { bg: "#1f1f28", surface: "#2a2a37", text: "#dcd7ba", muted: "#c8c093", border: "#363646", primary: "#7e9cd8" } },
    { id: "vesper", name: "Vesper", light: { bg: "#f5f1e8", surface: "#fffdf7", text: "#3a3632", muted: "#7a7167", border: "#e2dacb", primary: "#b15a2a" }, dark: { bg: "#101010", surface: "#1b1b1b", text: "#e6e1d8", muted: "#a8a29a", border: "#2e2e2e", primary: "#ffc799" } },
    { id: "vitesse", name: "Vitesse", light: { bg: "#f7f7f7", surface: "#ffffff", text: "#393a34", muted: "#7a7d75", border: "#e1e2de", primary: "#1e754f" }, dark: { bg: "#121212", surface: "#1e1e1e", text: "#dbd7ca", muted: "#a09f97", border: "#2e2e2e", primary: "#4ec9b0" } },
    { id: "aurora", name: "Aurora", light: { bg: "#f0f4f8", surface: "#ffffff", text: "#213547", muted: "#5b6b79", border: "#d7e1ea", primary: "#2f6f9f" }, dark: { bg: "#0f1720", surface: "#17222e", text: "#d9e2ec", muted: "#9fb3c8", border: "#263646", primary: "#63b3ed" } },
    { id: "carbonfox", name: "Carbonfox", light: { bg: "#f2f4f8", surface: "#ffffff", text: "#161616", muted: "#525252", border: "#d9dee5", primary: "#0f62fe" }, dark: { bg: "#161616", surface: "#262626", text: "#f4f4f4", muted: "#a8a8a8", border: "#393939", primary: "#78a9ff" } },
    { id: "cursor", name: "Cursor", light: { bg: "#f8f8f8", surface: "#ffffff", text: "#1f1f1f", muted: "#6b6b6b", border: "#e0e0e0", primary: "#3c6df0" }, dark: { bg: "#171717", surface: "#222222", text: "#e8e8e8", muted: "#9a9a9a", border: "#2f2f2f", primary: "#6b8afd" } },
    { id: "shire", name: "Fields of the Shire", light: { bg: "#f6f1e3", surface: "#fffaf0", text: "#3b4230", muted: "#6f725c", border: "#dcd3bd", primary: "#5f7a4e" }, dark: { bg: "#1e2418", surface: "#283021", text: "#e3dcc4", muted: "#a7ad91", border: "#3a4632", primary: "#9aa88a" } },
    { id: "flexoki", name: "Flexoki", light: { bg: "#fffcf0", surface: "#f2f0e5", text: "#100f0f", muted: "#6f6e66", border: "#dad8ce", primary: "#205ea6" }, dark: { bg: "#100f0f", surface: "#1c1b1a", text: "#cecdc3", muted: "#878580", border: "#2e2e2c", primary: "#4385be" } },
    { id: "nightowl", name: "Night Owl", light: { bg: "#f0f4f8", surface: "#ffffff", text: "#1a2233", muted: "#5a6577", border: "#d9e2ec", primary: "#1f6feb" }, dark: { bg: "#011627", surface: "#0b2942", text: "#d6deeb", muted: "#8badc1", border: "#1d3b53", primary: "#82aaff" } },
    { id: "osakajade", name: "Osaka Jade", light: { bg: "#eff5f2", surface: "#ffffff", text: "#24352f", muted: "#617a70", border: "#d7e4de", primary: "#2f8a61" }, dark: { bg: "#0b1f19", surface: "#102a22", text: "#d7e7dd", muted: "#94b8a7", border: "#1e3c32", primary: "#5fd1a0" } },
    { id: "vercel", name: "Vercel", light: { bg: "#fafafa", surface: "#ffffff", text: "#111111", muted: "#666666", border: "#e5e5e5", primary: "#111111" }, dark: { bg: "#000000", surface: "#111111", text: "#ededed", muted: "#888888", border: "#2a2a2a", primary: "#ffffff" } },
    { id: "mono", name: "Mono", light: { bg: "#ffffff", surface: "#ffffff", text: "#111111", muted: "#666666", border: "#dddddd", primary: "#111111" }, dark: { bg: "#111111", surface: "#1a1a1a", text: "#f5f5f5", muted: "#a3a3a3", border: "#303030", primary: "#f5f5f5" } },
    { id: "openchamber", name: "OpenChamber", light: { bg: "#f3f6f6", surface: "#ffffff", text: "#17272b", muted: "#607075", border: "#dce5e5", primary: "#087b70" }, dark: { bg: "#0f1a1c", surface: "#16272a", text: "#e3efee", muted: "#a8c2bf", border: "#2b4244", primary: "#7fd8c8" } },
    { id: "opencode", name: "OpenCode", light: { bg: "#f5f5f5", surface: "#ffffff", text: "#171717", muted: "#6b6b6b", border: "#e2e2e2", primary: "#4f46e5" }, dark: { bg: "#151515", surface: "#202020", text: "#ededed", muted: "#a0a0a0", border: "#333333", primary: "#818cf8" } },
    { id: "patina", name: "Patina", light: { bg: "#f4f1e8", surface: "#fffdf6", text: "#36332b", muted: "#6f6a5c", border: "#ded8c8", primary: "#5f7d6a" }, dark: { bg: "#20241f", surface: "#2b3027", text: "#e6e0d0", muted: "#a6a795", border: "#3c4335", primary: "#a3b18a" } },
];

function clampChannel(value) { return Math.max(0, Math.min(255, Math.round(value))); }
function hexToRgb(hex) {
    const value = String(hex || "").replace("#", "");
    if (value.length !== 6) return [0, 0, 0];
    return [parseInt(value.slice(0, 2), 16), parseInt(value.slice(2, 4), 16), parseInt(value.slice(4, 6), 16)];
}
function rgbToHex(rgb) { return `#${rgb.map(value => clampChannel(value).toString(16).padStart(2, "0")).join("")}`; }
function mix(first, second, amount) {
    const a = hexToRgb(first), b = hexToRgb(second);
    return rgbToHex(a.map((value, index) => value + (b[index] - value) * amount));
}
function luminance(hex) {
    const [r, g, b] = hexToRgb(hex).map(value => {
        const channel = value / 255;
        return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function themeById(id) {
    if (id === "custom" && settings.customTheme) return { ...settings.customTheme, id: "custom" };
    return THEMES.find(theme => theme.id === id) || THEMES[0];
}
function themeVars(palette, mode) {
    const dark = mode === "dark";
    const solid = palette.primary;
    const contrast = luminance(solid) > 0.3 ? "#101719" : "#ffffff";
    const danger = dark ? mix("#f1a396", palette.text, 0.12) : "#a34336";
    const warning = dark ? mix("#f0c07a", palette.text, 0.12) : "#a86a1f";
    return {
        "--bg": palette.bg,
        "--surface": palette.surface,
        "--surface-2": mix(palette.surface, palette.text, dark ? 0.07 : 0.05),
        "--surface-3": mix(palette.surface, palette.text, dark ? 0.12 : 0.09),
        "--text": palette.text,
        "--muted": palette.muted,
        "--muted-2": mix(palette.muted, palette.text, dark ? 0.28 : 0.2),
        "--border": palette.border,
        "--border-strong": mix(palette.border, palette.text, dark ? 0.24 : 0.22),
        "--primary": palette.primary,
        "--primary-solid": solid,
        "--primary-strong": mix(solid, "#000000", dark ? 0.14 : 0.18),
        "--primary-contrast": contrast,
        "--primary-soft": mix(palette.surface, palette.primary, dark ? 0.17 : 0.1),
        "--primary-soft-border": mix(palette.primary, palette.surface, dark ? 0.42 : 0.48),
        "--danger": danger,
        "--danger-soft": mix(palette.surface, danger, dark ? 0.16 : 0.1),
        "--warning": warning,
        "--warning-soft": mix(palette.surface, warning, dark ? 0.16 : 0.1),
        "--focus": dark ? mix(palette.primary, "#ffffff", 0.18) : mix(palette.primary, "#000000", 0.06),
        "--vlm-analyst": mix(palette.primary, "#35708f", 0.55),
        "--vlm-analyst-soft": mix(palette.surface, "#35708f", dark ? 0.16 : 0.1),
        "--vlm-planner": palette.primary,
        "--vlm-planner-soft": mix(palette.surface, palette.primary, dark ? 0.15 : 0.09),
        "--vlm-critic": mix(palette.primary, "#9a6231", 0.55),
        "--vlm-critic-soft": mix(palette.surface, "#9a6231", dark ? 0.16 : 0.1),
        "--shadow": dark ? "0 10px 30px rgba(0,0,0,.4)" : "0 10px 30px rgba(23,39,43,.08)",
        "--shadow-soft": dark ? "0 2px 8px rgba(0,0,0,.3)" : "0 2px 8px rgba(23,39,43,.05)",
    };
}
function currentPalette() {
    const theme = themeById(settings.themeId);
    return theme[settings.theme] || theme.light;
}
function themeName(id = settings.themeId) {
    const theme = themeById(id);
    return theme.name || "Theme";
}
function applyTheme() {
    const mode = settings.theme;
    document.documentElement.dataset.theme = mode;
    const palette = currentPalette();
    const vars = themeVars(palette, mode);
    for (const [key, value] of Object.entries(vars)) document.documentElement.style.setProperty(key, value);
    document.querySelector('meta[name="theme-color"]').content = palette.bg;
    const current = $("#theme-current");
    if (current) current.textContent = `${themeName()} · ${settings.theme === "dark" ? text("bản tối", "dark") : text("bản sáng", "light")}`;
    applyManifest();
}

/* ---------- App background (image or GIF) ----------
   The file itself is kept as a Blob in IndexedDB so a GIF or a large photo does
   not hit the ~5 MB localStorage limit. Only the display flags live in settings. */
const APP_BG_DB = "qwen-editor-app-bg-v1";
const APP_BG_STORE = "background";
let appBgDbPromise = null;
let appBgUrl = null;
function appBgDB() {
    if (!appBgDbPromise) {
        appBgDbPromise = new Promise((resolve, reject) => {
            if (typeof indexedDB === "undefined") { reject(new Error("indexedDB unavailable")); return; }
            const request = indexedDB.open(APP_BG_DB, 1);
            request.onupgradeneeded = () => {
                if (!request.result.objectStoreNames.contains(APP_BG_STORE)) request.result.createObjectStore(APP_BG_STORE);
            };
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });
    }
    return appBgDbPromise;
}
async function loadAppBgBlob() {
    const db = await appBgDB();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(APP_BG_STORE, "readonly");
        const request = tx.objectStore(APP_BG_STORE).get("current");
        request.onsuccess = () => resolve(request.result || null);
        request.onerror = () => reject(request.error);
    });
}
async function saveAppBgBlob(blob) {
    const db = await appBgDB();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(APP_BG_STORE, "readwrite");
        tx.objectStore(APP_BG_STORE).put(blob, "current");
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
    });
}
async function deleteAppBgBlob() {
    const db = await appBgDB();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(APP_BG_STORE, "readwrite");
        tx.objectStore(APP_BG_STORE).delete("current");
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
    });
}
const BG_FIT = {
    cover: ["cover", "no-repeat"],
    contain: ["contain", "no-repeat"],
    stretch: ["100% 100%", "no-repeat"],
    tile: ["auto", "repeat"],
};
const BG_POSITION = {
    center: "center",
    top: "center top",
    bottom: "center bottom",
    left: "left center",
    right: "right center",
};
function applyAppBackground() {
    const root = document.documentElement;
    const [size, repeat] = BG_FIT[settings.bgFit] || BG_FIT.cover;
    const active = Boolean(settings.appBg && appBgUrl);
    root.style.setProperty("--app-bg-image", appBgUrl ? `url("${appBgUrl}")` : "none");
    root.style.setProperty("--app-bg-opacity", String((Number(settings.bgOpacity) || 0) / 100));
    root.style.setProperty("--app-bg-blur", `${Number(settings.bgBlur) || 0}px`);
    root.style.setProperty("--app-bg-dim", String((Number(settings.bgDim) || 0) / 100));
    root.style.setProperty("--app-bg-size", size);
    root.style.setProperty("--app-bg-repeat", repeat);
    root.style.setProperty("--app-bg-position", BG_POSITION[settings.bgPosition] || "center");
    root.style.setProperty("--app-bg-x", `${Number(settings.bgX) || 0}%`);
    root.style.setProperty("--app-bg-y", `${Number(settings.bgY) || 0}%`);
    root.style.setProperty("--app-bg-zoom", String((Number(settings.bgZoom) || 100) / 100));
    document.body.classList.toggle("has-app-bg", active);
    document.body.classList.toggle("app-bg-scroll", active && Boolean(settings.bgScroll));
    const preview = $("#bg-preview");
    if (preview) {
        preview.hidden = !appBgUrl;
        preview.style.backgroundImage = appBgUrl ? `url("${appBgUrl}")` : "";
    }
}
async function loadAppBackground() {
    try {
        const blob = await loadAppBgBlob();
        if (blob) {
            if (appBgUrl) URL.revokeObjectURL(appBgUrl);
            appBgUrl = URL.createObjectURL(blob);
        }
    } catch { }
    applyAppBackground();
}
async function chooseAppBackground(file) {
    if (!file) return;
    if (file.size > 12 * 1024 * 1024) {
        toast(text("Tệp nền quá lớn (tối đa 12 MB).", "Background file is too large (12 MB max)."));
        return;
    }
    try {
        await saveAppBgBlob(file);
        if (appBgUrl) URL.revokeObjectURL(appBgUrl);
        appBgUrl = URL.createObjectURL(file);
        settings.appBg = true;
        saveSettings();
        applyAppBackground();
        renderSettings();
        toast(text("Đã đặt hình nền ứng dụng.", "App background updated."));
    } catch (error) {
        toast(text(`Không lưu được hình nền: ${error.message}`, `Could not save the background: ${error.message}`));
    }
}
async function removeAppBackground() {
    try {
        await deleteAppBgBlob();
        if (appBgUrl) { URL.revokeObjectURL(appBgUrl); appBgUrl = null; }
        settings.appBg = false;
        saveSettings();
        applyAppBackground();
        renderSettings();
        toast(text("Đã xóa hình nền.", "App background removed."));
    } catch (error) {
        toast(text(`Không xóa được hình nền: ${error.message}`, `Could not remove the background: ${error.message}`));
    }
}
function themeJson(theme = themeById(settings.themeId)) {
    return JSON.stringify({ name: theme.name, light: theme.light, dark: theme.dark }, null, 2);
}
function parseThemeJson(raw) {
    const data = JSON.parse(raw);
    if (!data || typeof data !== "object" || !data.light || !data.dark) throw new Error(text("JSON cần có 'light' và 'dark'.", "The JSON needs 'light' and 'dark'."));
    const keys = ["bg", "surface", "text", "muted", "border", "primary"];
    const palette = mode => {
        const clean = {};
        for (const key of keys) {
            const value = data[mode]?.[key];
            if (!/^#[0-9a-f]{6}$/i.test(String(value || ""))) throw new Error(text(`Màu '${key}' trong ${mode} không hợp lệ.`, `Colour '${key}' in ${mode} is invalid.`));
            clean[key] = value;
        }
        return clean;
    };
    const name = String(data.name || text("Theme tùy chỉnh", "Custom theme")).slice(0, 40);
    return { id: "custom", name, light: palette("light"), dark: palette("dark") };
}

let settings = loadSettings();
let language = settings.language;
let theme = settings.theme;
// Chinese reuses the English source strings as keys, so every new string falls
// back to English instead of breaking. The dictionary lives in zh.js.
const ZH = (typeof window !== "undefined" && window.ECL_ZH) || {};
const zhText = (en) => ZH[en] || en;
const text = (vi, en) => language === "zh" ? zhText(en) : language === "en" ? en : vi;

function saveSettings() {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    localStorage.setItem("qwen-editor-language", language);
    localStorage.setItem("qwen-editor-theme", theme);
}

let tabs = [];
let selectedId = null;
let nextNumber = 1;
let socket = null;
let reconnectTimer = null;
let workflowPromise = null;
let serverConfig = { vlm_enabled: true, vlm_thinking: true, translate: true, base_model: true, controlnet: [] };
let serverVram = { used: null, total: null };
let serverOnline = false;
let pendingApproval = null;
let lastVlmKey = "";
let renameTargetId = null;
const bitmapCache = new Map();

function localizeStatus(value) {
    if (language !== "en" || !value) return value;
    if (value.startsWith("Lỗi: ")) return `Error: ${localizeStatus(value.slice(5))}`;
    const fixed = {
        "Sẵn sàng": "Ready", "Chưa có ảnh": "No image", "Hoàn tất": "Complete", "Có lỗi": "Error",
        "Đang tải ảnh": "Uploading images", "Đang xử lý": "Processing", "Đang xếp hàng": "Queued",
        "Đang chuẩn bị": "Preparing", "Đang tải ảnh lên laptop...": "Uploading images to laptop...",
        "Đang gửi lệnh chỉnh sửa...": "Submitting edit...", "Đang xử lý trên laptop...": "Processing on laptop...",
        "Đang xếp hàng hoặc nạp model": "Queued or loading model", "Đang hoàn tất ảnh...": "Finishing image...",
        "Đang tính thời gian còn lại...": "Estimating time remaining...", "Đã lưu ảnh": "Image saved",
        "Đã xong · ảnh đã lưu trên laptop": "Done · image saved on laptop", "Đã dừng": "Stopped",
        "Mất kết nối · đang thử lại": "Disconnected · retrying", "Mã hóa ảnh và prompt": "Encoding image and prompt",
        "Chuẩn bị lấy mẫu": "Preparing sampling", "Đang giải mã ảnh": "Decoding image", "Đang lưu ảnh": "Saving image",
        "Không thể tạo bảng ảnh tham chiếu.": "Could not create the reference contact sheet.",
        "Lượt chạy không còn trên server. Bạn có thể chạy lại.": "Job is no longer on the server. You can run it again.",
        "ComfyUI không hoàn thành lượt chỉnh sửa.": "ComfyUI did not complete the edit.",
        "Lượt chạy hoàn tất nhưng không có ảnh đầu ra.": "Job completed without an output image.",
        "Trình duyệt chưa cho đọc clipboard.": "Clipboard access is not available in this browser.",
        "Clipboard không có ảnh.": "Clipboard contains no image.",
        "Ảnh chưa tải xong trước khi trang được mở lại.": "Images were not fully uploaded before the page reloaded.",
        "VLM đang tranh luận": "VLM is debating", "Đang chờ bạn duyệt": "Waiting for your approval",
        "Đang chuẩn bị vùng chọn": "Preparing the selected region", "Đang mở rộng khung hình": "Extending the canvas",
    };
    if (fixed[value]) return fixed[value];
    return value.replace(/^Không thể đọc lại ảnh (.+)\.$/, "Could not read image $1.")
        .replace(/^Máy chủ trả lỗi (\d+)$/, "Server returned error $1")
        .replace(/^Hoàn tất (\d+) lượt theo thứ tự$/, "Completed $1 separate edits")
        .replace(/^Đã xong (\d+)\/(\d+) lượt; (\d+) lỗi$/, "Completed $1/$2 edits; $3 errors")
        .replace(/^Đã xong (\d+)\/(\d+) ảnh · (\d+) đang chờ\/xử lý$/, "$1/$2 images done · $3 queued/processing")
        .replace(/^Lấy mẫu · (\d+)\/(\d+) bước$/, "Sampling · $1/$2 steps")
        .replace(/^Còn khoảng (.+) lấy mẫu$/, "About $1 of sampling left");
}

/* ---------- Settings UI ---------- */
function applyAvatar() {
    const mark = $("#brand-mark");
    const preview = $("#avatar-preview");
    const icon = $("link[rel=icon]");
    const apple = $("link[rel=apple-touch-icon]");
    if (settings.avatar) {
        mark.classList.add("has-image");
        mark.style.backgroundImage = `url("${settings.avatar}")`;
        mark.textContent = "";
        if (preview) { preview.style.backgroundImage = `url("${settings.avatar}")`; preview.textContent = ""; }
        icon.href = settings.avatar;
        apple.href = settings.avatar;
    } else {
        mark.classList.remove("has-image");
        mark.style.backgroundImage = "";
        mark.textContent = "Y";
        if (preview) { preview.style.backgroundImage = ""; preview.textContent = "Y"; }
        icon.href = "/mobile/icons/icon-192.png";
        apple.href = "/mobile/icons/icon-192.png";
    }
    applyManifest();
}

function applyManifest() {
    const link = $("link[rel=manifest]");
    if (!settings.avatar) {
        if (link.dataset.dynamic) {
            URL.revokeObjectURL(link.dataset.dynamic);
            link.href = "/mobile/manifest.webmanifest";
            delete link.dataset.dynamic;
        }
        return;
    }
    try {
        const palette = currentPalette();
        const manifest = {
            id: "/mobile", name: "Yuuri-EDA - AI Image Studio", short_name: "Yuuri-EDA",
            description: "Local image-to-image editing with Qwen Image 2.1 and ComfyUI", start_url: "/mobile", scope: "/mobile",
            display: "standalone", background_color: palette.bg, theme_color: palette.bg,
            icons: [{ src: settings.avatar, sizes: "512x512", type: "image/png", purpose: "any" },
                { src: settings.avatar, sizes: "512x512", type: "image/png", purpose: "maskable" }],
        };
        if (link.dataset.dynamic) URL.revokeObjectURL(link.dataset.dynamic);
        link.href = URL.createObjectURL(new Blob([JSON.stringify(manifest)], { type: "application/manifest+json" }));
        link.dataset.dynamic = link.href;
    } catch { }
}

/* ---------- Theme picker ---------- */
function allThemes() {
    return settings.customTheme ? [{ ...settings.customTheme, id: "custom" }, ...THEMES] : THEMES;
}
function renderAllThemeLists() {
    const query = $("#theme-search")?.value || "";
    const query2 = $("#settings-theme-search")?.value || "";
    renderThemeList($("#theme-list"), query);
    renderThemeList($("#settings-theme-list"), query2);
}
function renderThemeList(container, query = "") {
    if (!container) return;
    const needle = query.trim().toLowerCase();
    container.replaceChildren();
    for (const item of allThemes()) {
        if (needle && !item.name.toLowerCase().includes(needle) && !item.id.includes(needle)) continue;
        const palette = item[settings.theme] || item.light;
        const button = document.createElement("button");
        button.type = "button";
        button.className = "theme-item" + (item.id === settings.themeId ? " selected" : "");
        button.setAttribute("role", "option");
        button.setAttribute("aria-selected", String(item.id === settings.themeId));
        button.dataset.themeId = item.id;
        const dot = document.createElement("span");
        dot.className = "theme-dot";
        dot.style.background = palette.primary;
        dot.style.borderColor = item[settings.theme]?.surface || item.light.surface;
        const label = document.createElement("span");
        label.className = "theme-name";
        label.textContent = item.name;
        const check = document.createElement("span");
        check.className = "theme-check";
        check.textContent = item.id === settings.themeId ? "✓" : "";
        button.append(dot, label, check);
        button.addEventListener("click", () => selectTheme(item.id));
        container.append(button);
    }
    if (!container.childElementCount) {
        const empty = document.createElement("p");
        empty.className = "settings-hint";
        empty.textContent = text("Không có theme khớp.", "No theme matches.");
        container.append(empty);
    }
}
function selectTheme(id) {
    settings.themeId = id;
    saveSettings();
    applyPreferences();
    toast(text(`Đã dùng theme ${themeName(id)}.`, `Theme ${themeName(id)} applied.`));
}
function openTheme() {
    const dialog = $("#theme-dialog");
    $("#theme-json").value = settings.customTheme ? themeJson(themeById("custom")) : "";
    renderAllThemeLists();
    dialog.dataset.open = "true";
    $("#theme-open")?.setAttribute("aria-expanded", "true");
    if (!dialog.open) dialog.showModal();
}
function closeTheme(event) {
    const dialog = $("#theme-dialog");
    if (event) event.preventDefault();
    dialog.dataset.open = "false";
    $("#theme-open")?.setAttribute("aria-expanded", "false");
    if (dialog.open) dialog.close();
}
function applyThemeJson() {
    try {
        settings.customTheme = parseThemeJson($("#theme-json").value);
        settings.themeId = "custom";
        saveSettings();
        applyPreferences();
        toast(text("Đã áp dụng theme tùy chỉnh.", "Custom theme applied."));
    } catch (error) {
        toast(text(`Theme lỗi: ${error.message}`, `Theme error: ${error.message}`));
    }
}
async function copyThemeJson() {
    try {
        await navigator.clipboard.writeText(themeJson());
        toast(text("Đã sao chép JSON theme.", "Theme JSON copied."));
    } catch {
        $("#theme-json").value = themeJson();
        toast(text("Clipboard bị chặn; JSON đã đưa vào ô nhập.", "Clipboard blocked; the JSON is in the field."));
    }
}

/* ---------- Feature explanations ---------- */
const FEATURE_INFO = {
    editmode: {
        group: "start",
        title: { vi: "Bốn chế độ chỉnh sửa", en: "Four editing modes" },
        summary: { vi: "M / D / A / T — chọn cách tab này làm việc.", en: "M / D / A / T — choose how this tab works." },
        body: {
            vi: `<h3>Chọn ở đâu?</h3><p>Mở huy hiệu <strong>M / D / A / T</strong> phía trên form. Mỗi tab giữ chế độ riêng; tab mới lấy mặc định từ Cài đặt.</p><ul><li><strong>M — Thủ công:</strong> mask, SAM, khung hình, nền, dự đoán, VLM và duyệt. Kiểm soát cao nhất.</li><li><strong>D — Trực tiếp:</strong> chỉ gửi ảnh, prompt và thiết lập; bỏ qua VLM, dự đoán và duyệt.</li><li><strong>A — Tự động:</strong> VLM chọn denoise, độ phân giải, tốc độ, khóa và preset, rồi giải thích.</li><li><strong>T — Tạo ảnh từ văn bản:</strong> ẩn ảnh gốc và mask, hiện ô mô tả và tỷ lệ khung. Qwen vẽ bản nháp bằng <code>LcimEmptyQwenLatent</code>; sau đó app chuyển sang Thủ công để bạn tinh chỉnh.</li></ul><h3>Khi nào dùng T?</h3><p>Khi chưa có ảnh gốc, hoặc muốn tạo nền/khung mới rồi mới tô mask. Ảnh nháp được đưa vào tab như ảnh gốc, không cần tải thêm model.</p><div class="info-tip">T dùng chính Qwen Image đã cài. 512 px đã kiểm chứng; 768 px chậm hơn trên card 6 GB.</div>`,
            en: `<h3>Where to choose</h3><p>Open the <strong>M / D / A / T</strong> badge above the form. Each tab keeps its own mode; new tabs take the default from Settings.</p><ul><li><strong>M — Manual:</strong> mask, SAM, framing, background, forecast, VLM and approval. Maximum control.</li><li><strong>D — Direct:</strong> send only the image, prompt and settings; skip VLM, forecast and approval.</li><li><strong>A — Automatic:</strong> the VLM picks denoise, resolution, speed, locks and preset, then explains why.</li><li><strong>T — Text-to-Image:</strong> hide the source and mask cards, show a description and aspect ratio. Qwen draws a draft with <code>LcimEmptyQwenLatent</code>, then the app switches to Manual for refinement.</li></ul><h3>When to use T</h3><p>When you have no source photo, or you want a new scene/canvas before masking. The draft becomes the tab's source image and needs no extra model.</p><div class="info-tip">T reuses the installed Qwen Image model. 512 px is verified; 768 px is slower on a 6 GB card.</div>`,
        },
    },
    source: {
        group: "start",
        title: { vi: "Ảnh gốc và ảnh tham chiếu", en: "Source and reference images" },
        summary: { vi: "Ảnh nào được sửa, ảnh nào chỉ để tham khảo.", en: "Which image is edited and which only guides it." },
        body: {
            vi: `<h3>Nó làm gì?</h3><p>Ảnh đầu tiên là <strong>ảnh chính</strong>: nó quyết định kích thước, bố cục và những gì được sửa. Các ảnh thêm vào cùng tab được dùng làm <strong>ảnh tham chiếu</strong> cho màu sắc, trang phục, khuôn mặt hoặc bối cảnh.</p><h3>Khi nào dùng?</h3><ul><li>Một ảnh: sửa trực tiếp ảnh đó.</li><li>Nhiều ảnh ở chế độ <em>Ghép ảnh</em>: phối nhân vật với trang phục hoặc bối cảnh từ ảnh khác.</li><li>Nhóm ảnh phụ: gắn một cụm ảnh với mô tả riêng, ví dụ "dùng màu của ảnh này".</li></ul><h3>Nên làm</h3><ul><li>Đặt ảnh quan trọng nhất lên đầu; dùng nút ↑ ↓ để đổi thứ tự.</li><li>Ảnh tham chiếu nên rõ, ít nhiễu và đúng thứ bạn muốn giữ.</li><li>Trên 16 ảnh, app gom ảnh phụ thành bảng contact sheet; chi tiết nhỏ có thể giảm.</li></ul><div class="info-example"><strong>Ví dụ:</strong> Ảnh 1 là người mẫu; thêm ảnh 2 là áo khoác đỏ và ghi trong prompt phụ: "dùng chiếc áo trong ảnh 2".</div>`,
            en: `<h3>What it does</h3><p>The first image is the <strong>main image</strong>: it decides size, framing and what is edited. Extra images become <strong>references</strong> for colour, clothing, face or background.</p><h3>When to use it</h3><ul><li>One image: edit that image directly.</li><li>Several images in <em>Combine</em> mode: blend a subject with another outfit or scene.</li><li>Reference groups: attach a set of images with their own instructions.</li></ul><h3>Good habits</h3><ul><li>Put the most important image first and reorder with ↑ ↓.</li><li>Use clean references that show exactly what you want to keep.</li><li>Above 16 images the app builds contact sheets; tiny details may be lost.</li></ul>`,
        },
    },
    prompt: {
        group: "start",
        title: { vi: "Viết prompt chỉnh sửa", en: "Writing the edit prompt" },
        summary: { vi: "Công thức 3 phần: đối tượng, thay đổi, điều cần giữ.", en: "Three parts: target, change, what to keep." },
        body: {
            vi: `<h3>Nó làm gì?</h3><p>Prompt là yêu cầu chính gửi cho model. Prompt càng cụ thể về <strong>đối tượng</strong>, <strong>hành động</strong> và <strong>phần phải giữ</strong> thì kết quả càng đúng và càng ít phải chạy lại.</p><h3>Công thức nên dùng</h3><ol><li><strong>Đối tượng:</strong> "chiếc áo khoác xám của nhân vật", "bức tường phía sau".</li><li><strong>Thay đổi:</strong> "đổi thành màu trắng", "xóa hẳn chiếc ly".</li><li><strong>Giữ nguyên:</strong> "giữ mặt, tóc, ánh sáng và góc máy".</li></ol><h3>Khi nào dùng negative prompt?</h3><p>Khi có thứ rất dễ xuất hiện sai: chữ, logo, tay thừa, vật thể lạ. Giữ ngắn, mỗi mục một cụm.</p><div class="info-example"><strong>Ví dụ tốt:</strong> "Đổi áo khoác của nhân vật sang màu trắng ngà. Giữ nguyên khuôn mặt, kiểu tóc, ánh sáng và bố cục."<br><strong>Ví dụ yếu:</strong> "đẹp hơn" — model không biết phải đổi cái gì.</div><div class="info-tip">Prompt tiếng Việt được dịch tự động trước khi phân tích. Viết câu hoàn chỉnh vẫn tốt hơn danh sách từ rời.</div>`,
            en: `<h3>What it does</h3><p>The prompt is the main instruction. Be concrete about the <strong>target</strong>, the <strong>change</strong> and the <strong>parts to keep</strong>.</p><h3>Useful formula</h3><ol><li><strong>Target:</strong> "the grey jacket on the character".</li><li><strong>Change:</strong> "make it ivory white".</li><li><strong>Keep:</strong> "keep the face, hair, lighting and camera angle".</li></ol><h3>Negative prompt</h3><p>Use it for things that keep appearing wrongly: text, logos, extra hands, stray objects. Keep it short.</p><div class="info-example"><strong>Good:</strong> "Change the character's jacket to ivory white. Keep the face, hairstyle, lighting and composition."<br><strong>Weak:</strong> "make it better" — the model cannot tell what to change.</div>`,
        },
    },
    resolution: {
        group: "start",
        title: { vi: "Độ phân giải", en: "Resolution" },
        summary: { vi: "768 là mức cân bằng cho 6 GB VRAM.", en: "768 is the balanced point on 6 GB VRAM." },
        body: {
            vi: `<h3>Nó làm gì?</h3><p>Độ phân giải quyết định ngân sách pixel của ảnh kết quả. Ảnh được giữ đúng tỷ lệ gốc; con số là cạnh dài quy chiếu, không phải ép vuông.</p><h3>Chọn bao nhiêu?</h3><ul><li><strong>512–640:</strong> thử ý tưởng, chạy nhanh, ít tốn VRAM.</li><li><strong>768:</strong> mặc định, cân bằng cho RTX 3050 6 GB.</li><li><strong>1024+:</strong> chi tiết hơn nhưng chậm và dễ thiếu VRAM; chỉ dùng khi thật cần.</li></ul><div class="info-tip">Trên 768, hãy đóng bớt tab và kiểm tra VRAM. Nếu ảnh bị lỗi hoặc chạy rất chậm, hạ về 768 rồi thử lại.</div>`,
            en: `<h3>What it does</h3><p>Resolution sets the pixel budget. The original aspect ratio is preserved.</p><h3>What to choose</h3><ul><li><strong>512–640:</strong> fast drafts and low VRAM.</li><li><strong>768:</strong> default and balanced for a 6 GB card.</li><li><strong>1024+:</strong> more detail but slower and easy to exhaust VRAM.</li></ul>`,
        },
    },
    speed: {
        group: "start",
        title: { vi: "Tốc độ vẽ", en: "Render speed" },
        summary: { vi: "Nhanh 8 bước, Cân bằng 12 bước, Tối đa base 25 bước.", en: "Fast 8 steps, Balanced 12, Maximum base 25." },
        body: {
            vi: `<h3>Ba mức</h3><ul><li><strong>Nhanh · turbo 8 bước:</strong> khoảng 1–2 phút ở 768. Dùng để thử bố cục và prompt.</li><li><strong>Cân bằng · turbo 12 bước:</strong> chậm hơn một chút nhưng chi tiết ổn định hơn. Đây là mặc định.</li><li><strong>Tối đa · base 25 bước:</strong> dùng model base, có thể mất <strong>10–15 phút</strong> một ảnh trên 6 GB. Chỉ dùng cho bản cuối.</li></ul><h3>Khi nào dùng?</h3><p>Thử ý tưởng bằng Nhanh; chốt bằng Cân bằng. Chỉ chuyển Tối đa khi ảnh đã đúng bố cục và bạn sẵn sàng chờ.</p><div class="info-tip">Nếu kết quả gần như không đổi, đừng chạy lại Tối đa ngay. Kiểm tra prompt, denoise và mask trước — chạy lại ở mức Tối đa chỉ tốn thời gian.</div>`,
            en: `<h3>Three speeds</h3><ul><li><strong>Fast · turbo 8 steps:</strong> about 1–2 minutes at 768, for drafts.</li><li><strong>Balanced · turbo 12 steps:</strong> a little slower, steadier detail. Default.</li><li><strong>Maximum · base 25 steps:</strong> can take 10–15 minutes on 6 GB. Final images only.</li></ul><div class="info-tip">If the result barely changes, check the prompt, denoise and mask before spending time on Maximum.</div>`,
        },
    },
    mask: {
        group: "region",
        title: { vi: "Vùng chỉnh sửa (mask)", en: "Edit region (mask)" },
        summary: { vi: "Chỉ vẽ lại vùng đã tô, phần còn lại giữ nguyên.", en: "Repaint only the painted area; the rest stays." },
        body: {
            vi: `<h3>Nó làm gì?</h3><p>Mask là vùng được phép thay đổi. Phần không tô sẽ được giữ nguyên tuyệt đối. App gửi mask trắng/đen cho ComfyUI để model chỉ vẽ trong vùng trắng.</p><h3>Cách dùng</h3><ol><li>Chọn <strong>Công cụ</strong> → Cọ.</li><li>Tô lên vật thể hoặc vùng muốn sửa. Có thể phóng to để tô chính xác.</li><li>Mô tả thay đổi trong prompt chính.</li><li>Bật <strong>Bảo vệ vùng tô</strong> nếu bạn muốn giữ vùng đó và chỉ sửa phần còn lại.</li></ol><h3>Khi nào dùng?</h3><p>Khi chỉ muốn đổi một chi tiết nhỏ: mắt, chữ, logo, một vật thể, một mảng nền. Không cần mask nếu muốn đổi toàn bộ bố cục.</p><div class="info-tip">Mask nhỏ hơn vùng hư một chút và để lại viền vài pixel giúp model hòa màu tự nhiên hơn.</div>`,
            en: `<h3>What it does</h3><p>The mask is the only area allowed to change; everything else is preserved. The app sends a white-on-black mask to ComfyUI.</p><h3>How to use it</h3><ol><li>Open <strong>Tools</strong> → Brush.</li><li>Paint the object or area you want to change. Zoom in for precision.</li><li>Describe the change in the main prompt.</li><li>Turn on <strong>Protect painted area</strong> to keep that area and edit only the rest.</li></ol><p>Use a mask for small details; skip it when you want to recompose the whole image.</p><div class="info-tip">Paint slightly inside the broken area and leave a few pixels of border so the model can blend the edges.</div>`,
        },
    },
    sam: {
        group: "region",
        title: { vi: "Vật thể (SAM)", en: "Object (SAM)" },
        summary: { vi: "Chạm một điểm để chọn cả vật thể bằng model SAM 3.1.", en: "Tap one point and let SAM 3.1 select the whole object." },
        body: {
            vi: `<h3>Nó làm gì?</h3><p><strong>Vật thể (SAM)</strong> gửi điểm bạn chạm lên server, chạy model <strong>SAM 3.1</strong> và trả về một mask sạch men theo vật thể. Khác với <em>Chạm vùng</em> (flood-fill màu cục bộ), SAM hiểu hình dạng vật thể nên chọn được tóc, tay, thú cưng hoặc sản phẩm có nền phức tạp.</p><h3>Cách dùng</h3><ol><li>Thêm ảnh gốc và mở <strong>Công cụ</strong>.</li><li>Chọn <strong>Vật thể (SAM)</strong>.</li><li>Chạm một lần lên vật thể. Vùng chọn xuất hiện sau vài giây.</li><li>Chạm thêm điểm nếu thiếu phần (ví dụ tay áo), hoặc dùng <strong>Tẩy</strong> để bỏ phần thừa.</li><li>Mô tả thay đổi trong prompt rồi chạy.</li></ol><h3>Khi nào dùng?</h3><p>Khi vật thể có viền rõ nhưng nền rối, hoặc khi tô tay mất thời gian. Với mảng màu phẳng (anime, poster), <em>Chạm vùng</em> thường nhanh hơn.</p><h3>Giới hạn</h3><ul><li>Cần model <code>sam3.1_multiplex_fp16.safetensors</code>; nếu thiếu, nút sẽ ẩn và app quay về Chạm vùng.</li><li>Mỗi lần chạm là một lượt GPU; trên 6 GB nên chờ lượt trước xong.</li><li>Mask vẫn có thể lưu nháp vào IndexedDB nếu bật <em>Lưu nháp mask</em>.</li></ul><div class="info-tip">Sau khi SAM chọn, dùng <strong>Co/Giãn vùng tô</strong> để chỉnh viền 1–3 px; đừng tô lại từ đầu.</div>`,
            en: `<h3>What it does</h3><p><strong>Object (SAM)</strong> sends the point you tap to the server, runs the local <strong>SAM 3.1</strong> model and returns a clean mask that follows the object. Unlike <em>Tap region</em> (a local colour flood fill), SAM understands shape, so it can select hair, hands, pets or products on a busy background.</p><h3>How to use it</h3><ol><li>Add a source image and open <strong>Tools</strong>.</li><li>Choose <strong>Object (SAM)</strong>.</li><li>Tap the object once. The selection appears after a few seconds.</li><li>Tap more points if a part is missing (a sleeve, for example), or use <strong>Erase</strong> to remove extra area.</li><li>Describe the change in the prompt and run.</li></ol><h3>When to use it</h3><p>Objects with clear edges on a messy background, or when hand-painting takes too long. For flat colour areas (anime, posters), <em>Tap region</em> is usually faster.</p><h3>Limits</h3><ul><li>Requires <code>sam3.1_multiplex_fp16.safetensors</code>; without it the button hides and the app falls back to Tap region.</li><li>Each tap is one GPU pass; on 6 GB wait for the previous one to finish.</li><li>The mask can still be saved as a draft in IndexedDB when <em>Keep mask drafts</em> is on.</li></ul><div class="info-tip">After SAM selects, use <strong>Shrink/Expand</strong> to adjust the edge by 1–3 px instead of painting again.</div>`,
        },
    },
    brush: {
        group: "region",
        title: { vi: "Cỡ cọ và phóng to", en: "Brush size and zoom" },        summary: { vi: "Cỡ cọ tính bằng pixel màn hình; zoom giúp tô chi tiết.", en: "Brush size is in screen pixels; zoom helps fine work." },
        body: {
            vi: `<h3>Cỡ cọ</h3><p>Cỡ cọ là đường kính nét vẽ trên màn hình. Cọ nhỏ (6–20 px) cho mắt, tóc, chữ; cọ lớn (60–160 px) cho mảng nền hoặc vật thể lớn.</p><h3>Phóng to</h3><p>Dùng nút <strong>+ / −</strong> hoặc chụm hai ngón trên ảnh. Khi phóng to, một pixel màn hình ứng với ít pixel ảnh hơn, nên nét vẽ chính xác hơn. Chọn công cụ <strong>Bàn tay</strong> để kéo ảnh khi đã zoom.</p><h3>Mẹo</h3><ul><li>Tô viền trước, tô kín sau.</li><li>Zoom 200–300% cho chi tiết nhỏ.</li><li>Nhấn <strong>⤢</strong> để trả về 100%.</li></ul><div class="info-tip">Nếu nét vẽ bị lệch, kiểm tra <em>Bù con trỏ</em>: nét được vẽ cao hơn đầu ngón tay khoảng 34 px để bạn nhìn thấy.</div>`,
            en: `<h3>Brush size</h3><p>Diameter in screen pixels. Small (6–20 px) for eyes, hair and text; large (60–160 px) for backgrounds and big objects.</p><h3>Zoom</h3><p>Use <strong>+ / −</strong> or pinch. Zooming in gives finer control. Pick the <strong>Hand</strong> tool to pan while zoomed.</p><h3>Tips</h3><ul><li>Outline first, fill afterwards.</li><li>Use 200–300% for fine details.</li><li>Press <strong>⤢</strong> to return to 100%.</li></ul>`,
        },
    },
    offset: {
        group: "region",
        title: { vi: "Bù con trỏ", en: "Offset cursor" },
        summary: { vi: "Vẽ cao hơn ngón tay để không bị che nét.", en: "Draw above the finger so it does not hide the stroke." },
        body: {
            vi: `<h3>Nó làm gì?</h3><p>Khi tô bằng ngón tay, đầu ngón tay che đúng vùng đang vẽ. Bù con trỏ dịch điểm vẽ lên trên khoảng 34 px, kèm một vòng tròn nhỏ hiển thị vị trí thật.</p><h3>Khi nào dùng?</h3><p>Bật khi tô trên điện thoại. Tắt khi dùng chuột hoặc bút cảm ứng chính xác. Có thể chỉnh khoảng bù từ 0–80 px trong Công cụ.</p><div class="info-tip">Nếu thấy nét vẽ lệch quá cao, giảm khoảng bù xuống 20–24 px.</div>`,
            en: `<h3>What it does</h3><p>Your finger hides the exact spot being painted. The offset draws about 34 px above it and shows a small ring at the real position.</p><h3>When to use it</h3><p>On when painting with a finger; off for a mouse or precise stylus. Adjust from 0–80 px in Tools.</p>`,
        },
    },
    denoise: {
        group: "region",
        title: { vi: "Denoise — mức độ biến đổi", en: "Denoise — change strength" },
        summary: { vi: "Càng cao càng vẽ lại nhiều; dưới 35% gần như không đổi nếu không có mask.", en: "Higher repaints more; below 35% almost nothing changes without a mask." },
        body: {
            vi: `<h3>Nó làm gì?</h3><p>Denoise quyết định model được phép phá cấu trúc gốc bao nhiêu. Với mask, nó chỉ ảnh hưởng vùng đã tô. Không có mask, nó ảnh hưởng toàn ảnh.</p><h3>Chọn mức nào?</h3><ul><li><strong>20–35%:</strong> làm sạch, đổi rất nhẹ, sửa nhiễu. Không mask thì gần như giữ nguyên ảnh.</li><li><strong>40–60%:</strong> đổi màu, chất liệu, ánh sáng, biểu cảm; vẫn giữ bố cục.</li><li><strong>65–80%:</strong> thay vật thể, đổi trang phục, thêm chi tiết rõ.</li><li><strong>85–100%:</strong> vẽ lại mạnh, đổi bố cục hoặc phong cách.</li></ul><h3>Vì sao ảnh không đổi?</h3><p>Ba nguyên nhân thường gặp: denoise quá thấp, prompt bị lấn át bởi câu "giữ nguyên mọi thứ", hoặc VLM đề xuất mức quá thấp. App sẽ áp dụng mức VLM chỉ khi bạn bật <em>Để VLM chọn mức độ</em>.</p><div class="info-tip">Thử 55% trước. Nếu chưa đủ, tăng theo bước 10% thay vì nhảy thẳng 100%.</div>`,
            en: `<h3>What it does</h3><p>Denoise is how much the model may break the source. With a mask it affects only the painted area; without one it affects the whole image.</p><h3>What to choose</h3><ul><li><strong>20–35%:</strong> cleanup and tiny changes; without a mask it barely changes anything.</li><li><strong>40–60%:</strong> colours, materials, light, expression; keeps composition.</li><li><strong>65–80%:</strong> swap objects, outfits, add detail.</li><li><strong>85–100%:</strong> strong repaint or restyle.</li></ul><h3>Why nothing changed</h3><p>Usually the strength is too low, the preserve wording overrides the request, or the VLM suggested a very low value. The VLM value is applied only when <em>Let VLM choose strength</em> is on.</p><div class="info-tip">Start at 55% and raise by 10% instead of jumping to 100%.</div>`,
        },
    },
    locks: {
        group: "region",
        title: { vi: "Khóa cấu trúc và giữ chủ thể", en: "Structure and identity locks" },
        summary: { vi: "Giới hạn thay đổi để bảo toàn dáng, mặt, logo.", en: "Limit changes to protect pose, face and logos." },
        body: {
            vi: `<h3>Khóa cấu trúc</h3><p>Thêm chỉ dẫn giữ dáng, silhouette, góc máy và bố cục. Hữu ích khi đổi chất liệu, màu hoặc ánh sáng nhưng không muốn đổi tư thế.</p><h3>Giữ đồng nhất chủ thể</h3><p>Ưu tiên giữ khuôn mặt, danh tính, nhãn sản phẩm và logo. Hữu ích cho ảnh sản phẩm hoặc chân dung.</p><h3>Cẩn thận</h3><p>Bật cả hai cùng lúc với denoise thấp có thể khiến model <strong>không dám thay đổi gì</strong>. Nếu cần đổi lớn, hãy tắt bớt khóa và tăng denoise.</p><div class="info-tip">Công thức an toàn: đổi màu/quần áo → bật Khóa cấu trúc; đổi mặt/đồ vật lớn → tắt khóa.</div>`,
            en: `<h3>Lock structure</h3><p>Adds instructions to keep pose, silhouette, camera angle and layout. Good for changing material, colour or light without moving the subject.</p><h3>Keep subject identity</h3><p>Prioritizes faces, identity, product labels and logos. Good for portraits and products.</p><h3>Be careful</h3><p>Both locks combined with low denoise can make the model <strong>change nothing</strong>. Turn locks off for large edits.</p>`,
        },
    },
    outpaint: {
        group: "region",
        title: { vi: "Mở rộng khung hình", en: "Outpainting" },
        summary: { vi: "Thêm viền mới và để AI vẽ tiếp bối cảnh.", en: "Add a new border and let the AI continue the scene." },
        body: {
            vi: `<h3>Nó làm gì?</h3><p>Ảnh gốc được đặt vào giữa khung mới; phần viền trống tự động thành mask. Model vẽ tiếp bối cảnh, cố khớp đường chân trời, hướng sáng và chất liệu.</p><h3>Cách dùng</h3><ol><li>Mở <strong>Khung hình</strong>.</li><li>Bật <strong>Mở rộng khung hình</strong>.</li><li>Chọn tỷ lệ mới (16:9, 9:16, 1:1, …). <em>Tự động</em> đảo hướng ảnh: dọc thành ngang, ngang thành dọc.</li><li>Mô tả bối cảnh muốn vẽ tiếp trong prompt chính.</li></ol><h3>Khi nào dùng?</h3><p>Ảnh chụp lệch khung, muốn có ảnh ngang từ ảnh dọc, hoặc cần thêm không gian cho tiêu đề.</p><div class="info-tip">Mở rộng quá xa tỷ lệ gốc làm ảnh gốc nhỏ đi trong khung. Nên mở từng bước một.</div>`,
            en: `<h3>What it does</h3><p>The original is placed in a larger canvas and the empty border becomes a mask. The model continues the scene and tries to match horizon, light and texture.</p><h3>How to use it</h3><ol><li>Open <strong>Framing</strong>.</li><li>Enable <strong>Extend canvas</strong>.</li><li>Pick the new ratio. <em>Auto</em> flips orientation.</li><li>Describe the scene to continue in the main prompt.</li></ol><div class="info-tip">Huge ratio jumps shrink the original. Extend in smaller steps.</div>`,
        },
    },
    background: {
        group: "region",
        title: { vi: "Tách và thay nền", en: "Replace background" },
        summary: { vi: "Dựng bối cảnh mới quanh chủ thể bằng prompt.", en: "Rebuild a new scene around the subject with a prompt." },
        body: {
            vi: `<h3>Nó làm gì?</h3><p>App thêm yêu cầu thay nền vào prompt và ưu tiên giữ chủ thể, viền và hướng sáng. Đây là cách thay nền dựa trên prompt, <strong>không phải rembg/U2Net</strong>, nên nền cũ có thể còn một ít ở viền.</p><h3>Cách dùng</h3><ol><li>Mở <strong>Nền</strong> → bật Tách và thay nền.</li><li>Nhập bối cảnh mới, ví dụ "bãi biển lúc hoàng hôn, ánh sáng ấm".</li><li>Giữ denoise 55–75% và tắt Khóa cấu trúc nếu nền cũ quá khác.</li></ol><h3>Nên mô tả gì?</h3><p>Bối cảnh, thời điểm, nguồn sáng và hướng bóng. Tránh mô tả lại chủ thể quá nhiều.</p><div class="info-tip">Nếu viền chủ thể bị lem, tô mask sát viền rồi dùng chế độ Bảo vệ vùng tô để chỉ sửa phần nền.</div>`,
            en: `<h3>What it does</h3><p>Adds a background replacement request and prioritizes the subject, edges and light direction. This is prompt-based, <strong>not rembg/U2Net</strong>, so a little of the old scene may remain at the edges.</p><h3>How to use it</h3><ol><li>Open <strong>Background</strong> and enable it.</li><li>Describe the new scene, e.g. "a beach at golden hour, warm light".</li><li>Use 55–75% denoise and turn off Structure lock if the scene changes a lot.</li></ol>`,
        },
    },
    vlm: {
        group: "ai",
        title: { vi: "VLM tranh luận và duyệt", en: "VLM debate and approval" },
        summary: { vi: "Ba vai phân tích, đề xuất prompt và mức thay đổi.", en: "Three roles analyze, propose a prompt and a strength." },
        body: {
            vi: `<h3>Ba vai</h3><ul><li><strong>Analyst:</strong> mô tả ảnh, xác định đối tượng và phần cần giữ.</li><li><strong>Planner:</strong> viết kế hoạch chỉnh sửa cụ thể và đề xuất denoise.</li><li><strong>Critic:</strong> soi lỗi, bớt sửa lan man, thêm điều cần tránh.</li></ul><h3>Khi nào dùng?</h3><p>Khi prompt phức tạp, ảnh có nhiều chi tiết dễ hỏng, hoặc bạn muốn xem lý do trước khi vẽ. Với prompt rất đơn giản, tắt VLM để tiết kiệm thời gian.</p><h3>Duyệt trước khi vẽ</h3><p>Bật trong Cài đặt → VLM. Sau khi tranh luận, app dừng lại, cho bạn sửa prompt cuối rồi mới chạy Qwen.</p><h3>Đọc kết quả</h3><p>Nút <em>Xem suy luận</em> mở thẻ 3 vai, có phần đầu vào và phản hồi gốc để bạn kiểm tra. Mô tả dài chỉ dùng nội bộ; Qwen nhận yêu cầu gốc, thay đổi cụ thể và danh sách cần giữ.</p><div class="info-tip">Bật <em>Để VLM chọn mức độ</em> nếu bạn muốn app tự áp dụng denoise đề xuất; nếu không, mức bạn đặt sẽ được giữ.</div>`,
            en: `<h3>Three roles</h3><ul><li><strong>Analyst:</strong> describes the image, finds the target and what to keep.</li><li><strong>Planner:</strong> writes the concrete plan and suggests denoise.</li><li><strong>Critic:</strong> removes overreach, adds things to avoid.</li></ul><h3>When to use it</h3><p>Complex prompts, detail-heavy images, or when you want to see the reasoning first. Skip it for very simple requests.</p><h3>Approval</h3><p>Enable it in Settings → VLM. The app pauses after the debate so you can edit the final prompt before Qwen runs.</p><div class="info-tip">Turn on <em>Let VLM choose strength</em> to apply the suggested denoise; otherwise your value wins.</div>`,
        },
    },
    forecast: {
        group: "ai",
        title: { vi: "Dự đoán kết quả trước khi chạy", en: "Forecast before running" },
        summary: { vi: "VLM đọc ảnh, prompt và thiết lập để nói trước khả năng kết quả.", en: "The VLM reads image, prompt and settings to predict the likely result." },
        body: {
            vi: `<h3>Nó làm gì?</h3><p>Mỗi khi bạn đổi prompt, ảnh, mask, denoise, khóa, mở rộng khung, nền, độ phân giải hoặc tốc độ, app chờ bạn ngừng tay khoảng 1,6 giây rồi gửi một lượt VLM nhẹ. Kết quả là một thẻ ngay trên khung prompt, mô tả:</p><ul><li>kết quả có khả năng trông như thế nào;</li><li>những thay đổi dự kiến;</li><li>rủi ro: ảnh gần như không đổi, lem viền, sai ánh sáng, mất chi tiết…</li><li>độ tin cậy và thời gian phân tích.</li></ul><h3>Khi nào dùng?</h3><p>Trước khi bấm chạy, nhất là khi bạn đã đổi nhiều thiết lập và không chắc chúng có mâu thuẫn không. Ví dụ: prompt đòi thay đổi lớn nhưng denoise lại 30% và bật cả hai khóa.</p><h3>Không phải kết quả thật</h3><p>Đây là dự đoán dựa trên ảnh và thiết lập, không phải ảnh đã render. Model có thể đoán sai. Dùng nó để phát hiện mâu thuẫn, không phải để thay thế bước chạy thử.</p><h3>Điều khiển</h3><p>Nút <strong>↻</strong> dự đoán lại ngay. Tắt trong Cài đặt → VLM nếu bạn muốn tiết kiệm thời gian. Khi đang chạy lượt thật, thẻ tạm dừng và không gọi VLM nữa.</p><div class="info-tip">Vì dự đoán dùng chính VLM cục bộ, lần đầu có thể mất 10–25 giây để nạp model. Các lần sửa tiếp được giữ ấm khoảng 30 giây.</div>`,
            en: `<h3>What it does</h3><p>When the prompt, image, mask, denoise, locks, outpainting, background, resolution or speed changes, the app waits about 1.6 seconds and asks a lightweight VLM for a forecast. A card above the prompt shows the likely result, expected changes, risks (barely changed, edge bleed, wrong light, lost detail), confidence and elapsed time.</p><h3>When to use it</h3><p>Before running, especially after changing several settings. It catches conflicts such as a large request with 30% denoise and both locks on.</p><h3>Not the real result</h3><p>The forecast is an estimate from the image and settings, not a render. Use it to spot conflicts, not as a replacement for a test run.</p><div class="info-tip">The first forecast may take 10–25 seconds to load the local VLM; the model stays warm for about 30 seconds.</div>`,
        },
    },
    approval: {
        group: "ai",
        title: { vi: "Duyệt prompt trước khi vẽ", en: "Approve before drawing" },
        summary: { vi: "Dừng sau VLM để sửa 1–2 từ rồi mới chạy.", en: "Pause after the VLM so you can fix a word or two." },
        body: {
            vi: `<h3>Nó hoạt động ra sao?</h3><p>Khi bật, app chạy VLM trước, mở hộp thoại duyệt với prompt cuối và mức denoise đề xuất. Bạn có thể sửa prompt, bấm <em>Phân tích lại</em> hoặc <em>Vẽ ngay</em>.</p><h3>Khi nào dùng?</h3><p>Khi ảnh quan trọng, khi prompt tiếng Việt dài, hoặc khi bạn không chắc VLM hiểu đúng. Với ảnh thử nhanh, tắt để không bị dừng giữa chừng.</p><div class="info-tip">Trong hộp thoại duyệt, giữ nguyên các cụm "Preserve exactly" nếu bạn muốn bảo toàn chi tiết; chỉ sửa phần thay đổi.</div>`,
            en: `<h3>How it works</h3><p>The app runs the VLM first, then opens an approval dialog with the final prompt and suggested denoise. Edit it, debate again, or draw now.</p><h3>When to use it</h3><p>Important images, long Vietnamese prompts, or when you are unsure the VLM understood. Skip it for quick tests.</p>`,
        },
    },
    result: {
        group: "result",
        title: { vi: "Kết quả và so sánh trước/sau", en: "Results and before/after" },
        summary: { vi: "Dùng nút Trước/Sau để đối chiếu ảnh gốc và kết quả.", en: "Use Before/After to compare the source and the result." },
        body: {
            vi: `<h3>Nó làm gì?</h3><p>Khu kết quả hiện ảnh mới. Nút <em>Trước / Sau</em> đổi bản xem. Ở chế độ theo lượt, các ảnh kết quả nằm thành hàng nhỏ để chọn.</p><h3>Khi nào dùng?</h3><p>So sánh trước khi tải về hoặc trước khi sửa tiếp. Nếu kết quả gần như y nguyên, xem lại denoise, prompt và mask. Nút <strong>Đánh giá ảnh</strong> nhờ VLM so ảnh gốc với kết quả; nút <strong>⚑</strong> gửi báo cáo khi ảnh lỗi.</p>`,
            en: `<h3>What it does</h3><p>Shows the new image. <em>Before / After</em> switches views. In separate-edit mode the results appear as a strip.</p><h3>When to use it</h3><p>Compare before downloading or editing further. If the result barely changed, check denoise, prompt and mask. <strong>Check quality</strong> asks the VLM to compare source and result; <strong>⚑</strong> sends a report when the result is bad.</p>`,
        },
    },
    export: {
        group: "result",
        title: { vi: "Xuất ảnh", en: "Export" },
        summary: { vi: "PNG, JPG hoặc WebP với chất lượng tùy chọn.", en: "PNG, JPG or WebP with adjustable quality." },
        body: {
            vi: `<h3>Chọn định dạng nào?</h3><ul><li><strong>PNG:</strong> không mất dữ liệu, giữ trong suốt; tệp lớn.</li><li><strong>JPG:</strong> nhỏ, phù hợp ảnh chụp; không giữ trong suốt.</li><li><strong>WebP:</strong> nhỏ hơn JPG ở chất lượng tương đương; tốt để gửi qua chat.</li></ul><p>Chất lượng JPG/WebP chỉnh trong Cài đặt → Tạo ảnh. Mặc định 92.</p><div class="info-tip">Ảnh gốc là PNG và bạn muốn giữ nguyên pixel? Chọn PNG để tải trực tiếp, không chuyển mã lại.</div>`,
            en: `<h3>Which format</h3><ul><li><strong>PNG:</strong> lossless, keeps transparency, large files.</li><li><strong>JPG:</strong> small, good for photos, no transparency.</li><li><strong>WebP:</strong> smaller than JPG at similar quality, good for chat.</li></ul><p>Adjust JPG/WebP quality in Settings → Create. Default is 92.</p>`,
        },
    },
    server: {
        group: "result",
        title: { vi: "Trạng thái máy chủ và nút Dừng", en: "Server status and Stop" },
        summary: { vi: "Đèn online/offline, VRAM và ngắt lượt đang chạy.", en: "Online/offline dot, VRAM and interrupt the running job." },
        body: {
            vi: `<h3>Đèn trạng thái</h3><p>Chấm trên thanh tiêu đề cho biết app có gọi được ComfyUI không. Chạm vào để kiểm tra lại. Trong Cài đặt → Dữ liệu có thêm VRAM đang dùng.</p><h3>Nút Dừng</h3><p>Khi một lượt đang chạy, nút <strong>Dừng</strong> hiện cạnh nút chạy. Nó gửi lệnh ngắt tới ComfyUI để giải phóng GPU. Ảnh đang dở sẽ không hoàn tất.</p><h3>Khi nào dùng?</h3><p>Khi nhận ra prompt sai, VLM tranh luận lạc đề, hoặc máy bắt đầu thiếu VRAM. Dừng sớm tốt hơn chờ 15 phút.</p><div class="info-tip">Nếu server offline, kiểm tra app ComfyUI trên laptop còn chạy và cùng mạng Tailscale không.</div>`,
            en: `<h3>Status dot</h3><p>The dot in the header shows whether the app can reach ComfyUI. Tap it to refresh. Settings → Data also shows VRAM in use.</p><h3>Stop</h3><p>While a job runs, <strong>Stop</strong> appears next to Run. It tells ComfyUI to interrupt and free the GPU; the current image will not finish.</p><div class="info-tip">If the server is offline, check that ComfyUI is running on the laptop and both devices are on the same Tailscale network.</div>`,
        },
    },
    remote: {
        group: "result",
        title: { vi: "Truy cập từ xa bằng Tailscale (an toàn)", en: "Remote access with Tailscale (safely)" },
        summary: { vi: "Chỉ dùng Tailscale Serve trong tailnet; không mở cổng, không Funnel.", en: "Use Tailscale Serve inside your tailnet only; no port forwarding, no Funnel." },
        body: {
            vi: `<h3>Vì sao phải cẩn thận?</h3><p>ComfyUI <strong>không có đăng nhập</strong>. Ai mở được giao diện ComfyUI có thể gửi workflow, đọc ảnh trong <code>input/</code>/<code>output/</code>, xem nhật ký và chạy lệnh Python qua custom node. Trên máy cá nhân, điều đó đồng nghĩa với nguy cơ <strong>RCE</strong> (thực thi mã từ xa) nếu bạn cài custom node lạ hoặc để lộ cổng ra Internet.</p><h3>Cách an toàn</h3><ol><li>Cài Tailscale trên PC và điện thoại, đăng nhập <strong>cùng một tài khoản</strong>.</li><li>Chạy <code>tailscale serve --bg --https=443 http://127.0.0.1:8188</code>. Chỉ dùng <strong>Serve</strong>; không dùng <code>--listen 0.0.0.0</code>, không mở cổng router.</li><li>Mở <code>https://&lt;may&gt;.&lt;tailnet&gt;.ts.net/mobile</code> trên điện thoại.</li><li>Xong việc thì tắt: <code>tailscale serve --https=443 off</code>.</li></ol><h3>Quy tắc bắt buộc</h3><ul><li><strong>Không bật Funnel</strong> (<code>tailscale funnel</code>) và không chia sẻ link hoặc tailnet cho thiết bị không tin cậy.</li><li>Dùng <strong>ACL</strong> và phê duyệt thiết bị của Tailscale để chỉ máy của bạn vào được cổng 443; thu hồi thiết bị lạ ngay.</li><li>Không cài custom node không rõ nguồn gốc. Mỗi custom node là code Python chạy trên máy bạn.</li><li>Nếu cần truy cập từ máy không tin cậy, hãy dùng một Windows user/VM riêng, hoặc chỉ chạy khi thật cần.</li><li>Tailscale chỉ mã hóa đường truyền; nó không thay thế xác thực của ComfyUI.</li></ul><div class="info-tip">Kiểm tra định kỳ: <code>tailscale status</code> và <code>tailscale serve status</code>, hoặc chạy <code>Remote-Access-Off.bat</code> khi xong. Thấy thiết bị lạ hoặc proxy còn bật khi không dùng là dấu hiệu cần xử lý ngay.</div>`,
            en: `<h3>Why this matters</h3><p>ComfyUI has <strong>no login</strong>. Anyone who can open its UI can submit workflows, read images in <code>input/</code> and <code>output/</code>, read records and run Python through custom nodes. On a personal PC that means a real <strong>remote-code-execution (RCE)</strong> risk if you install untrusted custom nodes or expose the port to the Internet.</p><h3>The safe setup</h3><ol><li>Install Tailscale on the PC and phone, signed in to the <strong>same account</strong>.</li><li>Run <code>tailscale serve --bg --https=443 http://127.0.0.1:8188</code>. Use <strong>Serve</strong> only; never <code>--listen 0.0.0.0</code> and never forward a router port.</li><li>Open <code>https://&lt;machine&gt;.&lt;tailnet&gt;.ts.net/mobile</code> on the phone.</li><li>When finished, turn it off: <code>tailscale serve --https=443 off</code>.</li></ol><h3>Hard rules</h3><ul><li><strong>Do not enable Funnel</strong> (<code>tailscale funnel</code>) and do not share the link or the tailnet with an untrusted device.</li><li>Use Tailscale <strong>ACLs</strong> and device approval so only your devices can reach port 443; revoke unknown devices immediately.</li><li>Do not install custom nodes from untrusted sources. Every custom node is Python code running on your machine.</li><li>For an untrusted device, use a separate Windows user or VM, or only run the server when needed.</li><li>Tailscale encrypts transport; it does not add authentication to ComfyUI.</li></ul><div class="info-tip">Check <code>tailscale status</code> and <code>tailscale serve status</code> regularly, or run <code>Remote-Access-Off.bat</code> when you finish. An unknown device or a proxy left on when idle is a signal to act.</div>`,
        },
    },
    appbg: {
        group: "app",
        title: { vi: "Hình nền ứng dụng", en: "App background" },
        summary: { vi: "Dùng ảnh hoặc GIF của bạn làm nền, chỉnh mờ, độ phủ và cách khớp.", en: "Use your own image or GIF behind the app, with opacity, blur and fit." },
        body: {
            vi: `<h3>Nó làm gì?</h3><p>Bạn có thể đặt một ảnh hoặc GIF làm nền cho toàn bộ giao diện, kể cả khi mở Cài đặt. Nền chỉ lưu trong trình duyệt này bằng IndexedDB và không gửi lên máy chủ.</p><h3>Cách dùng</h3><ol><li>Mở <strong>Cài đặt → Chung → Hình nền ứng dụng</strong>.</li><li>Chọn ảnh/GIF (tối đa khoảng 12 MB).</li><li>Bật <strong>Hiện hình nền</strong>.</li><li>Chỉnh <strong>Độ mờ</strong>, <strong>Làm mờ</strong> và <strong>Lớp phủ dễ đọc</strong> để chữ vẫn rõ.</li><li>Chọn <strong>Cách khớp</strong> (phủ kín, vừa khung, kéo giãn, lặp lại), <strong>Vị trí</strong>, <strong>Dịch ngang/dọc</strong> và <strong>Phóng to/cắt</strong> để căn đúng vùng ảnh.</li><li>Bật <strong>Cuộn theo trang</strong> nếu muốn nền di chuyển cùng nội dung.</li><li>Bấm <strong>Đặt lại điều chỉnh</strong> để trả các thông số về mặc định mà vẫn giữ tệp.</li></ol><h3>Mẹo</h3><ul><li>Ảnh tối, ít chi tiết giúp giao diện dễ đọc hơn.</li><li>GIF lớn làm pin tụt nhanh trên điện thoại; dùng GIF nhỏ hoặc ảnh tĩnh.</li><li>Nền chỉ là trang trí; nó không ảnh hưởng ảnh bạn đang chỉnh sửa.</li></ul><div class="info-tip">Bấm <strong>Xóa nền</strong> để xóa hẳn tệp khỏi trình duyệt; tắt công tắc chỉ ẩn tạm thời.</div>`,
            en: `<h3>What it does</h3><p>Set an image or GIF behind the whole interface, including the Settings dialog. The file stays in this browser in IndexedDB and is never uploaded to the server.</p><h3>How to use it</h3><ol><li>Open <strong>Settings → General → App background</strong>.</li><li>Choose an image or GIF (about 12 MB max).</li><li>Turn on <strong>Show app background</strong>.</li><li>Adjust <strong>Opacity</strong>, <strong>Blur</strong> and the <strong>Readability overlay</strong> so text stays legible.</li><li>Pick <strong>Fit</strong> (cover, contain, stretch, tile), <strong>Position</strong>, <strong>Horizontal/Vertical offset</strong> and <strong>Zoom / crop</strong> to frame the part you want.</li><li>Turn on <strong>Scroll with the page</strong> if the image should move with the content.</li><li>Use <strong>Reset adjustments</strong> to return every value to the default while keeping the file.</li></ol><h3>Tips</h3><ul><li>Dark, low-detail images keep the UI readable.</li><li>Large GIFs drain phone batteries; use a small GIF or a still image.</li><li>The background is decoration only and never changes the image you are editing.</li></ul><div class="info-tip"><strong>Remove background</strong> deletes the file from the browser; the switch only hides it temporarily.</div>`,
        },
    },
    album: {
        group: "edit",
        title: { vi: "Album Engine", en: "Album Engine" },
        summary: { vi: "Tuần tự hoặc cửa sổ Album (Cuốn chiếu / Từng đợt) cho nhiều ảnh trong một tab.", en: "Classic or an Album window (Sliding / Wave) for many images in one tab." },
        body: {
            vi: `<h3>Ba chế độ</h3><ul><li><strong>Tuần tự (Classic)</strong>: tải và chạy từng ảnh một (cửa sổ = 1). Ổn định nhất cho máy yếu.</li><li><strong>Cuốn chiếu (Sliding)</strong>: giữ đầy <em>N</em> slot; ảnh vừa xong thì nạp ảnh kế tiếp ngay để chạy nhanh nhất.</li><li><strong>Từng đợt (Wave)</strong>: chạy sạch cả đợt <em>N</em> ảnh rồi mới sang đợt sau (để kiểm tra/tải từng đợt và giảm tải bộ nhớ).</li></ul><p><strong>Cuốn chiếu và Từng đợt chỉ áp dụng khi Cửa sổ &gt; 1.</strong> Cửa sổ chọn 1 / 2 / 4 / 8 / 16; mặc định <strong>2</strong> an toàn cho 6 GB VRAM.</p><h3>Skip và Dừng hẳn</h3><ul><li><strong>Bỏ qua ảnh này</strong>: dừng đúng ảnh đang vẽ rồi nạp ảnh kế tiếp.</li><li><strong>DỪNG TẤT CẢ</strong>: chạm hai lần liên tiếp; dọn queue, ngắt GPU, đóng VLM và dọn file tạm. Ảnh đã xong vẫn được giữ.</li></ul><div class="info-tip">Mỗi ảnh được tải lên ngay trước lượt của nó (có tự thử lại), nên máy chủ không giữ hàng trăm file tạm. Album ≤ 20 kết quả tự nén ZIP trong trình duyệt.</div>`,
            en: `<h3>Three modes</h3><ul><li><strong>Classic</strong>: upload and run one image at a time (window = 1). The most stable mode for weak machines.</li><li><strong>Sliding</strong>: keep <em>N</em> slots full; when one image finishes the next starts immediately for the fastest run.</li><li><strong>Wave</strong>: run a clean block of <em>N</em> images, then start the next block (to check/download each block and lower memory).</li></ul><p><strong>Sliding and Wave only apply when Window &gt; 1.</strong> Window offers 1 / 2 / 4 / 8 / 16; the default is <strong>2</strong>, safe for 6 GB VRAM.</p><h3>Skip and Hard stop</h3><ul><li><strong>Skip this image</strong>: stop only the image being drawn and start the next.</li><li><strong>HARD STOP</strong>: tap twice within two seconds; it wipes the queue, interrupts the GPU, closes the VLM socket and cleans temp files. Finished images are kept.</li></ul><div class="info-tip">Each image uploads right before its own job (with automatic retry), so the server never holds hundreds of temp files. An album of 20 results or fewer zips in the browser.</div>`,
        },
    },
    library: {
        group: "edit",
        title: { vi: "Kho thư viện Module", en: "Prompt module library" },
        summary: { vi: "Module prompt dựng sẵn, nhóm, và tác vụ Học từ Internet độc lập. Mặc định tắt.", en: "Built-in prompt modules, groups, and a separate opt-in web learner. Off by default." },
        body: {
            vi: `<h3>Kho module</h3><p>Mở <strong>Kho thư viện</strong> ở tiêu đề Yêu cầu. Mỗi module có <em>visual_spec</em>, quy tắc cần/tránh và biến tùy chỉnh; bấm <strong>Dùng</strong> để nhập vào lượt chạy. Bạn có thể tạo, sửa, nhân bản, xóa module và gom thành <strong>nhóm</strong> áp dụng một chạm. <strong>AI tự chọn module</strong> để VLM đọc ảnh + prompt và chọn giúp.</p><h3>Học từ Internet (tùy chọn)</h3><p>Mặc định <strong>TẮT</strong> và tách biệt 100% khỏi luồng chỉnh ảnh. Trong dialog riêng, sau khi bạn cho phép tìm kiếm mạng: tìm 4–12 ảnh mẫu (DuckDuckGo/Wikimedia, đã chặn địa chỉ nội bộ/SSRF), tick ảnh ưng ý hoặc để VLM chọn, rồi <strong>Chưng cất</strong> thành module hoàn chỉnh để lưu. Cần đặt <code>LCIM_WEB_SEARCH=1</code> trên server.</p><div class="info-tip">Module chỉ thêm quy tắc vào prompt; chúng không gửi dữ liệu đi đâu và không đổi ảnh gốc.</div>`,
            en: `<h3>The module library</h3><p>Open <strong>Library</strong> in the Edit request header. Each module has a <em>visual_spec</em>, positive/negative rules and custom variables; tap <strong>Use</strong> to import it into this run. Create, edit, duplicate or delete modules and group them for one-tap application. <strong>AI picks modules</strong> lets the VLM read the image + prompt and choose for you.</p><h3>Learn from the Internet (opt-in)</h3><p>Off by default and 100% separate from the editing flow. In its own dialog, after you allow web search: search 4–12 sample images (DuckDuckGo/Wikimedia, private-network/SSRF blocked), tick the ones you like or let the VLM choose, then <strong>Distill</strong> them into a finished module to save. Requires <code>LCIM_WEB_SEARCH=1</code> on the server.</p><div class="info-tip">Modules only add prompt rules; they send no data anywhere and never change the source image.</div>`,
        },
    },
    theme: {
        group: "app",
        title: { vi: "Theme sáng và tối", en: "Light and dark themes" },
        summary: { vi: "Mỗi theme có hai bảng màu; đổi không ảnh hưởng ảnh đang sửa.", en: "Every theme has both palettes; it never changes your image." },
        body: {
            vi: `<h3>Nó làm gì?</h3><p>Theme đổi màu nền, chữ, viền và màu nhấn của giao diện. Mỗi theme có bản <strong>sáng</strong> và <strong>bản tối</strong>; công tắc Sáng/Tối chọn phiên bản, danh sách chọn bảng màu.</p><h3>Bám sát theme gốc</h3><p>Các bảng màu phổ biến (Catppuccin, Dracula, Nord, Gruvbox, Solarized, Tokyo Night, GitHub, Material, …) dùng đúng bộ màu gốc của chúng. App chỉ ánh xạ vào token của mình, không tự pha màu lung tung.</p><h3>Nhập theme từ GitHub</h3><p>Sao chép JSON từ kho theme, dán vào ô trong <em>Kho theme</em>, bấm Áp dụng. JSON cần <code>light</code> và <code>dark</code>, mỗi bên có <code>bg, surface, text, muted, border, primary</code> dạng mã hex 6 ký tự.</p><div class="info-tip">Theme chỉ đổi giao diện. Màu ảnh do model và prompt quyết định.</div>`,
            en: `<h3>What it does</h3><p>Themes change background, text, border and accent colours. Every theme has a <strong>light</strong> and a <strong>dark</strong> palette; the toggle picks the variant and the list picks the palette.</p><h3>Faithful palettes</h3><p>Popular palettes (Catppuccin, Dracula, Nord, Gruvbox, Solarized, Tokyo Night, GitHub, Material, …) use their original colours. The app only maps them to its own tokens.</p><h3>Import from GitHub</h3><p>Copy JSON from a theme repository, paste it in <em>Themes</em>, and apply. It needs <code>light</code> and <code>dark</code>, each with <code>bg, surface, text, muted, border, primary</code> as 6-digit hex.</p>`,
        },
    },
    tips: {
        group: "app",
        title: { vi: "Tips và kho tips", en: "Tips and the tips library" },
        summary: { vi: "Mẹo ngắn tự đổi mỗi 30 giây ở cuối màn hình.", en: "A short tip rotates every 30 seconds at the bottom." },
        body: {
            vi: `<h3>Nó hoạt động ra sao?</h3><p>Một dải mỏng ở cuối màn hình hiện mẹo đang dùng, tự đổi sau 30 giây. Nút <strong>↻</strong> đổi ngay; <strong>×</strong> ẩn dải. Mở <em>Kho tips</em> để đọc toàn bộ, hoặc bật/tắt trong Cài đặt → Chung.</p><h3>Vì sao có?</h3><p>Giữ màn hình gọn nhưng vẫn nhắc những thói quen tốt: mask nhỏ, denoise vừa, zoom trước khi tô, kiểm tra trước/sau.</p><div class="info-tip">Đọc một tip mỗi lần mở app; sau vài ngày bạn sẽ nhớ hết mà không cần mở hướng dẫn.</div>`,
            en: `<h3>How it works</h3><p>A thin strip at the bottom shows a tip and changes it every 30 seconds. <strong>↻</strong> advances, <strong>×</strong> hides it. Open the <em>Tips library</em>, or turn it on/off in Settings → General.</p>`,
        },
    },
};
const INFO_ORDER = ["editmode", "source", "prompt", "resolution", "speed", "mask", "sam", "brush", "offset", "denoise", "locks", "outpaint", "background", "album", "library", "vlm", "forecast", "approval", "result", "export", "server", "remote", "theme", "appbg", "tips"];
const INFO_GROUPS = {
    start: { vi: "Bắt đầu", en: "Getting started" },
    region: { vi: "Vùng chọn và khung", en: "Region and framing" },
    edit: { vi: "Album và lô ảnh", en: "Album and batch" },
    ai: { vi: "VLM và duyệt", en: "VLM and approval" },
    result: { vi: "Kết quả và máy chủ", en: "Results and server" },
    app: { vi: "Giao diện và gợi ý", en: "Appearance and tips" },
};

function infoValue(value) {
    return typeof value === "string" ? value : (value?.[language] || value?.vi || "");
}
function openInfo(id) {
    const item = FEATURE_INFO[id];
    if (!item) return;
    $("#info-kicker").textContent = infoValue(INFO_GROUPS[item.group]) || "";
    $("#info-title").textContent = infoValue(item.title);
    $("#info-body").innerHTML = infoValue(item.body);
    $("#info-body").scrollTop = 0;
    const dialog = $("#info-dialog");
    if (!dialog.open) dialog.showModal();
}
function closeInfo() {
    const dialog = $("#info-dialog");
    if (dialog.open) dialog.close();
}
function renderGuide(query = $("#guide-search")?.value || "") {
    const container = $("#guide-list");
    if (!container) return;
    const needle = query.trim().toLowerCase();
    container.replaceChildren();
    for (const group of Object.keys(INFO_GROUPS)) {
        const ids = INFO_ORDER.filter(id => FEATURE_INFO[id]?.group === group &&
            (!needle || `${infoValue(FEATURE_INFO[id].title)} ${infoValue(FEATURE_INFO[id].summary)}`.toLowerCase().includes(needle)));
        if (!ids.length) continue;
        const section = document.createElement("section");
        section.className = "guide-section";
        const heading = document.createElement("h4");
        heading.textContent = infoValue(INFO_GROUPS[group]);
        section.append(heading);
        for (const id of ids) {
            const item = FEATURE_INFO[id];
            const button = document.createElement("button");
            button.type = "button";
            button.className = "guide-card";
            const title = document.createElement("strong");
            title.textContent = infoValue(item.title);
            const summary = document.createElement("span");
            summary.textContent = infoValue(item.summary);
            const arrow = document.createElement("span");
            arrow.className = "guide-arrow";
            arrow.textContent = "›";
            button.append(title, summary, arrow);
            button.addEventListener("click", () => openInfo(id));
            section.append(button);
        }
        container.append(section);
    }
    if (!container.childElementCount) {
        const empty = document.createElement("p");
        empty.className = "settings-hint";
        empty.textContent = text("Không có tính năng khớp.", "No feature matches.");
        container.append(empty);
    }
}

/* ---------- Tips ---------- */
const TIPS = [
    { vi: "Tô mask nhỏ hơn vùng hư một chút; chừa viền vài pixel để model hòa màu.", en: "Paint slightly inside the broken area; leave a few pixels of border so the model can blend." },
    { vi: "Ảnh phẳng/anime: chạm vùng rồi chỉnh độ nhạy để chọn đúng mảng màu.", en: "Flat or anime art: tap a region and tune the tolerance to catch the right colour patch." },
    { vi: "Phóng to 200–300% trước khi tô mắt, tóc, chữ hoặc logo.", en: "Zoom to 200–300% before painting eyes, hair, text or logos." },
    { vi: "Đổi màu hoặc chất liệu: thử denoise 50–65% trước.", en: "For colour or material changes, try denoise 50–65% first." },
    { vi: "Thay hẳn vật thể hoặc bố cục: dùng 75–100%.", en: "For a new object or composition, use 75–100%." },
    { vi: "Không mask mà denoise dưới 35% gần như chỉ làm sạch ảnh.", en: "Without a mask, denoise below 35% mostly cleans the image instead of changing it." },
    { vi: "Prompt 3 phần: đối tượng + thay đổi + điều cần giữ.", en: "Prompt in three parts: target + change + what to keep." },
    { vi: "Nêu vị trí cụ thể: 'áo khoác xám của nhân vật', không chỉ 'cái áo'.", en: "Name the location: 'the character's grey jacket', not just 'the jacket'." },
    { vi: "Đừng bật cả Khóa cấu trúc và Giữ chủ thể khi cần thay đổi lớn.", en: "Do not combine Structure lock and Keep identity when you need a big change." },
    { vi: "Bật Duyệt khi dùng VLM để xem và sửa prompt cuối trước khi vẽ.", en: "Turn on Approval when using the VLM so you can check the final prompt." },
    { vi: "Thẻ Dự đoán cập nhật sau khi bạn ngừng sửa 1,6 giây; đọc rủi ro trước khi chạy.", en: "The forecast card updates 1.6 seconds after you stop editing; read the risks before running." },
    { vi: "768 là mức cân bằng cho 6 GB VRAM; 1024+ dễ thiếu bộ nhớ.", en: "768 is the balanced point for 6 GB VRAM; 1024+ easily runs out of memory." },
    { vi: "Dùng Nhanh để thử bố cục, Cân bằng để chốt ảnh.", en: "Use Fast for layout tests and Balanced for the final image." },
    { vi: "Tối đa (base 25 bước) có thể mất 15 phút; chỉ dùng cho bản cuối.", en: "Maximum (base 25 steps) can take 15 minutes; use it only for the final image." },
    { vi: "So sánh bằng nút Trước/Sau; ảnh gốc luôn được giữ nguyên để đối chiếu.", en: "Compare with the Before/After buttons; the source is always kept for reference." },
    { vi: "Ảnh người: chỉ tô mask lên quần áo, giữ da, tay và mặt ngoài vùng tô.", en: "Human photos: paint the mask only on the clothing, keep skin, hands and face outside it." },
    { vi: "Đổi màu hoặc chất liệu quần áo: thử denoise 55–75% trước khi dùng 100%.", en: "For clothing colour or material, try denoise 55–75% before using 100%." },
    { vi: "Chừa 5–10% viền quanh vùng tô để model hòa màu, tránh đường ghép cứng.", en: "Leave a 5–10% margin around the painted area so the model can blend the seam." },
    { vi: "Khi đổi quần áo cho người thật, bật Giữ chủ thể để mặt không bị đổi.", en: "When changing clothes on a real person, enable Keep subject so the face stays." },
    { vi: "Đừng bật Khóa cấu trúc khi bạn cần đổi dáng hoặc tư thế; hai yêu cầu sẽ đánh nhau.", en: "Do not enable Structure lock when you need a new pose; the two requests fight each other." },
    { vi: "Một prompt nên có một thay đổi chính; nhiều thay đổi cùng lúc dễ sinh lỗi.", en: "One prompt should carry one main change; many changes at once invite defects." },
    { vi: "Kết quả gần như y nguyên: tăng denoise hoặc thu nhỏ mask, đừng chỉ sửa prompt.", en: "If the result barely changes, raise denoise or shrink the mask instead of only editing the prompt." },
    { vi: "Kết quả méo hoặc thừa chi: giảm denoise, mô tả rõ vị trí và thu mask lại.", en: "If the result is deformed or has extra limbs, lower denoise, name the location and tighten the mask." },
    { vi: "Bật Đánh giá ảnh sau khi vẽ để VLM so ảnh gốc với kết quả và chỉ ra lỗi.", en: "Use Check quality after a run so the VLM compares the source with the result and names defects." },
    { vi: "Nút ⚑ báo ảnh lỗi; các lỗi lặp lại sẽ thành gợi ý mục báo cáo cho lần sau.", en: "The ⚑ button reports a bad result; repeated issues become suggested report categories." },
    { vi: "Chế độ Tự động để VLM chọn denoise, độ phân giải và khóa; Trực tiếp để chạy tối giản.", en: "Automatic lets the VLM pick denoise, resolution and locks; Direct runs with almost no setup." },
    { vi: "Ảnh 2D/anime: giữ mô tả phong cách, tránh các từ kéo về ảnh thật như 'realistic'.", en: "2D/anime art: keep the style wording and avoid photo words such as 'realistic'." },
    { vi: "Negative ngắn cho ảnh người: 'extra fingers, extra limbs, clothing clipping'.", en: "A short negative for people: 'extra fingers, extra limbs, clothing clipping'." },
    { vi: "Trước khi tải, kiểm tra tay, cổ tay và đường viền quần áo ở chế độ xem Sau.", en: "Before downloading, check hands, wrists and clothing edges in the After view." },
    { vi: "Ẩn thanh tiến độ khi muốn gọn; nút Tiến độ vẫn mở lại được bất cứ lúc nào.", en: "Hide the progress strip to save space; the Progress button always brings it back." },
    { vi: "Thu gọn mục công cụ nếu bạn chỉ dùng prompt; mở lại khi cần tô mask.", en: "Collapse the tools area if you only use a prompt; reopen it when you need a mask." },
    { vi: "Bật Nhớ lựa chọn thường dùng để tab mới giữ chế độ, tốc độ và cách bố trí bạn hay dùng.", en: "Enable Remember repeated choices so new tabs keep your usual mode, speed and layout." },
    { vi: "Ảnh có logo hoặc chữ: tô mask nhỏ đúng chữ và bật Giữ chủ thể.", en: "Images with logos or text: paint a tight mask over the text and enable Keep subject." },
    { vi: "Trước khi thay nền, mô tả hướng sáng và bóng đổ để chủ thể không bị 'dán'.", en: "Before replacing a background, describe the light direction and shadows so the subject is not pasted on." },
    { vi: "Server đang bận GPU thì dự đoán và đánh giá sẽ chậm; đợi lượt vẽ xong rồi chạy.", en: "When the GPU is busy, forecasts and reviews are slow; wait for the run to finish first." },
    { vi: "Vật thể (SAM): chạm một điểm lên vật thể, chờ mask hiện rồi mới chạm thêm.", en: "Object (SAM): tap one point on the object, wait for the mask, then add more taps." },
    { vi: "SAM chọn dư tóc hoặc nền? Dùng Tẩy hoặc Co vùng tô thay vì chạy lại SAM.", en: "SAM picked up hair or background? Erase or Shrink the mask instead of running SAM again." },
    { vi: "Tách nền AI (BiRefNet) tô vùng nền để thay thế; kiểm tra viền tóc trước khi chạy.", en: "AI cutout (BiRefNet) paints the background for replacement; check hair edges before running." },
    { vi: "Tạo ảnh từ văn bản nằm trong Chế độ chỉnh sửa (nút M/D/A/T), không phải nút riêng.", en: "Text-to-Image lives in Editing mode (the M/D/A/T badge), not as a separate button." },
    { vi: "Sau khi tạo ảnh nháp, app chuyển sang Thủ công để bạn tô mask hoặc mở rộng khung.", en: "After a text draft is created the app switches to Manual so you can mask or outpaint it." },
    { vi: "Nút Chia đôi kéo thanh trượt để so sánh đúng một vùng giữa ảnh gốc và kết quả.", en: "Split drags a slider so you can compare one region of the source and result." },
    { vi: "Kho công thức lấy các lượt chạy điểm cao trong nhật ký; bật ghi prompt để có dữ liệu.", en: "Prompt recipes come from high-scoring journal runs; keep prompt logging on to build them." },
    { vi: "Hình nền app: dùng ảnh tối, giảm độ mờ và tăng lớp phủ để chữ luôn rõ.", en: "App background: use a dark image, lower opacity and raise the overlay so text stays readable." },
    { vi: "Tailscale: chỉ dùng Serve, không Funnel, không mở cổng; ComfyUI không có mật khẩu.", en: "Tailscale: Serve only, never Funnel, never open a port; ComfyUI has no password." },
    { vi: "Ai vào được ComfyUI có thể chạy custom node Python trên máy bạn; chỉ chia sẻ trong tailnet tin cậy.", en: "Anyone who reaches ComfyUI can run Python custom nodes on your PC; share only inside a trusted tailnet." },
    { vi: "Bật Không ghi prompt và Tự xóa ảnh đầu vào khi chỉnh ảnh riêng tư.", en: "Turn on Do not log prompts and Delete uploaded inputs for private images." },
    { vi: "Khóa cấu trúc bằng ControlNet Canny đang tắt do lỗi ComfyUI 0.45.0; app tự dùng VAEEncode + prompt.", en: "ControlNet Canny structure lock is off due to a ComfyUI 0.45.0 bug; the app falls back to VAEEncode + prompt." },
];
let tipIndex = Number(localStorage.getItem("qwen-editor-tip-index") || 0);
function renderTips() {
    const bar = $("#tips-bar");
    if (!bar) return;
    bar.hidden = !settings.tips;
    document.body.classList.toggle("tips-on", Boolean(settings.tips));
    $("#tips-text").textContent = text(TIPS[tipIndex % TIPS.length].vi, TIPS[tipIndex % TIPS.length].en);
    const list = $("#tips-list");
    if (list) {
        list.replaceChildren();
        TIPS.forEach((tip, index) => {
            const item = document.createElement("button");
            item.type = "button";
            item.className = "tip-item" + (index === tipIndex % TIPS.length ? " current" : "");
            item.textContent = text(tip.vi, tip.en);
            item.addEventListener("click", () => {
                tipIndex = index;
                localStorage.setItem("qwen-editor-tip-index", String(tipIndex));
                renderTips();
                closeTips();
            });
            list.append(item);
        });
    }
}
function nextTip() {
    tipIndex = (tipIndex + 1) % TIPS.length;
    localStorage.setItem("qwen-editor-tip-index", String(tipIndex));
    renderTips();
}
function openTips() {
    renderTips();
    const dialog = $("#tips-dialog");
    if (!dialog.open) dialog.showModal();
}
function closeTips() {
    const dialog = $("#tips-dialog");
    if (dialog.open) dialog.close();
}

function applyPreferences() {
    language = settings.language;
    theme = settings.theme;
    if (!settings.forecast) cancelForecast();
    document.documentElement.lang = language;
    document.documentElement.dataset.theme = theme;
    document.title = text("Yuuri-EDA · Studio ảnh AI", "Yuuri-EDA · AI Image Studio");
    document.querySelectorAll("[data-en]").forEach(element => {
        const node = [...element.childNodes].find(child => child.nodeType === Node.TEXT_NODE);
        if (!node) return;
        if (!element.dataset.vi) element.dataset.vi = node.textContent;
        node.textContent = language === "zh"
            ? zhText(element.dataset.en)
            : language === "en" ? element.dataset.en : element.dataset.vi;
    });
    document.querySelectorAll("[data-label-en]").forEach(element => {
        element.dataset.labelVi ||= element.getAttribute("aria-label");
        element.title = text(element.dataset.labelVi, element.dataset.labelEn);
        element.setAttribute("aria-label", element.title);
    });
    document.querySelectorAll("[data-placeholder-en]").forEach(element => {
        if (!element.dataset.placeholderVi) element.dataset.placeholderVi = element.placeholder;
        element.placeholder = language === "zh" ? zhText(element.dataset.placeholderEn)
            : language === "en" ? element.dataset.placeholderEn : element.dataset.placeholderVi;
    });
    document.querySelectorAll("[data-alt-en]").forEach(element => {
        if (!element.dataset.altVi) element.dataset.altVi = element.alt;
        element.alt = language === "zh" ? zhText(element.dataset.altEn)
            : language === "en" ? element.dataset.altEn : element.dataset.altVi;
    });
    document.querySelectorAll("button[data-language]").forEach(button =>
        button.setAttribute("aria-pressed", String(button.dataset.language === language)));
    document.querySelectorAll("button[data-theme]").forEach(button =>
        button.setAttribute("aria-pressed", String(button.dataset.theme === theme)));
    document.querySelectorAll("button[data-preset]").forEach(button =>
        button.setAttribute("aria-pressed", String(button.dataset.preset === settings.preset)));
    applyTheme();
    applyAppBackground();
    renderAllThemeLists();
    renderGuide();
    $("#settings-open").title = text("Cài đặt", "Settings");
    $("#settings-open").setAttribute("aria-label", $("#settings-open").title);
    $("#resolution-toggle").title = $("#resolution-settings").hidden
        ? text("Mở điều chỉnh độ phân giải", "Show resolution controls")
        : text("Ẩn điều chỉnh độ phân giải", "Hide resolution controls");
    $("#resolution-toggle").setAttribute("aria-label", $("#resolution-toggle").title);
    $("#add-tab").title = text("Tạo lượt mới", "New tab");
    $("#add-tab").setAttribute("aria-label", $("#add-tab").title);
    $("#vlm-close").title = text("Đóng", "Close");
    $("#vlm-close").setAttribute("aria-label", $("#vlm-close").title);
    $("#vlm-open").title = text("Xem quá trình analyst → planner → critic", "View the analyst → planner → critic reasoning");
    $("#vlm-open").setAttribute("aria-label", $("#vlm-open").title);
    $("#source-empty").setAttribute("aria-label", text("Thêm ảnh", "Add images"));
    $(".advanced").title = text("Mở giao diện ComfyUI đầy đủ", "Open full ComfyUI interface");
    $(".advanced").setAttribute("aria-label", $(".advanced").title);
    applyAvatar();
    renderSettings();
    renderPasteLabels();
    renderTips();
    render();
}

function renderSettings() {
    if (!$("#set-resolution")) return;
    $("#set-resolution").value = settings.resolution;
    $("#set-resolution-number").value = settings.resolution;
    $("#set-speed").value = settings.speed;
    $("#set-export").value = settings.exportFormat;
    $("#set-export-quality").value = settings.exportQuality;
    $("#set-export-quality-number").value = settings.exportQuality;
    $("#set-cost").checked = settings.showCost;
    $("#set-vlm").checked = settings.vlm;
    $("#set-vlm-roles").checked = settings.vlmRoles !== false;
    $("#set-thinking").checked = settings.thinking;
    $("#set-translate").checked = settings.translate;
    $("#set-forecast").checked = settings.forecast;
    $("#set-approve").checked = settings.approve;
    $("#set-vibrate").checked = settings.vibrate;
    $("#set-compact").checked = settings.compact;
    $("#set-feature-mask").checked = settings.featureMask;
    $("#set-feature-outpaint").checked = settings.featureOutpaint;
    $("#set-brush").value = settings.brush;
    $("#set-brush-number").value = settings.brush;
    $("#set-offset").checked = settings.offset;
    $("#set-mask-snap").checked = settings.maskSnap !== false;
    $("#set-tolerance").value = settings.tolerance;
    $("#set-tolerance-number").value = settings.tolerance;
    $("#set-outpaint").value = settings.outpaint;
    $("#set-denoise").value = settings.denoise;
    $("#set-denoise-number").value = settings.denoise;
    $("#set-background").checked = settings.background;
    $("#set-notify").checked = settings.notify;
    $("#set-tips").checked = settings.tips;
    $("#set-learn").checked = settings.learn;
    const multiPasteOn = settings.multiPaste !== false;
    const multiPasteSetting = $("#set-multi-paste");
    if (multiPasteSetting) multiPasteSetting.checked = multiPasteOn;
    const multiPasteDialogToggle = $("#multi-paste-enabled");
    if (multiPasteDialogToggle) multiPasteDialogToggle.checked = multiPasteOn;
    const batchStrategy = $("#set-batch-strategy");
    if (batchStrategy) batchStrategy.value = settings.batchStrategy || "sliding";
    const batchModeSetting = $("#set-batch-mode");
    if (batchModeSetting) batchModeSetting.value = settings.batchMode || "album";
    const batchWindow = $("#set-batch-window");
    if (batchWindow) batchWindow.value = String(settings.batchWindow || 2);
    const feather = $("#set-feather");
    if (feather) feather.value = settings.feather ?? 16;
    const featherNumber = $("#set-feather-number");
    if (featherNumber && document.activeElement !== featherNumber) featherNumber.value = settings.feather ?? 16;
    const batchPace = $("#set-batch-pace");
    if (batchPace) batchPace.value = settings.batchPace || "auto";
    $("#set-auto-review").checked = settings.autoReview;
    const bgOn = $("#set-app-bg");
    if (bgOn) bgOn.checked = Boolean(settings.appBg);
    const bgRange = (id, key) => {
        const range = $(id);
        if (range) range.value = settings[key];
        const number = $(`${id}-number`);
        if (number && document.activeElement !== number) number.value = settings[key];
    };
    bgRange("#set-bg-opacity", "bgOpacity");
    bgRange("#set-bg-blur", "bgBlur");
    bgRange("#set-bg-dim", "bgDim");
    bgRange("#set-bg-x", "bgX");
    bgRange("#set-bg-y", "bgY");
    bgRange("#set-bg-zoom", "bgZoom");
    const bgFit = $("#set-bg-fit");
    if (bgFit) bgFit.value = settings.bgFit || "cover";
    const bgPosition = $("#set-bg-position");
    if (bgPosition) bgPosition.value = settings.bgPosition || "center";
    const bgScroll = $("#set-bg-scroll");
    if (bgScroll) bgScroll.checked = Boolean(settings.bgScroll);
    const tier = $("#set-tier");
    if (tier) tier.value = settings.hardwareTier || "auto";
    const privacyToggle = (id, value) => { const node = $(id); if (node) node.checked = Boolean(value); };
    privacyToggle("#set-no-prompt-log", settings.noPromptLog);
    privacyToggle("#set-auto-delete", settings.autoDeleteInputs);
    privacyToggle("#set-mask-draft", settings.maskDraft !== false);
    privacyToggle("#set-offline", settings.offlineMode);
    const colorLock = $("#color-lock");
    if (colorLock) colorLock.checked = settings.colorLock !== false;
    const chroma = $("#chroma-blend");
    if (chroma) chroma.value = settings.chromaBlend || "off";
    const control = $("#control-strength");
    if (control) control.value = Math.round((settings.controlStrength || 0.55) * 100);
    const controlNumber = $("#control-strength-number");
    if (controlNumber && document.activeElement !== controlNumber) controlNumber.value = Math.round((settings.controlStrength || 0.55) * 100);
    const snapQuick = $("#mask-snap-quick");
    if (snapQuick) snapQuick.setAttribute("aria-pressed", String(settings.maskSnap !== false));
    const privacyState = $("#privacy-state");
    if (privacyState) privacyState.textContent = settings.noPromptLog
        ? text("Prompt không được ghi vào nhật ký; kho công thức sẽ trống.", "Prompts are not written to the journal; recipes stay empty.")
        : text("Nhật ký lưu prompt cục bộ để tạo kho công thức.", "The journal stores prompts locally to build recipes.");
    $("#export-format").value = settings.exportFormat;
    $("#theme-current").textContent = `${themeName()} · ${settings.theme === "dark" ? text("bản tối", "dark") : text("bản sáng", "light")}`;
    updateNotifyState();
    $("#server-state").textContent = serverConfig.vlm_enabled === false
        ? text("VLM đang tắt trên server (LCIM_VLM_ENABLED=0).", "VLM is disabled on the server (LCIM_VLM_ENABLED=0).")
        : text(`VLM sẵn sàng · ${serverConfig.controlnet?.length ? serverConfig.controlnet.length + " ControlNet" : "chưa có model ControlNet, dùng khóa cấu trúc bằng latent"}`,
            `VLM ready · ${serverConfig.controlnet?.length ? serverConfig.controlnet.length + " ControlNet" : "no ControlNet model, structure lock uses the latent"}`);
    const pending = readPending();
    $("#pending-state").textContent = pending.length
        ? text(`${pending.length} lượt đang chạy được nhớ cho lần mở sau.`, `${pending.length} running jobs are remembered for the next launch.`)
        : text("Không có lượt chạy nào đang chờ.", "No running jobs are waiting.");
    const vram = $("#vram-state");
    if (vram) vram.textContent = serverVram.used != null
        ? text(`VRAM: ${serverVram.used} / ${serverVram.total} GB đang dùng.`, `VRAM: ${serverVram.used} / ${serverVram.total} GB in use.`)
        : "";
}

function updateNotifyState() {
    const state = $("#notify-state");
    if (!state) return;
    const value = typeof Notification === "undefined" ? "unsupported" : Notification.permission;
    state.textContent = {
        granted: text("Đã cho phép thông báo.", "Notifications are allowed."),
        denied: text("Trình duyệt đã chặn thông báo; mở cài đặt trang để bật lại.", "Notifications are blocked in the browser; enable them in site settings."),
        default: text("Chưa yêu cầu quyền thông báo.", "Notification permission is not requested yet."),
        unsupported: text("Trình duyệt này không hỗ trợ thông báo.", "This browser does not support notifications."),
    }[value] || "";
    $("#notify-permission").hidden = value === "granted" || value === "unsupported";
}

function bindSheet(dialogSelector, openSelector, closeSelectors = []) {
    const dialog = $(dialogSelector);
    if (!dialog) return;
    const open = () => {
        if (!dialog.open) dialog.showModal();
        $(openSelector)?.setAttribute("aria-expanded", "true");
    };
    $(openSelector)?.addEventListener("click", open);
    for (const selector of closeSelectors) $(selector)?.addEventListener("click", () => { if (dialog.open) dialog.close(); });
    dialog.addEventListener("click", event => { if (event.target === dialog) dialog.close(); });
    dialog.addEventListener("close", () => $(openSelector)?.setAttribute("aria-expanded", "false"));
}

function bindSettings() {
    $("#settings-open").addEventListener("click", openSettings);
    $("#settings-close").addEventListener("click", closeSettings);
    $("#settings-done").addEventListener("click", closeSettings);
    $("#settings-dialog").addEventListener("click", event => {
        if (event.target === $("#settings-dialog")) closeSettings();
    });
    document.querySelectorAll(".settings-nav button").forEach(button => button.addEventListener("click", () => {
        document.querySelectorAll(".settings-nav button").forEach(item =>
            item.classList.toggle("selected", item === button));
        document.querySelectorAll(".settings-panel").forEach(panel =>
            panel.hidden = panel.dataset.panel !== button.dataset.panel);
        if (button.dataset.panel === "guide") renderGuide();
    }));
    document.querySelectorAll("button[data-language]").forEach(button => button.addEventListener("click", () => {
        settings.language = button.dataset.language;
        saveSettings();
        applyPreferences();
    }));
    document.querySelectorAll("button[data-theme]").forEach(button => button.addEventListener("click", () => {
        settings.theme = button.dataset.theme;
        saveSettings();
        applyPreferences();
    }));
    document.querySelectorAll("button[data-preset]").forEach(button => button.addEventListener("click", () => {
        settings.preset = button.dataset.preset;
        saveSettings();
        applyPreferences();
        toast(text(`Tính cách phản biện: ${button.textContent}`, `Critic preset: ${button.textContent}`));
    }));
    const set = (id, key, type = "checkbox", transform = value => value) =>
        $(id).addEventListener("change", async event => {
            const next = type === "checkbox" ? event.target.checked : transform(event.target.value);
            const confirm = CONFIRM_SETTINGS[key];
            if (confirm && settings.confirmChanges !== false && !E2E) {
                const base = language === "vi" ? confirm : (CONFIRM_SETTINGS_EN[key] || confirm);
                const pack = language === "zh"
                    ? { title: zhText(base.title), body: zhText(base.body), detail: zhText(base.detail) }
                    : base;
                const ok = await confirmAction({ title: pack.title, body: pack.body, detail: pack.detail,
                    label: text("Xác nhận", "Confirm") });
                if (!ok) { event.target.checked = !next; return; }
            }
            settings[key] = next;
            saveSettings();
            applyPreferences();
        });
    $("#set-resolution").addEventListener("input", event => {
        settings.resolution = Number(event.target.value);
        $("#set-resolution-number").value = settings.resolution;
        saveSettings();
    });
    $("#set-resolution-number").addEventListener("change", event => {
        const value = Math.max(256, Math.min(1536, Math.round(Number(event.target.value) || 768)));
        settings.resolution = value;
        event.target.value = value;
        $("#set-resolution").value = value;
        saveSettings();
    });
    $("#set-speed").addEventListener("change", event => {
        settings.speed = event.target.value;
        recordHabit("speed", settings.speed);
        saveSettings();
        renderSettings();
        save();
        render();
    });
    $("#set-export").addEventListener("change", event => { settings.exportFormat = event.target.value; saveSettings(); applyPreferences(); });
    $("#set-export-quality").addEventListener("input", event => {
        settings.exportQuality = Number(event.target.value);
        $("#set-export-quality-number").value = settings.exportQuality;
        saveSettings();
    });
    $("#set-export-quality-number").addEventListener("change", event => {
        const value = Math.max(60, Math.min(100, Math.round(Number(event.target.value) || 92)));
        settings.exportQuality = value;
        event.target.value = value;
        $("#set-export-quality").value = value;
        saveSettings();
    });
    $("#set-cost").addEventListener("change", event => { settings.showCost = event.target.checked; saveSettings(); applyPreferences(); });
    set("#set-vlm", "vlm");
    $("#set-vlm-roles").addEventListener("change", event => {
        settings.vlmRoles = event.target.checked;
        for (const tab of tabs) if (!tab.busy) tab.vlmRoles = settings.vlmRoles;
        saveSettings();
        save();
        render();
        renderCost();
    });
    set("#set-thinking", "thinking");
    set("#set-translate", "translate");
    set("#set-forecast", "forecast");
    set("#set-approve", "approve");
    set("#set-vibrate", "vibrate");
    set("#set-compact", "compact");
    set("#set-feature-mask", "featureMask");
    set("#set-feature-outpaint", "featureOutpaint");
    set("#set-tips", "tips");
    set("#set-learn", "learn");
    set("#set-auto-review", "autoReview");
    $("#set-brush").addEventListener("input", event => {
        settings.brush = Number(event.target.value);
        $("#set-brush-number").value = settings.brush;
        saveSettings();
        const size = $("#mask-size");
        const number = $("#mask-size-number");
        if (size) size.value = settings.brush;
        if (number) number.value = settings.brush;
        renderMaskSummary();
    });
    $("#set-brush-number").addEventListener("change", event => {
        const value = Math.max(6, Math.min(160, Math.round(Number(event.target.value) || 40)));
        settings.brush = value;
        event.target.value = value;
        $("#set-brush").value = value;
        $("#mask-size").value = value;
        $("#mask-size-number").value = value;
        saveSettings();
        renderMaskSummary();
    });
    set("#set-offset", "offset");
    set("#set-mask-snap", "maskSnap");
    $("#set-tolerance").addEventListener("input", event => {
        settings.tolerance = Number(event.target.value);
        $("#set-tolerance-number").value = settings.tolerance;
        saveSettings();
    });
    $("#set-tolerance-number").addEventListener("change", event => {
        const value = Math.max(8, Math.min(80, Math.round(Number(event.target.value) || 28)));
        settings.tolerance = value;
        event.target.value = value;
        $("#set-tolerance").value = value;
        saveSettings();
    });
    $("#set-outpaint").addEventListener("change", event => { settings.outpaint = event.target.value; saveSettings(); });
    const batchSelect = (id, key, transform = value => value) =>
        $(id)?.addEventListener("change", event => {
            settings[key] = transform(event.target.value);
            saveSettings();
            for (const tab of tabs) {
                if (tab.busy) continue;
                if (key === "batchStrategy") tab.batchStrategy = settings.batchStrategy;
                if (key === "batchWindow") tab.batchWindow = settings.batchWindow;
                if (key === "batchMode") {
                    tab.batchMode = settings.batchMode;
                    tab.batchWindow = settings.batchMode === "classic" ? 1 : settings.batchWindow;
                }
            }
            save();
            renderAlbum();
            syncBatchModeButtons();
        });
    batchSelect("#set-batch-strategy", "batchStrategy");
    batchSelect("#set-batch-window", "batchWindow", value => Number(value) || 2);
    batchSelect("#set-batch-pace", "batchPace");
    batchSelect("#set-batch-mode", "batchMode");
    const featherBind = (id, numberId) => {
        const range = $(id);
        const number = $(numberId);
        const apply = value => {
            const next = Math.max(0, Math.min(40, Math.round(Number(value) || 0)));
            settings.feather = next;
            if (range) range.value = next;
            if (number && document.activeElement !== number) number.value = next;
            saveSettings();
        };
        range?.addEventListener("input", event => { settings.feather = Number(event.target.value) || 0; if (number) number.value = settings.feather; saveSettings(); });
        range?.addEventListener("change", event => apply(event.target.value));
        number?.addEventListener("change", event => apply(event.target.value));
    };
    featherBind("#set-feather", "#set-feather-number");
    $("#set-denoise").addEventListener("input", event => {
        settings.denoise = Number(event.target.value);
        $("#set-denoise-number").value = settings.denoise;
        saveSettings();
    });
    $("#set-denoise-number").addEventListener("change", event => {
        const value = Math.max(20, Math.min(100, Math.round(Number(event.target.value) || 100)));
        settings.denoise = value;
        event.target.value = value;
        $("#set-denoise").value = value;
        saveSettings();
    });
    set("#set-background", "background");
    set("#set-notify", "notify");
    $("#notify-permission").addEventListener("click", requestNotifications);
    $("#theme-search").addEventListener("input", () => renderThemeList($("#theme-list"), $("#theme-search").value));
    $("#settings-theme-search").addEventListener("input", () => renderThemeList($("#settings-theme-list"), $("#settings-theme-search").value));
    $("#theme-open").addEventListener("click", openTheme);
    $("#theme-close").addEventListener("click", closeTheme);
    $("#theme-done").addEventListener("click", closeTheme);
    $("#theme-apply").addEventListener("click", applyThemeJson);
    $("#theme-copy").addEventListener("click", copyThemeJson);
    $("#theme-dialog").addEventListener("click", event => { if (event.target === $("#theme-dialog")) closeTheme(); });
    $("#theme-dialog").addEventListener("close", () => $("#theme-open")?.setAttribute("aria-expanded", "false"));
    $("#theme-browse").addEventListener("click", () => {
        const sources = $("#theme-sources");
        if (sources) { sources.open = true; sources.scrollIntoView({ behavior: "smooth", block: "nearest" }); }
    });
    $("#guide-search").addEventListener("input", () => renderGuide($("#guide-search").value));
    $("#tips-open").addEventListener("click", openTips);
    $("#guide-tips-open").addEventListener("click", openTips);
    $("#tips-open-bar").addEventListener("click", openTips);
    $("#tips-next").addEventListener("click", nextTip);
    $("#tips-close").addEventListener("click", () => {
        settings.tips = false;
        saveSettings();
        renderTips();
        toast(text("Đã ẩn tips. Bật lại trong Cài đặt → Chung.", "Tips hidden. Turn them back on in Settings → General."));
    });
    $("#tips-close")?.addEventListener("click", closeTips);
    $("#tips-dialog-close").addEventListener("click", closeTips);
    $("#tips-done").addEventListener("click", closeTips);
    $("#tips-dialog").addEventListener("click", event => { if (event.target === $("#tips-dialog")) closeTips(); });
    document.querySelectorAll("[data-info]").forEach(button => button.addEventListener("click", () => openInfo(button.dataset.info)));
    $("#info-close").addEventListener("click", closeInfo);
    $("#info-done").addEventListener("click", closeInfo);
    $("#info-dialog").addEventListener("click", event => { if (event.target === $("#info-dialog")) closeInfo(); });
    $("#info-guide-link").addEventListener("click", () => {
        closeInfo();
        openSettings();
        const button = document.querySelector('.settings-nav button[data-panel="guide"]');
        if (button) button.click();
    });
    bindSheet("#tools-dialog", "#tools-open", ["#tools-close", "#tools-done"]);
    bindSheet("#strength-dialog", "#strength-open", ["#strength-close", "#strength-done"]);
    bindSheet("#framing-dialog", "#framing-open", ["#framing-close", "#framing-done"]);
    bindSheet("#background-dialog", "#background-open", ["#background-close", "#background-done"]);
    $("#server-chip").addEventListener("click", refreshServerStatus);
    $("#stop-run").addEventListener("click", stopJob);
    $("#skip-run")?.addEventListener("click", skipCurrentImage);
    $("#hard-stop")?.addEventListener("click", event => hardStopAlbum(event.currentTarget));
    $("#batch-strategy")?.addEventListener("change", event => {
        const tab = selected();
        if (!tab || tab.busy) return;
        tab.batchStrategy = event.target.value;
        save();
        renderAlbum();
    });
    $("#batch-window")?.addEventListener("change", event => {
        const tab = selected();
        if (!tab || tab.busy) return;
        tab.batchWindow = Number(event.target.value) || 2;
        save();
        renderAlbum();
    });
    $("#batch-mode")?.addEventListener("click", event => {
        const button = event.target.closest("[data-mode]");
        if (!button) return;
        const tab = selected();
        if (!tab || tab.busy) return;
        tab.batchMode = button.dataset.mode;
        if (tab.batchMode === "classic") tab.batchWindow = 1;
        save();
        syncBatchModeButtons();
        renderAlbum();
    });
    $("#album-prev")?.addEventListener("click", () => {
        const tab = selected();
        if (tab) { tab.albumPage = Math.max(0, (tab.albumPage || 0) - 1); renderAlbum(); }
    });
    $("#album-next")?.addEventListener("click", () => {
        const tab = selected();
        if (tab) { tab.albumPage = (tab.albumPage || 0) + 1; renderAlbum(); }
    });
    $("#forecast-refresh").addEventListener("click", () => {
        const tab = selected();
        if (!tab) return;
        forecastCache.delete(tab.id);
        cancelForecast();
        runForecast();
    });
    $("#avatar-file").addEventListener("change", event => {
        const file = event.target.files?.[0];
        event.target.value = "";
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
            const image = new Image();
            image.onload = () => {
                const side = 256;
                const canvas = document.createElement("canvas");
                canvas.width = side; canvas.height = side;
                const context = canvas.getContext("2d");
                const scale = Math.max(side / image.width, side / image.height);
                context.drawImage(image, (side - image.width * scale) / 2, (side - image.height * scale) / 2,
                    image.width * scale, image.height * scale);
                settings.avatar = canvas.toDataURL("image/jpeg", 0.88);
                saveSettings();
                applyAvatar();
            };
            image.src = reader.result;
        };
        reader.readAsDataURL(file);
    });
    $("#avatar-reset").addEventListener("click", () => {
        settings.avatar = "";
        saveSettings();
        applyAvatar();
    });
    $("#clear-workspaces").addEventListener("click", () => {
        if (!confirm(text("Xóa toàn bộ tab đã lưu và tải lại trang?", "Clear all saved tabs and reload?"))) return;
        sessionStorage.removeItem(STORAGE_KEY);
        location.reload();
    });
    $("#reset-settings").addEventListener("click", () => {
        if (!confirm(text("Đặt lại mọi cài đặt về mặc định?", "Reset every setting to its default?"))) return;
        localStorage.removeItem(SETTINGS_KEY);
        localStorage.removeItem("qwen-editor-language");
        localStorage.removeItem("qwen-editor-theme");
        settings = loadSettings();
        applyPreferences();
        toast(text("Đã đặt lại cài đặt.", "Settings reset."));
    });
}

function openSettings() {
    renderSettings();
    loadSecurityState();
    renderAllThemeLists();
    renderGuide();
    const dialog = $("#settings-dialog");
    if (!dialog.open) dialog.showModal();
}

function closeSettings() {
    const dialog = $("#settings-dialog");
    if (dialog.open) dialog.close();
}

function toast(message) {
    const node = $("#toast");
    node.textContent = message;
    node.hidden = false;
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => { node.hidden = true; }, 2600);
}

/* ---------- Tabs ---------- */
function newTab() {
    const preferredMode = habit("editMode", settings.editMode || "manual");
    return { id: crypto.randomUUID(), number: nextNumber++, name: "", mode: "sequence", images: [], extraGroups: [], prompt: "", avoid: "",
        resolution: settings.resolution, speed: habit("speed", settings.speed), result: null, results: [], resultIndex: null, before: null, view: "after", busy: false, jobId: null,
        sequenceJobs: [], batchSeed: null, traceTargets: [], vlmStatus: "idle", vlmTargetId: null, vlmExpected: false,
        batchPrompt: null, batchAvoid: null, batchResolution: null,
        outpaint: false, outpaintRatio: settings.outpaint, denoise: settings.denoise, structure: false, subject: false,
        vlmStrength: false, bgReplace: false, bgPrompt: "", protect: false,
        lineGuide: Boolean(settings.lineGuide), lightLock: settings.lightLock !== false,
        skinLock: settings.skinLock !== false, garmentLock: settings.garmentLock !== false,
        modules: [...(settings.modules || [])],
        vlmRoles: settings.vlmRoles !== false,
        maskCanvas: null, maskCount: 0, maskHistory: [], maskRedo: [], maskView: null,
        maskTool: "move", maskQuickTools: false,
        editMode: preferredMode === "create" ? "text" : preferredMode,
        toolsHidden: Boolean(habit("toolsHidden", false)),
        progressHidden: Boolean(habit("progressHidden", false)),
        startedAt: 0, stage: "", percent: null, remaining: "", status: "Sẵn sàng", state: "Chưa có ảnh",
        // v1.0.6 Album Engine state. states/temps mirror tab.images one-to-one;
        // windowStart marks the first image not yet launched by the dispatcher.
        states: [], temps: [], batchMode: settings.batchMode || "album",
        batchStrategy: settings.batchStrategy || "sliding",
        batchWindow: settings.batchWindow || 2, windowStart: 0, albumePage: 0, globalHardStop: false };
}

function selected() { return tabs.find(tab => tab.id === selectedId); }

function savedImages(images) {
    return images.map((image, index) => {
        if (!image.uploaded && !image.stored) return null;
        // The File itself and every bitmap live in IndexedDB or RAM, never in
        // the session snapshot; a 400-image album would blow the quota otherwise.
        return {
            name: image.name, uploaded: image.uploaded || null,
            refRole: image.refRole || "reference",
            index: image.index ?? index, stored: Boolean(image.stored),
            width: image.width || 0, height: image.height || 0,
            url: image.uploaded && image.url?.startsWith("blob:") ? inputURL(image.uploaded) : image.url,
        };
    }).filter(Boolean);
}

function persistableResult(result) {
    if (!result || typeof result !== "object") return result;
    const { displayUrl, ...rest } = result;
    return rest;
}

function save() {
    const heavy = tab => {
        const count = (tab.images || []).length;
        // Past the reload limit the snapshot would be huge and slow to parse, so
        // the album itself is not persisted; the tab warns the user instead.
        const persistAlbum = count <= ALBUM_RELOAD_LIMIT;
        if (!persistAlbum) tab.reloadWarn = count;
        else tab.reloadWarn = 0;
        return { ...tab, maskCanvas: undefined, maskHistory: undefined, maskRedo: undefined, traceFallback: undefined, overlay: undefined, edgeMap: undefined,
            result: persistableResult(tab.result), results: (tab.results || []).map(persistableResult),
            images: persistAlbum ? savedImages(tab.images) : [],
            extraGroups: tab.extraGroups.map(group => ({
                ...group, images: savedImages(group.images),
            })),
        };
    };
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ selectedId, nextNumber, tabs: tabs.map(heavy) }));
}

function restore() {
    try {
        const data = JSON.parse(sessionStorage.getItem(STORAGE_KEY));
        if (Array.isArray(data.tabs)) {
            tabs = data.tabs.filter(tab => tab && typeof tab.id === "string").map(tab => {
                const states = (tab.states || []).map((state, index) => BATCH_STATES.includes(state) ? state
                    : ((tab.results || [])[index]?.url ? "done" : "waiting"));
                // A task that was uploading when the page saved has no prompt_id,
                // so it must return to waiting and be relaunched by the dispatcher.
                const live = new Set((tab.sequenceJobs || []).filter(job => job.id).map(job => job.index));
                states.forEach((state, index) => {
                    if (state === "queued" || state === "drawing") {
                        if (!live.has(index)) states[index] = "waiting";
                    }
                });
                return {
                ...newTab(), ...tab, images: (tab.images || []).filter(image => image.uploaded || image.stored),
                extraGroups: (tab.extraGroups || []).map(group => ({
                    ...group, images: (group.images || []).filter(image => image.uploaded || image.stored),
                })),
                traceTargets: (tab.traceTargets || []).filter(target => target?.id),
                vlmStatus: "idle", vlmTargetId: null,
                sequenceJobs: (tab.sequenceJobs || []).filter(job => job.id), scheduling: false,
                states, temps: (tab.temps || []).map(() => null),
                batchStrategy: tab.batchStrategy || settings.batchStrategy || "sliding",
                batchMode: tab.batchMode || settings.batchMode || "album",
                batchWindow: tab.batchWindow || settings.batchWindow || 2,
                windowStart: Math.max(0, states.indexOf("waiting")),
                albumPage: 0,
                globalHardStop: false,
                busy: Boolean(tab.jobId || live.size ||
                    (tab.mode === "sequence" && states.includes("waiting"))),
                maskCanvas: null, maskHistory: [], maskRedo: [], maskView: null,
                speed: tab.speed || (tab.quality === false ? "fast" : "balanced"),
                outpaint: Boolean(tab.outpaint), denoise: tab.denoise || settings.denoise,
                };
            });
            nextNumber = Math.max(data.nextNumber || 1, ...tabs.map(tab => tab.number + 1));
            selectedId = data.selectedId;
        }
    } catch { sessionStorage.removeItem(STORAGE_KEY); }
    if (!tabs.length) tabs.push(newTab());
    if (!tabs.some(tab => tab.id === selectedId)) selectedId = tabs[0].id;
    // Re-open the original Files a reloaded album needs before any dispatch.
    for (const tab of tabs) albumRestoreFiles(tab).catch(() => {});
    if (settings.maskDraft) {
        // Restore painted regions from IndexedDB after the session snapshot.
        Promise.all(tabs.filter(tab => tab.images.length).map(async tab => {
            if (!await restoreMaskDraft(tab)) return;
            if (tab.id === selectedId) {
                layoutMaskCanvas();
                renderMaskSummary();
            }
        })).catch(() => {});
    }
}

function inputURL(name) {
    return withToken(`/view?${new URLSearchParams({ filename: name, type: "input" })}`);
}

function outputURL(image) {
    return withToken(`/view?${new URLSearchParams({ filename: image.filename,
        subfolder: image.subfolder || "", type: image.type || "output" })}`);
}

function duration(seconds) {
    const value = Math.max(0, Math.ceil(seconds));
    return `${Math.floor(value / 60)}:${String(value % 60).padStart(2, "0")}`;
}

function setTabStatus(tab, status, state = status) {
    tab.status = status;
    tab.state = state;
    if (tab.id === selectedId) renderStatus();
    renderTabs();
    save();
}

function tabLabel(tab) {
    return tab.name?.trim() || text(`Lượt ${tab.number}`, `Tab ${tab.number}`);
}

function renderTabs() {
    const list = $("#tabs");
    list.replaceChildren();
    for (const tab of tabs) {
        const item = document.createElement("div");
        item.className = "tab-item" + (tab.id === selectedId ? " selected" : "");
        const button = document.createElement("button");
        button.type = "button";
        button.className = "tab-select";
        button.role = "tab";
        button.id = `tab-${tab.id}`;
        button.setAttribute("aria-selected", String(tab.id === selectedId));
        button.tabIndex = tab.id === selectedId ? 0 : -1;
        const dot = document.createElement("span");
        dot.className = "tab-dot" + (tab.busy ? " running" : tab.result ? " done" : "");
        dot.setAttribute("aria-hidden", "true");
        const label = document.createElement("span");
        label.className = "tab-label";
        label.textContent = tabLabel(tab);
        button.append(dot, label);
        button.title = text(`${tab.status} · Giữ để đổi tên`, `${tab.status} · Hold to rename`);
        button.addEventListener("click", () => switchTab(tab.id));
        let timer = null;
        let renamed = false;
        button.addEventListener("pointerdown", () => {
            renamed = false;
            timer = setTimeout(() => {
                renamed = true;
                openRename(tab.id);
            }, 550);
        });
        const cancel = () => { clearTimeout(timer); timer = null; };
        button.addEventListener("pointerup", cancel);
        button.addEventListener("pointerleave", cancel);
        button.addEventListener("pointercancel", cancel);
        button.addEventListener("dblclick", () => openRename(tab.id));
        button.addEventListener("click", event => {
            if (renamed) {
                event.preventDefault();
                event.stopImmediatePropagation();
                renamed = false;
            }
        }, true);
        const close = document.createElement("button");
        close.type = "button";
        close.className = "tab-close";
        close.textContent = "×";
        close.title = tab.busy ? text("Đợi lượt này hoàn tất trước khi đóng", "Wait for this tab to finish") : text(`Đóng ${tabLabel(tab)}`, `Close ${tabLabel(tab)}`);
        close.setAttribute("aria-label", close.title);
        close.disabled = tab.busy;
        close.addEventListener("click", () => closeTab(tab.id));
        item.append(button, close);
        list.append(item);
    }
}

function openRename(id) {
    const tab = tabs.find(item => item.id === id);
    if (!tab) return;
    renameTargetId = id;
    $("#rename-input").value = tab.name || "";
    const dialog = $("#rename-dialog");
    if (!dialog.open) dialog.showModal();
    setTimeout(() => $("#rename-input").select(), 40);
}

function commitRename() {
    const tab = tabs.find(item => item.id === renameTargetId);
    const value = $("#rename-input").value.trim().slice(0, 40);
    if (tab) { tab.name = value; save(); renderTabs(); }
    renameTargetId = null;
}

function speedShortLabel(value = settings.speed) {
    return {
        fast: text("Nhanh", "Fast"),
        balanced: text("Cân bằng", "Balanced"),
        max: text("Tối đa", "Maximum"),
    }[value] || speedLabel(value);
}
function speedLabel(value = settings.speed) {
    return {
        fast: text("Nhanh · 8 bước", "Fast · 8 steps"),
        balanced: text("Cân bằng · 12 bước", "Balanced · 12 steps"),
        max: text("Tối đa · base 25 bước", "Maximum · base 25 steps"),
    }[value] || value;
}
function speedSteps(value) {
    return value === "fast" ? 8 : value === "max" ? 25 : 12;
}
function summaryValue(tab) {
    const parts = [String(tab.resolution), speedShortLabel(tab.speed)];
    if (tab.avoid.trim()) parts.push(text("có negative", "negative set"));
    if (tab.denoise < 100) parts.push(`${tab.denoise}%`);
    if (tab.outpaint) parts.push("outpaint");
    if (tab.maskCount) parts.push(text("mask", "mask"));
    return parts.join(" · ");
}

function storeEditor() {
    const tab = selected();
    if (!tab || !$("#prompt")) return;
    tab.prompt = $("#prompt").value;
    tab.avoid = $("#negative-prompt").value;
    for (const group of tab.extraGroups) {
        group.prompt = document.getElementById(`positive-${group.id}`)?.value ?? group.prompt;
        group.avoid = document.getElementById(`negative-${group.id}`)?.value ?? group.avoid;
    }
    const resolution = Number($("#resolution-number").value);
    if (Number.isInteger(resolution) && resolution >= 32 && resolution <= 4096) tab.resolution = resolution;
    tab.speed = $("#speed-mode")?.value || tab.speed;
    $("#advanced-summary").textContent = summaryValue(tab);
    save();
    renderStatus();
    scheduleForecast();
}

function switchTab(id) {
    if (id === selectedId) return;
    if (vlmDialogOpen) closeVlm();
    cancelForecast();
    storeEditor();
    selectedId = id;
    save();
    render();
    refreshTraces(selected());
}

function releaseImage(image) {
    if (image.url?.startsWith("blob:")) URL.revokeObjectURL(image.url);
}

/* Source thumbnails open in a lightweight full-screen viewer; click the
   backdrop (or ×) to shrink back. */
function openImageViewer(url, alt = "") {
    const dialog = $("#image-viewer");
    const image = $("#image-viewer-image");
    if (!dialog || !image || !url) return;
    image.src = url;
    image.alt = alt;
    if (!dialog.open) dialog.showModal();
}

function closeImageViewer() {
    const dialog = $("#image-viewer");
    if (dialog?.open) dialog.close();
}

function closeTab(id) {
    const index = tabs.findIndex(tab => tab.id === id);
    if (index < 0 || tabs[index].busy) return;
    tabs[index].images.forEach(releaseImage);
    tabs[index].extraGroups.forEach(group => group.images.forEach(releaseImage));
    albumClearTab(tabs[index]);
    tabs.splice(index, 1);
    if (!tabs.length) tabs.push(newTab());
    if (selectedId === id) selectedId = tabs[Math.min(index, tabs.length - 1)].id;
    save();
    render();
}

/* ---------- Images ---------- */
function renderImageRows(list, images, busy, refresh, groupNumber = 0) {
    list.replaceChildren();
    images.forEach((image, index) => {
        const row = document.createElement("div");
        row.className = "image-item";
        const preview = document.createElement("img");
        preview.src = image.url;
        preview.alt = text(`Ảnh ${index + 1}: ${image.name}`, `Image ${index + 1}: ${image.name}`);
        preview.title = text("Nhấn để xem ảnh lớn", "Click to view the full image");
        preview.tabIndex = 0;
        preview.setAttribute("role", "button");
        const openPreview = () => openImageViewer(image.url, preview.alt);
        preview.addEventListener("click", openPreview);
        preview.addEventListener("keydown", event => {
            if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                openPreview();
            }
        });
        const details = document.createElement("div");
        details.className = "image-details";
        const label = document.createElement("strong");
        label.textContent = groupNumber === 0 && index === 0 ? text("Ảnh chính", "Main image") : text(`Ảnh ${index + 1}`, `Image ${index + 1}`);
        const name = document.createElement("span");
        name.textContent = image.name;
        name.title = image.name;
        details.append(label, name);
        if ((groupNumber || index) && selected().mode === "combine") {
            window.yuuriReferences?.addControl(details, image, busy);
        }
        const controls = document.createElement("div");
        controls.className = "image-controls";
        for (const [symbol, title, offset] of [["↑", text("Đưa lên", "Move up"), -1], ["↓", text("Đưa xuống", "Move down"), 1], ["×", text("Bỏ ảnh", "Remove image"), 0]]) {
            const button = document.createElement("button");
            button.type = "button";
            button.textContent = symbol;
            button.title = title;
            button.setAttribute("aria-label", `${title} ${index + 1}`);
            button.disabled = busy || (offset !== 0 && (index + offset < 0 || index + offset >= images.length));
            button.addEventListener("click", () => {
                if (offset) [images[index], images[index + offset]] = [images[index + offset], images[index]];
                else releaseImage(images.splice(index, 1)[0]);
                save();
                refresh();
            });
            controls.append(button);
        }
        row.append(preview, details, controls);
        list.append(row);
    });
}

function renderImages() {
    const tab = selected();
    // Keep the movable rows for reference ordering in Combine. In sequence they
    // are only built for modest albums; the paginated grid above carries the
    // state of a large batch without building thousands of rows.
    if (tab.mode !== "sequence" || tab.images.length <= ALBUM_PAGE) renderImageRows($("#image-list"), tab.images, tab.busy, renderImages);
    else $("#image-list").replaceChildren();
    $("#image-list").hidden = tab.mode === "sequence" && tab.images.length > ALBUM_PAGE;
    $("#source-empty").hidden = tab.images.length > 0;
    window.yuuriReferences?.refresh(tab);
    $("#image-count").textContent = text(`${tab.images.length} ảnh`, `${tab.images.length} image${tab.images.length === 1 ? "" : "s"}`);
    const clearSources = $("#clear-sources");
    if (clearSources) clearSources.hidden = tab.images.length === 0 || tab.busy;
    $("#image-hint").hidden = tab.mode === "sequence";
    $("#image-hint").textContent = text("Ảnh đầu tiên quyết định kích thước kết quả. Các ảnh được phối hợp trong cùng một lần.", "The first image sets the output size. Images are combined in one edit.");
    $("#source-file").disabled = tab.busy;
    $("#source-paste").disabled = tab.busy;
    if (clearSources) clearSources.disabled = tab.busy;
    renderCapacity();
    renderAlbum();
    renderMask();
    renderStatus();
}

/* ---------- Album panel (v1.0.6) ---------- */
function syncBatchModeButtons() {
    const tab = selected();
    const mode = tab?.batchMode || "album";
    document.querySelectorAll("#batch-mode [data-mode]").forEach(button => {
        const on = button.dataset.mode === mode;
        button.classList.toggle("active", on);
        button.setAttribute("aria-pressed", String(on));
    });
}

function updateAlbumExplainer(tab) {
    const box = $("#album-explainer");
    if (!box) return;
    const windowValue = tab.batchMode === "classic" ? 1 : (tab.batchWindow || 2);
    let html;
    if (tab.batchMode === "classic" || windowValue <= 1) {
        html = text(
            "<strong>Tuần tự</strong>: tải và chạy từng ảnh một (cửa sổ = 1). Chế độ ổn định nhất cho máy yếu. Cuốn chiếu và Từng đợt chỉ áp dụng khi Cửa sổ &gt; 1.",
            "<strong>Classic</strong>: upload and run one image at a time (window = 1). The most stable mode for weak machines. Sliding and Wave only apply when Window &gt; 1.");
    } else if (tab.batchStrategy === "wave") {
        html = text(
            `<strong>Từng đợt</strong>: chạy sạch cả đợt <strong>${windowValue}</strong> ảnh rồi mới sang đợt tiếp (để kiểm tra/tải từng đợt và giảm tải bộ nhớ). Chỉ áp dụng khi Cửa sổ &gt; 1.`,
            `<strong>Wave</strong>: run a clean block of <strong>${windowValue}</strong> images, then start the next block (to check/download each block and lower memory). Only applies when Window &gt; 1.`);
    } else {
        html = text(
            `<strong>Cuốn chiếu</strong>: giữ đầy <strong>${windowValue}</strong> slot liên tục; ảnh xong thì nạp ngay ảnh mới để chạy nhanh nhất. Chỉ áp dụng khi Cửa sổ &gt; 1.`,
            `<strong>Sliding</strong>: keep <strong>${windowValue}</strong> slots full continuously; when one finishes the next starts at once for the fastest run. Only applies when Window &gt; 1.`);
    }
    box.innerHTML = html;
}

/* ---------- Album panel (v1.0.6) ---------- */
function albumStateLabel(state) {
    return {
        waiting: text("Chờ", "Waiting"), queued: text("Đã xếp", "Queued"),
        drawing: text("Đang vẽ", "Drawing"), done: text("Xong", "Done"),
        skipped: text("Bỏ qua", "Skipped"), stopped: text("Đã dừng", "Stopped"),
        error: text("Lỗi", "Error"),
    }[state] || state;
}

function renderAlbum() {
    const tab = selected();
    const panel = $("#album-panel");
    if (!panel) return;
    panel.hidden = tab.mode !== "sequence" || !tab.images.length;
    if (panel.hidden) return;
    const total = tab.images.length;
    const done = tab.states.filter(state => state === "done").length;
    const pageCount = Math.max(1, Math.ceil(total / ALBUM_PAGE));
    tab.albumPage = Math.min(Math.max(0, tab.albumPage || 0), pageCount - 1);
    $("#batch-strategy").value = tab.batchStrategy || "sliding";
    syncBatchModeButtons();
    // Classic mode is a plain sequential run (window = 1); the strategy and
    // window controls only matter when the window is above one.
    const windowValue = tab.batchMode === "classic" ? 1 : (tab.batchWindow || 2);
    $("#batch-window").value = String(windowValue);
    $("#batch-window").disabled = tab.batchMode === "classic";
    $("#batch-strategy").disabled = tab.batchMode === "classic" || windowValue <= 1;
    updateAlbumExplainer(tab);
    const gate = $("#album-gate-warning");
    if (gate) {
        gate.hidden = !(total > 5 && settings.approve);
        gate.textContent = total > 5 && settings.approve
            ? text("Approval Gate đang bật cho lô lớn. Chuyển sang chế độ Trực tiếp (D) hoặc tắt duyệt từng ảnh để lô không bị kẹt.",
                "Approval Gate is on for a big album. Switch to Direct (D) or turn off per-image approval so the batch does not stall.")
            : "";
    }
    const active = (tab.sequenceJobs || []).length;
    $("#album-progress").textContent = text(`${done}/${total} xong · đang trong cửa sổ: ${active}/${windowValue}`,
        `${done}/${total} done · in window: ${active}/${windowValue}`);
    $("#album-page-label").textContent = text(`Trang ${tab.albumPage + 1}/${pageCount}`, `Page ${tab.albumPage + 1}/${pageCount}`);
    const warn = $("#reload-warn");
    if (warn) {
        warn.hidden = !tab.reloadWarn;
        warn.textContent = tab.reloadWarn
            ? text(`Lô ${tab.reloadWarn} ảnh vượt giới hạn lưu reload; đóng tab sẽ không khôi phục lại được.`,
                `Album has ${tab.reloadWarn} images past the reload limit; closing the tab will not restore it.`)
            : "";
    }
    $("#album-prev").disabled = tab.albumPage === 0;
    $("#album-next").disabled = tab.albumPage >= pageCount - 1;
    const grid = $("#album-grid");
    grid.replaceChildren();
    const start = tab.albumPage * ALBUM_PAGE;
    for (let index = start; index < Math.min(total, start + ALBUM_PAGE); index++) {
        const image = tab.images[index];
        const cell = document.createElement("button");
        cell.type = "button";
        cell.className = `album-cell state-${tab.states[index] || "waiting"}`;
        cell.dataset.index = String(index);
        cell.title = text(`Ảnh ${index + 1} · ${albumStateLabel(tab.states[index])}`, `Image ${index + 1} · ${albumStateLabel(tab.states[index])}`);
        const thumb = document.createElement("img");
        thumb.src = image.thumb || image.url || (image.uploaded ? inputURL(image.uploaded) : "");
        thumb.alt = text(`Ảnh ${index + 1}`, `Image ${index + 1}`);
        thumb.loading = "lazy";
        const badge = document.createElement("span");
        badge.className = "album-badge";
        badge.textContent = albumStateLabel(tab.states[index] || "waiting");
        const order = document.createElement("span");
        order.className = "album-order";
        order.textContent = String(index + 1);
        cell.append(thumb, badge, order);
        cell.addEventListener("click", () => openImageViewer(thumb.src, thumb.alt));
        grid.append(cell);
    }
}

function albumSetState(tab, index, state, result = undefined) {
    if (!BATCH_STATES.includes(state)) return;
    tab.states[index] = state;
    if (result !== undefined) tab.results[index] = result;
    if (tab.id === selectedId) { renderAlbum(); }
    save();
}

function renderCapacity() {
    const tab = selected();
    const count = tab.images.length + (tab.mode === "sequence" ? 0 : tab.extraGroups.reduce((sum, group) => sum + group.images.length, 0));
    const hint = $("#capacity-hint");
    hint.hidden = count <= MODEL_SLOTS;
    hint.textContent = count > MODEL_SLOTS
        ? text(`${count} ảnh: model nhận tối đa ${MODEL_SLOTS} cổng ảnh mỗi lượt. Ảnh tham chiếu sẽ được gom thành các bảng ảnh; chi tiết nhỏ có thể giảm.`, `${count} images: the model accepts up to ${MODEL_SLOTS} image inputs per edit. Extra references are combined into contact sheets; small details may be lost.`) : "";
}

function renderGroups() {
    const tab = selected();
    const container = $("#extra-groups");
    container.hidden = tab.mode === "sequence";
    $("#add-group").hidden = tab.mode === "sequence";
    $("#group-paste").hidden = tab.mode === "sequence";
    container.replaceChildren();
    tab.extraGroups.forEach((group, index) => {
        const section = document.createElement("section");
        section.className = "extra-group";
        const head = document.createElement("div");
        head.className = "group-head";
        const title = document.createElement("h3");
        title.textContent = text(`Nhóm ảnh phụ ${index + 1}`, `Reference group ${index + 1}`);
        const remove = document.createElement("button");
        remove.type = "button";
        remove.className = "group-remove";
        remove.textContent = "×";
        remove.title = text("Bỏ nhóm ảnh phụ", "Remove reference group");
        remove.setAttribute("aria-label", text(`Bỏ nhóm ảnh phụ ${index + 1}`, `Remove reference group ${index + 1}`));
        remove.disabled = tab.busy;
        remove.addEventListener("click", () => {
            storeEditor();
            group.images.forEach(releaseImage);
            tab.extraGroups.splice(index, 1);
            save();
            renderGroups();
        });
        head.append(title, remove);
        const list = document.createElement("div");
        list.className = "image-list";
        renderImageRows(list, group.images, tab.busy, renderGroups, index + 1);
        const picker = document.createElement("label");
        picker.className = "action group-file";
        picker.textContent = text("+ Thêm ảnh", "+ Add images");
        const input = document.createElement("input");
        input.type = "file";
        input.accept = "image/*";
        input.multiple = true;
        input.disabled = tab.busy;
        input.addEventListener("change", () => {
            storeEditor();
            addImages(input.files, group);
            input.value = "";
        });
        picker.append(input);
        const details = document.createElement("details");
        details.className = "group-prompts";
        details.open = group.expanded;
        details.addEventListener("toggle", () => {
            group.expanded = details.open;
            save();
        });
        const summary = document.createElement("summary");
        summary.textContent = text("+ Positive / negative prompt phụ (tùy chọn)", "+ Reference prompts (optional)");
        details.append(summary);
        for (const [key, labelText, placeholder] of [
            ["positive", text("Positive prompt phụ", "Reference positive prompt"), text("Mô tả cách dùng ảnh trong nhóm này", "How to use images in this group")],
            ["negative", text("Negative prompt phụ", "Reference negative prompt"), text("Điều cần tránh với nhóm ảnh này", "What to avoid for this group")],
        ]) {
            const label = document.createElement("label");
            label.className = "field-label";
            label.htmlFor = `${key}-${group.id}`;
            label.textContent = labelText;
            const area = document.createElement("textarea");
            area.id = label.htmlFor;
            area.rows = 2;
            area.placeholder = placeholder;
            area.value = key === "positive" ? group.prompt : group.avoid;
            area.disabled = tab.busy;
            details.append(label, area);
        }
        section.append(head, list, picker, details);
        container.append(section);
    });
    $("#add-group").disabled = tab.busy;
    $("#group-paste").disabled = tab.busy;
    window.yuuriReferences?.refresh(tab);
    renderCapacity();
    renderStatus();
    scheduleForecast();
}

/* ---------- Mask editor ---------- */
const MASK_MAX_SIDE = 1400;
const maskPointer = {
    active: false, x: 0, y: 0, tool: "move", lastX: 0, lastY: 0,
    pointers: new Map(), pinch: null, panning: null, lastTap: 0, lastTapX: 0, lastTapY: 0,
};

const MASK_TOOL_LABELS = { brush: ["Cọ", "Brush"], erase: ["Tẩy", "Eraser"], tap: ["Chạm vùng", "Tap region"], sam: ["Vật thể (SAM)", "Object (SAM)"], move: ["Bàn tay", "Hand"] };

function applyMaskToolUI() {
    const tab = selected();
    const tool = maskPointer.tool || "move";
    const canvas = $("#mask-canvas");
    document.querySelectorAll("[data-mask-tool]").forEach(button => {
        const on = button.dataset.maskTool === tool;
        button.classList.toggle("active", on);
        button.setAttribute("aria-pressed", String(on));
    });
    // The compact toolbar only appears after Brush is picked in Tools; Hand has its icon there too.
    $("#mask-quick-tools").hidden = !tab?.maskQuickTools;
    if (canvas) canvas.style.cursor = tool === "move" ? "grab" : tool === "tap" || tool === "sam" ? "pointer" : "crosshair";
    const [vi, en] = MASK_TOOL_LABELS[tool] || MASK_TOOL_LABELS.move;
    const toolsButton = $("#tools-open");
    if (toolsButton) {
        toolsButton.title = text(`Công cụ: ${vi}`, `Tools: ${en}`);
        toolsButton.dataset.tool = tool;
    }
}

function selectMaskTool(tool, options = {}) {
    const tab = selected();
    maskPointer.tool = tool;
    if (tab) {
        if (options.reveal) tab.maskQuickTools = true;
        tab.maskTool = tool;
        save();
    }
    applyMaskToolUI();
    renderMaskSummary();
    if (tool === "move" && options.hint) toast(text("Kéo một ngón để di chuyển ảnh đang phóng to.", "Drag with one finger to pan the zoomed image."));
}

function maskSources(tab) {
    return tab.images.length ? tab.images : [];
}

async function sourceBitmap(url) {
    if (bitmapCache.has(url)) return bitmapCache.get(url);
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Không thể đọc ảnh.`);
    const bitmap = await createImageBitmap(await response.blob());
    bitmapCache.set(url, bitmap);
    return bitmap;
}

function maskSizeFor(width, height) {
    const scale = Math.min(1, MASK_MAX_SIDE / Math.max(width, height));
    return [Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale))];
}

async function ensureMaskCanvas(tab) {
    const image = tab.images[0];
    if (!image) return null;
    const url = image.url;
    if (tab.maskCanvas && tab.maskSourceUrl === url) return tab.maskCanvas;
    try {
        const bitmap = await sourceBitmap(url);
        const [width, height] = maskSizeFor(bitmap.width, bitmap.height);
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        tab.maskCanvas = canvas;
        tab.maskSourceUrl = url;
        tab.maskSourceBitmap = bitmap;
        tab.maskCount = 0;
        tab.maskMeasure = undefined;
        tab.maskHistory = [];
        tab.maskRedo = [];
    } catch {
        tab.maskCanvas = null;
    }
    return tab.maskCanvas;
}

function maskDirty(tab) {
    return Boolean(tab.maskCanvas && tab.maskCount);
}

function maskCoverage(tab) {
    if (!tab?.maskCanvas || !tab.maskCount) return 0;
    const now = Date.now();
    if (tab.maskMeasure && tab.maskMeasure.revision === tab.maskRevision && now - tab.maskMeasure.at < 250) return tab.maskMeasure.percent;
    const canvas = tab.maskCanvas;
    const { width, height } = canvas;
    const data = canvas.getContext("2d", { willReadFrequently: true }).getImageData(0, 0, width, height).data;
    let painted = 0;
    const step = Math.max(1, Math.floor(Math.sqrt(width * height / 200000)));
    for (let y = 0; y < height; y += step) {
        for (let x = 0; x < width; x += step) {
            if (data[(y * width + x) * 4 + 3] > 32) painted++;
        }
    }
    const percent = painted * step * step / Math.max(1, width * height) * 100;
    const rounded = percent < 1 ? Math.round(percent * 10) / 10 : Math.round(percent);
    tab.maskMeasure = { at: now, percent: rounded, revision: tab.maskRevision };
    return rounded;
}

function maskCoverageLabel(tab) {
    if (!maskDirty(tab)) return text("Tô một vùng để bật Co/Giãn.", "Paint a region to enable Shrink/Expand.");
    const percent = maskCoverage(tab);
    return text(`Đã tô ~${percent}% ảnh · mỗi lần co/giãn 3 px`, `Painted ~${percent}% · each click adjusts 3 px`);
}

let maskLayoutFrame = 0;

function scheduleMaskLayout() {
    if (maskLayoutFrame) return;
    maskLayoutFrame = requestAnimationFrame(() => {
        maskLayoutFrame = 0;
        layoutMaskCanvas();
    });
}

async function layoutMaskCanvas() {
    const tab = selected();
    const canvas = $("#mask-canvas");
    const image = $("#mask-image");
    const zoom = $("#mask-zoom");
    const placeholder = $("#mask-placeholder");
    if (!tab || !tab.images.length) {
        placeholder.hidden = false;
        placeholder.textContent = text("Thêm ảnh gốc để bắt đầu tô vùng chỉnh sửa.", "Add a source image to paint a mask.");
        canvas.hidden = true;
        image.hidden = true;
        image.removeAttribute("src");
        delete zoom.dataset.fit;
        $("#zoom-controls").hidden = true;
        return;
    }
    placeholder.hidden = true;
    canvas.hidden = false;
    image.hidden = false;
    $("#zoom-controls").hidden = false;
    ensureMaskCanvas(tab);
    if (image.getAttribute("src") !== tab.images[0].url) image.src = tab.images[0].url;
    const render = () => {
        if (!image.naturalWidth) return;
        const viewport = $("#mask-viewport");
        const stage = $("#mask-stage");
        const section = $("#mask-section");
        // The section can be display:none (direct mode, collapsed tools, hidden tab) and then
        // clientWidth is 0. Reading it here used to shrink the whole canvas to a 1px sliver.
        const availableWidth = Math.max(viewport.clientWidth, stage?.clientWidth || 0, section?.clientWidth || 0);
        if (availableWidth < 32) return; // Not laid out yet; the ResizeObserver retries.
        const maxHeight = window.matchMedia("(max-width: 760px)").matches
            ? Math.max(180, Math.round(window.innerHeight * 0.46)) : 460;
        const fit = Math.min(1, availableWidth / image.naturalWidth, maxHeight / image.naturalHeight);
        const width = Math.max(24, Math.round(image.naturalWidth * fit));
        const height = Math.max(24, Math.round(image.naturalHeight * fit));
        const key = `${width}x${height}`;
        if (zoom.dataset.fit === key) {
            applyMaskTransform(tab);
            paintMaskView();
            return;
        }
        zoom.dataset.fit = key;
        zoom.style.width = `${width}px`;
        zoom.style.height = `${height}px`;
        image.style.width = "100%";
        image.style.height = "100%";
        image.style.maxWidth = "none";
        image.style.maxHeight = "none";
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        canvas.width = Math.max(1, Math.round(width * dpr));
        canvas.height = Math.max(1, Math.round(height * dpr));
        applyMaskTransform(tab);
        paintMaskView();
    };
    if (image.complete && image.naturalWidth) render();
    else image.addEventListener("load", render, { once: true });
}

function maskViewState(tab = selected()) {
    if (!tab) return { scale: 1, x: 0, y: 0 };
    if (!tab.maskView) tab.maskView = { scale: 1, x: 0, y: 0 };
    return tab.maskView;
}

function applyMaskTransform(tab = selected()) {
    const zoom = $("#mask-zoom");
    const viewport = $("#mask-viewport");
    if (!zoom || !viewport || !tab) return;
    const view = maskViewState(tab);
    view.scale = Math.max(1, Math.min(6, Number(view.scale) || 1));
    const maxX = Math.max(0, (zoom.offsetWidth * view.scale - viewport.clientWidth) / 2);
    const maxY = Math.max(0, (zoom.offsetHeight * view.scale - viewport.clientHeight) / 2);
    view.x = Math.max(-maxX, Math.min(maxX, Number(view.x) || 0));
    view.y = Math.max(-maxY, Math.min(maxY, Number(view.y) || 0));
    zoom.style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.scale})`;
    $("#zoom-level").textContent = `${Math.round(view.scale * 100)}%`;
}

function setMaskZoom(next, focus = null) {
    const tab = selected();
    if (!tab) return;
    const view = maskViewState(tab);
    const old = view.scale;
    const value = Math.max(1, Math.min(6, next));
    if (Math.abs(value - old) < 0.001) return;
    if (focus) {
        const viewport = $("#mask-viewport");
        const centerX = viewport.clientWidth / 2;
        const centerY = viewport.clientHeight / 2;
        view.x += (focus.x - centerX) * (1 - value / old);
        view.y += (focus.y - centerY) * (1 - value / old);
    }
    view.scale = value;
    applyMaskTransform(tab);
}

function resetMaskZoom() {
    const tab = selected();
    if (!tab) return;
    tab.maskView = { scale: 1, x: 0, y: 0 };
    applyMaskTransform(tab);
}

function paintMaskView() {
    const tab = selected();
    const canvas = $("#mask-canvas");
    const context = canvas.getContext("2d");
    context.clearRect(0, 0, canvas.width, canvas.height);
    if (!tab?.maskCanvas || !tab.maskCount) return;
    context.save();
    context.globalAlpha = 0.55;
    context.drawImage(tab.maskCanvas, 0, 0, canvas.width, canvas.height);
    context.globalCompositeOperation = "source-in";
    context.fillStyle = tab.protect ? "#d98b66" : "#2fb7a6";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.restore();
}

function maskPoint(event) {
    const tab = selected();
    if (!tab?.maskCanvas) return null;
    const image = $("#mask-image");
    const rect = image.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    let x = (event.clientX - rect.left) / rect.width;
    let y = (event.clientY - rect.top) / rect.height;
    if (settings.offset && event.pointerType !== "mouse") y -= (settings.offsetSize || 34) / Math.max(1, rect.height);
    if (x < 0 || y < 0 || x > 1 || y > 1) return null;
    const canvas = tab.maskCanvas;
    return { x: x * canvas.width, y: y * canvas.height, px: event.clientX, py: event.clientY };
}

function pushMaskHistory(tab) {
    if (!tab.maskCanvas) return;
    const canvas = tab.maskCanvas;
    tab.maskHistory.push({
        image: canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height),
        count: tab.maskCount || 0,
    });
    if (tab.maskHistory.length > 8) tab.maskHistory.shift();
    tab.maskRedo = [];
}

function applyMaskSnapshot(tab, image, count) {
    tab.maskCanvas.getContext("2d").putImageData(image, 0, 0);
    tab.maskCount = Math.max(0, count);
    tab.maskMeasure = undefined;
    tab.maskRevision = (tab.maskRevision || 0) + 1;
    invalidateMaskOverlay(tab);
    paintMaskView();
    renderMaskSummary();
    updateMaskWarning(tab);
    save();
    scheduleMaskDraft(tab);
}

function strokeMask(point, previous, erase) {
    const tab = selected();
    if (!tab?.maskCanvas || !point) return;
    const context = tab.maskCanvas.getContext("2d");
    const size = Number($("#mask-size").value) || settings.brush;
    const scale = tab.maskCanvas.width / Math.max(1, $("#mask-image").getBoundingClientRect().width);
    const radius = Math.max(1, size * scale / 2);
    const anchor = erase ? point : snapMaskPoint(tab, point);
    const from = erase ? (previous || point) : snapMaskPoint(tab, previous || point);
    context.save();
    context.globalCompositeOperation = "source-over";
    context.lineCap = "round";
    context.lineJoin = "round";
    context.lineWidth = radius * 2;
    context.strokeStyle = erase ? "rgba(0,0,0,1)" : "rgba(255,255,255,1)";
    if (erase) context.globalCompositeOperation = "destination-out";
    context.beginPath();
    context.moveTo(from.x, from.y);
    context.lineTo(anchor.x, anchor.y);
    context.stroke();
    context.restore();
    tab.maskCount++;
    tab.maskRevision = (tab.maskRevision || 0) + 1;
    invalidateMaskOverlay(tab);
    paintMaskView();
    renderMaskSummary();
}

function floodMask(point) {
    const tab = selected();
    if (!tab?.maskCanvas || !point || !tab.maskSourceBitmap) return;
    const canvas = tab.maskCanvas;
    const width = canvas.width;
    const height = canvas.height;
    const bitmap = tab.maskSourceBitmap;
    const source = document.createElement("canvas");
    source.width = width; source.height = height;
    const sourceContext = source.getContext("2d");
    sourceContext.drawImage(bitmap, 0, 0, width, height);
    const data = sourceContext.getImageData(0, 0, width, height).data;
    const seedX = Math.max(0, Math.min(width - 1, Math.round(point.x)));
    const seedY = Math.max(0, Math.min(height - 1, Math.round(point.y)));
    const seedIndex = (seedY * width + seedX) * 4;
    const seed = [data[seedIndex], data[seedIndex + 1], data[seedIndex + 2]];
    const tolerance = settings.tolerance;
    const mask = canvas.getContext("2d");
    const imageData = mask.getImageData(0, 0, width, height);
    const pixels = imageData.data;
    const visited = new Uint8Array(width * height);
    const stack = [seedY * width + seedX];
    let touched = 0;
    const limit = Math.min(width * height, 900000);
    while (stack.length && touched < limit) {
        const index = stack.pop();
        if (visited[index]) continue;
        visited[index] = 1;
        const pixel = index * 4;
        const distance = Math.abs(data[pixel] - seed[0]) + Math.abs(data[pixel + 1] - seed[1]) + Math.abs(data[pixel + 2] - seed[2]);
        if (distance > tolerance * 3) continue;
        pixels[pixel] = 255; pixels[pixel + 1] = 255; pixels[pixel + 2] = 255; pixels[pixel + 3] = 255;
        touched++;
        const x = index % width;
        const y = (index - x) / width;
        if (x > 0) stack.push(index - 1);
        if (x < width - 1) stack.push(index + 1);
        if (y > 0) stack.push(index - width);
        if (y < height - 1) stack.push(index + width);
    }
    mask.putImageData(imageData, 0, 0);
    tab.maskCount += touched;
    tab.maskMeasure = undefined;
    tab.maskRevision = (tab.maskRevision || 0) + 1;
    invalidateMaskOverlay(tab);
    paintMaskView();
    renderMaskSummary();
    updateMaskWarning(tab);
}

function maskSnapshot(tab) {
    const canvas = tab.maskCanvas;
    return { image: canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height), count: tab.maskCount || 0 };
}

/* ---------- Mask drafts (IndexedDB) ----------
   The mask canvas holds pixels, not JSON: it cannot live in sessionStorage.
   Each tab stores one PNG draft keyed by tab id + source image, written 0.7 s
   after a stroke ends, and restored when the page reloads or the browser
   kills the tab in the background. */
const MASK_DB = "echapic-art";
const MASK_STORE = "mask-drafts";
const ALBUM_STORE = "album-files";
let maskDBPromise = null;
function maskDB() {
    if (!maskDBPromise) {
        maskDBPromise = new Promise((resolve, reject) => {
            if (typeof indexedDB === "undefined") { reject(new Error("indexedDB unavailable")); return; }
            const request = indexedDB.open(MASK_DB, 2);
            request.onupgradeneeded = () => {
                const db = request.result;
                if (!db.objectStoreNames.contains(MASK_STORE)) db.createObjectStore(MASK_STORE);
                if (!db.objectStoreNames.contains(ALBUM_STORE)) db.createObjectStore(ALBUM_STORE);
            };
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });
    }
    return maskDBPromise;
}
function maskDraftKey(tab) {
    const source = tab?.images?.[0];
    if (!source) return "";
    return `${tab.id}:${source.uploaded || source.name || source.url}`;
}
let maskDraftTimer = 0;
function scheduleMaskDraft(tab = selected()) {
    if (!settings.maskDraft || !tab?.maskCanvas) return;
    clearTimeout(maskDraftTimer);
    maskDraftTimer = setTimeout(() => saveMaskDraft(tab), 700);
}
async function saveMaskDraft(tab) {
    if (!settings.maskDraft || !tab?.maskCanvas) return;
    const key = maskDraftKey(tab);
    if (!key) return;
    try {
        const blob = await new Promise(resolve => tab.maskCanvas.toBlob(resolve, "image/png"));
        if (!blob) return;
        const db = await maskDB();
        await new Promise((resolve, reject) => {
            const tx = db.transaction(MASK_STORE, "readwrite");
            tx.objectStore(MASK_STORE).put({
                blob, width: tab.maskCanvas.width, height: tab.maskCanvas.height,
                count: tab.maskCount || 0, savedAt: Date.now(),
            }, key);
            tx.oncomplete = resolve;
            tx.onerror = () => reject(tx.error);
        });
    } catch { /* private mode or storage full: keep working without drafts */ }
}
async function deleteMaskDraft(tab) {
    const key = maskDraftKey(tab);
    if (!key) return;
    try {
        const db = await maskDB();
        const tx = db.transaction(MASK_STORE, "readwrite");
        tx.objectStore(MASK_STORE).delete(key);
    } catch { }
}
async function clearMaskDraftsForTab(tab) {
    try {
        const db = await maskDB();
        const tx = db.transaction(MASK_STORE, "readwrite");
        const store = tx.objectStore(MASK_STORE);
        const request = store.openCursor();
        request.onsuccess = () => {
            const cursor = request.result;
            if (!cursor) return;
            if (String(cursor.key).startsWith(`${tab.id}:`)) cursor.delete();
            cursor.continue();
        };
    } catch { }
}
async function restoreMaskDraft(tab) {
    if (!settings.maskDraft) return false;
    const key = maskDraftKey(tab);
    if (!key) return false;
    try {
        const db = await maskDB();
        const record = await new Promise((resolve, reject) => {
            const tx = db.transaction(MASK_STORE, "readonly");
            const request = tx.objectStore(MASK_STORE).get(key);
            request.onsuccess = () => resolve(request.result || null);
            request.onerror = () => reject(request.error);
        });
        if (!record?.blob) return false;
        const bitmap = await createImageBitmap(record.blob);
        tab.maskCanvas = document.createElement("canvas");
        tab.maskCanvas.width = record.width || bitmap.width;
        tab.maskCanvas.height = record.height || bitmap.height;
        tab.maskCanvas.getContext("2d").drawImage(bitmap, 0, 0);
        bitmap.close();
        tab.maskCount = record.count || 0;
        tab.maskMeasure = undefined;
        tab.maskRevision = (tab.maskRevision || 0) + 1;
        tab.maskHistory = [];
        tab.maskRedo = [];
        return true;
    } catch { return false; }
}

/* ---------- v1.0.6 Album Engine: file store and lazy thumbnails ----------
   The album keeps the original File objects in IndexedDB so a reload does not
   drop a staged batch. Bitmaps never enter sessionStorage: save() strips them
   and only the refs plus small thumbnails are rendered from RAM. */

function albumKey(tab, index) {
    return `${tab.id}:${index}`;
}

async function albumPut(tab, index, file) {
    const db = await maskDB();
    const tx = db.transaction(ALBUM_STORE, "readwrite");
    tx.objectStore(ALBUM_STORE).put({ file, name: file.name, type: file.type,
        size: file.size, savedAt: Date.now() }, albumKey(tab, index));
    return new Promise((resolve, reject) => {
        tx.oncomplete = resolve;
        tx.onerror = () => reject(tx.error);
    });
}

/* Copy the picked File into an independent Blob first, then persist that Blob.
   Android Chrome and Cốc Cốc revoke the original File handle a few minutes after
   the picker closes; a raw File reference then fails to read on a later dispatch.
   The Blob snapshot cannot be revoked, so the album stays runnable. */
async function materializeAlbumFile(tab, index, file, image) {
    let blob = file;
    try {
        if (typeof file.arrayBuffer === "function") {
            const buffer = await file.arrayBuffer();
            // A new File over the copied buffer is independent of the original
            // File handle (Android can revoke it) and still carries a name.
            blob = new File([buffer], file.name || `album-${index + 1}.png`,
                { type: file.type || "image/png", lastModified: file.lastModified || Date.now() });
        } else {
            blob = await new Promise((resolve, reject) => {
                const reader = new FileReader();
                reader.onload = () => resolve(new File([reader.result], file.name || `album-${index + 1}.png`,
                    { type: file.type || "image/png" }));
                reader.onerror = () => reject(reader.error);
                reader.readAsArrayBuffer(file);
            });
        }
    } catch { blob = file; }
    if (image) image.file = blob;
    await albumPut(tab, index, blob).catch(() => {});
}

async function albumClearTab(tab) {
    try {
        const db = await maskDB();
        const tx = db.transaction(ALBUM_STORE, "readwrite");
        const store = tx.objectStore(ALBUM_STORE);
        const request = store.openCursor();
        const prefix = `${tab.id}:`;
        request.onsuccess = () => {
            const cursor = request.result;
            if (!cursor) return;
            if (String(cursor.key).startsWith(prefix)) cursor.delete();
            cursor.continue();
        };
    } catch { }
}

async function albumGet(tab, index) {
    try {
        const db = await maskDB();
        const record = await new Promise((resolve, reject) => {
            const tx = db.transaction(ALBUM_STORE, "readonly");
            const request = tx.objectStore(ALBUM_STORE).get(albumKey(tab, index));
            request.onsuccess = () => resolve(request.result || null);
            request.onerror = () => reject(request.error);
        });
        return record?.file || null;
    } catch { return null; }
}

const thumbQueue = [];
let thumbActive = 0;
const thumbCache = new Map();
function albumThumb(file, key) {
    const cacheKey = key || `${file.name}:${file.size}:${file.lastModified}`;
    if (thumbCache.has(cacheKey)) return Promise.resolve(thumbCache.get(cacheKey));
    return new Promise((resolve, reject) => {
        thumbQueue.push({ file, cacheKey, resolve, reject });
        pumpThumbs();
    });
}
function pumpThumbs() {
    while (thumbActive < 3 && thumbQueue.length) {
        const job = thumbQueue.shift();
        thumbActive++;
        (async () => {
            let url = "";
            try {
                const bitmap = await createImageBitmap(job.file);
                const scale = Math.min(1, ALBUM_THUMB / Math.max(bitmap.width, bitmap.height));
                const canvas = document.createElement("canvas");
                canvas.width = Math.max(1, Math.round(bitmap.width * scale));
                canvas.height = Math.max(1, Math.round(bitmap.height * scale));
                canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
                bitmap.close();
                const blob = await canvasBlob(canvas, "image/webp", 0.82);
                url = URL.createObjectURL(blob);
                thumbCache.set(job.cacheKey, url);
            } catch {
                url = "";
            }
            thumbActive--;
            if (url) job.resolve(url); else job.reject(new Error("thumbnail failed"));
            pumpThumbs();
        })();
    }
}

async function albumRestoreFiles(tab) {
    if (!tab.images?.length) return;
    const missing = tab.images.filter(image => image.stored && !image.file);
    if (!missing.length) return;
    await Promise.all(missing.map(async image => {
        const file = await albumGet(tab, image.index);
        if (!file) return;
        image.file = file;
        image.name = image.name || file.name;
        // A blob: URL does not survive a reload, so rebuild it from the stored File.
        image.url = URL.createObjectURL(file);
        albumThumb(file).then(url => {
            image.thumb = url;
            if (tab.id === selectedId) renderAlbum();
        }).catch(() => {});
    }));
    if (tab.id === selectedId) renderAlbum();
}

/* Clear every source image of the current tab: the row list, per-image state,
   temp refs, the tab's album files in IndexedDB and the file picker. */
function clearAllSources() {
    const tab = selected();
    if (!tab || tab.busy) return;
    const count = tab.images.length;
    if (!count) return;
    tab.images.forEach(releaseImage);
    tab.images = [];
    tab.states = [];
    tab.temps = [];
    tab.windowStart = 0;
    tab.reloadWarn = 0;
    tab.albumPage = 0;
    tab.result = null;
    tab.results = [];
    tab.resultIndex = null;
    tab.before = null;
    tab.overlay = null;
    tab.edgeMap = null;
    tab.maskCanvas = null;
    tab.maskHistory = [];
    tab.maskRedo = [];
    tab.maskCount = 0;
    tab.maskRevision = (tab.maskRevision || 0) + 1;
    clearMaskDraftsForTab(tab);
    albumClearTab(tab);
    const input = $("#source-file");
    if (input) input.value = "";
    save();
    render();
    toast(text(`Đã xóa tất cả ${count} ảnh nguồn.`, `Cleared all ${count} source images.`));
}

function undoMask() {
    const tab = selected();
    if (!tab?.maskHistory?.length) return;
    const snapshot = tab.maskHistory.pop();
    tab.maskRedo = tab.maskRedo || [];
    tab.maskRedo.push(maskSnapshot(tab));
    if (tab.maskRedo.length > 8) tab.maskRedo.shift();
    applyMaskSnapshot(tab, snapshot.image, snapshot.count);
}

function redoMask() {
    const tab = selected();
    if (!tab?.maskRedo?.length) return;
    const snapshot = tab.maskRedo.pop();
    tab.maskHistory = tab.maskHistory || [];
    tab.maskHistory.push(maskSnapshot(tab));
    if (tab.maskHistory.length > 8) tab.maskHistory.shift();
    applyMaskSnapshot(tab, snapshot.image, snapshot.count);
}

function clearMask() {
    const tab = selected();
    if (!tab?.maskCanvas) return;
    pushMaskHistory(tab);
    tab.maskCanvas.getContext("2d").clearRect(0, 0, tab.maskCanvas.width, tab.maskCanvas.height);
    tab.maskCount = 0;
    tab.maskMeasure = undefined;
    tab.maskRevision = (tab.maskRevision || 0) + 1;
    invalidateMaskOverlay(tab);
    paintMaskView();
    renderMaskSummary();
    updateMaskWarning(tab);
    save();
    deleteMaskDraft(tab);
}

function adjustMaskedRegion(direction) {
    const tab = selected();
    if (!tab?.maskCanvas) {
        toast(text("Thêm ảnh gốc trước khi co hoặc giãn vùng tô.", "Add a source image before shrinking or expanding the mask."));
        return;
    }
    if (!maskDirty(tab)) {
        toast(text("Hãy tô một vùng trước khi co hoặc giãn.", "Paint a region before shrinking or expanding it."));
        return;
    }
    const width = tab.maskCanvas.width;
    const height = tab.maskCanvas.height;
    const display = $("#mask-image").getBoundingClientRect().width;
    // 3 screen pixels, converted to mask pixels; at least 1 so the button always does something.
    const radius = Math.max(1, Math.round(3 * width / (display > 32 ? display : width)));
    const offsets = [[-radius, 0], [radius, 0], [0, -radius], [0, radius],
        [-radius, -radius], [radius, -radius], [-radius, radius], [radius, radius]];
    const temp = document.createElement("canvas");
    temp.width = width;
    temp.height = height;
    const context = temp.getContext("2d", { willReadFrequently: true });
    context.drawImage(tab.maskCanvas, 0, 0);
    context.globalCompositeOperation = direction < 0 ? "destination-in" : "source-over";
    for (const [dx, dy] of offsets) context.drawImage(tab.maskCanvas, dx, dy);
    context.globalCompositeOperation = "source-over";
    // Rebuild the counters from the pixels so undo/redo and empty-mask checks stay correct.
    const alpha = context.getImageData(0, 0, width, height).data;
    let painted = 0;
    const step = Math.max(1, Math.floor(Math.sqrt(width * height / 250000)));
    for (let y = 0; y < height; y += step) {
        for (let x = 0; x < width; x += step) {
            if (alpha[(y * width + x) * 4 + 3] > 32) painted++;
        }
    }
    pushMaskHistory(tab);
    const target = tab.maskCanvas.getContext("2d");
    target.clearRect(0, 0, width, height);
    target.drawImage(temp, 0, 0);
    tab.maskCount = painted ? painted * step * step : 0;
    tab.maskMeasure = undefined;
    tab.maskRevision = (tab.maskRevision || 0) + 1;
    invalidateMaskOverlay(tab);
    paintMaskView();
    renderMaskSummary();
    updateMaskWarning(tab);
    save();
    scheduleMaskDraft(tab);
    const button = $(direction < 0 ? "#mask-shrink" : "#mask-grow");
    button.classList.remove("pulse");
    void button.offsetWidth;
    button.classList.add("pulse");
    setTimeout(() => button.classList.remove("pulse"), 420);
    const percent = maskCoverage(tab);
    toast(direction < 0
        ? text(`Đã co vùng tô · còn ~${percent}% ảnh`, `Mask shrunk · ~${percent}% of the image painted`)
        : text(`Đã giãn vùng tô · còn ~${percent}% ảnh`, `Mask expanded · ~${percent}% of the image painted`));
}

function maskEdgeMap(tab) {
    if (!tab?.maskCanvas || !tab.maskSourceBitmap) return null;
    if (tab.edgeMap?.url === tab.maskSourceUrl) return tab.edgeMap;
    const width = tab.maskCanvas.width;
    const height = tab.maskCanvas.height;
    if (!width || !height || width * height > 2400000) return null;
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    context.drawImage(tab.maskSourceBitmap, 0, 0, width, height);
    const pixels = context.getImageData(0, 0, width, height).data;
    const gray = new Uint8Array(width * height);
    for (let index = 0, pixel = 0; index < gray.length; index++, pixel += 4) {
        gray[index] = (pixels[pixel] * 77 + pixels[pixel + 1] * 150 + pixels[pixel + 2] * 29) >> 8;
    }
    const edges = new Uint8Array(width * height);
    for (let y = 1; y < height - 1; y++) {
        for (let x = 1; x < width - 1; x++) {
            const index = y * width + x;
            const gx = -gray[index - width - 1] - 2 * gray[index - 1] - gray[index + width - 1]
                + gray[index - width + 1] + 2 * gray[index + 1] + gray[index + width + 1];
            const gy = -gray[index - width - 1] - 2 * gray[index - width] - gray[index - width + 1]
                + gray[index + width - 1] + 2 * gray[index + width] + gray[index + width + 1];
            edges[index] = Math.min(255, Math.round(Math.hypot(gx, gy) / 4));
        }
    }
    tab.edgeMap = { url: tab.maskSourceUrl, width, height, edges };
    return tab.edgeMap;
}

function snapMaskPoint(tab, point) {
    if (!settings.maskSnap || !tab?.maskCanvas || !point) return point;
    const map = maskEdgeMap(tab);
    if (!map) return point;
    const displayWidth = Math.max(1, $("#mask-image").getBoundingClientRect().width);
    const scale = tab.maskCanvas.width / displayWidth;
    const radius = Math.max(3, Math.min(16, Math.round((Number($("#mask-size").value) || 40) * scale * 0.6)));
    const cx = Math.round(point.x);
    const cy = Math.round(point.y);
    let best = 0;
    let bx = cx;
    let by = cy;
    for (let y = Math.max(1, cy - radius); y <= Math.min(map.height - 2, cy + radius); y++) {
        for (let x = Math.max(1, cx - radius); x <= Math.min(map.width - 2, cx + radius); x++) {
            if ((x - cx) ** 2 + (y - cy) ** 2 > radius * radius) continue;
            const value = map.edges[y * map.width + x];
            if (value > best) { best = value; bx = x; by = y; }
        }
    }
    const here = map.edges[Math.max(0, Math.min(map.height - 1, cy)) * map.width
        + Math.max(0, Math.min(map.width - 1, cx))] || 0;
    if (best < 24 || best < here + 6) return point;
    // Pull most of the way to the edge, but leave the finger's intent visible.
    return { ...point, x: point.x + (bx - point.x) * 0.65, y: point.y + (by - point.y) * 0.65 };
}

let maskWarningTimer = 0;
function updateMaskWarning(tab = selected()) {
    const node = $("#mask-warning");
    if (!node) return;
    clearTimeout(maskWarningTimer);
    maskWarningTimer = setTimeout(() => {
        if (!tab?.maskCanvas || !maskDirty(tab) || tab.outpaint) {
            node.hidden = true;
            node.textContent = "";
            return;
        }
        const canvas = tab.maskCanvas;
        const width = canvas.width;
        const height = canvas.height;
        const data = canvas.getContext("2d").getImageData(0, 0, width, height).data;
        const step = Math.max(1, Math.floor(Math.sqrt(width * height / 200000)));
        let painted = 0;
        let border = 0;
        let total = 0;
        for (let y = 0; y < height; y += step) {
            for (let x = 0; x < width; x += step) {
                total++;
                if (data[(y * width + x) * 4 + 3] <= 32) continue;
                painted++;
                if (x < step || y < step || x >= width - step || y >= height - step) border++;
            }
        }
        const share = total ? painted / total : 0;
        let message = "";
        if (share > 0.62) {
            message = text("Vùng tô chiếm hơn 60% ảnh; AI có thể hiểu là vẽ lại gần như toàn bộ. Thu nhỏ vùng tô nếu chỉ muốn sửa một phần.",
                "The mask covers over 60% of the image; AI may redraw almost everything. Shrink the mask if you only want a local edit.");
        } else if (border > 0) {
            message = text("Vùng tô chạm mép ảnh; AI có thể hiểu là mở rộng khung. Co vùng tô nếu bạn chỉ muốn sửa bên trong.",
                "The mask touches the image edge; AI may read it as outpainting. Shrink the mask if the edit should stay inside.");
        } else if (share < 0.004) {
            message = text("Vùng tô rất nhỏ; nếu vật thể cần sửa lớn hơn, dùng + Giãn vùng tô hoặc Chạm vùng.",
                "The mask is very small; if the target object is larger, use + Expand mask or Tap region.");
        }
        node.hidden = !message;
        node.textContent = message;
    }, 220);
}

function invalidateMaskOverlay(tab) {
    if (tab) delete tab.overlay;
}

function renderMaskSummary() {
    const tab = selected();
    const summary = $("#mask-summary");
    if (!tab) return;
    summary.textContent = tab.outpaint
        ? text(`Mở rộng ${tab.outpaintRatio === "auto" ? "tự động" : tab.outpaintRatio}`, `Extend ${tab.outpaintRatio === "auto" ? "auto" : tab.outpaintRatio}`)
        : tab.protect && maskDirty(tab) ? text("Bảo vệ vùng tô", "Protected area")
            : maskDirty(tab) ? text("Đã tô vùng", "Region painted") : "";
    const toolName = text(...(MASK_TOOL_LABELS[maskPointer.tool] || MASK_TOOL_LABELS.move));
    $("#tools-summary").textContent = `${toolName} · ${settings.brush} px${tab.protect ? text(" · bảo vệ", " · protect") : ""}`;
    $("#strength-summary").textContent = `${tab.denoise}%${tab.vlmStrength ? " · VLM" : ""}`;
    $("#framing-summary").textContent = tab.outpaint
        ? text(`Mở rộng ${tab.outpaintRatio === "auto" ? "tự động" : tab.outpaintRatio}`, `Extend ${tab.outpaintRatio === "auto" ? "auto" : tab.outpaintRatio}`)
        : text("Giữ nguyên", "Original");
    $("#background-summary").textContent = tab.bgReplace ? text("Đã bật", "On") : text("Giữ nền", "Off");
    $("#mask-clear").disabled = !maskDirty(tab);
    $("#mask-undo").disabled = !tab.maskHistory?.length;
    $("#mask-redo").disabled = !tab.maskRedo?.length;
    $("#mask-shrink").disabled = !maskDirty(tab);
    $("#mask-grow").disabled = !maskDirty(tab);
    const refineState = $("#mask-refine-state");
    if (refineState && !maskPointer.active) refineState.textContent = maskCoverageLabel(tab);
    for (const id of ["#mask-shrink", "#mask-grow"]) {
        const button = $(id);
        button.disabled = false;
        button.classList.toggle("is-idle", !maskDirty(tab));
        button.setAttribute("aria-disabled", String(!maskDirty(tab)));
        button.title = maskDirty(tab)
            ? text("Nhấn để điều chỉnh 3 px", "Click to adjust by 3 px")
            : text("Tô một vùng trước", "Paint a region first");
    }
    const coverage = $("#mask-coverage");
    if (coverage && !maskPointer.active) coverage.textContent = maskDirty(tab)
        ? text(`Đã tô ~${maskCoverage(tab)}% ảnh · Co/Giãn nằm trong Công cụ`, `Painted ~${maskCoverage(tab)}% · Shrink/Expand live in Tools`)
        : text("Chưa tô vùng · mở Công cụ để Co/Giãn", "No paint yet · open Tools for Shrink/Expand");
    applyMaskToolUI();
    $("#mask-protect").checked = Boolean(tab.protect);
    $("#outpaint-enable").checked = Boolean(tab.outpaint);
    $("#outpaint-ratio").value = tab.outpaintRatio || "auto";
    $("#denoise-value").textContent = `${tab.denoise}%`;
    $("#denoise-percent").textContent = `${tab.denoise}%`;
    $("#denoise-slider").value = tab.denoise;
    const denoiseNumber = $("#denoise-number");
    if (document.activeElement !== denoiseNumber) denoiseNumber.value = tab.denoise;
    const noMask = !maskDirty(tab) && !tab.outpaint;
    const warning = $("#denoise-warning");
    warning.hidden = !(noMask && tab.denoise < 50);
    warning.textContent = warning.hidden ? "" : text("Không có mask và denoise dưới 50%: kết quả rất dễ gần như y nguyên ảnh gốc.", "No mask and denoise below 50%: the result will likely stay almost identical to the source.");
    $("#structure-lock").checked = Boolean(tab.structure);
    $("#subject-lock").checked = Boolean(tab.subject);
    const lineGuide = $("#line-guide");
    if (lineGuide) lineGuide.checked = Boolean(tab.lineGuide);
    const lightLock = $("#light-lock");
    if (lightLock) lightLock.checked = tab.lightLock !== false;
    const skinLock = $("#skin-lock");
    if (skinLock) skinLock.checked = tab.skinLock !== false;
    const garmentLock = $("#garment-lock");
    if (garmentLock) garmentLock.checked = tab.garmentLock !== false;
    $("#vlm-strength").checked = Boolean(tab.vlmStrength);
    $("#bg-replace").checked = Boolean(tab.bgReplace);
    $("#bg-prompt").value = tab.bgPrompt;
    renderCost();
    scheduleForecast();
}

function renderMask() {
    const tab = selected();
    $("#mask-section").hidden = !settings.featureMask;
    $("#framing-open").hidden = !settings.featureOutpaint;
    $("#mask-size").value = settings.brush;
    $("#mask-size-number").value = settings.brush;
    $("#mask-offset").checked = settings.offset;
    $("#mask-offset-size").value = settings.offsetSize || 34;
    $("#mask-offset-number").value = settings.offsetSize || 34;
    $("#mask-snap").checked = settings.maskSnap !== false;
    maskPointer.tool = tab.maskTool || "move";
    if (!maskDirty(tab) || tab.outpaint) $("#mask-warning").hidden = true;
    $("#outpaint-hint").hidden = !tab.outpaint;
    if (tab.outpaint) $("#outpaint-hint").textContent = outpaintHint(tab);
    layoutMaskCanvas();
    renderMaskSummary();
}

function outpaintHint(tab) {
    if (tab.mode === "sequence") return text("Mở rộng khung hình chỉ chạy ở chế độ Ghép ảnh; chế độ theo lượt sẽ tự chuyển sang Ghép.", "Outpainting runs in Combine mode; separate edits switch to Combine automatically.");
    const ratio = tab.outpaintRatio === "auto" ? text("đảo hướng ảnh", "the opposite orientation") : tab.outpaintRatio;
    return text(`AI sẽ vẽ tiếp viền quanh ảnh sang ${ratio}. Vùng mới tự động được mask, phần ảnh gốc giữ nguyên.`, `The AI fills the new border toward ${ratio}. The new area is masked automatically; the original image stays untouched.`);
}

function bindMask() {
    const canvas = $("#mask-canvas");
    const viewport = $("#mask-viewport");
    const image = $("#mask-image");
    document.querySelectorAll("[data-mask-tool]").forEach(button => button.addEventListener("click", () => {
        const tool = button.dataset.maskTool;
        // Picking a paint tool in the Tools sheet reveals the quick Brush/Eraser/Hand row above the canvas.
        selectMaskTool(tool, { reveal: tool === "brush" || tool === "erase", hint: true });
        if (tool === "brush" || tool === "erase") $("#tools-dialog").open && $("#tools-dialog").close();
    }));
    const bindRangeNumber = (rangeId, numberId, read, write, min, max, immediate = true) => {
        const range = $(rangeId);
        const number = $(numberId);
        const commit = value => {
            const clean = Math.max(min, Math.min(max, Math.round(Number(value) || min)));
            range.value = clean;
            number.value = clean;
            write(clean);
        };
        range.addEventListener("input", event => commit(event.target.value));
        number.addEventListener("change", event => commit(event.target.value));
        if (immediate) number.addEventListener("input", event => {
            if (event.target.value !== "" && Number.isFinite(Number(event.target.value))) write(Math.max(min, Math.min(max, Math.round(Number(event.target.value)))));
        });
    };
    bindRangeNumber("#mask-size", "#mask-size-number", () => settings.brush, value => {
        settings.brush = value;
        saveSettings();
        renderMaskSummary();
    }, 6, 160);
    bindRangeNumber("#mask-offset-size", "#mask-offset-number", () => settings.offsetSize, value => {
        settings.offsetSize = value;
        saveSettings();
    }, 0, 80);
    $("#mask-offset").addEventListener("change", event => {
        settings.offset = event.target.checked;
        saveSettings();
    });
    $("#mask-snap").addEventListener("change", event => {
        settings.maskSnap = event.target.checked;
        saveSettings();
    });
    $("#mask-shrink").addEventListener("click", () => adjustMaskedRegion(-1));
    $("#mask-grow").addEventListener("click", () => adjustMaskedRegion(1));
    $("#mask-protect").addEventListener("change", event => {
        const tab = selected();
        tab.protect = event.target.checked;
        paintMaskView();
        renderMaskSummary();
        save();
    });
    $("#mask-undo").addEventListener("click", undoMask);
    $("#mask-redo").addEventListener("click", redoMask);
    $("#mask-clear").addEventListener("click", clearMask);
    $("#outpaint-enable").addEventListener("change", event => {
        const tab = selected();
        tab.outpaint = event.target.checked;
        if (maskDirty(tab) && tab.mode === "sequence") tab.mode = "combine";
        save();
        render();
        $("#outpaint-hint").hidden = !tab.outpaint;
        if (tab.outpaint) $("#outpaint-hint").textContent = outpaintHint(tab);
    });
    $("#outpaint-ratio").addEventListener("change", event => {
        const tab = selected();
        tab.outpaintRatio = event.target.value;
        save();
        renderMaskSummary();
    });
    $("#denoise-slider").addEventListener("input", event => {
        const tab = selected();
        tab.denoise = Math.max(20, Math.min(100, Number(event.target.value)));
        $("#denoise-value").textContent = `${tab.denoise}%`;
        $("#denoise-percent").textContent = `${tab.denoise}%`;
        $("#denoise-number").value = tab.denoise;
        renderMaskSummary();
    });
    $("#denoise-slider").addEventListener("change", () => {
        save();
        $("#advanced-summary").textContent = summaryValue(selected());
    });
    $("#denoise-number").addEventListener("input", event => {
        const value = Number(event.target.value);
        if (!Number.isFinite(value)) return;
        const tab = selected();
        tab.denoise = Math.max(20, Math.min(100, Math.round(value)));
        $("#denoise-slider").value = tab.denoise;
        $("#denoise-value").textContent = `${tab.denoise}%`;
        $("#denoise-percent").textContent = `${tab.denoise}%`;
        renderMaskSummary();
    });
    $("#denoise-number").addEventListener("change", event => {
        const tab = selected();
        tab.denoise = Math.max(20, Math.min(100, Math.round(Number(event.target.value) || 100)));
        event.target.value = tab.denoise;
        $("#denoise-slider").value = tab.denoise;
        save();
        renderMaskSummary();
    });
    document.querySelectorAll("[data-denoise]").forEach(button => button.addEventListener("click", () => {
        const tab = selected();
        tab.denoise = Number(button.dataset.denoise);
        $("#denoise-slider").value = tab.denoise;
        $("#denoise-number").value = tab.denoise;
        $("#denoise-value").textContent = `${tab.denoise}%`;
        $("#denoise-percent").textContent = `${tab.denoise}%`;
        save();
        renderMaskSummary();
    }));
    $("#structure-lock").addEventListener("change", event => {
        const tab = selected();
        tab.structure = event.target.checked;
        save();
        renderMaskSummary();
    });
    $("#subject-lock").addEventListener("change", event => {
        const tab = selected();
        tab.subject = event.target.checked;
        save();
        renderMaskSummary();
    });
    $("#vlm-strength").addEventListener("change", event => {
        const tab = selected();
        tab.vlmStrength = event.target.checked;
        save();
        renderMaskSummary();
    });
    $("#bg-replace").addEventListener("change", event => {
        const tab = selected();
        tab.bgReplace = event.target.checked;
        save();
        renderMaskSummary();
    });
    $("#bg-prompt").addEventListener("input", event => {
        selected().bgPrompt = event.target.value;
        save();
    });
    $("#export-format").addEventListener("change", event => {
        settings.exportFormat = event.target.value;
        saveSettings();
        $("#set-export").value = settings.exportFormat;
    });
    $("#speed-mode").addEventListener("change", event => {
        const tab = selected();
        if (!tab) return;
        tab.speed = event.target.value;
        save();
        renderSpeedHint();
        renderMaskSummary();
        renderStatus();
    });
    image.addEventListener("load", () => scheduleMaskLayout());
    window.addEventListener("resize", () => scheduleMaskLayout());
    if (typeof ResizeObserver === "function") {
        // Fires when the section becomes visible again (direct → manual, tab switch,
        // tools expanded) and when the phone rotates, so the mask never stays tiny.
        const observer = new ResizeObserver(() => scheduleMaskLayout());
        observer.observe($("#mask-stage"));
        observer.observe($("#mask-viewport"));
    }
    image.addEventListener("dblclick", () => resetMaskZoom());
    $("#zoom-in").addEventListener("click", () => setMaskZoom(maskViewState().scale * 1.5));
    $("#zoom-out").addEventListener("click", () => setMaskZoom(maskViewState().scale / 1.5));
    $("#zoom-reset").addEventListener("click", resetMaskZoom);
    viewport.addEventListener("wheel", event => {
        if (!event.ctrlKey && !event.metaKey) return;
        event.preventDefault();
        const rect = viewport.getBoundingClientRect();
        setMaskZoom(maskViewState().scale * (event.deltaY < 0 ? 1.2 : 1 / 1.2),
            { x: event.clientX - rect.left, y: event.clientY - rect.top });
    }, { passive: false });

    const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
    const midpoint = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

    viewport.addEventListener("pointerdown", async event => {
        const tab = selected();
        if (!tab?.images.length || tab.busy) return;
        event.preventDefault();
        if (event.pointerType === "touch") {
            try { viewport.setPointerCapture(event.pointerId); } catch { /* synthetic pointer */ }
        }
        maskPointer.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
        showCursor(event);
        if (maskPointer.pointers.size === 2) {
            const [a, b] = [...maskPointer.pointers.values()];
            const view = maskViewState(tab);
            maskPointer.active = false;
            maskPointer.panning = null;
            maskPointer.pinch = {
                startDistance: Math.max(1, distance(a, b)),
                startScale: view.scale,
                startX: view.x,
                startY: view.y,
                center: midpoint(a, b),
            };
            return;
        }
        if (maskPointer.tool === "move") {
            const now = Date.now();
            if (now - maskPointer.lastTap < 320 && Math.hypot(event.clientX - maskPointer.lastTapX, event.clientY - maskPointer.lastTapY) < 30) {
                maskPointer.lastTap = 0;
                resetMaskZoom();
                return;
            }
            maskPointer.lastTap = now;
            maskPointer.lastTapX = event.clientX;
            maskPointer.lastTapY = event.clientY;
            const view = maskViewState(tab);
            maskPointer.panning = { startX: event.clientX, startY: event.clientY, originX: view.x, originY: view.y };
            canvas.style.cursor = "grabbing";
            return;
        }
        await ensureMaskCanvas(tab);
        if (!tab.maskCanvas) return;
        const point = maskPoint(event);
        if (!point) return;
        if (maskPointer.tool === "sam") {
            pushMaskHistory(tab);
            toolMask(tab, "sam", point);
            return;
        }
        pushMaskHistory(tab);
        if (maskPointer.tool === "tap") {
            floodMask(point);
            renderCost();
            save();
            scheduleMaskDraft(tab);
            return;
        }
        maskPointer.active = true;
        maskPointer.lastX = point.x;
        maskPointer.lastY = point.y;
        strokeMask(point, point, maskPointer.tool === "erase");
    });

    viewport.addEventListener("pointermove", event => {
        showCursor(event);
        if (maskPointer.pointers.has(event.pointerId)) maskPointer.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
        const tab = selected();
        if (!tab) return;
        if (maskPointer.pointers.size === 2 && maskPointer.pinch) {
            const [a, b] = [...maskPointer.pointers.values()];
            const view = maskViewState(tab);
            const ratio = distance(a, b) / maskPointer.pinch.startDistance;
            const next = Math.max(1, Math.min(6, maskPointer.pinch.startScale * ratio));
            const viewportRect = viewport.getBoundingClientRect();
            const centerX = viewportRect.width / 2;
            const centerY = viewportRect.height / 2;
            const mid = midpoint(a, b);
            const scaleRatio = next / maskPointer.pinch.startScale;
            view.x = maskPointer.pinch.startX + (mid.x - viewportRect.left - centerX - maskPointer.pinch.startX) * (1 - scaleRatio);
            view.y = maskPointer.pinch.startY + (mid.y - viewportRect.top - centerY - maskPointer.pinch.startY) * (1 - scaleRatio);
            view.scale = next;
            applyMaskTransform(tab);
            return;
        }
        if (maskPointer.panning) {
            const view = maskViewState(tab);
            view.x = maskPointer.panning.originX + (event.clientX - maskPointer.panning.startX);
            view.y = maskPointer.panning.originY + (event.clientY - maskPointer.panning.startY);
            applyMaskTransform(tab);
            return;
        }
        if (!maskPointer.active) return;
        const point = maskPoint(event);
        if (!point) return;
        event.preventDefault();
        strokeMask(point, { x: maskPointer.lastX, y: maskPointer.lastY }, maskPointer.tool === "erase");
        maskPointer.lastX = point.x;
        maskPointer.lastY = point.y;
    });

    const finishPointer = event => {
        maskPointer.pointers.delete(event.pointerId);
        if (event.pointerType !== "mouse") $("#mask-cursor").hidden = true;
        if (maskPointer.pointers.size < 2) maskPointer.pinch = null;
        if (maskPointer.panning) {
            maskPointer.panning = null;
            canvas.style.cursor = maskPointer.tool === "move" ? "grab" : "crosshair";
        }
        if (maskPointer.active) {
            maskPointer.active = false;
            renderMaskSummary();
            renderCost();
            $("#advanced-summary").textContent = summaryValue(selected());
            updateMaskWarning(selected());
            save();
            scheduleMaskDraft(selected());
        }
    };
    viewport.addEventListener("pointerup", finishPointer);
    viewport.addEventListener("pointercancel", finishPointer);
    window.addEventListener("pointerup", finishPointer);
    window.addEventListener("pointercancel", finishPointer);
    viewport.addEventListener("pointerleave", () => { if (!maskPointer.pointers.size) $("#mask-cursor").hidden = true; });
    viewport.addEventListener("contextmenu", event => event.preventDefault());
}

function showCursor(event) {
    const cursor = $("#mask-cursor");
    const viewport = $("#mask-viewport");
    if (!viewport) return;
    const rect = viewport.getBoundingClientRect();
    cursor.hidden = false;
    cursor.style.left = `${event.clientX - rect.left}px`;
    cursor.style.top = `${event.clientY - rect.top}px`;
    cursor.style.transform = settings.offset && event.pointerType !== "mouse"
        ? `translateY(-${settings.offsetSize || 34}px)` : "none";
}

/* ---------- Cost ---------- */
function estimateCredits(tab) {
    const budget = Math.max(1, (tab.resolution / 512) ** 2);
    let credits = 1.6 * budget;
    const speedFactor = tab.speed === "max" ? 2.4 : tab.speed === "fast" ? 1 : 1.35;
    credits *= speedFactor;
    if (maskDirty(tab)) credits *= 1.15;
    if (tab.outpaint) credits *= 1.3;
    if (tab.denoise < 100) credits *= 0.85 + tab.denoise / 400;
    credits += vlmRolesOn(tab) ? (settings.thinking ? 0.9 : 0.35) : 0;
    const count = tab.mode === "sequence" ? Math.max(1, tab.images.length) : 1;
    return Math.round(credits * count * 10) / 10;
}

function estimateSeconds(tab) {
    const base = tab.speed === "max" ? 840 : tab.speed === "fast" ? 96 : 170;
    const budget = (tab.resolution / 768) ** 2;
    let seconds = base * budget * (tab.denoise < 100 ? 0.8 + tab.denoise / 500 : 1);
    if (vlmRolesOn(tab)) seconds += settings.thinking ? 45 : 18;
    if (tab.mode === "sequence") seconds *= Math.max(1, tab.images.length);
    return Math.round(seconds);
}

function renderCost() {
    const tab = selected();
    const chip = $("#cost");
    if (!tab || !settings.showCost || !tab.images.length) { chip.hidden = true; return; }
    chip.hidden = false;
    chip.textContent = text(`≈ ${estimateCredits(tab)} credit · ~${duration(estimateSeconds(tab))}`,
        `≈ ${estimateCredits(tab)} credits · ~${duration(estimateSeconds(tab))}`);
    chip.title = text("Ước tính cục bộ: độ phân giải, chất lượng, mask, mở rộng, số vai VLM. Không phải chi phí dịch vụ.",
        "Local estimate: resolution, quality, mask, outpainting, VLM roles. Not a service charge.");
}

/* ---------- Preflight forecast ---------- */
const forecastCache = new Map();
let forecastTimer = null;
let forecastAbort = null;
let forecastClock = null;

function forecastPrompt(tab) {
    return (tab.prompt.trim() || backgroundPrompt(tab)).trim();
}
function forecastKey(tab) {
    return JSON.stringify({
        images: tab.images.map(image => image.url || image.name),
        prompt: forecastPrompt(tab),
        avoid: tab.avoid,
        mode: tab.mode,
        resolution: tab.resolution,
        speed: tab.speed,
        denoise: tab.denoise,
        mask: tab.maskCount > 0,
        maskRevision: tab.maskRevision || 0,
        protect: tab.protect,
        outpaint: tab.outpaint,
        ratio: tab.outpaintRatio,
        background: tab.bgReplace ? tab.bgPrompt : "",
        structure: tab.structure,
        subject: tab.subject,
        strength: tab.vlmStrength,
        groups: tab.extraGroups.map(group => [group.prompt, group.avoid, group.images.length]),
    });
}
function forecastEnabled() {
    const tab = selected();
    if (tab && tab.editMode && tab.editMode !== "manual") return false;
    // The forecast is a single lightweight VLM call and stays available even when
    // the analyst/planner/critic debate is switched off for this tab.
    return Boolean(settings.forecast && serverConfig.vlm_enabled !== false && serverConfig.forecast !== false);
}
function vlmRolesOn(tab) {
    return Boolean(tab && settings.vlm && tab.vlmRoles !== false);
}
function cancelForecast() {
    if (forecastTimer) clearTimeout(forecastTimer);
    forecastTimer = null;
    if (forecastAbort) {
        const { tabId } = forecastAbort;
        if (forecastCache.get(tabId)?.state === "loading") forecastCache.delete(tabId);
        forecastAbort.controller.abort();
    }
    forecastAbort = null;
    if (forecastClock) clearInterval(forecastClock);
    forecastClock = null;
}
function forecastConfidence(data) {
    if (data?.confidence == null) return "";
    return text(` · tin cậy ${Math.round(data.confidence * 100)}%`, ` · ${Math.round(data.confidence * 100)}% confidence`);
}
function renderForecast() {
    const card = $("#forecast-card");
    if (!card) return;
    const tab = selected();
    if (!tab) return;
    const enabled = forecastEnabled();
    card.hidden = !enabled;
    if (!enabled) return;
    const key = forecastKey(tab);
    const entry = forecastCache.get(tab.id);
    const prompt = forecastPrompt(tab);
    const meta = $("#forecast-meta");
    const summary = $("#forecast-summary");
    const changes = $("#forecast-changes");
    const risks = $("#forecast-risks");
    const riskList = $("#forecast-risk-list");
    const refresh = $("#forecast-refresh");
    let state = "idle";
    if (tab.busy) state = "running";
    else if (!tab.images.length) state = "idle";
    else if (!prompt) state = "idle";
    else if (entry?.state === "loading" && entry.key === key) state = "loading";
    else if (entry?.state === "done" && entry.key === key) state = "done";
    else if (entry && entry.key !== key) state = "stale";
    else if (entry?.state === "error" && entry.key === key) state = "error";
    card.dataset.state = state;
    refresh.disabled = state === "loading" || state === "running";
    changes.replaceChildren();
    riskList.replaceChildren();
    changes.hidden = true;
    risks.hidden = true;
    if (state === "running") {
        meta.textContent = text("Đang chạy lượt thật · tạm dừng dự đoán", "Running the real edit · forecast paused");
        summary.textContent = text("Kết quả thật đang được tạo trên GPU. Dự đoán sẽ trở lại sau khi lượt này xong.", "The real result is rendering on the GPU. The forecast returns when this run finishes.");
        return;
    }
    if (!tab.images.length) {
        meta.textContent = text("Cần ảnh gốc", "Waiting for a source image");
        summary.textContent = text("Thêm ảnh và mô tả thay đổi để xem trước kết quả có thể ra.", "Add an image and describe the change to preview the likely result.");
        return;
    }
    if (!prompt) {
        meta.textContent = text("Cần mô tả", "Waiting for a request");
        summary.textContent = text("Nhập yêu cầu chỉnh sửa để xem trước kết quả, rủi ro và mâu thuẫn thiết lập.", "Enter an edit request to preview the result, risks and setting conflicts.");
        return;
    }
    if (state === "loading") {
        const elapsed = Math.max(0, Math.round((Date.now() - entry.startedAt) / 1000));
        meta.textContent = text(`Đang dự đoán · ${elapsed}s / ~${entry.estimate}s`, `Forecasting · ${elapsed}s / ~${entry.estimate}s`);
        summary.textContent = text("Đang đọc ảnh gốc → so khớp prompt với mask, denoise, khóa và khung hình → ước lượng kết quả và rủi ro…",
            "Reading the source → checking the prompt against mask, denoise, locks and framing → estimating the result and risks…");
        return;
    }
    if (state === "error") {
        meta.textContent = text("Không dự đoán được", "Forecast failed");
        summary.textContent = text(`Không gọi được dự đoán: ${entry.error}. Chạm ↻ để thử lại, hoặc chạy bình thường.`,
            `Could not get a forecast: ${entry.error}. Tap ↻ to retry, or run normally.`);
        return;
    }
    if (state === "stale") {
        meta.textContent = text("Thiết lập đã đổi", "Settings changed");
        summary.textContent = text("Đang chờ phân tích lại theo yêu cầu mới.", "Waiting to analyze the updated request.");
        return;
    }
    if (state === "done") {
        const data = entry.data;
        summary.textContent = data.prediction || text("Không có mô tả dự đoán.", "No forecast text.");
        meta.textContent = text(`Dự đoán · ${duration((data.duration_ms || 0) / 1000)}${forecastConfidence(data)}`,
                `Forecast · ${duration((data.duration_ms || 0) / 1000)}${forecastConfidence(data)}`);
        if (data.changes?.length) {
            changes.hidden = false;
            for (const value of data.changes) {
                const tag = document.createElement("span");
                tag.className = "forecast-tag";
                tag.textContent = value;
                changes.append(tag);
            }
        }
        if (data.risks?.length) {
            risks.hidden = false;
            for (const value of data.risks) {
                const item = document.createElement("li");
                item.textContent = value;
                riskList.append(item);
            }
        }
        return;
    }
    meta.textContent = text("Chưa phân tích", "Not analyzed");
    summary.textContent = text("Thay đổi prompt hoặc thiết lập để nhận dự đoán kết quả trước khi chạy.", "Change the prompt or settings to get a forecast before running.");
}
function scheduleForecast(delay = 1600) {
    const card = $("#forecast-card");
    if (!card) return;
    if (forecastTimer) clearTimeout(forecastTimer);
    forecastTimer = null;
    const tab = selected();
    if (!forecastEnabled() || !tab || tab.busy) {
        renderForecast();
        return;
    }
    renderForecast();
    forecastTimer = setTimeout(() => {
        forecastTimer = null;
        runForecast();
    }, delay);
}
async function runForecast() {
    const tab = selected();
    if (!tab || tab.busy || !forecastEnabled()) return renderForecast();
    if (document.visibilityState !== "visible") return;
    const prompt = forecastPrompt(tab);
    if (!prompt || !tab.images.length) return renderForecast();
    const key = forecastKey(tab);
    const current = forecastCache.get(tab.id);
    if (current?.key === key && (current.state === "loading" || current.state === "done")) return renderForecast();
    cancelForecast();
    const controller = new AbortController();
    forecastAbort = { controller, tabId: tab.id };
    forecastCache.set(tab.id, { state: "loading", key, startedAt: Date.now(), estimate: 20, tabId: tab.id });
    renderForecast();
    forecastClock = setInterval(() => {
        if (selected()?.id === tab.id) renderForecast();
    }, 500);
    try {
        if (!tab.images[0].uploaded) await uploadImages([tab.images[0]]);
        if (controller.signal.aborted) return;
        let overlay = null;
        try { overlay = await maskOverlay(tab); } catch { overlay = null; }
        if (controller.signal.aborted) return;
        const response = await fetch("/mobile/vlm-forecast", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            signal: controller.signal,
            body: JSON.stringify({
                image: overlay || tab.images[0].uploaded,
                prompt,
                options: jobOptions(tab),
                technical: {
                    denoise: tab.denoise,
                    speed: tab.speed,
                    resolution: tab.resolution,
                    mask: maskDirty(tab),
                    outpaint: tab.outpaint,
                    protect: tab.protect,
                },
            }),
        });
        const data = await response.json();
        if (!response.ok || !data.available) throw new Error(data.error || text(`Máy chủ trả lỗi ${response.status}`, `Server returned error ${response.status}`));
        if (controller.signal.aborted) return;
        forecastCache.set(tab.id, { state: "done", key, data, tabId: tab.id });
    } catch (error) {
        if (controller.signal.aborted || error.name === "AbortError") return;
        forecastCache.set(tab.id, { state: "error", key, error: error.message, tabId: tab.id });
    } finally {
        if (forecastAbort?.controller === controller) {
            forecastAbort = null;
            if (forecastClock) clearInterval(forecastClock);
            forecastClock = null;
        }
        if (tab.id === selectedId) renderForecast();
    }
}

/* ---------- Status / results ---------- */
function renderStatus() {
    const tab = selected();
    document.body.classList.toggle('studio-running', !!tab.busy);
    $("#status").textContent = localizeStatus(tab.status);
    $("#result-state").textContent = localizeStatus(tab.state);
    $("#run").disabled = tab.busy;
    const sequential = tab.mode === "sequence";
    const hideProgress = Boolean(tab.progressHidden);
    // The Album Engine's two cancel buttons only exist in separate-edit mode;
    // Combine keeps the single Stop button so the old flow and tests stay intact.
    // Hiding progress now also hides the Run button and both album cancel
    // buttons, leaving only "Show progress" so the bar stays calm.
    $("#run").hidden = hideProgress;
    $("#stop-run").hidden = !tab.busy || hideProgress || sequential;
    const skipButton = $("#skip-run");
    if (skipButton) skipButton.hidden = !(tab.busy && sequential && !hideProgress);
    const hardButton = $("#hard-stop");
    if (hardButton) {
        hardButton.hidden = !(tab.busy && sequential && !hideProgress);
        if (hardButton.hidden) hardButton.textContent = text("DỪNG TẤT CẢ", "HARD STOP");
    }
    const progressToggle = $("#progress-toggle");
    progressToggle.hidden = !(tab.busy || tab.progressHidden);
    progressToggle.textContent = tab.progressHidden
        ? text("Hiện tiến độ", "Show progress") : text("Ẩn tiến độ", "Hide progress");
    $("#progress-details").hidden = hideProgress;
    const hasImages = tab.images.length > 0;
    const hasPrompt = tab.prompt.trim().length > 0 || tab.bgReplace;
    let label;
    if (tab.busy) {
        // Hiding the progress strip also hides every running cue, including the
        // "Processing n/n" label and the Stop button, so the bar stays calm.
        label = hideProgress ? text("Chạy chỉnh sửa", "Run edit")
            : text(`Đang xử lý ${tab.mode === "sequence" ? tab.results.filter(result => result?.url).length : 0}/${tab.totalRounds || 1}`, `Processing ${tab.mode === "sequence" ? tab.results.filter(result => result?.url).length : 0}/${tab.totalRounds || 1}`);
    } else if (!hasImages) {
        label = text("Thêm ảnh để bắt đầu", "Add images to start");
    } else if (!hasPrompt) {
        label = text("Nhập yêu cầu", "Enter a request");
    } else if (tab.mode === "sequence") {
        label = text(`Chạy ${tab.images.length} lượt`, `Edit ${tab.images.length} images`);
    } else {
        label = text("Chạy chỉnh sửa", "Run edit");
    }
    $("#run").textContent = label;
    $("#run").classList.toggle("is-muted", !tab.busy && (!hasImages || !hasPrompt));
    const panel = $("#progress-panel");
    panel.hidden = !tab.busy;
    $("#progress-stage").textContent = localizeStatus(tab.stage || (tab.result ? "Hoàn tất" : "Đang chuẩn bị"));
    $("#progress-percent").textContent = tab.percent == null ? "--" : `${tab.percent}%`;
    $("#progress-bar").hidden = tab.percent == null;
    $("#progress-bar").value = tab.percent || 0;
    $("#progress-elapsed").textContent = tab.startedAt ? text(`Đã chạy ${duration((Date.now() - tab.startedAt) / 1000)}`, `Elapsed ${duration((Date.now() - tab.startedAt) / 1000)}`) : "";
    $("#progress-remaining").textContent = localizeStatus(tab.remaining);
    const chip = $("#server-chip");
    chip.dataset.state = serverOnline ? "online" : "offline";
    chip.title = serverOnline
        ? text(`Máy chủ online${serverVram.used != null ? ` · VRAM ${serverVram.used}/${serverVram.total} GB` : ""}`, `Server online${serverVram.used != null ? ` · VRAM ${serverVram.used}/${serverVram.total} GB` : ""}`)
        : text("Máy chủ offline · chạm để thử lại", "Server offline · tap to retry");
    $("#server-label").textContent = serverOnline
        ? (serverVram.used != null ? `${serverVram.used}/${serverVram.total} GB` : text("Online", "Online"))
        : text("Offline", "Offline");
    renderVlmTrigger();
    renderCost();
    renderForecast();
}

function renderResult() {
    const tab = selected();
    $("#result-empty").hidden = Boolean(tab.result);
    $("#result-view").hidden = !tab.result;
    const resultList = $("#result-list");
    resultList.hidden = !(tab.mode === "sequence" && tab.results.some(Boolean));
    resultList.replaceChildren();
    if (tab.mode === "sequence") tab.results.forEach((result, index) => {
        if (!result) return;
        if (result.error) {
            const error = document.createElement("div");
            error.className = "result-error";
            error.textContent = text(`Ảnh ${index + 1}: ${result.error}`, `Image ${index + 1}: ${localizeStatus(result.error)}`);
            resultList.append(error);
            return;
        }
        const button = document.createElement("button");
        button.type = "button";
        button.className = "result-item" + (tab.resultIndex === index ? " selected" : "");
        const thumbnail = document.createElement("img");
        thumbnail.src = result.displayUrl || result.url;
        thumbnail.alt = "";
        const label = document.createElement("span");
        label.textContent = text(`Ảnh ${index + 1}`, `Image ${index + 1}`);
        button.append(thumbnail, label);
        button.addEventListener("click", () => {
            tab.resultIndex = index;
            tab.result = result;
            tab.before = inputURL(tab.images[index].uploaded);
            tab.view = "after";
            renderResult();
            save();
        });
        resultList.append(button);
    });
    if (!tab.result) return;
    $("#download").href = tab.result.displayUrl || tab.result.url;
    $("#download").download = tab.result.filename;
    $("#download").textContent = text("Tải ảnh về", "Download image");
    const ready = (tab.results || []).filter(result => result?.url && !result.error).length;
    const downloadAll = $("#download-all");
    downloadAll.hidden = ready < 2;
    downloadAll.textContent = text(`Tải tất cả ${ready} ảnh về (ZIP)`, `Download all ${ready} images (ZIP)`);
    const downloadAllPhotos = $("#download-all-photos");
    if (downloadAllPhotos) {
        downloadAllPhotos.hidden = ready < 2;
        downloadAllPhotos.textContent = text(`Tải tất cả về Ảnh (Không nén ZIP)`, `Download all to Photos (no ZIP)`);
    }
    const downloadAlbum = $("#download-album");
    if (downloadAlbum) {
        const inBatch = tab.mode === "sequence" && (tab.states || []).some(state => state === "done");
        downloadAlbum.hidden = !inBatch;
        if (inBatch) downloadAlbum.textContent = text("Tải đợt hiện tại (ZIP)", "Download current batch (ZIP)");
    }
    $(".compare button[data-view=before]").disabled = !tab.before;
    const splitToggle = $("#split-toggle");
    if (splitToggle) {
        splitToggle.hidden = !tab.before;
        splitToggle.setAttribute("aria-pressed", String(Boolean(tab.split)));
    }
    selectView(tab.view, true);
    renderSplit();
    applyResultTransform(tab);
}

/* ---------- VLM reasoning ---------- */
const vlmCache = new Map();
const vlmErrors = new Map();
const vlmTimers = new Map();
let vlmDialogOpen = false;

function traceTargets(tab) {
    return Array.isArray(tab.traceTargets) ? tab.traceTargets : [];
}

function activeTraceTarget(tab) {
    const targets = traceTargets(tab);
    if (!targets.length) return null;
    if (tab.mode === "sequence" && tab.resultIndex != null) {
        const match = targets.find(target => target.index === tab.resultIndex);
        if (match) return match;
    }
    for (let index = targets.length - 1; index >= 0; index--) {
        if (vlmCache.get(targets[index].id)?.available) return targets[index];
    }
    return targets[0];
}

function vlmState(tab) {
    if (!vlmRolesOn(tab)) return "off";
    const target = activeTraceTarget(tab);
    const data = target ? vlmCache.get(target.id) : null;
    if (data?.available) return data.status === "running" ? "running" : data.status === "error" ? "error" : "done";
    if (tab.vlmStatus && tab.vlmStatus !== "idle") return tab.vlmStatus;
    return target ? (tab.busy ? "running" : "unavailable") : "idle";
}

function vlmStateLabel(tab, state) {
    if (state === "done") {
        const target = activeTraceTarget(tab);
        const data = target ? vlmCache.get(target.id) : null;
        const count = data?.roles?.length || 1;
        return text(`${count} vai · xong`, `${count} roles · done`);
    }
    return {
        idle: text("Chưa chạy", "Not run"),
        running: text("Đang suy luận", "Reasoning"),
        error: text("VLM lỗi", "VLM error"),
        unavailable: text("Không có dữ liệu", "No trace"),
        off: text("3 vai đang tắt", "3 roles off"),
    }[state] || "";
}

function renderVlmTrigger() {
    const tab = selected();
    const state = vlmState(tab);
    $("#vlm-status").textContent = vlmStateLabel(tab, state);
    $("#vlm-status").dataset.state = state;
    const chip = $("#vlm-open-result");
    chip.hidden = traceTargets(tab).length === 0;
    chip.dataset.state = state;
    chip.title = text("Xem suy luận của 3 vai VLM", "View the three VLM roles");
    chip.setAttribute("aria-label", chip.title);
}

function vlmElement(tag, className, content) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (content != null) node.textContent = content;
    return node;
}

async function fetchTrace(promptId) {
    let response;
    try {
        response = await fetch(`/mobile/vlm-trace?${new URLSearchParams({ prompt_id: promptId })}`, { cache: "no-store" });
    } catch {
        vlmErrors.set(promptId, text("Mất kết nối tới laptop. Đang thử lại.", "Cannot reach the laptop. Retrying."));
        throw new Error("offline");
    }
    if (response.status === 404) {
        const message = text("Cần khởi động lại ComfyUI để bật xem suy luận.", "Restart ComfyUI to enable the reasoning view.");
        vlmErrors.set(promptId, message);
        throw new Error(message);
    }
    if (!response.ok) {
        const message = text(`Máy chủ trả lỗi ${response.status}`, `Server returned error ${response.status}`);
        vlmErrors.set(promptId, message);
        throw new Error(message);
    }
    const data = await response.json();
    if (data.available === false && typeof data.enabled === "boolean") serverConfig = { ...serverConfig, vlm_enabled: data.enabled, vlm_thinking: data.thinking !== false };
    vlmErrors.delete(promptId);
    if (data.available) {
        const previous = vlmCache.get(promptId);
        // A freshly submitted prompt can briefly report an empty role list while the
        // server copies the analysis trace over; keep the content we already showed.
        if (previous?.roles?.length && !data.roles?.length) {
            data = { ...data, roles: previous.roles, final_prompt: data.final_prompt || previous.final_prompt };
        }
        vlmCache.set(promptId, data);
    }
    return data;
}

function updateVlmState(tab) {
    const targets = traceTargets(tab);
    const traces = targets.map(target => vlmCache.get(target.id)).filter(data => data?.available);
    let state;
    if (!vlmRolesOn(tab)) state = "off";
    else if (traces.some(data => data.status === "running")) state = "running";
    else if (tab.busy && tab.vlmExpected && tab.percent == null) state = "running";
    else if (traces.some(data => data.status === "done")) state = "done";
    else if (traces.some(data => data.status === "error")) state = "error";
    else if (targets.length) state = "unavailable";
    else state = "idle";
    tab.vlmStatus = state;
    if (tab.id === selectedId) renderVlmTrigger();
}

function stopTraceWatch(tabId) {
    const timer = vlmTimers.get(tabId);
    if (timer) clearTimeout(timer);
    vlmTimers.delete(tabId);
}

function watchTraces(tab, delay = 900) {
    stopTraceWatch(tab.id);
    const tick = async () => {
        vlmTimers.delete(tab.id);
        if (!tabs.some(item => item.id === tab.id)) return;
        const targets = traceTargets(tab);
        if (!targets.length) {
            if (tab.busy) vlmTimers.set(tab.id, setTimeout(tick, delay));
            return;
        }
        let pending = false;
        let changed = false;
        await Promise.all(targets.map(async target => {
            let data = vlmCache.get(target.id);
            if (!data || data.status === "running" || tab.busy) {
                const before = JSON.stringify(data || null);
                try { data = await fetchTrace(target.id); }
                catch { data = null; }
                if (JSON.stringify(data || null) !== before) changed = true;
            }
            if (!data?.available) { if (tab.busy) pending = true; return; }
            if (data.status === "running") pending = true;
        }));
        updateVlmState(tab);
        if (vlmDialogOpen && tab.id === selectedId && changed) renderVlmContent();
        // Keep polling for the whole run, also after the trace is complete: the final
        // prompt and status still arrive from the server while sampling.
        if (tab.busy && (pending || vlmDialogOpen)) vlmTimers.set(tab.id, setTimeout(tick, delay));
    };
    vlmTimers.set(tab.id, setTimeout(tick, delay));
}

async function refreshTraces(tab) {
    const targets = traceTargets(tab);
    if (!targets.length) return;
    await Promise.all(targets.map(target => {
        const data = vlmCache.get(target.id);
        return data && data.status !== "running" ? null : fetchTrace(target.id).catch(() => null);
    }));
    updateVlmState(tab);
    if (vlmDialogOpen && tab.id === selectedId) renderVlmContent(true);
}

function formatTraceTime(ms) {
    return ms >= 1000 ? `${(ms / 1000).toFixed(1)}s` : `${Math.max(0, Math.round(ms))} ms`;
}

function vlmPill(label, tone) {
    return vlmElement("span", `vlm-pill${tone ? ` ${tone}` : ""}`, label);
}

function renderVlmMeta(meta, data) {
    meta.replaceChildren();
    if (!data?.available) { meta.hidden = true; return; }
    meta.hidden = false;
    if (data.status === "error") meta.append(vlmPill(text("Lỗi", "Error"), "danger"));
    else if (data.status === "running") meta.append(vlmPill(text("Đang chạy", "Running"), "running"));
    else meta.append(vlmPill(text("Hoàn tất", "Complete"), "done"));
    if (data.translated) meta.append(vlmPill(text("Đã dịch", "Translated"), "done"));
    if (data.preset && data.preset !== "balanced") meta.append(vlmPill(text(`Preset ${data.preset}`, `Preset ${data.preset}`), "muted"));
    if (data.model) meta.append(vlmPill(data.model));
    if (data.duration_ms) meta.append(vlmPill(formatTraceTime(data.duration_ms)));
    meta.append(vlmPill(data.style === "2d" ? "2D" : text("Thực tế", "Realistic")));
    if (data.denoise) meta.append(vlmPill(text(`Đề xuất ${Math.round(data.denoise * 100)}%`, `Suggests ${Math.round(data.denoise * 100)}%`)));
    if (data.lineart) meta.append(vlmPill(text("Có lineart", "Lineart ref")));
    if (data.thinking === false) meta.append(vlmPill(text("1 vai", "1 role"), "muted"));
}

function addTraceField(card, label, value, tone) {
    if (!value) return;
    const field = vlmElement("div", `vlm-field${tone ? ` ${tone}` : ""}`);
    field.append(vlmElement("span", "vlm-field-label", label));
    field.append(vlmElement("p", "vlm-field-text", value));
    card.append(field);
}

function addTraceList(card, label, items, tone) {
    if (!Array.isArray(items) || !items.length) return;
    const field = vlmElement("div", `vlm-field${tone ? ` ${tone}` : ""}`);
    field.append(vlmElement("span", "vlm-field-label", label));
    const list = vlmElement("ul", "vlm-tags");
    for (const item of items) list.append(vlmElement("li", null, item));
    field.append(list);
    card.append(field);
}

function planChanges(draft, finalPlan) {
    if (!draft || !finalPlan) return [];
    const changes = [];
    if ((draft.intent || "") !== (finalPlan.intent || "")) {
        changes.push({ label: text("Ý định", "Intent"), before: draft.intent || "—", after: finalPlan.intent || "—" });
    }
    if ((draft.editing_plan || "") !== (finalPlan.editing_plan || "")) {
        changes.push({ label: text("Kế hoạch", "Plan"), before: draft.editing_plan || "—", after: finalPlan.editing_plan || "—" });
    }
    for (const key of ["preserve", "avoid"]) {
        const before = new Set(draft[key] || []);
        const after = new Set(finalPlan[key] || []);
        const added = [...after].filter(item => !before.has(item));
        const removed = [...before].filter(item => !after.has(item));
        if (added.length || removed.length) {
            changes.push({ label: key === "preserve" ? text("Cần giữ", "Preserve") : text("Cần tránh", "Avoid"), added, removed });
        }
    }
    return changes;
}

function traceDetails(card, label, value, key) {
    const details = vlmElement("details", "vlm-detail");
    details.dataset.key = key || label;
    details.append(vlmElement("summary", null, label));
    details.append(vlmElement("pre", null, value || text("Không có dữ liệu cho vai này.", "No data for this role.")));
    card.append(details);
}

function renderTraceRole(entry, plannerParsed, index = 0) {
    const known = {
        analyst: [text("Phân tích ảnh", "Reads the image"), "1"],
        planner: [text("Lập kế hoạch", "Writes the edit plan"), "2"],
        critic: [text("Phản biện và sửa", "Challenges and fixes"), "3"],
        translator: [text("Dịch sang tiếng Anh", "Translates to English"), "T"],
    };
    const meta = known[entry.role] || [entry.role, "•"];
    const card = vlmElement("article", `vlm-role role-${entry.role} state-${entry.status}`);
    card.dataset.role = entry.role;
    card.dataset.roleIndex = String(index);
    const head = vlmElement("header", "vlm-role-head");
    const identity = vlmElement("div", "vlm-role-id");
    identity.append(vlmElement("span", "vlm-role-number", meta[1]));
    const name = vlmElement("div", "vlm-role-name");
    name.append(vlmElement("strong", null, entry.role.charAt(0).toUpperCase() + entry.role.slice(1)));
    name.append(vlmElement("span", null, meta[0]));
    identity.append(name);
    head.append(identity);
    const badges = vlmElement("div", "vlm-role-badges");
    if (entry.status === "running") badges.append(vlmPill(text("Đang chạy", "Running"), "running"));
    else if (entry.status === "error") badges.append(vlmPill(text("Lỗi", "Error"), "danger"));
    else badges.append(vlmPill(text("Xong", "Done"), "done"));
    if (entry.ms) badges.append(vlmPill(formatTraceTime(entry.ms)));
    head.append(badges);
    card.append(head);

    if (entry.status === "error") {
        addTraceField(card, text("Không hoàn tất", "Did not finish"), entry.error || text("Vai này bị bỏ qua và pipeline dùng vai kế tiếp.", "This role was skipped and the pipeline continued."), "warn");
    }
    const parsed = entry.parsed;
    if (parsed) {
        if (entry.role === "analyst") {
            addTraceField(card, text("Phong cách", "Style"), parsed.style === "2d" ? text("2D / anime", "2D / anime") : text("Thực tế", "Realistic"));
            addTraceField(card, text("Bối cảnh", "Scene"), parsed.scene);
            addTraceField(card, text("Mục tiêu", "Target"), parsed.target, "accent");
            addTraceList(card, text("Thuộc tính", "Attributes"), parsed.attributes);
            addTraceList(card, text("Cần giữ", "Preserve"), parsed.preserve, "preserve");
            addTraceList(card, text("Chưa rõ", "Ambiguities"), parsed.ambiguities, "warn");
            addTraceField(card, text("Rủi ro", "Risk"), parsed.risk, "warn");
        } else if (entry.role === "translator") {
            addTraceField(card, text("Bản dịch", "Translation"), entry.output, "accent");
        } else {
            addTraceField(card, text("Ý định", "Intent"), parsed.intent);
            addTraceField(card, text("Kế hoạch", "Plan"), parsed.editing_plan, "accent");
            addTraceField(card, text("Mô tả nội bộ · không gửi Qwen", "Internal description · not sent"), parsed.visual_prompt, "internal");
            addTraceList(card, text("Cần giữ", "Preserve"), parsed.preserve, "preserve");
            addTraceList(card, text("Cần tránh", "Avoid"), parsed.avoid, "avoid");
            if (entry.role === "critic") {
                const changes = planChanges(plannerParsed, parsed);
                if (changes.length) {
                    const diff = vlmElement("div", "vlm-diff");
                    diff.append(vlmElement("span", "vlm-field-label", text("Critic đã sửa", "Critic changed")));
                    for (const change of changes) {
                        const row = vlmElement("div", "vlm-diff-row");
                        row.append(vlmElement("strong", null, change.label));
                        if (change.before !== undefined) {
                            row.append(vlmElement("span", "vlm-diff-before", change.before));
                            row.append(vlmElement("span", "vlm-diff-after", change.after));
                        }
                        if (change.added?.length) row.append(vlmElement("span", "vlm-diff-add", `+ ${change.added.join("; ")}`));
                        if (change.removed?.length) row.append(vlmElement("span", "vlm-diff-remove", `− ${change.removed.join("; ")}`));
                        diff.append(row);
                    }
                    card.append(diff);
                }
            }
        }
    }
    traceDetails(card, text("Đầu vào của vai này", "Input to this role"), entry.input, "input");
    traceDetails(card, text("Thinking nội bộ", "Internal thinking"), entry.reasoning, "reasoning");
    traceDetails(card, text("Phản hồi gốc", "Raw response"), entry.output || (entry.parsed ? JSON.stringify(entry.parsed, null, 2) : ""), "output");
    return card;
}

function renderVlmEmpty(tab, target) {
    const empty = $("#vlm-empty");
    const strong = $("#vlm-empty-title") || empty.querySelector("strong");
    const note = $("#vlm-empty-note") || empty.querySelector("span:last-child");
    const nowButton = $("#vlm-analyze-now");
    const state = vlmState(tab);
    empty.dataset.state = state;
    const direct = tab.editMode === "direct";
    const rolesOn = vlmRolesOn(tab);
    // "Analyze VLM now" is available whenever there is an image + prompt on an
    // idle tab; it runs the 3 roles in place instead of leaving a blank box.
    const canAnalyze = !tab.busy && tab.images.length > 0 &&
        Boolean((tab.prompt || "").trim() || tab.bgReplace) && !direct;
    if (nowButton) nowButton.hidden = !canAnalyze;
    if (direct) {
        strong.textContent = text("Đang ở chế độ Trực tiếp (D)", "Direct (D) mode is on");
        note.textContent = text("Chế độ Trực tiếp bỏ qua VLM. Bấm “Phân tích VLM ngay” để chạy phân tích tại chỗ, hoặc chuyển sang Thủ công (M).",
            "Direct mode skips VLM. Tap “Analyze VLM now” to run it here, or switch to Manual (M).");
        return;
    }
    if (!rolesOn) {
        strong.textContent = text("3 vai VLM đang tắt", "The 3 VLM roles are off");
        note.textContent = text("Qwen chỉ nhận prompt của bạn. Bấm “Phân tích VLM ngay” để chạy 3 vai cho lượt này; dự đoán kết quả vẫn chạy độc lập.",
            "Qwen receives only your prompt. Tap “Analyze VLM now” to run the 3 roles for this run; the forecast stays independent.");
        return;
    }
    if (!target) {
        strong.textContent = text("Chưa có suy luận", "No reasoning yet");
        note.textContent = text("Chạy một lượt hoặc bấm “Phân tích VLM ngay” để xem analyst, planner và critic cùng phân tích ảnh.",
            "Run an edit or tap “Analyze VLM now” to see the analyst, planner and critic work through the image.");
        return;
    }
    const error = vlmErrors.get(target.id);
    if (error) {
        strong.textContent = text("Không tải được suy luận", "Could not load the reasoning");
        note.textContent = error;
        return;
    }
    if (state === "running" || tab.busy) {
        strong.textContent = text("Đang đọc suy luận...", "Reading the reasoning...");
        note.textContent = text("Các vai VLM đang phân tích ảnh và phản biện kế hoạch. Nội dung sẽ hiện ngay khi xong.", "The VLM roles are analyzing the image and reviewing the plan. Content appears as soon as it is ready.");
        return;
    }
    strong.textContent = text("Không có suy luận cho lượt này", "No reasoning for this run");
    note.textContent = serverConfig.vlm_enabled
        ? text("VLM có thể đã bị bỏ qua do lỗi, quá thời gian hoặc lượt chạy cũ hơn lần khởi động ComfyUI gần nhất. Bấm “Phân tích VLM ngay” để thử lại.",
            "The VLM may have been skipped by a failure, timeout, or a run older than the last ComfyUI restart. Tap “Analyze VLM now” to retry.")
        : text("VLM đang tắt bằng LCIM_VLM_ENABLED=0.", "The VLM is disabled with LCIM_VLM_ENABLED=0.");
}

/* Run the 3 VLM roles in place from the reasoning sheet, so an empty panel is
   never a dead end. It reuses the analyze route and the trace cache. */
async function analyzeVlmNow() {
    const tab = selected();
    if (!tab || tab.busy || !tab.images.length) return;
    const image = tab.images[0];
    const button = $("#vlm-analyze-now");
    if (!image.uploaded) {
        try { await uploadImages([image]); } catch (error) { toast(text(`Tải ảnh lỗi: ${error.message}`, `Upload failed: ${error.message}`)); return; }
    }
    if (button) { button.disabled = true; button.textContent = text("Đang phân tích…", "Analyzing…"); }
    try {
        let overlay = null;
        try { overlay = await maskOverlay(tab); } catch { overlay = null; }
        const analysisId = crypto.randomUUID();
        const data = await postMobile("vlm-analyze", {
            image: overlay || image.uploaded,
            reference_images: await planningReferences(tab),
            prompt: tab.prompt.trim() || backgroundPrompt(tab),
            options: jobOptions(tab),
            analysis_id: analysisId,
        });
        if (data.trace) vlmCache.set(analysisId, { ...data.trace, prompt_id: data.trace.prompt_id || analysisId });
        if (!Array.isArray(tab.traceTargets)) tab.traceTargets = [];
        if (!tab.traceTargets.some(target => target.id === analysisId)) {
            tab.traceTargets.push({ index: tab.traceTargets.length, id: analysisId });
        }
        tab.vlmTargetId = analysisId;
        if (data.denoise && tab.vlmStrength) tab.denoise = Math.max(20, Math.min(100, Math.round(data.denoise * 100)));
        save();
        updateVlmState(tab);
        renderVlmContent(true);
        toast(data.fallback ? text("VLM chưa có kết quả. Đã dùng hướng dẫn cục bộ.", "Using local instructions because the VLM returned no plan.") : text("Đã phân tích VLM cho lượt này.", "VLM analysis finished for this run."));
    } catch (error) {
        toast(text(`Không phân tích được: ${error.message}`, `Could not analyze: ${error.message}`));
    } finally {
        if (button) { button.disabled = false; button.textContent = text("Phân tích VLM ngay", "Analyze VLM now"); }
    }
}

function openDetailsByKey(cards, openKeys, compact) {
    if (compact) return;
    for (const card of cards) {
        for (const details of card.querySelectorAll("details.vlm-detail")) {
            const key = `${card.dataset.roleIndex}:${details.dataset.key}`;
            details.open = openKeys.has(key);
        }
    }
}

function collectOpenKeys(container) {
    const keys = new Set();
    container.querySelectorAll(".vlm-role").forEach(card => {
        card.querySelectorAll("details.vlm-detail").forEach(details => {
            if (details.open) keys.add(`${card.dataset.roleIndex}:${details.dataset.key}`);
        });
    });
    return keys;
}

function renderVlmContent(force = false) {
    if (!vlmDialogOpen) return;
    const tab = selected();
    const targets = traceTargets(tab);
    let target = targets.find(item => item.id === tab.vlmTargetId) || activeTraceTarget(tab);
    let data = target ? vlmCache.get(target.id) : null;
    // While a new job starts, its prompt_id has no server trace yet. Keep showing the
    // analysis that already ran instead of collapsing the panel to "reading".
    if (!data?.available && tab.busy && tab.traceFallback && vlmRolesOn(tab)) {
        data = tab.traceFallback;
        target = target || { id: tab.traceFallback.prompt_id || "", index: 0 };
    }
    tab.vlmTargetId = target?.id || null;
    const key = `${target?.id || ""}:${data?.status || ""}:${JSON.stringify(data?.roles || [])}:${data?.final_prompt?.length || 0}:${language}:${settings.compact}`;
    if (!force && key === lastVlmKey) return;
    lastVlmKey = key;

    const targetRow = $("#vlm-targets");
    const previousTarget = tab.vlmTargetId;
    targetRow.replaceChildren();
    targetRow.hidden = targets.length < 2;
    for (const item of targets) {
        const button = vlmElement("button", "vlm-target" + (item.id === previousTarget ? " selected" : ""),
            text(`Ảnh ${item.index + 1}`, `Image ${item.index + 1}`));
        button.type = "button";
        button.setAttribute("aria-pressed", String(item.id === previousTarget));
        button.addEventListener("click", () => {
            tab.vlmTargetId = item.id;
            renderVlmContent(true);
            fetchTrace(item.id).catch(() => null).finally(() => {
                updateVlmState(tab);
                renderVlmContent(true);
            });
        });
        targetRow.append(button);
    }

    const roles = data?.available ? data.roles || [] : [];
    const hasTrace = Boolean(data?.available && roles.length);
    $("#vlm-subtitle").textContent = hasTrace
        ? text(`${roles.length} vai · ${data.model || "VLM"}`, `${roles.length} roles · ${data.model || "VLM"}`)
        : vlmRolesOn(tab)
            ? text("Analyst → Planner → Critic · chạy cục bộ", "Analyst → Planner → Critic · local only")
            : text("3 vai đang tắt · Qwen chỉ nhận prompt của bạn", "3 roles off · Qwen gets only your prompt");
    renderVlmMeta($("#vlm-meta"), data);
    const request = $("#vlm-request");
    const requestText = $("#vlm-request-text");
    const showRequest = Boolean(hasTrace && (data.request || data.source_prompt));
    request.hidden = !showRequest;
    if (showRequest) {
        const source = data.source_prompt || data.request;
        const translated = data.translated && data.prompt_used ? ` → ${data.prompt_used}` : "";
        requestText.textContent = text(`${source}${translated}`, `${source}${translated}`);
    } else requestText.textContent = "";

    const empty = $("#vlm-empty");
    const list = $("#vlm-roles");
    const final = $("#vlm-final");
    empty.hidden = hasTrace;
    list.hidden = !hasTrace;
    if (!hasTrace) {
        list.replaceChildren();
        final.hidden = true;
        renderVlmEmpty(tab, target);
        return;
    }
    const openKeys = collectOpenKeys(list);
    const planner = roles.find(entry => entry.role === "planner");
    const cards = roles.map((entry, index) => renderTraceRole(entry, planner?.parsed, index));
    if (data.error) cards.unshift(vlmElement("div", "vlm-error", data.error));
    list.classList.toggle("compact", Boolean(settings.compact));
    list.replaceChildren(...cards);
    openDetailsByKey(list.querySelectorAll(".vlm-role"), openKeys, settings.compact);
    final.hidden = !data.final_prompt;
    $("#vlm-final-text").textContent = data.final_prompt || "";
}

function openVlm() {
    const tab = selected();
    const target = traceTargets(tab).find(item => item.id === tab.vlmTargetId) || activeTraceTarget(tab);
    tab.vlmTargetId = target?.id || null;
    vlmDialogOpen = true;
    lastVlmKey = "";
    document.body.classList.add("vlm-modal-open");
    renderVlmContent(true);
    const dialog = $("#vlm-dialog");
    if (!dialog.open) dialog.showModal();
    // If the client cache is empty (fresh reload, or a run made on another
    // device), pull the saved trace from the server instead of showing a blank
    // panel. watchTraces keeps polling while the run is active.
    if (traceTargets(tab).length) refreshTraces(tab).catch(() => null);
    watchTraces(tab, 250);
}

function closeVlm() {
    const dialog = $("#vlm-dialog");
    if (dialog.open) dialog.close();
    vlmDialogOpen = false;
    document.body.classList.remove("vlm-modal-open");
}

async function copyFinalPrompt() {
    const button = $("#vlm-copy");
    const value = $("#vlm-final-text").textContent || "";
    let copied = false;
    try {
        if (navigator.clipboard?.writeText) {
            await navigator.clipboard.writeText(value);
            copied = true;
        }
    } catch { copied = false; }
    if (!copied) {
        const area = document.createElement("textarea");
        area.value = value;
        area.setAttribute("readonly", "");
        area.style.position = "fixed";
        area.style.opacity = "0";
        document.body.append(area);
        area.select();
        try { copied = document.execCommand("copy"); } catch { copied = false; }
        area.remove();
    }
    button.textContent = copied ? text("Đã sao chép", "Copied") : text("Không sao chép được", "Copy failed");
    setTimeout(() => { button.textContent = text("Sao chép", "Copy"); }, 1600);
}

/* Paint the mask as a translucent overlay so the VLM can see what the user
   actually covered, not just the word "mask". */
async function maskOverlay(tab) {
    if (!maskDirty(tab) || !tab.maskCanvas || !tab.maskSourceBitmap) return null;
    const revision = tab.maskRevision || 0;
    if (tab.overlay?.revision === revision && tab.overlay.sourceUrl === tab.maskSourceUrl) return tab.overlay.name;
    const bitmap = tab.maskSourceBitmap;
    const scale = Math.min(1, 1024 / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const tint = document.createElement("canvas");
    tint.width = width;
    tint.height = height;
    const tintContext = tint.getContext("2d");
    tintContext.drawImage(tab.maskCanvas, 0, 0, width, height);
    tintContext.globalCompositeOperation = "source-in";
    tintContext.fillStyle = tab.protect ? "#e08a3c" : "#ff2d55";
    tintContext.fillRect(0, 0, width, height);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    context.drawImage(bitmap, 0, 0, width, height);
    context.globalAlpha = 0.5;
    context.drawImage(tint, 0, 0);
    const blob = await canvasBlob(canvas, "image/jpeg", 0.9);
    const name = await upload(new File([blob], `mask-overlay-${tab.id}.jpg`, { type: "image/jpeg" }));
    tab.overlay = { revision, sourceUrl: tab.maskSourceUrl, name };
    return name;
}

/* ---------- Approval gate ---------- */
async function analyzeForApproval(tab, analysisId = crypto.randomUUID()) {
    const image = tab.images[0];
    if (!image?.uploaded) throw new Error(text("Ảnh chưa tải xong.", "Image is not uploaded yet."));
    const overlay = await maskOverlay(tab);
    const body = {
        analysis_id: analysisId,
        image: overlay || image.uploaded,
        reference_images: await planningReferences(tab),
        prompt: tab.prompt.trim() || backgroundPrompt(tab),
        options: jobOptions(tab),
    };
    const response = await fetch("/mobile/vlm-analyze", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    });
    const data = await response.json();
    if (!response.ok || !data.available) throw new Error(data.error || text("VLM không trả về kế hoạch.", "VLM returned no plan."));
    // The trace copy on the server and the client-side cache both key the analysis
    // by this id; the API spells it `analysis_id`, so expose the camelCase alias too.
    data.analysisId = data.analysis_id || analysisId;
    return data;
}

function showApproval(tab, data) {
    const supported = Boolean(settings.vibrate && navigator.vibrate);
    if (supported) navigator.vibrate(60);
    pendingApproval = { tabId: tab.id, analysisId: data.analysis_id, plan: data.plan, prompt: data.final_prompt, denoise: data.denoise, trace: data.trace };
    const dialog = $("#approve-dialog");
    renderVlmMeta($("#approve-meta"), data.trace);
    const list = $("#approve-roles");
    list.classList.toggle("compact", Boolean(settings.compact));
    const roles = data.trace?.roles || [];
    const planner = roles.find(entry => entry.role === "planner");
    list.replaceChildren(...roles.map((entry, index) => renderTraceRole(entry, planner?.parsed, index)));
    $("#approve-prompt").value = data.final_prompt || tab.prompt;
    $("#approve-message").textContent = data.denoise && tab.vlmStrength
        ? text(`VLM đề xuất mức thay đổi ${Math.round(data.denoise * 100)}%.`, `VLM suggests ${Math.round(data.denoise * 100)}% strength.`) : "";
    $("#vlm-status").textContent = text("Chờ duyệt", "Waiting for approval");
    $("#vlm-status").dataset.state = "done";
    if (!dialog.open) dialog.showModal();
}

function closeApproval(cancel = true) {
    const dialog = $("#approve-dialog");
    if (dialog.open) dialog.close();
    if (cancel && pendingApproval) {
        const tab = tabs.find(item => item.id === pendingApproval?.tabId);
        if (tab) {
            tab.busy = false;
            tab.stage = "Đã dừng";
            setTabStatus(tab, "Đã dừng", "Chưa có ảnh");
            if (tab.id === selectedId) render();
        }
    }
    pendingApproval = null;
}

/* ---------- Submission ---------- */
function jobOptions(tab) {
    return {
        offline_mode: Boolean(settings.offlineMode),
        reference_roles: referenceRoles(tab),
        share_references: tab.mode === "combine" && tab.shareReferences === true,
        avoid: tab.avoid?.trim() || "", resolution: tab.resolution,
        preset: settings.preset, thinking: settings.thinking, translate: settings.translate,
        no_prompt_log: Boolean(settings.noPromptLog),
        user_prompt: tab.prompt.trim(),
        mode: tab.outpaint ? "outpaint" : maskDirty(tab) ? (tab.protect ? "protect" : "inpaint") : "",
        structure: Boolean(tab.structure), subject: Boolean(tab.subject),
        line_guide: Boolean(tab.lineGuide),
        light_lock: tab.lightLock !== false, skin_lock: tab.skinLock !== false,
        garment_lock: tab.garmentLock !== false,
        modules: Array.isArray(tab.modules) ? [...tab.modules] : [],
        background: tab.bgReplace ? tab.bgPrompt.trim() : "",
        painted: maskDirty(tab),
    };
}

function backgroundPrompt(tab) {
    return tab.bgReplace ? text(`Thay nền thành ${tab.bgPrompt || "một bối cảnh phù hợp"}`,
        `Replace the background with ${tab.bgPrompt || "a fitting scene"}`) : "";
}

function composeClientPrompt(tab) {
    const parts = [tab.prompt.trim() || backgroundPrompt(tab)];
    if (maskDirty(tab)) {
        parts.push(tab.protect
            ? "Keep the protected painted region completely unchanged. Edit only the area outside it."
            : "Edit only inside the painted mask. Keep every pixel outside the mask identical.");
    }
    if (tab.outpaint) parts.push("Fill only the newly extended border. Continue the scene, match the light direction, perspective, grain and colours.");
    if (tab.bgReplace && tab.bgPrompt.trim()) parts.push(`Replace the background with: ${tab.bgPrompt.trim()}. Keep the subject, its edges and lighting natural.`);
    if (tab.structure) parts.push("Lock the subject's pose, silhouette, camera angle and layout to the source image.");
    if (tab.lineGuide) parts.push("Follow a structural line blueprint: keep anatomical proportions, contour lines, garment seams and object outlines locked to the source image.");
    if (tab.lightLock !== false) parts.push("Preserve the original exposure, lighting direction and time of day unless asked to change them.");
    if (tab.skinLock !== false) parts.push("Keep the exact original skin tone; no pink, yellow or tan shift.");
    if (tab.garmentLock !== false) parts.push("Keep unmentioned clothing and accessories intact.");
    if (tab.subject) parts.push("Preserve the subject's face identity, product label, logo and fine texture.");
    if (tab.avoid.trim()) parts.push(`Do not include: ${tab.avoid.trim()}.`);
    parts.push("Apply the requested change clearly and visibly. Do not return the source image unchanged.");
    return parts.filter(Boolean).join("\n\n");
}

async function loadBitmap(url) {
    return sourceBitmap(url);
}

async function prepareImage(tab) {
    const source = tab.images[0];
    const bitmap = await loadBitmap(source.url);
    const hasMask = maskDirty(tab) || Boolean(tab.outpaint);
    const needsLatent = hasMask || tab.denoise < 100;
    if (!needsLatent) return { imageName: source.uploaded, maskName: null, prepared: false };
    let targetWidth;
    let targetHeight;
    let mode = tab.protect ? "protect" : "inpaint";
    if (tab.outpaint) {
        mode = "outpaint";
        [targetWidth, targetHeight] = outpaintSize(bitmap.width, bitmap.height, tab);
    } else {
        [targetWidth, targetHeight] = latentSize(bitmap.width, bitmap.height, tab.resolution);
    }
    let drawWidth;
    let drawHeight;
    if (tab.outpaint) {
        const scale = Math.min(targetWidth / bitmap.width, targetHeight / bitmap.height);
        drawWidth = Math.round(bitmap.width * scale);
        drawHeight = Math.round(bitmap.height * scale);
    } else {
        drawWidth = targetWidth;
        drawHeight = targetHeight;
    }
    const drawX = Math.round((targetWidth - drawWidth) / 2);
    const drawY = Math.round((targetHeight - drawHeight) / 2);
    const imageCanvas = document.createElement("canvas");
    imageCanvas.width = targetWidth;
    imageCanvas.height = targetHeight;
    const imageContext = imageCanvas.getContext("2d");
    imageContext.imageSmoothingQuality = "high";
    imageContext.fillStyle = "#000000";
    imageContext.fillRect(0, 0, targetWidth, targetHeight);
    imageContext.drawImage(bitmap, drawX, drawY, drawWidth, drawHeight);
    const maskCanvas = document.createElement("canvas");
    maskCanvas.width = targetWidth;
    maskCanvas.height = targetHeight;
    const maskContext = maskCanvas.getContext("2d");
    maskContext.fillStyle = "#ffffff";
    maskContext.fillRect(0, 0, targetWidth, targetHeight);
    maskContext.fillStyle = "#000000";
    maskContext.fillRect(drawX, drawY, drawWidth, drawHeight);
    if (maskDirty(tab) && tab.maskCanvas) {
        const temp = document.createElement("canvas");
        temp.width = targetWidth;
        temp.height = targetHeight;
        const tempContext = temp.getContext("2d");
        tempContext.drawImage(tab.maskCanvas, drawX, drawY, drawWidth, drawHeight);
        const sourceData = tempContext.getImageData(0, 0, targetWidth, targetHeight).data;
        const target = maskContext.getImageData(0, 0, targetWidth, targetHeight);
        const output = target.data;
        for (let y = 0; y < drawHeight; y++) {
            for (let x = 0; x < drawWidth; x++) {
                const index = ((drawY + y) * targetWidth + drawX + x) * 4;
                const painted = sourceData[index] > 30;
                const value = tab.protect ? (painted ? 0 : 255) : (painted ? 255 : 0);
                output[index] = value;
                output[index + 1] = value;
                output[index + 2] = value;
                output[index + 3] = 255;
            }
        }
        maskContext.putImageData(target, 0, 0);
        if (hasMask) {
            // Feather the painted edge so the regenerated area blends into the
            // untouched pixels instead of leaving a hard seam. The blur scales
            // with the image (12–20 px on a typical 768–1024 px edit) and the
            // user's feather slider (settings.feather, default 16) tunes it.
            const scaled = Math.round(Math.min(targetWidth, targetHeight) * 0.018);
            const autoBlur = Math.max(12, Math.min(20, scaled || 12));
            const userFeather = Number(settings.feather);
            const radius = Number.isFinite(userFeather) && userFeather > 0
                ? Math.max(0, Math.min(40, userFeather)) : autoBlur;
            const softened = document.createElement("canvas");
            softened.width = maskCanvas.width;
            softened.height = maskCanvas.height;
            const softenedContext = softened.getContext("2d");
            softenedContext.filter = `blur(${radius}px)`;
            softenedContext.drawImage(maskCanvas, 0, 0);
            maskContext.clearRect(0, 0, targetWidth, targetHeight);
            maskContext.drawImage(softened, 0, 0);
        }
    }
    const imageBlob = await canvasBlob(imageCanvas, "image/png");
    const maskBlob = hasMask ? await canvasBlob(maskCanvas, "image/png") : null;
    const imageName = await upload(new File([imageBlob], `prepared-${tab.id}.png`, { type: "image/png" }));
    const maskName = maskBlob ? await upload(new File([maskBlob], `mask-${tab.id}.png`, { type: "image/png" })) : null;
    return { imageName, maskName, prepared: true, width: targetWidth, height: targetHeight, mode, hasMask };
}

function canvasBlob(canvas, type, quality) {
    return new Promise((resolve, reject) => {
        canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error("Không thể tạo ảnh.")), type, quality);
    });
}

function latentSize(width, height, resolution) {
    if (!resolution) return [Math.round(width / 32) * 32, Math.round(height / 32) * 32];
    const ratio = width / height;
    return [
        Math.max(32, Math.round(Math.sqrt(resolution * resolution * ratio) / 32) * 32),
        Math.max(32, Math.round(Math.sqrt(resolution * resolution / ratio) / 32) * 32),
    ];
}

function outpaintSize(width, height, tab) {
    let ratio;
    if (tab.outpaintRatio === "auto") ratio = width >= height ? 9 / 16 : 16 / 9;
    else {
        const [a, b] = tab.outpaintRatio.split(":").map(Number);
        ratio = a / b;
        if (Math.abs(ratio - width / height) < 0.02) ratio = width >= height ? 9 / 16 : 16 / 9;
    }
    const budget = (tab.resolution || 768) ** 2;
    const targetWidth = Math.round(Math.sqrt(budget * ratio) / 32) * 32;
    const targetHeight = Math.round(Math.sqrt(budget / ratio) / 32) * 32;
    return [Math.max(32, targetWidth), Math.max(32, targetHeight)];
}

function workflow() {
    if (!workflowPromise) {
        workflowPromise = fetch("/mobile/workflow.json", { cache: "no-store" }).then(responseJSON)
            .catch(error => { workflowPromise = null; throw error; });
    }
    return workflowPromise.then(graph => structuredClone(graph));
}

async function uploadImages(images) {
    let next = 0;
    let failure = null;
    async function worker() {
        while (!failure && next < images.length) {
            const image = images[next++];
            if (image.uploaded) continue;
            try {
                image.uploaded = await upload(image.file);
                save();
            } catch (error) { failure ||= error; }
        }
    }
    await Promise.all(Array.from({ length: Math.min(3, images.length) }, worker));
    if (failure) throw failure;
}

async function upload(file, prefix = "editor", signal = null) {
    const sourceName = (file && file.name) || "image.png";
    const extension = (sourceName.split(".").pop() || "png").replace(/[^a-z0-9]/gi, "").toLowerCase() || "png";
    const unique = new File([file], `${prefix}-${crypto.randomUUID()}.${extension}`, { type: (file && file.type) || "image/png" });
    // Uploads are serialized by the caller (one image at a time) and retried up
    // to three times with backoff 1.5s → 3s → 5s on a network failure or a
    // transient HTTP 429/502/503, so a busy phone link does not drop the album.
    const backoff = [1500, 3000, 5000];
    let lastError = null;
    for (let attempt = 0; attempt <= backoff.length; attempt++) {
        const form = new FormData();
        form.append("image", unique);
        form.append("type", "input");
        await pacerWait("upload");
        try {
            const response = await fetch("/upload/image", { method: "POST", body: form, signal });
            if (response.ok) {
                const data = await response.json();
                return data.subfolder ? `${data.subfolder}/${data.name}` : data.name;
            }
            if (![429, 502, 503].includes(response.status) || attempt === backoff.length) {
                throw new Error(`upload failed: HTTP ${response.status}`);
            }
            lastError = new Error(`HTTP ${response.status}`);
        } catch (error) {
            if (error.name === "AbortError") throw error;
            if (attempt === backoff.length) throw error;
            lastError = error;
        }
        await new Promise(resolve => setTimeout(resolve, backoff[attempt]));
    }
    throw lastError || new Error("upload failed");
}

/* ---------- Two-lane pacer (v1.0.6) ----------
   `security.py` limits uploads to 30/min and heavy GPU routes to 12/min per
   client. On loopback the limits never apply, so pacing stays at 0 ms. When the
   editor is open from another device (authState.local === false) or the user
   forces it on, each lane waits its own interval before the request. */
const paceState = { upload: 0, heavy: 0 };
function pacingEnabled() {
    if (settings.batchPace === "on") return true;
    if (settings.batchPace === "off") return false;
    return authState.local === false;
}
function paceInterval(lane) {
    const config = serverConfig.batch || {};
    return lane === "upload" ? Number(config.upload_ms) || 2400 : Number(config.heavy_ms) || 5600;
}
async function pacerWait(lane) {
    if (!pacingEnabled()) return;
    const interval = paceInterval(lane);
    const now = Date.now();
    const wait = Math.max(0, (paceState[lane] || 0) - now);
    paceState[lane] = Math.max(now, paceState[lane] || 0) + interval;
    if (wait) await new Promise(resolve => setTimeout(resolve, wait));
}

async function contactSheet(items) {
    const columns = Math.ceil(Math.sqrt(items.length));
    const rows = Math.ceil(items.length / columns);
    const canvas = document.createElement("canvas");
    canvas.width = 2048;
    canvas.height = 2048;
    const tileWidth = canvas.width / columns;
    const tileHeight = canvas.height / rows;
    const context = canvas.getContext("2d");
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    for (const [index, item] of items.entries()) {
        const response = await fetch(inputURL(item.image.uploaded));
        if (!response.ok) throw new Error(`Không thể đọc lại ảnh ${item.image.name}.`);
        const bitmap = await createImageBitmap(await response.blob());
        const x = index % columns * tileWidth;
        const y = Math.floor(index / columns) * tileHeight;
        const scale = Math.min((tileWidth - 12) / bitmap.width, (tileHeight - 30) / bitmap.height);
        context.drawImage(bitmap, x + (tileWidth - bitmap.width * scale) / 2,
            y + (tileHeight - 24 - bitmap.height * scale) / 2, bitmap.width * scale, bitmap.height * scale);
        bitmap.close();
        context.fillStyle = "#173e40";
        context.font = `bold ${Math.max(8, Math.min(24, tileHeight / 6))}px sans-serif`;
        context.fillText(item.label, x + 6, y + tileHeight - 6, tileWidth - 12);
    }
    const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/jpeg", 0.9));
    if (!blob) throw new Error("Không thể tạo bảng ảnh tham chiếu.");
    return upload(new File([blob], "references.jpg", { type: "image/jpeg" }));
}

async function responseJSON(response) {
    const body = await response.json();
    if (!response.ok) throw new Error(body.error?.message || (typeof body.error === "string" ? body.error : null) || body.message || `Máy chủ trả lỗi ${response.status}`);
    return body;
}

function referenceChunks(tab, images, groups) {
    const references = [
        ...images.slice(1).map((image, index) => ({ image, label: `G0-${index + 2}` })),
        ...groups.flatMap((group, groupIndex) => group.images.map((image, index) => ({
            image, label: `G${groupIndex + 1}-${index + 1}`,
        }))),
    ];
    const slots = MODEL_SLOTS - 1 - Number(Boolean(tab.lineGuide));
    const chunkSize = Math.max(1, Math.ceil(references.length / slots));
    const chunks = [];
    for (let index = 0; index < references.length; index += chunkSize) {
        chunks.push(references.slice(index, index + chunkSize));
    }
    return chunks;
}

function referenceRoles(tab) {
    const chunks = tab.mode === "combine" ? referenceChunks(tab, tab.images || [], tab.extraGroups || []) : [];
    const roles = chunks.map(chunk => chunk.length === 1 ? chunk[0].image.refRole || "reference" : "reference");
    if (tab.lineGuide) roles.push("lineart");
    return roles;
}

async function planningReferences(tab) {
    if (!tab.shareReferences || tab.mode !== "combine") return [];
    const chunks = referenceChunks(tab, tab.images, tab.extraGroups);
    // Contact sheets are built only when submitting the final Qwen graph.
    if (chunks.some(chunk => chunk.length > 1)) return [];
    const refs = chunks.slice(0, serverConfig.edit_policy?.max_vlm_references ?? 0).map(chunk => chunk[0].image);
    if (refs.length) await uploadImages(refs);
    return refs.map(image => image.uploaded);
}

async function buildGraph(tab, images, groups, seed, prepared = null) {
    const graph = await workflow();
    graph["4"].inputs.image = prepared?.imageName || images[0].uploaded;
    const chunks = referenceChunks(tab, images, groups);
    const positives = [composeClientPrompt(tab)];
    const negatives = [];
    groups.forEach((group, index) => {
        if (group.prompt.trim()) positives.push(`Group G${index + 1}: ${group.prompt.trim()}`);
        if (group.avoid.trim()) negatives.push(`Group G${index + 1}: ${group.avoid.trim()}`);
    });
    if (chunks.length) positives.push(`Image references: G0 are additional original images; G1, G2, etc. are optional groups. Use only the assigned attributes of each reference. Do not reproduce tile labels.`);
    for (const [index, chunk] of chunks.entries()) {
        // Keep reference nodes clear of 20–22 (mask) and 30–40 (guides).
        const node = String(50 + index);
        const name = chunk.length === 1 ? chunk[0].image.uploaded : await contactSheet(chunk);
        graph[node] = { class_type: "LoadImage", inputs: { image: name } };
        graph["5"].inputs[`images.image_${index + 2}`] = [node, 0];
        const labels = chunk.map(({label, image}) => image.refRole && image.refRole !== "reference" ? `${label} (${image.refRole} only)` : label);
        positives.push(`Image ${index + 2} is ${chunk.length > 1 ? "a contact sheet with labeled tiles: " : ""}${labels.join(", ")}.`);
    }
    if (tab.lineGuide) {
        // Structural line blueprint: a real Canny edge map of the prepared image
        // is fed to the Qwen encoder as another reference image. This keeps the
        // anatomy and garment contours locked WITHOUT touching the broken
        // QwenImageDiffsynthControlnet node (controlnet_ready is still false).
        const slot = 2 + chunks.length;
        graph["40"] = { class_type: "Canny", inputs: {
            image: ["4", 0], low_threshold: 0.4, high_threshold: 0.8 } };
        graph["5"].inputs[`images.image_${slot}`] = ["40", 0];
        positives.push(`Image ${slot} is a Canny edge blueprint of the source; use it only to keep anatomical proportions, contour lines, garment seams and object outlines locked — do not render the edges as a literal overlay.`);
    }
    graph["5"].inputs.prompt = positives.join("\n\n") + (negatives.length
        ? `\n\nImportant constraints: Do not include or introduce: ${negatives.join("; ")}. Preserve all unrelated details.` : "");
    graph["5"].inputs.negative_prompt = tab.avoid?.trim() || "";
    graph["5"].inputs.resolution = prepared?.prepared ? 0 : tab.resolution;
    graph["7"].inputs.cfg = 1.0;
    graph["8"].inputs.noise_seed = seed;
    if (prepared?.prepared) {
        if (prepared.hasMask) graph["20"] = { class_type: "LoadImageMask", inputs: { image: prepared.maskName, channel: "red" } };
        graph["21"] = { class_type: "VAEEncode", inputs: { pixels: ["4", 0], vae: ["3", 0] } };
        let latent = ["21", 0];
        if (prepared.hasMask) {
            graph["22"] = { class_type: "SetLatentNoiseMask", inputs: { samples: ["21", 0], mask: ["20", 0] } };
            latent = ["22", 0];
        }
        graph["11"] = { class_type: "KSampler", inputs: {
            model: ["6", 0],
            positive: ["5", 0],
            negative: ["5", 1],
            latent_image: latent,
            seed,
            steps: speedSteps(tab.speed),
            cfg: 1.0,
            sampler_name: "euler",
            scheduler: "simple",
            denoise: Math.max(prepared.hasMask || tab.outpaint ? 0.2 : 0.35, tab.denoise / 100),
        } };
    }
    if (tab.structure && settings.controlnet !== false && serverConfig.tools?.controlnet_ready) {
        // Real ControlNet: Canny edges of the prepared image keep the silhouette
        // while the prompt changes materials, colours or details.
        const patch = serverConfig.tools.controlnet_model || "qwen_image_canny_diffsynth_controlnet.safetensors";
        graph["30"] = { class_type: "Canny", inputs: {
            image: ["4", 0], low_threshold: 0.4, high_threshold: 0.8 } };
        graph["31"] = { class_type: "ModelPatchLoader", inputs: { name: patch } };
        graph["32"] = { class_type: "QwenImageDiffsynthControlnet", inputs: {
            model: ["14", 0], model_patch: ["31", 0], vae: ["3", 0],
            image: ["30", 0], strength: Math.max(0.1, Math.min(1.2, Number(settings.controlStrength) || 0.55)) } };
        if (graph["6"]?.inputs) graph["6"].inputs.model = ["32", 0];
    }
    return graph;
}

async function sendGraph(graph, profile, extra = {}, signal = null) {
    const promptId = crypto.randomUUID();
    const body = {
        prompt: graph,
        prompt_id: promptId,
        client_id: clientId,
        extra_data: { lcim_profile: profile || "balanced", ...extra },
    };
    await pacerWait("heavy");
    const result = await responseJSON(await fetch("/prompt", {
        method: "POST", headers: { "Content-Type": "application/json" }, signal,
        body: JSON.stringify(body),
    }));
    return result;
}

function buildExtra(tab, analysis = null) {
    const options = jobOptions(tab);
    const extra = { lcim: options };
    if (analysis) {
        extra.lcim_prompt = analysis.approvedPrompt || analysis.final_prompt;
        extra.lcim_skip_vlm = true;
        extra.lcim_trace_source = analysis.analysisId;
    } else if (!vlmRolesOn(tab)) {
        // Roles off: skip the server-side analyst/planner/critic entirely so Qwen
        // receives exactly the prompt and constraints composed from the user's input.
        extra.lcim_skip_vlm = true;
    }
    return extra;
}

async function submit(tab) {
    if (tab.busy) return;
    if (maskDirty(tab) && tab.mode === "sequence") {
        tab.mode = "combine";
        toast(text("Vùng tô hoạt động ở chế độ Ghép ảnh; đã tự chuyển.", "A mask runs in Combine mode; switched automatically."));
        render();
    }
    tab.busy = true;
    tab.startedAt = Date.now();
    tab.percent = null;
    tab.firstSampleAt = 0;
    tab.firstSampleStep = 0;
    cancelForecast();
    const direct = tab.editMode === "direct";
    const auto = tab.editMode === "auto";
    const roles = !direct && vlmRolesOn(tab);
    tab.stage = roles ? (settings.approve ? "VLM đang tranh luận" : "Đang chuẩn bị") : "Đang chuẩn bị";
    tab.remaining = "";
    tab.result = null;
    tab.vlmExpected = roles && Boolean(settings.approve || tab.vlmStrength);
    setTabStatus(tab, "Đang tải ảnh lên laptop...", "Đang tải ảnh");
    if (tab.id === selectedId) render();
    try {
        // Combine sends every image in one graph, so it uploads them all up
        // front. The sequence album uploads per job inside the dispatcher.
        if (tab.mode !== "sequence" || auto || (roles && tab.images.length && (settings.approve || tab.vlmStrength))) {
            const needed = tab.mode === "sequence" ? tab.images.slice(0, 1) : [...tab.images, ...tab.extraGroups.flatMap(group => group.images)];
            await uploadImages(needed);
        }
        await workflow();
        if (auto && tab.images.length) {
            setTabStatus(tab, "VLM đang chọn thông số phù hợp...", "VLM đang chọn thông số");
            try {
                let overlay = null;
                try { overlay = await maskOverlay(tab); } catch { overlay = null; }
                const autoAnalysisId = crypto.randomUUID();
                const tuned = await postMobile("vlm-autotune", {
                    image: overlay || tab.images[0].uploaded,
                    prompt: tab.prompt.trim() || backgroundPrompt(tab),
                    options: jobOptions(tab),
                    analysis_id: autoAnalysisId,
                });
                if (tuned.available) {
                    if (tuned.trace) {
                        vlmCache.set(autoAnalysisId, { ...tuned.trace, prompt_id: tuned.trace.prompt_id || autoAnalysisId });
                        if (!Array.isArray(tab.traceTargets)) tab.traceTargets = [];
                        if (!tab.traceTargets.some(target => target.id === autoAnalysisId)) {
                            tab.traceTargets.push({ index: tab.traceTargets.length, id: autoAnalysisId });
                        }
                        tab.vlmTargetId = autoAnalysisId;
                    }
                    if (tuned.denoise) tab.denoise = Math.max(20, Math.min(100, Math.round(tuned.denoise * 100)));
                    if (tuned.resolution) tab.resolution = tuned.resolution;
                    if (tuned.speed && tab.speed !== "max") tab.speed = tuned.speed;
                    tab.structure = Boolean(tuned.structure);
                    tab.subject = Boolean(tuned.subject);
                    if (tuned.preset) settings.preset = tuned.preset;
                    if (tuned.backgroundPrompt && !tab.bgPrompt.trim()) {
                        tab.bgReplace = true;
                        tab.bgPrompt = tuned.backgroundPrompt;
                    }
                    const note = $("#auto-note");
                    note.hidden = false;
                    note.textContent = text(
                        `Tự động chọn: denoise ${tab.denoise}%, ${tab.resolution} px, ${speedLabel(tab.speed)}, ${tab.structure ? "khóa cấu trúc" : "không khóa"}. ${tuned.rationale || ""}`,
                        `Auto settings: denoise ${tab.denoise}%, ${tab.resolution} px, ${speedLabel(tab.speed)}, ${tab.structure ? "structure lock" : "no lock"}. ${tuned.rationale || ""}`);
                    renderMaskSummary();
                    save();
                }
            } catch (error) {
                toast(text(`Không tự chọn được thông số: ${error.message}. Dùng thiết lập hiện tại.`, `Auto-tune failed: ${error.message}. Using current settings.`));
            }
        }
        if (roles && tab.images.length && (settings.approve || tab.vlmStrength)) {
            setTabStatus(tab, "VLM đang tranh luận...", "VLM đang tranh luận");
            let analysis = null;
            const analysisId = crypto.randomUUID();
            tab.traceTargets = [{ index: 0, id: analysisId }];
            tab.vlmTargetId = analysisId;
            tab.vlmStatus = "running";
            vlmCache.set(analysisId, { available: true, prompt_id: analysisId, status: "running", roles: [], model: "", final_prompt: "" });
            stopTraceWatch(tab.id);
            watchTraces(tab, 400);
            try {
                analysis = await analyzeForApproval(tab, analysisId);
            } catch (error) {
                toast(text(`VLM không dùng được: ${error.message}. Chạy tiếp bằng prompt hiện tại.`, `VLM unavailable: ${error.message}. Continuing with the current prompt.`));
            }
            if (analysis?.trace) tab.traceFallback = analysis.trace;
            if (analysis && tab.vlmStrength && analysis.denoise) {
                tab.denoise = Math.max(20, Math.min(100, Math.round(analysis.denoise * 100)));
                renderMaskSummary();
                toast(text(`Đã áp dụng mức VLM đề xuất: ${tab.denoise}%.`, `VLM strength applied: ${tab.denoise}%.`));
            }
            if (analysis && settings.approve) {
                tab.stage = "Đang chờ bạn duyệt";
                tab.busy = false;
                setTabStatus(tab, "VLM đã xong · chờ bạn duyệt", "Đang chờ bạn duyệt");
                showApproval(tab, analysis);
                if (tab.id === selectedId) render();
                return;
            }
            await runTab(tab, analysis || undefined);
            return;
        }
        await runTab(tab);
    } catch (error) {
        tab.busy = false;
        tab.stage = "Đã dừng";
        setTabStatus(tab, `Lỗi: ${error.message}`, "Có lỗi");
        if (tab.id === selectedId) render();
    }
}

function runSeed(tab) {
    tab.lastSeed = Number.isSafeInteger(tab.fixedSeed) && tab.fixedSeed >= 0
        ? tab.fixedSeed : Math.floor(Math.random() * Number.MAX_SAFE_INTEGER);
    return tab.lastSeed;
}

async function runTab(tab, analysis = null) {
    tab.busy = true;
    tab.startedAt = Date.now();
    if (tab.mode !== "sequence") return runCombine(tab, analysis);
    tab.results = Array(tab.images.length).fill(null);
    tab.states = Array(tab.images.length).fill("waiting");
    tab.temps = Array(tab.images.length).fill(null);
    tab.resultIndex = null;
    tab.result = null;
    tab.sequenceJobs = [];
    tab.windowStart = 0;
    tab.totalRounds = tab.images.length;
    tab.traceTargets = [];
    tab.batchEditorNames = [];
    tab.globalHardStop = false;
    tab.vlmStatus = tab.vlmExpected ? "running" : (vlmRolesOn(tab) ? "unavailable" : "off");
    tab.vlmTargetId = null;
    stopTraceWatch(tab.id);
    tab.batchSeed = runSeed(tab);
    tab.batchPrompt = tab.prompt;
    tab.batchAvoid = tab.avoid;
    tab.batchResolution = tab.resolution;
    tab.jobPrompt = analysis?.approvedPrompt || analysis?.final_prompt || tab.prompt;
    setTabStatus(tab, "Đang chuẩn bị lô ảnh...", "Đang chuẩn bị");
    if (tab.id === selectedId) render();
    await workflow();
    await releaseVram();
    if (tab.images.length > 5 && settings.approve) {
        toast(text("Approval Gate đang bật cho lô lớn. Chuyển sang chế độ Trực tiếp (D) hoặc tắt duyệt từng ảnh để lô không bị kẹt.",
            "Approval Gate is on for a big album. Switch to Direct (D) or turn off per-image approval so the batch does not stall."));
    }
    await dispatch(tab, analysis);
}

async function runCombine(tab, analysis) {
    setTabStatus(tab, "Đang chuẩn bị vùng chọn...", "Đang chuẩn bị");
    const prepared = await prepareImage(tab);
    if (prepared.prepared) tab.stage = "Đang chuẩn bị vùng chọn";
    tab.before = inputURL(tab.images[0].uploaded);
    const graph = await buildGraph(tab, tab.images, tab.extraGroups,
        runSeed(tab), prepared);
    setTabStatus(tab, "Đang gửi lệnh chỉnh sửa...", "Đang xếp hàng");
    await releaseVram();
    const submission = await sendGraph(graph, tab.speed, buildExtra(tab, analysis));
    tab.jobId = submission.prompt_id;
    tab.jobPrompt = analysis?.approvedPrompt || analysis?.final_prompt || tab.prompt;
    tab.traceTargets = [{ index: 0, id: submission.prompt_id }];
    tab.vlmStatus = tab.vlmExpected ? "running" : (vlmRolesOn(tab) ? "unavailable" : "off");
    tab.vlmTargetId = submission.prompt_id;
    const seedTrace = analysis?.trace || (analysis ? vlmCache.get(analysis.analysisId) : null);
    if (seedTrace) vlmCache.set(submission.prompt_id, { ...seedTrace, prompt_id: submission.prompt_id });
    else vlmCache.delete(submission.prompt_id);
    stopTraceWatch(tab.id);
    watchTraces(tab, 500);
    registerPending(tab, submission.prompt_id);
    save();
    tab.stage = "Đang xếp hàng hoặc nạp model";
    setTabStatus(tab, "Đang xử lý trên laptop...", "Đang xử lý");
    await track(tab);
}

/* ---------- Batch dispatcher (v1.0.6) ----------
   Sliding: keep `batchWindow` images in flight; each settle launches the next.
   Wave: launch a block of `batchWindow`, drain it, then launch the next block.
   Uploads happen per job, not all up front, so a 400-image album never holds a
   hundred temp files on the server at once. */
async function dispatch(tab, analysis = null) {
    if (tab.scheduling) return;
    tab.scheduling = true;
    // Classic mode keeps a single job in flight (window = 1) and skips the
    // complex window splitter entirely; Album mode honours the chosen window.
    const windowSize = tab.batchMode === "classic" ? 1 : Math.max(1, tab.batchWindow || 2);
    try {
        if (tab.batchStrategy === "wave" && windowSize > 1) {
            // Wave drains a block before the next: with a block still in flight
            // there is nothing to launch yet.
            if (tab.sequenceJobs.length) return;
            // If an entire block failed synchronously there is no in-flight job
            // to re-trigger the dispatcher, so keep launching until one sticks.
            while (tab.busy && !tab.globalHardStop && tab.windowStart < tab.totalRounds) {
                const end = Math.min(tab.totalRounds, tab.windowStart + windowSize);
                for (let index = tab.windowStart; index < end && tab.busy && !tab.globalHardStop; index++) {
                    tab.windowStart = index + 1;
                    await launchBatchJob(tab, index, analysis);
                }
                if (tab.sequenceJobs.length) break;
            }
        } else {
            while (tab.busy && !tab.globalHardStop && tab.sequenceJobs.length < windowSize && tab.windowStart < tab.totalRounds) {
                const index = tab.windowStart++;
                await launchBatchJob(tab, index, analysis);
            }
        }
    } finally {
        tab.scheduling = false;
        updateSequenceStatus(tab);
    }
}

async function launchBatchJob(tab, index, analysis) {
    if (tab.states[index] && tab.states[index] !== "waiting") return;
    if (tab.globalHardStop) return;
    const image = tab.images[index];
    if (!image) return;
    const task = { index, id: null, tempNames: [], abort: new AbortController() };
    tab.states[index] = "queued";
    tab.sequenceJobs.push(task);
    renderAlbum();
    save();
    try {
        if (!image.file && image.stored) image.file = await albumGet(tab, index);
        if (!image.file) throw new Error(text("Không đọc lại được tệp ảnh đã lưu.", "Could not read the stored image file."));
        if (!image.uploaded) image.uploaded = await upload(image.file, "editor", task.abort.signal);
        const single = { ...newTabFields(tab), id: `${tab.id}-${index}`, images: [image],
            maskCanvas: null, maskHistory: [], maskRedo: [], maskCount: 0, outpaint: false,
            prompt: tab.batchPrompt, avoid: tab.batchAvoid, resolution: tab.batchResolution };
        const prepared = await prepareImage(single);
        task.tempNames = prepared.prepared ? [prepared.imageName, prepared.maskName].filter(Boolean) : [];
        tab.temps[index] = { prepared: prepared.imageName || null, mask: prepared.maskName || null };
        const graph = await buildGraph(single, [image], [], tab.batchSeed, prepared);
        const submission = await sendGraph(graph, tab.speed, buildExtra({ ...newTabFields(tab), prompt: tab.batchPrompt, avoid: tab.batchAvoid,
            resolution: tab.batchResolution, maskCanvas: null, outpaint: false }, analysis), task.abort.signal);
        task.id = submission.prompt_id;
        const seedTrace = analysis?.trace;
        if (seedTrace) vlmCache.set(task.id, { ...seedTrace, prompt_id: task.id });
        tab.traceTargets = tab.traceTargets.filter(item => item.index !== index);
        tab.traceTargets.push({ index, id: task.id });
        tab.traceTargets.sort((a, b) => a.index - b.index);
        registerPending(tab, task.id, index);
        if (!tab.batchEditorNames) tab.batchEditorNames = [];
        tab.batchEditorNames.push(image.uploaded);
        renderAlbum();
        save();
        watchTraces(tab, 500);
        trackSequence(tab, task);
    } catch (error) {
        tab.sequenceJobs = tab.sequenceJobs.filter(item => item !== task);
        if (tab.states[index] !== "skipped" && tab.states[index] !== "stopped") {
            tab.states[index] = "error";
            tab.results[index] = { error: error.message };
        }
        save();
        renderAlbum();
    }
}

function newTabFields(tab) {
    return { outpaint: false, outpaintRatio: settings.outpaint, denoise: tab.denoise, structure: tab.structure, speed: tab.speed,
        subject: tab.subject, vlmStrength: tab.vlmStrength, vlmRoles: tab.vlmRoles !== false,
        lineGuide: tab.lineGuide, lightLock: tab.lightLock, skinLock: tab.skinLock, garmentLock: tab.garmentLock,
        modules: Array.isArray(tab.modules) ? [...tab.modules] : [],
        bgReplace: tab.bgReplace, bgPrompt: tab.bgPrompt,
        protect: false, mode: tab.mode, prompt: tab.prompt, avoid: tab.avoid, resolution: tab.resolution };
}

function updateSequenceStatus(tab) {
    const done = tab.states.filter(state => state === "done").length;
    const skipped = tab.states.filter(state => state === "skipped").length;
    const failed = tab.states.filter(state => state === "error").length;
    const settled = tab.windowStart >= tab.totalRounds && !tab.sequenceJobs.length && !tab.scheduling;
    if (settled) {
        tab.busy = false;
        stopTraceWatch(tab.id);
        refreshTraces(tab);
        if (tab.globalHardStop) {
            tab.stage = "Đã dừng";
            setTabStatus(tab, `Đã dừng lô · giữ ${done}/${tab.totalRounds} ảnh đã xong`, "Đã dừng");
        } else {
            tab.stage = "Hoàn tất";
            tab.percent = 100;
            setTabStatus(tab, failed ? `Đã xong ${done + skipped}/${tab.totalRounds} lượt; ${failed} lỗi` :
                `Hoàn tất ${tab.totalRounds} lượt theo thứ tự`, failed ? "Có lỗi" : "Hoàn tất");
        }
        if (tab.batchEditorNames?.length) {
            deleteInputs(tab.batchEditorNames.map(name => ({ uploaded: name })));
            tab.batchEditorNames = [];
        }
        if (tab.id === selectedId) revealResult();
        if (settings.autoReview && tab.result) reviewResult(tab);
    } else {
        setTabStatus(tab, `Đã xong ${done}/${tab.totalRounds} ảnh · ${tab.sequenceJobs.length} đang chờ/xử lý`, "Đang xử lý");
    }
    if (tab.id === selectedId) { renderAlbum(); render(); }
}

async function trackSequence(tab, task) {
    try {
        if (tab.states[task.index] === "skipped" || tab.states[task.index] === "stopped") {
            return;
        }
        const result = await waitForResult(tab, task.id, task.abort?.signal);
        if (tab.states[task.index] === "skipped" || tab.states[task.index] === "stopped") return;
        const refined = await refineResult(tab,
            decorateResult(tab, result, task.index, tab.jobPrompt),
            inputURL(tab.images[task.index].uploaded));
        tab.results[task.index] = refined;
        tab.states[task.index] = "done";
        tab.resultIndex = task.index;
        tab.result = refined;
        tab.before = inputURL(tab.images[task.index].uploaded);
        tab.view = "after";
        notifyIfHidden(tab, task.id, result, task.index + 1);
        // The prepared image and mask are only needed while the job runs. The
        // original editor-* copy stays until the whole album ends so the VLM
        // review endpoint can still read the source image by its ref.
        if (task.tempNames.length) deleteInputs(task.tempNames.map(name => ({ uploaded: name })));
        task.tempNames = [];
        tab.temps[task.index] = null;
    } catch (error) {
        if (tab.states[task.index] !== "skipped" && tab.states[task.index] !== "stopped") {
            tab.states[task.index] = "error";
            tab.results[task.index] = { error: error.message };
        }
    } finally {
        completePending(task.id);
        // On a hard stop, drop this image's prepared/mask files right away: the
        // album-wide editor-* cleanup also ran, so nothing else will read them.
        if (task.tempNames.length) {
            deleteInputs(task.tempNames.map(name => ({ uploaded: name })));
            task.tempNames = [];
        }
        tab.sequenceJobs = tab.sequenceJobs.filter(item => item !== task);
        save();
        updateSequenceStatus(tab);
        if (!tab.globalHardStop) dispatch(tab);
    }
}

/* ---------- Skip one image / hard stop the whole album ---------- */
async function skipCurrentImage() {
    const tab = selected();
    if (!tab?.busy || tab.mode !== "sequence") return;
    const task = tab.sequenceJobs.find(item => item.index === tab.currentRound - 1) || tab.sequenceJobs[0];
    const index = task ? task.index : tab.windowStart - 1;
    if (index < 0) return;
    albumSetState(tab, index, "skipped", undefined);
    if (task) {
        try { task.abort.abort(); } catch { }
        if (task.id) {
            try { await postMobile("batch-control", { action: "skip", prompt_id: task.id }); } catch { }
        }
        tab.sequenceJobs = tab.sequenceJobs.filter(item => item !== task);
        completePending(task.id);
        // A skipped image also drops its prepared/mask temp files and its own
        // editor-* upload right away; nothing else will read them.
        if (task.tempNames?.length) deleteInputs(task.tempNames.map(name => ({ uploaded: name })));
        tab.temps[index] = null;
    }
    if (tab.images[index]?.uploaded) deleteInputs([tab.images[index]]);
    save();
    renderAlbum();
    updateSequenceStatus(tab);
    if (!tab.globalHardStop) dispatch(tab);
    toast(text(`Đã bỏ qua ảnh ${index + 1}.`, `Skipped image ${index + 1}.`));
}

let hardStopArmedAt = 0;
async function hardStopAlbum(button) {
    const tab = selected();
    if (!tab) return;
    const now = Date.now();
    if (now - hardStopArmedAt > 2000) {
        hardStopArmedAt = now;
        if (button) {
            button.textContent = text("Chạm lần nữa để dừng (2 s)", "Tap again to stop (2 s)");
            setTimeout(() => {
                if (Date.now() - hardStopArmedAt >= 2000) {
                    hardStopArmedAt = 0;
                    button.dataset.armed = "false";
                    button.textContent = text("DỪNG TẤT CẢ", "HARD STOP");
                }
            }, 2100);
        }
        return;
    }
    hardStopArmedAt = 0;
    tab.globalHardStop = true;
    const names = (tab.batchEditorNames || []).concat(tab.images.map(image => image.uploaded).filter(Boolean));
    for (const task of tab.sequenceJobs) { try { task.abort.abort(); } catch { } }
    tab.sequenceJobs = [];
    tab.images.forEach((image, index) => {
        if (!["done", "skipped", "error"].includes(tab.states[index])) tab.states[index] = "stopped";
    });
    tab.windowStart = tab.totalRounds;
    try { await postMobile("batch-control", { action: "hard_stop", names }); } catch { }
    tab.batchEditorNames = [];
    save();
    tab.busy = false;
    tab.stage = "Đã dừng";
    setTabStatus(tab, "Đã DỪNG toàn bộ lô. Ảnh đã xong vẫn được giữ.", "Stopped the whole album. Finished images are kept.");
    render();
    toast(text("Đã dừng toàn bộ lô ảnh.", "Stopped the whole album."));
}

function showSampling(tab, value, max) {
    if (!Number.isFinite(value) || !Number.isFinite(max) || max <= 0) return;
    if (!tab.firstSampleAt && value > 0) {
        tab.firstSampleAt = Date.now();
        tab.firstSampleStep = value;
    }
    const step = Math.min(max, Math.max(0, value));
    tab.percent = Math.round(step / max * 100);
    updateVlmState(tab);
    tab.stage = `Lấy mẫu · ${step}/${max} bước`;
    const elapsedSteps = step - tab.firstSampleStep;
    tab.remaining = step >= max ? "Đang hoàn tất ảnh..." : elapsedSteps > 0 && tab.firstSampleAt
        ? `Còn khoảng ${duration((Date.now() - tab.firstSampleAt) / 1000 / elapsedSteps * (max - step))} lấy mẫu`
        : "Đang tính thời gian còn lại...";
    if (tab.id === selectedId) renderStatus();
}

function connectProgress() {
    const protocol = location.protocol === "https:" ? "wss:" : "ws:";
    const current = new WebSocket(`${protocol}//${location.host}/ws?clientId=${encodeURIComponent(clientId)}${authToken ? `&token=${encodeURIComponent(authToken)}` : ""}`);
    socket = current;
    current.onmessage = event => {
        if (typeof event.data !== "string") return;
        let message;
        try { message = JSON.parse(event.data); } catch { return; }
        const data = message.data;
        const tab = tabs.find(item => item.jobId === data?.prompt_id ||
            item.sequenceJobs?.some(job => job.id === data?.prompt_id));
        if (!tab) return;
        const round = tab.sequenceJobs?.find(job => job.id === data?.prompt_id);
        if (round) {
            tab.currentRound = round.index + 1;
            if (tab.states[round.index] === "queued") { tab.states[round.index] = "drawing"; if (tab.id === selectedId) renderAlbum(); }
        }
        if (message.type === "progress" && String(data.node) === "11") {
            showSampling(tab, Number(data.value), Number(data.max));
        } else if (message.type === "progress_state" && data.nodes?.["11"]?.state === "running") {
            showSampling(tab, Number(data.nodes["11"].value), Number(data.nodes["11"].max));
        } else if (message.type === "executing") {
            if (round && tab.states[round.index] !== "drawing") { tab.states[round.index] = "drawing"; if (tab.id === selectedId) renderAlbum(); }
            const stages = { "5": "Mã hóa ảnh và prompt", "11": "Chuẩn bị lấy mẫu", "12": "Đang giải mã ảnh", "13": "Đang lưu ảnh", "21": "Đang mã hóa vùng chọn", "22": "Đang áp mask" };
            if (stages[data.node]) tab.stage = stages[data.node];
            if (data.node === "12" || data.node === "13") tab.remaining = "Đang hoàn tất ảnh...";
            if (tab.id === selectedId) renderStatus();
        }
    };
    current.onclose = () => {
        if (socket === current) reconnectTimer = setTimeout(connectProgress, 2500);
    };
}

async function waitForResult(tab, id, signal = null) {
    let missing = 0;
    for (;;) {
        if (signal?.aborted) throw new Error(text("Đã bỏ qua ảnh này.", "This image was skipped."));
        await new Promise(resolve => setTimeout(resolve, 1200));
        let history;
        try { history = await responseJSON(await fetch(`/history/${encodeURIComponent(id)}`, { cache: "no-store" })); }
        catch (error) {
            tab.stage = "Mất kết nối · đang thử lại";
            if (tab.id === selectedId) renderStatus();
            continue;
        }
        const job = history[id];
        if (!job) {
            if (++missing >= 3) {
                let queue;
                try { queue = await responseJSON(await fetch("/queue", { cache: "no-store" })); }
                catch { continue; }
                const present = [...(queue.queue_running || []), ...(queue.queue_pending || [])]
                    .some(entry => entry[1] === id);
                if (!present) throw new Error("Lượt chạy không còn trên server. Bạn có thể chạy lại.");
                missing = 0;
            }
            continue;
        }
        if (job.status?.status_str !== "success") {
            const error = job.status?.messages?.findLast(entry => entry[0] === "execution_error")?.[1];
            throw new Error(error?.exception_message || "ComfyUI không hoàn thành lượt chỉnh sửa.");
        }
        const image = job.outputs?.["13"]?.images?.[0];
        if (!image) throw new Error("Lượt chạy hoàn tất nhưng không có ảnh đầu ra.");
        return {
            url: outputURL(image), filename: image.filename,
            artifact: { filename: image.filename, subfolder: image.subfolder || "", type: image.type || "output" },
        };
    }
}

function decorateResult(tab, result, index, prompt) {
    if (!result || result.error) return result;
    const target = (tab.traceTargets || []).find(item => item.index === index);
    result.prompt_id = target?.id || tab.jobId || result.prompt_id;
    result.source = tab.images[index]?.uploaded || tab.images[0]?.uploaded || "";
    result.prompt = prompt || tab.jobPrompt || tab.prompt;
    result.technical = {
        denoise: tab.denoise, resolution: tab.resolution, speed: tab.speed,
        mask: maskDirty(tab), protect: tab.protect, outpaint: tab.outpaint,
        structure: Boolean(tab.structure), subject: Boolean(tab.subject), mode: tab.mode,
    };
    return result;
}

function revealResult() {
    if (selected()?.result) window.yuuriReferences?.navigate(selected(), 'result');
    if (!window.matchMedia("(max-width: 760px)").matches) return;
    const result = document.querySelector(".result");
    if (!result) return;
    setTimeout(() => result.scrollIntoView({ behavior: "smooth", block: "start" }), 180);
}

async function track(tab) {
    let completed = false;
    try {
        const result = await waitForResult(tab, tab.jobId);
        tab.result = await refineResult(tab, decorateResult(tab, result, 0, tab.jobPrompt),
            inputURL(tab.images[0].uploaded));
        tab.view = "after";
        tab.stage = "Hoàn tất";
        tab.percent = 100;
        tab.remaining = "Đã lưu ảnh";
        setTabStatus(tab, "Đã xong · ảnh đã lưu trên laptop", "Hoàn tất");
        notifyIfHidden(tab, tab.jobId, tab.result, 1);
        completePending(tab.jobId);
        if (settings.autoDeleteInputs) deleteInputs(tab.images);
        completed = true;
    }
    catch (error) {
        tab.stage = "Đã dừng";
        setTabStatus(tab, `Lỗi: ${error.message}`, "Có lỗi");
        completePending(tab.jobId);
    } finally {
        tab.jobId = null;
        tab.busy = false;
        stopTraceWatch(tab.id);
        refreshTraces(tab);
        save();
        if (tab.id === selectedId) {
            render();
            if (completed) {
                revealResult();
                if (settings.autoReview) reviewResult(tab);
            }
        } else renderTabs();
    }
}

/* ---------- Background sync and notifications ---------- */
function readPending() {
    try {
        const value = JSON.parse(localStorage.getItem(PENDING_KEY));
        return Array.isArray(value) ? value.filter(item => item?.id) : [];
    } catch { return []; }
}

function writePending(items) {
    localStorage.setItem(PENDING_KEY, JSON.stringify(items.slice(-40)));
    if (typeof renderSettings === "function") {
        const state = $("#pending-state");
        if (state) state.textContent = items.length
            ? text(`${items.length} lượt đang chạy được nhớ cho lần mở sau.`, `${items.length} running jobs are remembered for the next launch.`)
            : text("Không có lượt chạy nào đang chờ.", "No running jobs are waiting.");
    }
}

function registerPending(tab, id, index = 0) {
    if (!settings.background) return;
    const items = readPending().filter(item => item.id !== id);
    items.push({
        id, tabId: tab.id, tabNumber: tab.number, name: tab.name || "", index,
        sourceName: tab.images[index]?.uploaded || tab.images[0]?.uploaded || "",
        prompt: tab.prompt, mode: tab.mode, startedAt: Date.now(),
    });
    writePending(items);
}

function completePending(id) {
    const items = readPending();
    const next = items.filter(item => item.id !== id);
    if (next.length !== items.length) writePending(next);
}

async function notifyIfHidden(tab, id, result, index) {
    if (!settings.notify || document.visibilityState === "visible") return;
    const title = text("Yuuri-EDA đã vẽ xong", "Yuuri-EDA finished");
    const body = text(`Ảnh ${index} sẵn sàng. Chạm để mở.`, `Image ${index} is ready. Tap to open.`);
    try {
        if (!("Notification" in window) || Notification.permission !== "granted") return;
        const registration = await navigator.serviceWorker?.getRegistration("/mobile/");
        if (registration) {
            await registration.showNotification(title, {
                body, icon: result.url, image: result.url, tag: `lcim-${id}`, renotify: true,
                data: { url: "/mobile" },
            });
        } else {
            new Notification(title, { body, icon: result.url, tag: `lcim-${id}` });
        }
        if (settings.vibrate && navigator.vibrate) navigator.vibrate([40, 60, 40]);
    } catch { }
}

async function requestNotifications() {
    if (!("Notification" in window)) { toast(text("Trình duyệt không hỗ trợ thông báo.", "This browser does not support notifications.")); return; }
    try {
        if ("serviceWorker" in navigator) {
            try { await navigator.serviceWorker.register("/mobile/sw.js", { scope: "/mobile" }); } catch { }
        }
        const permission = await Notification.requestPermission();
        updateNotifyState();
        toast(permission === "granted" ? text("Đã bật thông báo.", "Notifications enabled.") : text("Chưa được cấp quyền thông báo.", "Notification permission was not granted."));
    } catch { toast(text("Không xin được quyền thông báo.", "Could not request notification permission.")); }
}

async function scanPending() {
    if (!settings.background) return;
    const items = readPending();
    for (const item of items) {
        try {
            const response = await fetch(`/history/${encodeURIComponent(item.id)}`, { cache: "no-store" });
            if (!response.ok) continue;
            const history = await response.json();
            const job = history[item.id];
            if (!job) {
                const queue = await responseJSON(await fetch("/queue", { cache: "no-store" }));
                const present = [...(queue.queue_running || []), ...(queue.queue_pending || [])]
                    .some(entry => entry[1] === item.id);
                if (!present) {
                    completePending(item.id);
                    toast(text(`Lượt ${item.tabNumber || item.index + 1} không còn trên server.`, `Job ${item.tabNumber || item.index + 1} is no longer on the server.`));
                }
                continue;
            }
            if (job.status?.status_str === "success") {
                const image = job.outputs?.["13"]?.images?.[0];
                if (image) {
                    if (!tabs.some(tab => tab.id === item.tabId)) {
                        const tab = newTab();
                        tab.id = item.tabId || tab.id;
                        tab.number = item.tabNumber || tab.number;
                        tab.name = item.name || text(`Khôi phục ${tab.number}`, `Recovered ${tab.number}`);
                        tab.mode = "combine";
                        tab.prompt = item.prompt || "";
                        tab.result = { url: outputURL(image), filename: image.filename };
                        tab.before = item.sourceName ? inputURL(item.sourceName) : null;
                        tab.state = "Hoàn tất";
                        tab.status = "Đã xong · ảnh đã lưu trên laptop";
                        if (item.sourceName) tab.images = [{ name: item.sourceName, uploaded: item.sourceName, url: inputURL(item.sourceName) }];
                        tabs.push(tab);
                        selectedId = tab.id;
                        save();
                        render();
                        toast(text(`Đã khôi phục ảnh của tab ${tab.number}.`, `Recovered the result for tab ${tab.number}.`));
                    }
                    completePending(item.id);
                    if (settings.notify) {
                        try {
                            const reg = await navigator.serviceWorker?.getRegistration("/mobile/");
                            if (reg && typeof Notification !== "undefined" && Notification.permission === "granted") {
                                await reg.showNotification(text("Yuuri-EDA đã vẽ xong", "Yuuri-EDA finished"),
                                    { body: text("Ảnh đã sẵn sàng.", "Your image is ready."), icon: image ? outputURL(image) : undefined, tag: `lcim-${item.id}`, data: { url: "/mobile" } });
                            }
                        } catch { }
                    }
                } else {
                    completePending(item.id);
                }
                continue;
            }
            const tab = tabs.find(tab => tab.id === item.tabId);
            if (!tab) {
                const recovered = newTab();
                recovered.id = item.tabId || recovered.id;
                recovered.number = item.tabNumber || recovered.number;
                recovered.name = item.name || text(`Khôi phục ${recovered.number}`, `Recovered ${recovered.number}`);
                recovered.mode = "combine";
                recovered.prompt = item.prompt || "";
                recovered.status = "Đang xử lý trên laptop...";
                recovered.state = "Đang xử lý";
                recovered.stage = "Đang xếp hàng hoặc nạp model";
                recovered.busy = true;
                recovered.jobId = item.id;
                recovered.traceTargets = [{ index: 0, id: item.id }];
                recovered.vlmStatus = "running";
                if (item.sourceName) recovered.images = [{ name: item.sourceName, uploaded: item.sourceName, url: inputURL(item.sourceName) }];
                tabs.push(recovered);
                selectedId = recovered.id;
                save();
                render();
                watchTraces(recovered, 500);
                track(recovered);
            }
        } catch { }
    }
}

/* ---------- Export ---------- */
const CRC32_TABLE = (() => {
    const table = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
        let value = n;
        for (let bit = 0; bit < 8; bit++) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
        table[n] = value >>> 0;
    }
    return table;
})();

function crc32(bytes) {
    let value = 0xffffffff;
    for (let index = 0; index < bytes.length; index++) {
        value = CRC32_TABLE[(value ^ bytes[index]) & 0xff] ^ (value >>> 8);
    }
    return (value ^ 0xffffffff) >>> 0;
}

/* Build a ZIP archive with stored (uncompressed) entries: no extra library,
   works offline, and every result keeps its original bytes. */
function zipStore(entries) {
    const encoder = new TextEncoder();
    const chunks = [];
    const central = [];
    let offset = 0;
    for (const entry of entries) {
        const name = encoder.encode(entry.name);
        const data = entry.data;
        const crc = crc32(data);
        const now = new Date();
        const time = ((now.getHours() << 11) | (now.getMinutes() << 5) | Math.floor(now.getSeconds() / 2)) & 0xffff;
        const day = (((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate()) & 0xffff;
        const local = new Uint8Array(30 + name.length);
        const view = new DataView(local.buffer);
        view.setUint32(0, 0x04034b50, true);
        view.setUint16(4, 20, true);
        view.setUint16(6, 0x0800, true);
        view.setUint16(8, 0, true);
        view.setUint16(10, time, true);
        view.setUint16(12, day, true);
        view.setUint32(14, crc, true);
        view.setUint32(18, data.length, true);
        view.setUint32(22, data.length, true);
        view.setUint16(26, name.length, true);
        view.setUint16(28, 0, true);
        local.set(name, 30);
        chunks.push(local, data);
        central.push({ name, crc, size: data.length, time, day, offset });
        offset += local.length + data.length;
    }
    const centralStart = offset;
    for (const item of central) {
        const record = new Uint8Array(46 + item.name.length);
        const view = new DataView(record.buffer);
        view.setUint32(0, 0x02014b50, true);
        view.setUint16(4, 20, true);
        view.setUint16(6, 20, true);
        view.setUint16(8, 0x0800, true);
        view.setUint16(10, 0, true);
        view.setUint16(12, item.time, true);
        view.setUint16(14, item.day, true);
        view.setUint32(16, item.crc, true);
        view.setUint32(20, item.size, true);
        view.setUint32(24, item.size, true);
        view.setUint16(28, item.name.length, true);
        view.setUint32(42, item.offset, true);
        record.set(item.name, 46);
        chunks.push(record);
        offset += record.length;
    }
    const end = new Uint8Array(22);
    const view = new DataView(end.buffer);
    view.setUint32(0, 0x06054b50, true);
    view.setUint16(8, central.length, true);
    view.setUint16(10, central.length, true);
    view.setUint32(12, offset - centralStart, true);
    view.setUint32(16, centralStart, true);
    chunks.push(end);
    return new Blob(chunks, { type: "application/zip" });
}

async function downloadAllResults(onlyBatch = false) {
    const tab = selected();
    let results = (tab?.results || []).filter(result => result?.url && !result.error);
    // The "current batch" button exports only the current page/window, so a
    // long album can be delivered in pieces instead of one large ZIP.
    if (onlyBatch && tab) {
        const start = (tab.albumPage || 0) * ALBUM_PAGE;
        results = results.filter(result => {
            const index = tab.results.indexOf(result);
            return index >= start && index < start + ALBUM_PAGE;
        });
    }
    if (results.length < (onlyBatch ? 1 : 2)) return;
    const button = onlyBatch ? $("#download-album") : $("#download-all");
    const label = text("Tải tất cả ảnh về", "Download all images");
    if (button) { button.disabled = true; button.textContent = text("Đang gói ảnh…", "Packing images…"); }
    try {
        // Small albums zip in the browser with zero round trips. A big album is
        // registered on the server and streamed, so the phone never has to fetch
        // and hold dozens of full images to build the ZIP itself.
        if (results.length <= 20) {
            const entries = [];
            for (let index = 0; index < results.length; index++) {
                const response = await fetch(results[index].url);
                if (!response.ok) throw new Error(`HTTP ${response.status}`);
                const data = new Uint8Array(await response.arrayBuffer());
                const extension = (results[index].filename?.match(/\.[a-z0-9]+$/i) || [".png"])[0];
                entries.push({ name: `yuuri-${String(index + 1).padStart(2, "0")}${extension}`, data });
            }
            const url = URL.createObjectURL(zipStore(entries));
            const anchor = document.createElement("a");
            anchor.href = url;
            anchor.download = `yuuri-eda-${tab.number || 1}-${entries.length}-anh.zip`;
            document.body.append(anchor);
            anchor.click();
            anchor.remove();
            setTimeout(() => URL.revokeObjectURL(url), 5000);
            toast(text(`Đã tải ${entries.length} ảnh trong một tệp ZIP.`, `Downloaded ${entries.length} images as one ZIP file.`));
        } else {
            const items = results.map(result => result.artifact || { filename: result.filename, subfolder: "", type: "output" });
            const album = await postMobile("batch-album", { items });
            const anchor = document.createElement("a");
            anchor.href = withToken(`/mobile/batch-zip?album=${encodeURIComponent(album.token)}`);
            anchor.download = `yuuri-eda-${tab.number || 1}-${album.count}-anh.zip`;
            document.body.append(anchor);
            anchor.click();
            anchor.remove();
            toast(text(`Máy chủ đang gói ${album.count} ảnh thành ZIP.`, `The server is packing ${album.count} images into a ZIP.`));
        }
    } catch (error) {
        toast(text(`Không gói được ảnh: ${error.message}`, `Could not pack the images: ${error.message}`));
    } finally {
        if (button) { button.disabled = false; button.textContent = label; }
    }
}

/* Save each result straight to the Android Photos / gallery without building a
   ZIP: fetch → Blob with the auth header, click a per-image <a download> 400 ms
   apart so the OS registers each one, then offer navigator.share when the
   browser supports sharing files. */
async function downloadAllPhotos() {
    const tab = selected();
    const results = (tab?.results || []).filter(result => result?.url && !result.error);
    if (results.length < 2) return;
    const button = $("#download-all-photos");
    if (button) { button.disabled = true; button.textContent = text("Đang lưu ảnh…", "Saving images…"); }
    const files = [];
    try {
        for (let index = 0; index < results.length; index++) {
            const url = results[index].displayUrl || results[index].url;
            let response;
            try {
                response = await fetch(withToken(url), { cache: "no-store", headers: authHeaders() });
                if (!response.ok && effectiveToken()) {
                    // Retry without the header in case the route only accepts ?token=
                    response = await fetch(withToken(url), { cache: "no-store" });
                }
            } catch { continue; }
            if (!response.ok) continue;
            const blob = await response.blob();
            const extension = (results[index].filename?.match(/\.[a-z0-9]+$/i) || [".png"])[0];
            const name = `yuuri-${String(index + 1).padStart(3, "0")}${extension}`;
            const file = new File([blob], name, { type: blob.type || "image/png" });
            files.push(file);
            const href = URL.createObjectURL(blob);
            const anchor = document.createElement("a");
            anchor.href = href;
            anchor.download = name;
            document.body.append(anchor);
            anchor.click();
            anchor.remove();
            setTimeout(() => URL.revokeObjectURL(href), 60000);
            if (index < results.length - 1) await new Promise(resolve => setTimeout(resolve, 400));
        }
        if (files.length && navigator.canShare && navigator.canShare({ files })) {
            try { await navigator.share({ files, title: "Yuuri-EDA" }); } catch { /* user cancelled */ }
        }
        toast(files.length
            ? text(`Đã gửi ${files.length} ảnh về Thư viện Ảnh (không nén ZIP).`, `Sent ${files.length} images to your photo library (no ZIP).`)
            : text("Không lưu được ảnh nào.", "No images could be saved."));
    } catch (error) {
        toast(text(`Không lưu được ảnh: ${error.message}`, `Could not save images: ${error.message}`));
    } finally {
        if (button) { button.disabled = false; button.textContent = text("Tải tất cả về Ảnh (Không nén ZIP)", "Download all to Photos (no ZIP)"); }
    }
}

async function downloadConverted(format, quality) {
    const tab = selected();
    if (!tab?.result) return;
    const base = tab.result.filename.replace(/\.[^.]+$/, "") || "qwen-edit";
    try {
        const response = await fetch(tab.result.displayUrl || tab.result.url);
        const bitmap = await createImageBitmap(await response.blob());
        const canvas = document.createElement("canvas");
        canvas.width = bitmap.width;
        canvas.height = bitmap.height;
        const context = canvas.getContext("2d");
        if (format === "jpg") { context.fillStyle = "#ffffff"; context.fillRect(0, 0, canvas.width, canvas.height); }
        context.drawImage(bitmap, 0, 0);
        const type = format === "png" ? "image/png" : format === "webp" ? "image/webp" : "image/jpeg";
        const blob = await canvasBlob(canvas, type, format === "png" ? undefined : quality / 100);
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement("a");
        anchor.href = url;
        anchor.download = `${base}.${format === "jpg" ? "jpg" : format}`;
        document.body.append(anchor);
        anchor.click();
        anchor.remove();
        setTimeout(() => URL.revokeObjectURL(url), 5000);
    } catch {
        const anchor = document.createElement("a");
        anchor.href = tab.result.displayUrl || tab.result.url;
        anchor.download = tab.result.filename;
        anchor.click();
    }
}

/* ---------- Rendering ---------- */
function renderResolutionHint() {
    const value = Number($("#resolution-number").value);
    if (Number.isInteger(value) && value >= 32 && value <= 4096) $("#resolution-value").textContent = value;
    $("#resolution-hint").textContent = value > 768
        ? text("Giá trị cao hơn 768 có thể thiếu RAM/VRAM và chạy chậm.", "Above 768 may exhaust RAM/VRAM and run slowly.")
        : value === 768 ? text("Mặc định 768 · ảnh giữ tỷ lệ gốc", "Default 768 · original aspect ratio") : text("Ảnh giữ tỷ lệ gốc", "Original aspect ratio");
}

function render() {
    const tab = selected();
    window.yuuriStudio?.sync(tab);
    renderTabs();
    $("#prompt").value = tab.prompt;
    $("#negative-prompt").value = tab.avoid;
    $("#prompt").disabled = tab.busy;
    $("#negative-prompt").disabled = tab.busy;
    $("#resolution-number").value = tab.resolution;
    $("#resolution-slider").value = tab.resolution;
    $("#resolution-value").textContent = tab.resolution;
    $("#resolution-slider").disabled = tab.busy;
    $("#resolution-number").disabled = tab.busy;
    renderResolutionHint();
    $("#source-message").textContent = "";
    document.body.classList.toggle("has-result", Boolean(tab.result));
    renderImages();
    syncActiveModules(tab);
    document.querySelectorAll(".mode-option").forEach(button => {
        const active = button.dataset.mode === tab.mode;
        button.classList.toggle("active", active);
        button.setAttribute("aria-pressed", String(active));
        button.disabled = tab.busy;
    });
    $("#mode-hint").textContent = tab.mode === "sequence"
        ? text("Mỗi ảnh là một lượt riêng trong album; dispatcher giữ đầy cửa sổ và dọn file tạm sau mỗi ảnh." , "Each image is a separate edit in the album; the dispatcher keeps the window full and cleans temp files per image.")
        : text("Nhiều ảnh được ghép trong một lượt chỉnh sửa.", "All images are combined in one edit.");
    $("#speed-mode").value = tab.speed || "balanced";
    $("#speed-mode").disabled = tab.busy;
    $("#speed-mode").closest("label")?.classList.toggle("is-disabled", tab.busy);
    const rolesToggle = $("#vlm-roles");
    rolesToggle.checked = tab.vlmRoles !== false;
    rolesToggle.disabled = tab.busy || tab.editMode === "direct";
    renderSpeedHint();
    $("#advanced-summary").textContent = summaryValue(tab);
    $("#add-group").disabled = tab.busy;
    $("#group-paste").disabled = tab.busy;
    renderGroups();
    renderUpgrade(tab);
    renderResult();
    renderStatus();
}

function renderSpeedHint() {
    const value = $("#speed-mode")?.value || settings.speed;
    $("#speed-hint").textContent = {
        fast: text("Nhanh nhất: phù hợp thử bố cục, khoảng 1–2 phút ở 768.", "Fastest: good for layout drafts, about 1–2 minutes at 768."),
        balanced: text("Mặc định: chi tiết ổn định hơn, chậm hơn Nhanh một chút.", "Default: steadier detail, a little slower than Fast."),
        max: text("Model base 25 bước: đẹp hơn nhưng có thể mất 10–15 phút trên 6 GB.", "Base model, 25 steps: better detail but can take 10–15 minutes on 6 GB."),
    }[value] || "";
}

function selectView(view, force = false) {
    const tab = selected();
    if (view === "before" && !tab.before) return;
    if (!force && tab.view === view) return;
    tab.view = view;
    $("#result-image").src = view === "before" ? tab.before : (tab.result.displayUrl || tab.result.url);
    $("#result-image").alt = view === "before" ? text("Ảnh chính ban đầu", "Original image") : text("Ảnh đã chỉnh sửa", "Edited image");
    document.querySelectorAll(".compare button").forEach(button => {
        const active = button.dataset.view === view;
        button.classList.toggle("active", active);
        button.setAttribute("aria-pressed", String(active));
    });
    save();
}

function addImages(files, group = null) {
    const tab = selected();
    if (tab.busy) return;
    const images = Array.from(files);
    if (images.some(file => !file.type.startsWith("image/"))) {
        $("#source-message").textContent = text("Chỉ chọn tệp ảnh.", "Select image files only.");
        return;
    }
    if (group) {
        group.images.push(...images.map(file => ({
            file, url: URL.createObjectURL(file), name: file.name, uploaded: null,
        })));
        $("#source-message").textContent = "";
        save();
        renderGroups();
        return;
    }
    $("#source-message").textContent = "";
    const pasteArea = $("#paste-area");
    if (pasteArea) pasteArea.hidden = true;
    if (!images.length) return;
    // Appending a reference leaves image 1 and its mask coordinate space intact.
    if (!tab.images.length) {
        tab.maskCanvas = null;
        tab.maskHistory = [];
        tab.maskCount = 0;
        tab.outpaint = false;
        tab.overlay = null;
        tab.edgeMap = null;
        tab.maskRevision = (tab.maskRevision || 0) + 1;
        clearMaskDraftsForTab(tab);
    }
    albumAddFiles(tab, images);
}

/* Album staging: every source file gets a stable index, its File copy goes to
   IndexedDB and a lazy 128 px thumbnail fills the grid without blocking. */
function albumAddFiles(tab, files) {
    const start = tab.images.length;
    files.forEach((file, offset) => {
        const index = start + offset;
        const image = { file, url: URL.createObjectURL(file), name: file.name,
            uploaded: null, index, stored: true, width: 0, height: 0 };
        tab.images.push(image);
        tab.states[index] = "waiting";
        tab.temps[index] = { prepared: null, mask: null };
        // Read the File into its own backing Blob before the album keeps it:
        // Android Chrome / Cốc Cốc can revoke the original File handle a few
        // minutes after the picker closes, so the IndexedDB copy must not depend
        // on it. Until the copy lands the dispatcher reads the IndexedDB file.
        materializeAlbumFile(tab, index, file, image);
        albumThumb(file).then(url => {
            image.thumb = url;
            if (tab.id === selectedId && tab.albumPage === Math.floor(index / ALBUM_PAGE)) renderAlbum();
        }).catch(() => {});
        const probe = new Image();
        probe.onload = () => { image.width = probe.naturalWidth; image.height = probe.naturalHeight; };
        probe.src = image.url;
    });
    const count = tab.images.length;
    if (count > ALBUM_RELOAD_LIMIT) {
        tab.reloadWarn = count;
        $("#source-message").textContent = text(
            `${count} ảnh vượt giới hạn lưu reload (${ALBUM_RELOAD_LIMIT}). Album vẫn chạy nhưng không khôi phục được sau khi đóng tab.`,
            `${count} images exceed the reload limit (${ALBUM_RELOAD_LIMIT}). The album still runs but cannot be restored after the tab closes.`);
    }
    save();
    renderImages();
    renderAlbum();
}

/* ---------- v1.0.3: client-side fidelity, masks, tools and privacy ---------- */

function recountMask(tab) {
    const canvas = tab.maskCanvas;
    if (!canvas) return 0;
    const width = canvas.width;
    const height = canvas.height;
    const data = canvas.getContext("2d", { willReadFrequently: true }).getImageData(0, 0, width, height).data;
    const step = Math.max(1, Math.floor(Math.sqrt(width * height / 250000)));
    let painted = 0;
    for (let y = 0; y < height; y += step) {
        for (let x = 0; x < width; x += step) {
            if (data[(y * width + x) * 4 + 3] > 32) painted++;
        }
    }
    tab.maskCount = painted ? painted * step * step : 0;
    tab.maskMeasure = undefined;
    tab.maskRevision = (tab.maskRevision || 0) + 1;
    invalidateMaskOverlay(tab);
    paintMaskView();
    renderMaskSummary();
    updateMaskWarning(tab);
    save();
    scheduleMaskDraft(tab);
    return tab.maskCount;
}

function maskScaledCanvas(tab, width, height) {
    if (!maskDirty(tab)) return null;
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    canvas.getContext("2d").drawImage(tab.maskCanvas, 0, 0, width, height);
    return canvas;
}

/* CIELAB (D65) helpers for the Reinhard palette match. */
function srgbToLinear(value) {
    const v = value / 255;
    return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
}
function rgbToLab(r, g, b, out) {
    const R = srgbToLinear(r), G = srgbToLinear(g), B = srgbToLinear(b);
    let x = (R * 0.4124 + G * 0.3576 + B * 0.1805) / 0.95047;
    let y = (R * 0.2126 + G * 0.7152 + B * 0.0722);
    let z = (R * 0.0193 + G * 0.1192 + B * 0.9505) / 1.08883;
    const f = t => t > 0.008856 ? Math.cbrt(t) : (7.787 * t + 16 / 116);
    x = f(x); y = f(y); z = f(z);
    out[0] = 116 * y - 16;
    out[1] = 500 * (x - y);
    out[2] = 200 * (y - z);
    return out;
}
function labToRgb(L, a, b, out) {
    const fy = (L + 16) / 116, fx = fy + a / 500, fz = fy - b / 200;
    const f = t => t > 0.206897 ? t * t * t : (t - 16 / 116) / 7.787;
    const x = f(fx) * 0.95047, y = f(fy), z = f(fz) * 1.08883;
    let R = x * 3.2406 - y * 1.5372 - z * 0.4986;
    let G = -x * 0.9689 + y * 1.8758 + z * 0.0415;
    let B = x * 0.0557 - y * 0.2040 + z * 1.0570;
    const g = t => t <= 0.0031308 ? 12.92 * t : 1.055 * Math.pow(Math.max(0, t), 1 / 2.4) - 0.055;
    out[0] = Math.max(0, Math.min(255, g(R) * 255));
    out[1] = Math.max(0, Math.min(255, g(G) * 255));
    out[2] = Math.max(0, Math.min(255, g(B) * 255));
    return out;
}
function labStats(data, width, height, stride = 3) {
    const lab = [0, 0, 0];
    let n = 0, sa = 0, sb = 0, saa = 0, sbb = 0;
    for (let y = 0; y < height; y += stride) {
        for (let x = 0; x < width; x += stride) {
            const i = (y * width + x) * 4;
            rgbToLab(data[i], data[i + 1], data[i + 2], lab);
            sa += lab[1]; sb += lab[2]; saa += lab[1] * lab[1]; sbb += lab[2] * lab[2];
            n++;
        }
    }
    if (!n) return null;
    const ma = sa / n, mb = sb / n;
    return { a: ma, b: mb, sa: Math.sqrt(Math.max(1e-4, saa / n - ma * ma)),
             sb: Math.sqrt(Math.max(1e-4, sbb / n - mb * mb)), n };
}
/* Reinhard transfer on the chroma channels only: the AI result keeps its own
   light and detail, while the source palette, white balance and saturation win. */
function matchPalette(sourceCanvas, targetCtx, width, height) {
    if (!sourceCanvas || width * height > 2600000) return false;
    const sourceCtx = sourceCanvas.getContext("2d", { willReadFrequently: true });
    const sourceData = sourceCtx.getImageData(0, 0, width, height).data;
    const target = targetCtx.getImageData(0, 0, width, height);
    const data = target.data;
    const src = labStats(sourceData, width, height, 3);
    const gen = labStats(data, width, height, 3);
    if (!src || !gen) return false;
    const ka = Math.max(0.1, Math.min(4, src.sa / gen.sa));
    const kb = Math.max(0.1, Math.min(4, src.sb / gen.sb));
    const lab = [0, 0, 0];
    const rgb = [0, 0, 0];
    for (let i = 0; i < data.length; i += 4) {
        rgbToLab(data[i], data[i + 1], data[i + 2], lab);
        const a = src.a + ka * (lab[1] - gen.a);
        const b = src.b + kb * (lab[2] - gen.b);
        labToRgb(lab[0], a, b, rgb);
        data[i] = rgb[0];
        data[i + 1] = rgb[1];
        data[i + 2] = rgb[2];
    }
    targetCtx.putImageData(target, 0, 0);
    return true;
}

async function refineResult(tab, result, sourceUrl) {
    if (!result?.url || !sourceUrl || result.refined) return result;
    result.rawUrl = result.url;
    try {
        const [sourceBitmap, response] = await Promise.all([
            loadBitmap(sourceUrl),
            fetch(result.url, { cache: "no-store" }),
        ]);
        const resultBitmap = await createImageBitmap(await response.blob());
        const width = resultBitmap.width;
        const height = resultBitmap.height;
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        ctx.drawImage(resultBitmap, 0, 0, width, height);
        const sourceCanvas = document.createElement("canvas");
        sourceCanvas.width = width;
        sourceCanvas.height = height;
        const sourceCtx = sourceCanvas.getContext("2d", { willReadFrequently: true });
        sourceCtx.drawImage(sourceBitmap, 0, 0, width, height);
        const mask = maskScaledCanvas(tab, width, height);
        // Colour transforms precede the final composite so locked pixels survive
        // even a global palette change. Outpainting has a different coordinate space.
        if (!tab.outpaint && settings.colorLock) matchPalette(sourceCanvas, ctx, width, height);
        if (!tab.outpaint && ["color", "luminosity"].includes(settings.chromaBlend)) {
            ctx.globalCompositeOperation = settings.chromaBlend;
            ctx.drawImage(sourceCanvas, 0, 0, width, height);
            ctx.globalCompositeOperation = "source-over";
        }
        if (mask && !tab.outpaint) {
            const maskData = mask.getContext("2d", { willReadFrequently: true })
                .getImageData(0, 0, width, height).data;
            const original = sourceCtx.getImageData(0, 0, width, height).data;
            const target = ctx.getImageData(0, 0, width, height);
            const out = target.data;
            if (tab.protect) for (let i = 3; i < out.length; i += 4) maskData[i] = 255 - maskData[i];
            // Boundary-Ring CIELAB harmonization: sample a ~20 px ring just
            // outside the mask on the original and pull the inside region's L*,
            // a*, b* toward it so skin/background around the seam matches.
            harmonizeBoundaryRing(original, out, maskData, width, height, 20);
            for (let i = 0; i < out.length; i += 4) {
                const weight = maskData[i + 3] / 255;
                if (weight === 1) continue;
                for (let c = i; c < i + 4; c++) out[c] = original[c] + (out[c] - original[c]) * weight;
            }
            ctx.putImageData(target, 0, 0);
        }
        const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/png"));
        if (blob) {
            result.displayUrl = URL.createObjectURL(blob);
            result.refined = true;
        }
        resultBitmap.close?.();
    } catch { /* keep the raw result when the browser refuses a canvas read */ }
    return result;
}

/* Boundary-Ring CIELAB Harmonization (v1.0.7).
   Samples a band ~`ring` px wide just OUTSIDE the mask on the original image and
   measures the generated pixels on the inner boundary, then shifts the inside
   region's L*, a*, b* by the difference (clamped) so the seam has no visible
   colour/lighting step against surrounding skin or background. Returns true
   when it changed pixels. */
function harmonizeBoundaryRing(sourceData, output, maskData, width, height, ring) {
    const n = width * height;
    if (n > 4200000) return false;
    const inside = new Uint8Array(n);
    let insideCount = 0;
    for (let i = 0; i < n; i++) {
        if (maskData[i * 4 + 3] >= 96) { inside[i] = 1; insideCount++; }
    }
    if (!insideCount || insideCount > n * 0.9) return false;
    const r = Math.max(2, Math.min(20, Math.round(ring) || 20));
    // Separable dilation of the inside mask by r: gives inside ∪ ring.
    const horizontal = new Uint8Array(n);
    for (let y = 0; y < height; y++) {
        const row = y * width;
        let count = 0;
        for (let x = -r; x < width; x++) {
            if (x + r < width) count += inside[row + x + r];
            if (x > r) count -= inside[row + x - r - 1];
            if (x >= 0) horizontal[row + x] = Number(count > 0);
        }
    }
    const dilated = new Uint8Array(n);
    for (let x = 0; x < width; x++) {
        let count = 0;
        for (let y = -r; y < height; y++) {
            if (y + r < height) count += horizontal[(y + r) * width + x];
            if (y > r) count -= horizontal[(y - r - 1) * width + x];
            if (y >= 0) dilated[y * width + x] = Number(count > 0);
        }
    }
    const lab = [0, 0, 0];
    let rl = 0, ra = 0, rb = 0, rc = 0;
    for (let i = 0; i < n; i++) {
        if (dilated[i] && !inside[i]) {
            const o = i * 4;
            rgbToLab(sourceData[o], sourceData[o + 1], sourceData[o + 2], lab);
            rl += lab[0]; ra += lab[1]; rb += lab[2]; rc++;
        }
    }
    if (rc < 16) return false;
    rl /= rc; ra /= rc; rb /= rc;
    // Inner boundary = inside pixels with an outside neighbour (3×3).
    let il = 0, ia = 0, ib = 0, ic = 0;
    for (let y = 1; y < height - 1; y++) {
        for (let x = 1; x < width - 1; x++) {
            const i = y * width + x;
            if (!inside[i]) continue;
            if (inside[i - 1] && inside[i + 1] && inside[i - width] && inside[i + width]) continue;
            const o = i * 4;
            rgbToLab(output[o], output[o + 1], output[o + 2], lab);
            il += lab[0]; ia += lab[1]; ib += lab[2]; ic++;
        }
    }
    if (ic < 8) return false;
    il /= ic; ia /= ic; ib /= ic;
    const dL = Math.max(-10, Math.min(10, rl - il));
    const da = Math.max(-6, Math.min(6, ra - ia));
    const db = Math.max(-6, Math.min(6, rb - ib));
    if (Math.abs(dL) < 0.6 && Math.abs(da) < 0.6 && Math.abs(db) < 0.6) return false;
    const rgb = [0, 0, 0];
    for (let i = 0; i < n; i++) {
        if (!inside[i]) continue;
        const o = i * 4;
        rgbToLab(output[o], output[o + 1], output[o + 2], lab);
        labToRgb(lab[0] + dL, lab[1] + da, lab[2] + db, rgb);
        output[o] = rgb[0];
        output[o + 1] = rgb[1];
        output[o + 2] = rgb[2];
    }
    return true;
}

/* Split before/after slider. */
function renderSplit() {
    const tab = selected();
    const view = $("#split-view");
    const frame = $("#result-frame");
    if (!view || !frame) return;
    const enabled = Boolean(tab?.split && tab.before && tab.result && tab.view === "after");
    view.hidden = !enabled;
    frame.classList.toggle("split-on", enabled);
    if (!enabled) return;
    $("#split-before").src = tab.before;
    const value = Number(tab.splitValue ?? 50);
    frame.style.setProperty("--split", `${value}%`);
    $("#split-range").value = value;
}
function bindSplit() {
    const range = $("#split-range");
    if (!range) return;
    range.addEventListener("input", event => {
        const tab = selected();
        if (!tab) return;
        tab.splitValue = Number(event.target.value);
        $("#result-frame").style.setProperty("--split", `${tab.splitValue}%`);
    });
    $("#split-toggle").addEventListener("click", () => {
        const tab = selected();
        if (!tab?.result) return;
        tab.split = !tab.split;
        if (tab.split) tab.view = "after";
        render();
        save();
    });
}

/* ---------- Result zoom & pan (v1.0.7) ----------
   One transform on #result-canvas drives the After image, the Before image and
   the Split comparison together. Wheel/buttons zoom, one-finger drag pans when
   zoomed, two-finger pinch zooms, double-tap resets. */
function resultViewState(tab) {
    if (!tab) return { scale: 1, x: 0, y: 0 };
    if (!tab.resultView || typeof tab.resultView !== "object") tab.resultView = { scale: 1, x: 0, y: 0 };
    return tab.resultView;
}
function applyResultTransform(tab = selected()) {
    const host = $("#result-canvas");
    if (!host || !tab) return;
    const view = resultViewState(tab);
    view.scale = Math.max(1, Math.min(6, Number(view.scale) || 1));
    if (view.scale <= 1) { view.x = 0; view.y = 0; }
    host.style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.scale})`;
}
function zoomResultBy(factor, originX, originY) {
    const tab = selected();
    if (!tab?.result) return;
    const view = resultViewState(tab);
    const frame = $("#result-frame");
    const rect = frame?.getBoundingClientRect();
    const cx = rect ? (originX ?? rect.left + rect.width / 2) - (rect.left + rect.width / 2) : 0;
    const cy = rect ? (originY ?? rect.top + rect.height / 2) - (rect.top + rect.height / 2) : 0;
    const next = Math.max(1, Math.min(6, view.scale * factor));
    // Keep the point under the finger/cursor roughly fixed while zooming.
    const ratio = next / view.scale;
    view.x = cx - (cx - view.x) * ratio;
    view.y = cy - (cy - view.y) * ratio;
    view.scale = next;
    if (next <= 1) { view.x = 0; view.y = 0; }
    applyResultTransform(tab);
}
function resetResultZoom() {
    const tab = selected();
    if (!tab) return;
    tab.resultView = { scale: 1, x: 0, y: 0 };
    applyResultTransform(tab);
    save();
}
function bindResultZoom() {
    const frame = $("#result-frame");
    if (!frame) return;
    const pointers = new Map();
    let startDist = 0;
    let startScale = 1;
    let lastTap = 0;
    const distance = () => {
        const pts = [...pointers.values()];
        return pts.length < 2 ? 0 : Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
    };
    frame.addEventListener("pointerdown", event => {
        const tab = selected();
        if (!tab?.result || event.target.closest("input,button")) return;
        frame.setPointerCapture?.(event.pointerId);
        pointers.set(event.pointerId, { x: event.clientX, y: event.clientY, sx: event.clientX, sy: event.clientY });
        if (pointers.size === 2) { startDist = distance(); startScale = resultViewState(tab).scale; }
        if (event.pointerType === "touch") {
            const now = Date.now();
            if (now - lastTap < 300) { resetResultZoom(); pointers.clear(); }
            lastTap = now;
        }
    });
    frame.addEventListener("pointermove", event => {
        const tab = selected();
        if (!tab?.result || !pointers.has(event.pointerId)) return;
        const point = pointers.get(event.pointerId);
        const prev = point.x;
        const prevY = point.y;
        point.x = event.clientX;
        point.y = event.clientY;
        const view = resultViewState(tab);
        if (pointers.size === 2 && startDist > 0) {
            const next = Math.max(1, Math.min(6, startScale * (distance() / startDist)));
            view.scale = next;
            applyResultTransform(tab);
        } else if (pointers.size === 1 && view.scale > 1) {
            view.x += point.x - prev;
            view.y += point.y - prevY;
            applyResultTransform(tab);
        }
        if (event.cancelable) event.preventDefault();
    }, { passive: false });
    const release = event => {
        pointers.delete(event.pointerId);
        if (pointers.size < 2) startDist = 0;
        if (pointers.size === 0) save();
    };
    frame.addEventListener("pointerup", release);
    frame.addEventListener("pointercancel", release);
    frame.addEventListener("wheel", event => {
        if (!selected()?.result) return;
        event.preventDefault();
        zoomResultBy(event.deltaY < 0 ? 1.12 : 0.9, event.clientX, event.clientY);
    }, { passive: false });
}

/* SAM tap-to-mask and BiRefNet cutout via the local tools routes. */
async function toolMask(tab, mode, point) {
    const image = tab.images[0];
    if (!image?.uploaded) { toast(text("Đang tải ảnh lên trước, thử lại sau vài giây.", "The image is still uploading; try again in a moment.")); return; }
    const bitmap = tab.maskSourceBitmap || await loadBitmap(image.url);
    const body = { image: image.uploaded };
    if (mode === "sam") {
        const scaleX = (bitmap?.width || tab.maskCanvas.width) / tab.maskCanvas.width;
        const scaleY = (bitmap?.height || tab.maskCanvas.height) / tab.maskCanvas.height;
        body.points = [{ x: Math.round(point.x * scaleX), y: Math.round(point.y * scaleY) }];
    }
    setTabStatus(tab, mode === "sam" ? text("SAM đang tách vật thể…", "SAM is segmenting…")
        : text("Đang tách nền…", "Removing the background…"), "AI");
    try {
        const data = await postMobile(mode === "sam" ? "sam-mask" : "background-cutout", body);
        if (!data.available) throw new Error(data.error || "tool unavailable");
        const url = outputURL({ filename: data.filename, subfolder: data.subfolder, type: data.type });
        const response = await fetch(url, { cache: "no-store" });
        const maskBitmap = await createImageBitmap(await response.blob());
        const canvas = tab.maskCanvas;
        const temp = document.createElement("canvas");
        temp.width = canvas.width;
        temp.height = canvas.height;
        const tctx = temp.getContext("2d", { willReadFrequently: true });
        tctx.drawImage(maskBitmap, 0, 0, canvas.width, canvas.height);
        maskBitmap.close?.();
        const pixels = tctx.getImageData(0, 0, canvas.width, canvas.height).data;
        const target = canvas.getContext("2d", { willReadFrequently: true }).getImageData(0, 0, canvas.width, canvas.height);
        const out = target.data;
        pushMaskHistory(tab);
        for (let i = 0; i < out.length; i += 4) {
            // The route returns white = object. rembg paints the *background*
            // so the user can replace it; SAM adds the object to the selection.
            const white = pixels[i] > 127;
            if (mode === "sam" ? white : !white) {
                out[i] = 255; out[i + 1] = 255; out[i + 2] = 255; out[i + 3] = 255;
            }
        }
        canvas.getContext("2d").putImageData(target, 0, 0);
        recountMask(tab);
        toast(mode === "sam" ? text("Đã chọn vật thể bằng SAM.", "SAM selected the object.")
            : text("Đã tách nền: vùng nền được tô để thay thế.", "Background removed: the background is now painted."));
    } catch (error) {
        toast(text(`Không chạy được công cụ: ${error.message}`, `Tool failed: ${error.message}`));
    } finally {
        tab.stage = "";
        setTabStatus(tab, tab.busy ? tab.status : text("Sẵn sàng", "Ready"), tab.busy ? tab.state : "Sẵn sàng");
        if (!tab.busy) render();
    }
}

/* Text-to-image: a blank canvas that becomes the tab's source image. */
function openTextToImage() {
    if (selected()?.editMode === "text") {
        $("#t2i-inline-prompt")?.focus();
        return;
    }
    const dialog = $("#t2i-dialog");
    if (dialog) { dialog.showModal(); $("#t2i-prompt").focus(); }
}
function t2iSize(ratio, budget = 768) {
    const [a, b] = ratio.split(":").map(Number);
    const width = Math.round(Math.sqrt(budget * budget * (a / b)) / 16) * 16;
    const height = Math.round(Math.sqrt(budget * budget * (b / a)) / 16) * 16;
    return [Math.max(64, width), Math.max(64, height)];
}
async function runTextToImage() {
    const tab = selected();
    if (tab.busy) return;
    const prompt = ($("#t2i-inline-prompt")?.value || $("#t2i-prompt")?.value || "").trim();
    if (!prompt) { toast(text("Nhập mô tả trước.", "Write a prompt first.")); return; }
    const ratio = $("#t2i-inline-ratio")?.value || $("#t2i-ratio")?.value || "1:1";
    if ($("#t2i-dialog")?.open) $("#t2i-dialog").close();
    const inlineStatus = $("#t2i-inline-status");
    if (inlineStatus) inlineStatus.textContent = text("Đang tạo ảnh từ văn bản…", "Generating from text…");
    tab.prompt = prompt;
    tab.mode = "combine";
    tab.images = [];
    tab.maskCanvas = null;
    tab.outpaint = false;
    tab.busy = true;
    setTabStatus(tab, text("Đang tạo ảnh từ văn bản…", "Generating from text…"), "Đang chạy");
    render();
    try {
        const [width, height] = t2iSize(ratio, tab.resolution || 768);
        const graph = await workflow();
        delete graph["4"];
        if (graph["5"]?.inputs) {
            for (const key of Object.keys(graph["5"].inputs)) {
                if (key.startsWith("images.image_")) delete graph["5"].inputs[key];
            }
            graph["5"].inputs.prompt = prompt;
        }
        graph["30"] = { class_type: "LcimEmptyQwenLatent",
            inputs: { width, height, batch_size: 1 } };
        if (graph["11"]?.inputs) graph["11"].inputs.latent_image = ["30", 0];
        if (graph["8"]?.inputs) graph["8"].inputs.noise_seed = runSeed(tab);
        await releaseVram();
        const submission = await sendGraph(graph, tab.speed, { lcim_skip_vlm: true, lcim: jobOptions(tab) });
        tab.jobId = submission.prompt_id;
        tab.jobPrompt = prompt;
        registerPending(tab, submission.prompt_id);
        const result = await waitForResult(tab, submission.prompt_id);
        const image = result.images?.[0];
        if (!image) throw new Error("no image returned");
        const blob = await (await fetch(outputURL(image), { cache: "no-store" })).blob();
        const uploaded = await upload(new File([blob], `t2i-${Date.now()}.png`, { type: "image/png" }));
        tab.images = [{ name: `t2i-${ratio}.png`, uploaded, url: inputURL(uploaded) }];
        tab.result = null;
        tab.percent = 100;
        tab.busy = false;
        tab.editMode = "manual";
        completePending(submission.prompt_id);
        setTabStatus(tab, text("Đã tạo ảnh nháp · chuyển sang Thủ công để tô mask.", "Draft created · switched to Manual for masking."), "Hoàn tất");
        save();
        render();
    } catch (error) {
        tab.busy = false;
        setTabStatus(tab, `Lỗi: ${error.message}`, "Có lỗi");
        render();
    }
}

/* Prompt recipes derived from the local run journal. */
function openRecipes() {
    const dialog = $("#recipes-dialog");
    if (!dialog) return;
    dialog.showModal();
    renderRecipes();
}
async function renderRecipes() {
    const list = $("#recipes-list");
    if (!list) return;
    list.replaceChildren();
    const status = $("#recipes-status");
    status.textContent = text("Đang đọc nhật ký chạy…", "Reading the run journal…");
    try {
        const data = await responseJSON(await fetch(`/mobile/recipes?min_score=${settings.recipeScore || 80}&limit=20`, { cache: "no-store" }));
        const recipes = data.recipes || [];
        status.textContent = recipes.length
            ? text(`${recipes.length} công thức đạt ≥ ${data.min_score} điểm.`, `${recipes.length} recipes scored ≥ ${data.min_score}.`)
            : text("Chưa có lượt chạy nào đạt ngưỡng. Hãy chạy và đánh giá vài ảnh trước.", "No run reached the threshold yet. Run and review a few images first.");
        for (const recipe of recipes) {
            const item = document.createElement("div");
            item.className = "recipe";
            const title = document.createElement("strong");
            title.textContent = `${recipe.score}/100 · denoise ${recipe.denoise}%${recipe.structure ? " · lock" : ""}`;
            const copy = document.createElement("p");
            copy.textContent = recipe.prompt.slice(0, 220);
            const apply = document.createElement("button");
            apply.type = "button";
            apply.className = "action";
            apply.textContent = text("Áp dụng", "Apply");
            apply.addEventListener("click", () => {
                const tab = selected();
                tab.prompt = recipe.prompt;
                tab.denoise = recipe.denoise;
                tab.structure = Boolean(recipe.structure);
                tab.subject = Boolean(recipe.subject);
                if (recipe.speed && recipe.speed !== "max") tab.speed = recipe.speed;
                save();
                render();
                $("#recipes-dialog").close();
                toast(text("Đã áp dụng công thức.", "Recipe applied."));
            });
            item.append(title, copy, apply);
            list.append(item);
        }
    } catch (error) {
        status.textContent = text(`Không đọc được nhật ký: ${error.message}`, `Could not read the journal: ${error.message}`);
    }
}

/* Confirmation sheet for settings that change privacy or cost. */
let confirmResolve = null;
function confirmAction({ title, body, detail, label = "Xác nhận", cancelLabel = "Hủy", tone = "primary" }) {
    const dialog = $("#confirm-dialog");
    if (!dialog) return Promise.resolve(window.confirm(body));
    $("#confirm-title").textContent = title || text("Xác nhận", "Confirm");
    $("#confirm-body").textContent = body || "";
    $("#confirm-detail").textContent = detail || "";
    $("#confirm-detail").hidden = !detail;
    const ok = $("#confirm-ok");
    ok.textContent = label;
    ok.className = tone === "danger" ? "run danger" : "run";
    const cancel = $("#confirm-cancel");
    if (cancel) cancel.textContent = cancelLabel;
    dialog.showModal();
    return new Promise(resolve => { confirmResolve = resolve; });
}
function resolveConfirm(value) {
    const dialog = $("#confirm-dialog");
    if (dialog?.open) dialog.close();
    if (confirmResolve) { confirmResolve(value); confirmResolve = null; }
}

/* Outbound request audit: everything is same-origin by design. */
const networkLog = [];
function installNetworkAudit() {
    if (typeof window.fetch !== "function") return;
    const baseFetch = window.fetch.bind(window);
    window.fetch = (input, init) => {
        let absolute = null;
        try { absolute = new URL(typeof input === "string" ? input : input?.url || "", location.href); } catch { }
        if (absolute) {
            const entry = { at: Date.now(), host: absolute.host,
                path: absolute.pathname + absolute.search, local: absolute.origin === location.origin };
            if (settings.networkLog) {
                networkLog.unshift(entry);
                if (networkLog.length > 80) networkLog.pop();
            }
            if (settings.offlineMode && !entry.local) {
                return Promise.reject(new Error("Offline mode blocks external requests"));
            }
            if (entry.local && authToken) {
                const options = init ? { ...init } : {};
                const headers = new Headers(options.headers || (typeof input === "object" && input?.headers) || {});
                if (!headers.has("Authorization")) headers.set("Authorization", `Bearer ${authToken}`);
                options.headers = headers;
                init = options;
            }
        }
        return baseFetch(input, init);
    };
}
function renderNetworkLog() {
    const list = $("#network-log");
    if (!list) return;
    list.replaceChildren();
    const external = networkLog.filter(item => !item.local).length;
    $("#network-summary").textContent = networkLog.length
        ? text(`${networkLog.length} yêu cầu gần nhất · ${external} ra ngoài máy`, `${networkLog.length} recent requests · ${external} off-device`)
        : text("Chưa có yêu cầu mạng nào được ghi.", "No network request recorded yet.");
    for (const item of networkLog.slice(0, 20)) {
        const row = document.createElement("li");
        row.textContent = `${item.local ? "local" : "EXTERNAL"} · ${item.host}${item.path}`;
        if (!item.local) row.className = "external";
        list.append(row);
    }
}

/* Hardware tier: apply the recommended defaults once, then leave the user alone. */
function applyHardwareTier(config) {
    const hardware = config?.hardware;
    const state = $("#tier-state");
    if (!hardware) return;
    if (state) {
        state.textContent = hardware.vram_total_gb
            ? `${hardware.label} · ${hardware.vram_total_gb} GB VRAM · ${text("gợi ý", "suggested")} ${hardware.resolution} px`
            : text("Không đọc được VRAM; giữ mặc định an toàn.", "VRAM unknown; keeping safe defaults.");
    }
    if (settings.hardwareTier === "manual" || settings.tierApplied) return;
    settings.resolution = Math.max(512, Math.min(1024, hardware.resolution || settings.resolution));
    settings.speed = hardware.speed === "fast" ? "fast" : "balanced";
    settings.tierApplied = true;
    saveSettings();
    for (const tab of tabs) {
        tab.resolution = settings.resolution;
        tab.speed = settings.speed;
    }
    save();
    render();
}

/* VRAM handshake: drop the Ollama model before ComfyUI needs the whole card. */
async function releaseVram() {
    if (settings.vramHandshake === false) return null;
    try {
        return await postMobile("vram/release", {});
    } catch { return null; }
}


$("#add-tab").addEventListener("click", () => {
    storeEditor();
    const tab = newTab();
    tabs.push(tab);
    selectedId = tab.id;
    save();
    render();
    $("#tabs").scrollLeft = $("#tabs").scrollWidth;
});
document.querySelectorAll(".mode-option").forEach(button => button.addEventListener("click", () => {
    const tab = selected();
    if (tab.busy || tab.mode === button.dataset.mode) return;
    storeEditor();
    tab.mode = button.dataset.mode;
    save();
    render();
}));
$("#add-group").addEventListener("click", () => {
    storeEditor();
    const tab = selected();
    if (tab.busy) return;
    tab.extraGroups.push({ id: crypto.randomUUID(), images: [], prompt: "", avoid: "", expanded: false });
    save();
    renderGroups();
    $("#extra-groups").lastElementChild.scrollIntoView({ block: "nearest" });
});
$("#tabs").addEventListener("keydown", event => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    const index = tabs.findIndex(tab => tab.id === selectedId);
    const next = tabs[(index + (event.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length];
    switchTab(next.id);
    document.getElementById(`tab-${next.id}`).focus();
    event.preventDefault();
});
$("#source-file").addEventListener("change", event => {
    addImages(event.target.files);
    event.target.value = "";
});
$("#clear-sources").addEventListener("click", clearAllSources);
$("#source-empty").addEventListener("click", () => $("#source-file").click());
$("#source-empty").addEventListener("keydown", event => {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    $("#source-file").click();
});
$("#resolution-slider").addEventListener("input", event => {
    $("#resolution-number").value = event.target.value;
    renderResolutionHint();
});
$("#resolution-toggle").addEventListener("click", () => {
    const settingsPanel = $("#resolution-settings");
    settingsPanel.hidden = !settingsPanel.hidden;
    $("#resolution-toggle").textContent = settingsPanel.hidden ? "+" : "−";
    $("#resolution-toggle").setAttribute("aria-expanded", String(!settingsPanel.hidden));
    $("#resolution-toggle").setAttribute("aria-label", settingsPanel.hidden ? text("Mở điều chỉnh độ phân giải", "Show resolution controls") : text("Ẩn điều chỉnh độ phân giải", "Hide resolution controls"));
    $("#resolution-toggle").title = $("#resolution-toggle").getAttribute("aria-label");
});
document.addEventListener("pointerdown", event => {
    if (event.target.closest("#settings-dialog")) return;
});
$("#resolution-number").addEventListener("input", event => {
    $("#resolution-slider").value = event.target.value;
    renderResolutionHint();
});
$("#resolution-number").addEventListener("change", event => {
    event.target.value = Math.min(4096, Math.max(32, Math.round(Number(event.target.value) || 768)));
    $("#resolution-slider").value = event.target.value;
    storeEditor();
    renderResolutionHint();
});
/* ---------- v1.0.5: multi-paste clipboard tray ---------- */
const multiPasteTray = [];
let multiPasteQueue = Promise.resolve();

function multiPasteDialog() { return $("#multi-paste-dialog"); }

function multiPasteCountLabel(count) {
    if (language === "zh") return `${count} 张`;
    if (language === "en") return `${count} image${count === 1 ? "" : "s"}`;
    return `${count} ảnh`;
}

function multiPasteButtonLabel(vi, en, count) {
    return `${text(vi, en)} (${multiPasteCountLabel(count)})`;
}

function multiPasteSampleHash(bytes) {
    let hash = 2166136261;
    for (let index = 0; index < bytes.length; index++) {
        hash ^= bytes[index];
        hash = Math.imul(hash, 16777619);
    }
    return (hash >>> 0).toString(16);
}

async function multiPasteFingerprint(file) {
    const head = new Uint8Array(await file.slice(0, Math.min(file.size, 16384)).arrayBuffer());
    const tail = new Uint8Array(await file.slice(Math.max(0, file.size - 16384)).arrayBuffer());
    return `${file.size}:${multiPasteSampleHash(head)}:${multiPasteSampleHash(tail)}`;
}

function multiPasteRelease(item) {
    if (item?.url) URL.revokeObjectURL(item.url);
    if (item) item.url = null;
}

function multiPasteTake(item) {
    const entry = { file: item.file, url: item.url, name: item.name, uploaded: null };
    item.url = null;
    return entry;
}

function multiPasteMeasure(item) {
    const image = new Image();
    image.onload = () => {
        item.width = image.naturalWidth;
        item.height = image.naturalHeight;
        renderMultiPaste();
    };
    image.src = item.url;
}

function renderMultiPaste() {
    const dialog = multiPasteDialog();
    if (!dialog) return;
    const grid = $("#multi-paste-grid");
    const count = multiPasteTray.length;
    grid.replaceChildren();
    multiPasteTray.forEach((item, index) => {
        const cell = document.createElement("div");
        cell.className = "multi-paste-item";
        const preview = document.createElement("img");
        preview.src = item.url;
        preview.alt = text(`Ảnh dán ${index + 1}`, `Pasted image ${index + 1}`);
        const badge = document.createElement("span");
        badge.className = "multi-paste-index";
        badge.textContent = String(index + 1);
        const meta = document.createElement("div");
        meta.className = "multi-paste-meta";
        const size = document.createElement("strong");
        size.textContent = item.width && item.height ? `${item.width} × ${item.height}` : text("Đang đọc…", "Reading…");
        const bytes = document.createElement("span");
        bytes.textContent = item.file.size > 1048576
            ? `${(item.file.size / 1048576).toFixed(1)} MB`
            : `${Math.max(1, Math.round(item.file.size / 1024))} KB`;
        meta.append(size, bytes);
        const remove = document.createElement("button");
        remove.type = "button";
        remove.className = "multi-paste-remove";
        remove.textContent = "×";
        remove.title = text("Bỏ ảnh này", "Remove this image");
        remove.setAttribute("aria-label", text(`Bỏ ảnh dán ${index + 1}`, `Remove pasted image ${index + 1}`));
        remove.addEventListener("click", () => {
            multiPasteRelease(multiPasteTray.splice(index, 1)[0]);
            renderMultiPaste();
        });
        cell.append(preview, badge, meta, remove);
        grid.append(cell);
    });
    $("#multi-paste-empty").hidden = count > 0;
    $("#multi-paste-clear").hidden = count === 0;
    $("#multi-paste-source").disabled = count === 0;
    $("#multi-paste-group").disabled = count === 0;
    $("#multi-paste-source").textContent = multiPasteButtonLabel("Dán làm ảnh gốc", "Paste as source", count);
    $("#multi-paste-group").textContent = multiPasteButtonLabel("Thêm vào ảnh nhóm", "Add to reference group", count);
}

async function addMultiPasteFiles(files) {
    let added = 0;
    let duplicate = 0;
    for (const file of files) {
        if (!file || !file.type.startsWith("image/")) continue;
        const fingerprint = await multiPasteFingerprint(file);
        const last = multiPasteTray[multiPasteTray.length - 1];
        if (last && last.fingerprint === fingerprint) { duplicate++; continue; }
        const item = {
            id: crypto.randomUUID(), file, url: URL.createObjectURL(file),
            name: file.name || `clipboard-${multiPasteTray.length + 1}.png`,
            fingerprint, width: 0, height: 0,
        };
        multiPasteTray.push(item);
        multiPasteMeasure(item);
        added++;
    }
    if (added) {
        $("#multi-paste-status").textContent = text(
            `Đã thêm ${added} ảnh. Chạm ảnh khác trong khay Clipboard để dán tiếp.`,
            `Added ${added} image${added === 1 ? "" : "s"}. Tap another item in the keyboard clipboard to paste again.`);
    } else if (duplicate) {
        $("#multi-paste-status").textContent = text("Ảnh này đã có trong khay.", "That image is already in the tray.");
    }
    renderMultiPaste();
    return added;
}

function queueMultiPasteFiles(files) {
    const list = Array.from(files || []);
    if (!list.length) return Promise.resolve(0);
    multiPasteQueue = multiPasteQueue.then(() => addMultiPasteFiles(list)).catch(() => 0);
    return multiPasteQueue;
}

function openMultiPaste() {
    const dialog = multiPasteDialog();
    if (!dialog || dialog.open) return;
    dialog.showModal();
    $("#source-paste")?.setAttribute("aria-expanded", "true");
    $("#group-paste")?.setAttribute("aria-expanded", "true");
    const enabledBox = $("#multi-paste-enabled");
    if (enabledBox) enabledBox.checked = settings.multiPaste !== false;
    renderMultiPaste();
    const zone = $("#multi-paste-zone");
    if (zone) {
        zone.textContent = "";
        zone.dataset.placeholder = text(
            "Mở khay Clipboard trên bàn phím và chạm lần lượt từng ảnh cần dán",
            "Open the keyboard clipboard and tap each image you want to paste");
        zone.focus({ preventScroll: true });
    }
}

function closeMultiPaste(clear = false) {
    const dialog = multiPasteDialog();
    if (clear) {
        multiPasteTray.splice(0).forEach(multiPasteRelease);
        renderMultiPaste();
    }
    if (dialog?.open) dialog.close();
    $("#source-paste")?.setAttribute("aria-expanded", "false");
    $("#group-paste")?.setAttribute("aria-expanded", "false");
}

async function multiPasteFromClipboard() {
    const status = $("#multi-paste-status");
    try {
        if (!navigator.clipboard?.read) throw new Error(text("Trình duyệt chưa cho đọc clipboard.", "This browser does not allow clipboard access."));
        const files = await readClipboardImageFiles();
        if (!files.length) throw new Error(text("Clipboard không có ảnh.", "Clipboard contains no image."));
        const added = await queueMultiPasteFiles(files);
        if (!added) status.textContent = text("Ảnh mới nhất đã có trong khay.", "The latest image is already in the tray.");
        $("#multi-paste-zone")?.focus({ preventScroll: true });
    } catch (error) {
        status.textContent = text(
            `${error.message} Hãy chạm giữ vùng trên và chọn Dán, hoặc cấp quyền Clipboard cho trình duyệt.`,
            `${error.message} Touch and hold the area above and choose Paste, or allow clipboard access in the browser.`);
    }
}

function multiPasteCommitSource() {
    if (!multiPasteTray.length) return;
    const tab = selected();
    if (tab.busy) {
        $("#multi-paste-status").textContent = text("Tab đang chạy, đợi xong rồi dán.", "This tab is busy; paste again when it finishes.");
        return;
    }
    storeEditor();
    const items = multiPasteTray.slice();
    // In separate-edit (sequence) mode every pasted image becomes one album
    // image in this tab, instead of spawning a tab per image.
    if (tab.mode === "sequence") {
        const blank = tab.images.length === 0;
        if (blank) {
            tab.maskCanvas = null;
            tab.maskHistory = [];
            tab.maskCount = 0;
            tab.outpaint = false;
            tab.overlay = null;
            tab.edgeMap = null;
            tab.maskRevision = (tab.maskRevision || 0) + 1;
            clearMaskDraftsForTab(tab);
        }
        albumAddFiles(tab, items.map(item => item.file));
        items.forEach(multiPasteRelease);
        closeMultiPaste(true);
        save();
        render();
        toast(text(`Đã dán ${items.length} ảnh vào album của tab này.`, `Pasted ${items.length} image${items.length === 1 ? "" : "s"} into this tab's album.`));
        return;
    }
    const hadImages = tab.images.length > 0;
    const targets = [];
    let index = 0;
    if (!hadImages) {
        tab.images.push(multiPasteTake(items[0]));
        tab.maskCanvas = null;
        tab.maskHistory = [];
        tab.maskCount = 0;
        tab.outpaint = false;
        tab.overlay = null;
        tab.edgeMap = null;
        tab.maskRevision = (tab.maskRevision || 0) + 1;
        clearMaskDraftsForTab(tab);
        index = 1;
    }
    for (; index < items.length; index++) {
        const next = newTab();
        next.images.push(multiPasteTake(items[index]));
        tabs.push(next);
        targets.push(next);
    }
    selectedId = targets[0]?.id || tab.id;
    closeMultiPaste(true);
    save();
    render();
    toast(text(`Đã dán ${items.length} ảnh làm ảnh gốc.`, `Pasted ${items.length} image${items.length === 1 ? "" : "s"} as source.`));
}

function multiPasteCommitGroup() {
    if (!multiPasteTray.length) return;
    const tab = selected();
    if (tab.busy) {
        $("#multi-paste-status").textContent = text("Tab đang chạy, đợi xong rồi dán.", "This tab is busy; paste again when it finishes.");
        return;
    }
    storeEditor();
    const items = multiPasteTray.slice();
    tab.mode = "combine";
    let group = tab.extraGroups[tab.extraGroups.length - 1];
    if (!group) {
        group = { id: crypto.randomUUID(), images: [], prompt: "", avoid: "", expanded: false };
        tab.extraGroups.push(group);
    }
    group.images.push(...items.map(multiPasteTake));
    closeMultiPaste(true);
    save();
    render();
    toast(text(`Đã thêm ${items.length} ảnh vào nhóm ảnh tham chiếu.`, `Added ${items.length} image${items.length === 1 ? "" : "s"} to the reference group.`));
}

function clipboardImageFiles(event) {
    return dataTransferImageFiles(event.clipboardData);
}

function dataTransferImageFiles(transfer) {
    if (!transfer) return [];
    const files = Array.from(transfer.files || []);
    const items = Array.from(transfer.items || [])
        .filter(item => item.kind === "file" && item.type.startsWith("image/"))
        .map(item => item.getAsFile());
    const seen = new Set();
    return [...files, ...items].filter(file => {
        if (!file || !file.type.startsWith("image/")) return false;
        const key = `${file.name}|${file.size}|${file.type}|${file.lastModified}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
    });
}

async function readClipboardImageFiles() {
    if (!navigator.clipboard?.read) {
        throw new Error(text("Trình duyệt chưa cho đọc clipboard.", "This browser does not allow clipboard access."));
    }
    const entries = await navigator.clipboard.read();
    const files = [];
    for (const entry of entries) {
        for (const type of entry.types.filter(value => value.startsWith("image/"))) {
            const blob = await entry.getType(type);
            const extension = type.split("/")[1]?.replace("jpeg", "jpg") || "png";
            files.push(new File([blob], `clipboard-${Date.now()}-${files.length + 1}.${extension}`, { type }));
        }
    }
    return files;
}

function renderPasteLabels() {
    const multiPasteOn = settings.multiPaste !== false;
    const source = $("#source-paste");
    const group = $("#group-paste");
    const labels = [
        [source, multiPasteOn ? "Dán từ clipboard" : "Dán ảnh mới nhất",
            multiPasteOn ? "Paste from clipboard" : "Paste latest image"],
        [group, multiPasteOn ? "Dán từ clipboard" : "Dán ảnh nhóm",
            multiPasteOn ? "Paste from clipboard" : "Paste group image"],
    ];
    for (const [button, vi, en] of labels) {
        if (!button) continue;
        const span = button.querySelector("span[data-en]");
        if (span) {
            span.dataset.en = en;
            span.dataset.vi = vi;
            span.textContent = text(vi, en);
        }
        button.dataset.labelEn = en;
        button.dataset.labelVi = vi;
        button.title = text(vi, en);
        button.setAttribute("aria-label", button.title);
        button.setAttribute("aria-haspopup", multiPasteOn ? "dialog" : "false");
    }
}

function setMultiPasteSetting(enabled) {
    settings.multiPaste = Boolean(enabled);
    saveSettings();
    const settingBox = $("#set-multi-paste");
    if (settingBox) settingBox.checked = settings.multiPaste;
    const dialogBox = $("#multi-paste-enabled");
    if (dialogBox) dialogBox.checked = settings.multiPaste;
    renderPasteLabels();
    if (!settings.multiPaste && multiPasteDialog()?.open) closeMultiPaste(false);
}

function showPasteArea(message) {
    const area = $("#paste-area");
    if (area) {
        area.hidden = false;
        area.focus({ preventScroll: true });
    }
    if (message) $("#source-message").textContent = message;
}

async function pasteLatestImage(target) {
    const tab = selected();
    if (tab.busy) {
        toast(text("Tab đang chạy, đợi xong rồi dán.", "This tab is busy; paste again when it finishes."));
        return;
    }
    try {
        const files = await readClipboardImageFiles();
        if (!files.length) throw new Error(text("Clipboard không có ảnh.", "Clipboard contains no image."));
        const file = files.slice(0, 1)[0];
        if (target === "group") {
            tab.mode = "combine";
            let group = tab.extraGroups[tab.extraGroups.length - 1];
            if (!group) {
                group = { id: crypto.randomUUID(), images: [], prompt: "", avoid: "", expanded: false };
                tab.extraGroups.push(group);
            }
            addImages([file], group);
        } else {
            addImages([file]);
        }
        if (tab.images.length) $("#paste-area")?.setAttribute("hidden", "");
    } catch (error) {
        showPasteArea(text(
            `${error.message} Hãy chạm giữ vùng dán rồi chọn Dán để đưa ảnh vào tab này.`,
            `${error.message} Touch and hold the paste area and choose Paste to add the image.`));
    }
}

async function multiPasteDecoded(image) {
    if (image.complete && image.naturalWidth > 0) return true;
    try { await image.decode(); } catch { /* fetch-blocked content:// images need onload below */ }
    if (image.naturalWidth > 0) return true;
    return await new Promise(resolve => {
        let settled = false;
        const done = value => {
            if (settled) return;
            settled = true;
            image.removeEventListener("load", onLoad);
            image.removeEventListener("error", onError);
            resolve(value);
        };
        const onLoad = () => done(image.naturalWidth > 0);
        const onError = () => done(false);
        image.addEventListener("load", onLoad);
        image.addEventListener("error", onError);
        window.setTimeout(() => done(image.naturalWidth > 0), 5000);
    });
}

async function multiPasteCanvasFile(image, name) {
    if (!(await multiPasteDecoded(image))) return null;
    const width = image.naturalWidth || image.width;
    const height = image.naturalHeight || image.height;
    if (!width || !height) return null;
    try {
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        canvas.getContext("2d").drawImage(image, 0, 0, width, height);
        const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/png"));
        return blob ? new File([blob], name, { type: "image/png" }) : null;
    } catch {
        return null;
    }
}

async function multiPasteImageFile(image, index) {
    const src = image.currentSrc || image.getAttribute("src") || "";
    if (!src) return null;
    const name = `clipboard-${Date.now()}-${index + 1}.png`;
    // fetch works for data: and blob: URLs and for http(s) images; Android may block
    // fetch on content:// URIs, so the canvas path below is the fallback.
    try {
        const response = await fetch(src);
        if (response.ok) {
            const blob = await response.blob();
            if (blob && blob.size) {
                return new File([blob], name, { type: blob.type.startsWith("image/") ? blob.type : "image/png" });
            }
        }
    } catch { /* fall through to the canvas */ }
    return await multiPasteCanvasFile(image, name);
}

let multiPasteHarvesting = false;

async function harvestMultiPasteZone() {
    const zone = $("#multi-paste-zone");
    if (!zone || !multiPasteDialog()?.open || multiPasteHarvesting) return;
    multiPasteHarvesting = true;
    let hadImages = false;
    try {
        const files = [];
        while (zone.querySelector("img")) {
            hadImages = true;
            const images = [...zone.querySelectorAll("img")];
            for (let index = 0; index < images.length; index++) {
                const file = await multiPasteImageFile(images[index], files.length + index);
                if (file) files.push(file);
                images[index].remove();
            }
            if (zone.textContent.trim()) zone.textContent = "";
        }
        if (zone.textContent.trim()) {
            zone.textContent = "";
            $("#multi-paste-status").textContent = text("Chỉ nhận ảnh từ clipboard; chữ đã được bỏ.", "Only images are kept from the clipboard; text was cleared.");
        }
        if (!zone.querySelector("img") && zone.childNodes.length) zone.replaceChildren();
        if (files.length) {
            await queueMultiPasteFiles(files);
        } else if (hadImages) {
            $("#multi-paste-status").textContent = text("Không đọc được ảnh vừa chèn. Hãy chạm ảnh trong khay Clipboard.", "Could not read the inserted image. Tap the image in the keyboard clipboard.");
        }
    } finally {
        multiPasteHarvesting = false;
        if (multiPasteDialog()?.open && document.activeElement !== zone) zone.focus({ preventScroll: true });
        if (zone.querySelector("img")) harvestMultiPasteZone();
    }
}

$("#source-paste").addEventListener("click", () => {
    if (settings.multiPaste === false) pasteLatestImage("source");
    else openMultiPaste();
});
$("#group-paste").addEventListener("click", () => {
    if (settings.multiPaste === false) pasteLatestImage("group");
    else openMultiPaste();
});
$("#set-multi-paste")?.addEventListener("change", event => setMultiPasteSetting(event.target.checked));
$("#multi-paste-enabled")?.addEventListener("change", event => setMultiPasteSetting(event.target.checked));
$("#multi-paste-close").addEventListener("click", () => closeMultiPaste(false));
$("#multi-paste-dialog").addEventListener("click", event => {
    if (event.target === $("#multi-paste-dialog")) closeMultiPaste(false);
});
$("#multi-paste-latest").addEventListener("click", multiPasteFromClipboard);
$("#multi-paste-clear").addEventListener("click", () => {
    multiPasteTray.splice(0).forEach(multiPasteRelease);
    $("#multi-paste-status").textContent = "";
    renderMultiPaste();
    $("#multi-paste-zone")?.focus({ preventScroll: true });
});
$("#multi-paste-source").addEventListener("click", multiPasteCommitSource);
$("#multi-paste-group").addEventListener("click", multiPasteCommitGroup);
$("#multi-paste-zone").addEventListener("input", () => {
    harvestMultiPasteZone();
});
$("#multi-paste-zone").addEventListener("keydown", event => {
    if (event.key === "Enter") event.preventDefault();
});
// Android IME commitContent delivers images through beforeinput.dataTransfer,
// not through a paste event, so capture it on the zone itself.
$("#multi-paste-zone").addEventListener("beforeinput", event => {
    if (!multiPasteDialog()?.open) return;
    const images = dataTransferImageFiles(event.dataTransfer);
    if (!images.length) return;
    event.preventDefault();
    event.stopPropagation();
    queueMultiPasteFiles(images);
    $("#multi-paste-zone")?.focus({ preventScroll: true });
}, true);
// Gboard, Samsung Keyboard and Cốc Cốc insert <img src="content://..."> or a
// blob/data URL into the contenteditable instead of firing paste.
if (typeof MutationObserver !== "undefined") {
    new MutationObserver(() => { harvestMultiPasteZone(); })
        .observe($("#multi-paste-zone"), { childList: true, subtree: true, characterData: true });
}

document.addEventListener("paste", event => {
    const dialog = multiPasteDialog();
    const target = event.target instanceof Element ? event.target : null;
    if (dialog?.open) {
        const images = clipboardImageFiles(event);
        if (images.length) {
            event.preventDefault();
            event.stopPropagation();
            queueMultiPasteFiles(images);
            $("#multi-paste-zone")?.focus({ preventScroll: true });
        }
        return;
    }
    if (target?.closest("textarea,input")) return;
    let images = clipboardImageFiles(event);
    if (!images.length) return;
    event.preventDefault();
    if (settings.multiPaste === false) images = images.slice(0, 1);
    addImages(images);
}, true);
$("#editor").addEventListener("input", storeEditor);
$("#editor").addEventListener("change", storeEditor);
$("#editor").addEventListener("submit", event => {
    event.preventDefault();
    storeEditor();
    const tab = selected();
    if (tab.busy) return;
    if (!tab.images.length) {
        $("#source-message").textContent = text("Hãy chọn hoặc dán ảnh cần sửa.", "Select or paste an image to edit.");
        $("#source-file").click();
        return;
    }
    if (!tab.prompt.trim() && !tab.bgReplace) { $("#prompt").focus(); return; }
    submit(tab);
});
document.querySelectorAll(".compare button").forEach(button =>
    button.addEventListener("click", () => selectView(button.dataset.view)));
$("#vlm-open").addEventListener("click", openVlm);
$("#vlm-open-result").addEventListener("click", openVlm);
$("#vlm-analyze-now").addEventListener("click", analyzeVlmNow);
$("#vlm-close").addEventListener("click", closeVlm);
$("#vlm-copy").addEventListener("click", copyFinalPrompt);
$("#vlm-dialog").addEventListener("close", () => {
    vlmDialogOpen = false;
    document.body.classList.remove("vlm-modal-open");
    lastVlmKey = "";
});
$("#vlm-dialog").addEventListener("click", event => {
    if (event.target === $("#vlm-dialog")) closeVlm();
});
$("#approve-close").addEventListener("click", () => closeApproval());
$("#approve-cancel").addEventListener("click", () => closeApproval());
$("#approve-dialog").addEventListener("close", () => { if (pendingApproval) closeApproval(); });
$("#approve-run").addEventListener("click", async () => {
    if (!pendingApproval) return;
    const tab = tabs.find(item => item.id === pendingApproval.tabId);
    if (!tab) return;
    const approvedPrompt = $("#approve-prompt").value.trim() || selected()?.prompt || "";
    const analysis = { analysisId: pendingApproval.analysisId, approvedPrompt, denoise: pendingApproval.denoise, trace: pendingApproval.trace };
    if (tab.vlmStrength && pendingApproval.denoise) {
        tab.denoise = Math.max(20, Math.min(100, Math.round(pendingApproval.denoise * 100)));
        save();
        if (tab.id === selectedId) renderMaskSummary();
    }
    const dialog = $("#approve-dialog");
    pendingApproval = null;
    if (dialog.open) dialog.close();
    try {
        await runTab(tab, analysis);
    } catch (error) {
        tab.busy = false;
        setTabStatus(tab, `Lỗi: ${error.message}`, "Có lỗi");
        if (tab.id === selectedId) render();
    }
});
$("#approve-retry").addEventListener("click", async () => {
    if (!pendingApproval) return;
    const tab = tabs.find(item => item.id === pendingApproval.tabId);
    if (!tab) return;
    $("#approve-message").textContent = text("Đang phân tích lại…", "Debating again…");
    try {
        const analysisId = crypto.randomUUID();
        pendingApproval.analysisId = analysisId;
        tab.traceTargets = [{ index: 0, id: analysisId }];
        tab.vlmTargetId = analysisId;
        tab.vlmStatus = "running";
        vlmCache.set(analysisId, { available: true, prompt_id: analysisId, status: "running", roles: [], model: "", final_prompt: "" });
        stopTraceWatch(tab.id);
        watchTraces(tab, 400);
        const analysis = await analyzeForApproval(tab, analysisId);
        const dialog = $("#approve-dialog");
        pendingApproval = null;
        if (dialog.open) dialog.close();
        showApproval(tab, analysis);
    } catch (error) {
        $("#approve-message").textContent = error.message;
    }
});
document.querySelector("#rename-dialog form").addEventListener("submit", event => {
    event.preventDefault();
    const value = event.submitter?.value;
    if (value !== "cancel") commitRename();
    else renameTargetId = null;
    $("#rename-dialog").close();
});
$("#download").addEventListener("click", event => {
    event.preventDefault();
    const format = $("#export-format").value || settings.exportFormat;
    const quality = settings.exportQuality;
    if (format === "png" && /\.png$/i.test(selected()?.result?.filename || "")) {
        const anchor = document.createElement("a");
        anchor.href = selected().result.displayUrl || selected().result.url;
        anchor.download = selected().result.filename;
        document.body.append(anchor);
        anchor.click();
        anchor.remove();
        return;
    }
    downloadConverted(format, quality);
});
$("#download-all").addEventListener("click", () => downloadAllResults(false));
$("#download-album")?.addEventListener("click", () => downloadAllResults(true));
$("#download-all-photos")?.addEventListener("click", downloadAllPhotos);
$("#image-viewer-close").addEventListener("click", closeImageViewer);
$("#image-viewer").addEventListener("click", event => {
    if (event.target === $("#image-viewer")) closeImageViewer();
});
document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") return;
    render();
    scanPending();
    refreshTraces(selected());
    refreshServerStatus();
    scheduleForecast(600);
});

function postMobile(path, data) {
    return fetch(`/mobile/${path}`, {method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify(data)}).then(responseJSON);
}
function recordHabit(key, value) {
    if (!settings.learn) return;
    const history = settings.habits ||= {};
    history[key] = [...(history[key] || []).slice(-4), value];
    saveSettings();
}
function habit(key, fallback) {
    if (!settings.learn) return fallback;
    const values = settings.habits?.[key] || [];
    const last = values.at(-1);
    return values.filter(value => value === last).length >= 3 ? last : fallback;
}
const EDIT_MODE_INFO = {
    manual: { letter: "M", vi: "Thủ công", en: "Manual" },
    direct: { letter: "D", vi: "Trực tiếp", en: "Direct" },
    auto: { letter: "A", vi: "Tự động", en: "Automatic" },
    text: { letter: "T", vi: "Tạo ảnh từ văn bản", en: "Text-to-Image" },
};
function renderEditMode(tab) {
    const mode = tab.editMode || "manual";
    const info = EDIT_MODE_INFO[mode] || EDIT_MODE_INFO.manual;
    const badge = $("#edit-mode");
    badge.dataset.mode = mode;
    badge.textContent = info.letter;
    badge.disabled = tab.busy;
    badge.title = text(`Chế độ ${info.vi}`, `${info.en} mode`);
    badge.setAttribute("aria-label", text(`Chế độ chỉnh sửa: ${info.vi}`, `Editing mode: ${info.en}`));
    document.querySelectorAll("[data-edit-choice]").forEach(button =>
        button.setAttribute("aria-pressed", String(button.dataset.editChoice === mode)));
}
function renderUpgrade(tab) {
    document.body.dataset.editMode = tab.editMode || "manual";
    renderEditMode(tab);
    $("#tools-content").hidden = Boolean(tab.toolsHidden);
    $("#tools-toggle").setAttribute("aria-expanded", String(!tab.toolsHidden));
    $("#tools-toggle").textContent = tab.toolsHidden ? text("Mở công cụ", "Show tools") : text("Thu gọn", "Collapse");
    renderQuality(tab);
}
function renderQuality(tab) {
    const state = $("#quality-state");
    if (!tab) return;
    const data = tab.result?.review;
    const running = reviewing.has(tab.result?.prompt_id);
    $("#quality-review").hidden = !tab.result?.source || serverConfig.vlm_enabled === false;
    $("#quality-review").disabled = running || tabs.some(item => item.busy) || reviewing.size > 0;
    state.replaceChildren();
    if (running) state.textContent = text("Đang so sánh ảnh gốc và kết quả…", "Comparing source and result…");
    else if (tab.result?.reviewError) state.textContent = tab.result.reviewError;
    else if (data) {
        const verdict = {pass: text("Đạt", "Pass"), warn: text("Cần xem lại", "Review needed"), fail: text("Không đạt", "Fail")};
        state.append(vlmElement("strong", "", `${verdict[data.verdict] || data.verdict || "VLM"} · ${data.score ?? "–"}/100`));
        state.append(vlmElement("p", "", data.summary));
        for (const role of data.roles || []) {
            const details = document.createElement("details");
            details.append(vlmElement("summary", "", role.title || role.role));
            details.append(vlmElement("p", "", role.summary));
            for (const item of role.findings || []) details.append(vlmElement("p", "", `${item.region ? `${item.region}: ` : ""}${item.explanation || item}`));
            state.append(details);
        }
    }
}
const reviewing = new Set();
async function reviewResult(tab) {
    const result = tab.result;
    if (!result?.source || !result.prompt_id || !result.prompt || reviewing.size || tabs.some(item => item.busy)) return;
    reviewing.add(result.prompt_id);
    delete result.reviewError;
    if (tab.id === selectedId) renderQuality(tab);
    try {
        const data = await postMobile("vlm-review", {prompt_id: result.prompt_id, source: result.source, result: result.artifact, prompt: result.prompt, lang: language, technical: result.technical});
        if (!data.available) throw new Error(data.error || "VLM unavailable");
        result.review = data;
    } catch (error) { result.reviewError = text(`Không đánh giá được: ${error.message}`, `Could not review: ${error.message}`); }
    finally { reviewing.delete(result.prompt_id); save(); if (tab.id === selectedId) renderQuality(tab); }
}
const REPORT_GROUPS = [
    ["Cơ thể và quần áo", "Body and clothing", ["anatomy_extra_limbs", "anatomy_distorted_body", "hands_broken", "pose_changed", "clothing_through_body", "clothing_wrong_style", "face_identity_changed"]],
    ["Yêu cầu và bối cảnh", "Request and scene", ["prompt_ignored", "background_unwanted_change", "color_mismatch", "lighting_inconsistent", "text_logo_broken"]],
    ["Lỗi hình ảnh", "Artifacts", ["artifact_blur", "artifact_seams"]],
    ["Viết tay", "Write a report", ["other"]],
];
const REPORT_LABELS_EN = ["Extra limbs", "Distorted body", "Broken hands", "Changed pose", "Clothing clips through body", "Wrong clothing style", "Changed face", "Request ignored", "Unexpected background changes", "Wrong colour", "Inconsistent light", "Broken text or logo", "Blur", "Visible seams", "Other"];
let reportTarget;
function showReportGroup() {
    const group = Number($("#report-group").value);
    const list = $("#report-categories");
    list.replaceChildren();
    $("#report-note").required = group === 3;
    for (const id of group === 3 ? [] : REPORT_GROUPS[group][2]) {
        const label = document.createElement("label");
        const input = document.createElement("input");
        input.type = "checkbox";
        input.value = id;
        label.append(input, document.createTextNode(language === "en" ? REPORT_LABELS_EN[REPORT_GROUPS.flatMap(row => row[2]).indexOf(id)] : serverConfig.report_categories?.[id]?.label || id));
        list.append(label);
    }
}
function bindUpgrade() {
    const chooseEditMode = mode => {
        const tab = selected();
        if (!tab || tab.busy || !EDIT_MODE_INFO[mode]) return;
        tab.editMode = mode;
        settings.editMode = tab.editMode;
        saveSettings();
        recordHabit("editMode", tab.editMode);
        const note = $("#auto-note");
        if (note && tab.editMode !== "auto") note.hidden = true;
        cancelForecast();
        save(); render(); scheduleForecast();
        if (mode === "text") setTimeout(() => $("#t2i-inline-prompt")?.focus(), 80);
    };
    bindSheet("#edit-mode-dialog", "#edit-mode", ["#edit-mode-close"]);
    document.querySelectorAll("[data-edit-choice]").forEach(button =>
        button.addEventListener("click", () => {
            chooseEditMode(button.dataset.editChoice);
            const dialog = $("#edit-mode-dialog");
            if (dialog.open) dialog.close();
        }));
    for (const [selector, key] of [["#tools-toggle", "toolsHidden"], ["#progress-toggle", "progressHidden"]]) {
        $(selector).addEventListener("click", () => {
            const tab = selected();
            tab[key] = !tab[key];
            recordHabit(key, tab[key]);
            save(); renderUpgrade(tab); renderStatus();
            if (key === "toolsHidden" && !tab[key]) scheduleMaskLayout();
        });
    }
    $("#vlm-roles").addEventListener("change", event => {
        const tab = selected();
        if (!tab || tab.busy) return;
        tab.vlmRoles = event.target.checked;
        recordHabit("vlmRoles", tab.vlmRoles);
        save();
        renderVlmTrigger();
        renderCost();
        toast(tab.vlmRoles
            ? text("VLM 3 vai bật: analyst, planner và critic sẽ phân tích trước khi vẽ.", "VLM roles on: analyst, planner and critic will analyze before drawing.")
            : text("VLM 3 vai tắt: Qwen chỉ nhận prompt và yêu cầu của bạn. Dự đoán kết quả vẫn chạy.", "VLM roles off: Qwen gets only your prompt and requirements. The forecast still runs."));
    });
    $("#quality-review").addEventListener("click", () => reviewResult(selected()));
    document.addEventListener("keydown", event => {
        if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
        const target = event.target;
        if (target && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))) return;
        if ($("#mask-section")?.hidden || getComputedStyle($("#mask-section")).display === "none") return;
        const key = event.key.toLowerCase();
        if (key === "z" && !event.shiftKey) {
            event.preventDefault();
            undoMask();
        } else if (key === "y" || (key === "z" && event.shiftKey)) {
            event.preventDefault();
            redoMask();
        }
    });
    $("#report-open").addEventListener("click", () => {
        const { id, name, result } = selected();
        if (!result) return;
        reportTarget = {id, name, result};
        const group = $("#report-group");
        group.replaceChildren(...REPORT_GROUPS.map(([vi, en], i) => new Option(text(vi, en), i)));
        $("#report-note").value = "";
        $("#report-status").textContent = "";
        showReportGroup();
        $("#report-dialog").showModal();
    });
    $("#report-group").addEventListener("change", showReportGroup);
    $("#report-close").addEventListener("click", () => $("#report-dialog").close());
    $("#report-dialog").addEventListener("click", event => {
        if (event.target === $("#report-dialog")) $("#report-dialog").close();
    });
    $("#report-form").addEventListener("submit", async event => {
        event.preventDefault();
        const button = event.submitter;
        const {id, name, result} = reportTarget;
        const note = $("#report-note").value.trim();
        const categories = $("#report-note").required && note ? ["other"] : [...document.querySelectorAll("#report-categories :checked")].map(input => input.value);
        const status = $("#report-status");
        if (!categories.length) { status.textContent = text("Chọn ít nhất một lỗi hoặc viết báo cáo.", "Select an issue or write a report."); return; }
        button.disabled = true;
        try {
            await postMobile("report", {prompt_id: result.prompt_id, tab_id: id, tab_name: name, categories, note, prompt: result.prompt, source: result.source, result: result.artifact, quality_score: result.review?.score, settings: result.technical});
            $("#report-dialog").close();
            toast(text("Đã lưu báo cáo trên laptop.", "Report saved on the laptop."));
        } catch (error) { status.textContent = error.message; }
        finally { button.disabled = false; }
    });
}

/* ---------- Boot ---------- */
async function deleteInputs(images) {
    const names = (images || []).map(image => image?.uploaded).filter(Boolean);
    if (!names.length) return;
    try { await postMobile("maintenance/cleanup", { hours: 0, names }); } catch { }
}

function bindV103() {
    installNetworkAudit();
    bindSplit();
    bindResultZoom();
    $("#result-zoom-in")?.addEventListener("click", () => zoomResultBy(1.25));
    $("#result-zoom-out")?.addEventListener("click", () => zoomResultBy(0.8));
    $("#result-zoom-reset")?.addEventListener("click", resetResultZoom);
    $("#set-tier")?.addEventListener("change", event => {
        settings.hardwareTier = event.target.value;
        if (event.target.value === "auto") settings.tierApplied = false;
        saveSettings();
        if (event.target.value === "auto") loadServerConfig();
    });
    const privacyToggle = (id, key, vi, en, bodyVi, bodyEn) => {
        $(id)?.addEventListener("change", async event => {
            const next = event.target.checked;
            if (settings.confirmChanges !== false && !E2E) {
                const ok = await confirmAction({
                    title: text(vi, en),
                    body: language === "vi" ? bodyVi : language === "zh" ? zhText(bodyEn) : bodyEn,
                    label: text("Xác nhận", "Confirm"), tone: "danger",
                });
                if (!ok) { event.target.checked = !next; return; }
            }
            settings[key] = next;
            saveSettings();
            applyPreferences();
            if (key === "maskDraft" && !next) for (const tab of tabs) deleteMaskDraft(tab);
        });
    };
    privacyToggle("#set-no-prompt-log", "noPromptLog",
        "Không ghi prompt vào nhật ký", "Do not write prompts to the journal",
        "Lượt chạy vẫn lưu thời gian, thiết lập và điểm đánh giá; nội dung prompt được thay bằng [hidden]. Ảnh vẫn không rời máy.",
        "Runs keep timing, settings and review scores; the prompt text becomes [hidden]. Images never leave this machine either way.");
    privacyToggle("#set-auto-delete", "autoDeleteInputs",
        "Tự xóa ảnh đầu vào sau khi chạy", "Delete uploaded inputs after a run",
        "Editor xóa bản sao nó đã tải lên máy chủ sau khi lưu kết quả. Tệp gốc trên máy bạn không bị đụng tới.",
        "The editor deletes its own uploaded copies once a result is saved. Your original file on disk is untouched.");
    privacyToggle("#set-mask-draft", "maskDraft",
        "Lưu nháp mask trong trình duyệt", "Keep mask drafts in this browser",
        "Lưu vùng đã tô vào IndexedDB để reload không mất. Tắt sẽ xóa các nháp đang có.",
        "Saves the painted area to IndexedDB so a reload does not lose it. Turning it off deletes existing drafts.");
    privacyToggle("#set-offline", "offlineMode",
        "Chế độ ngoại tuyến", "Offline mode",
        "Chặn mọi yêu cầu rời khỏi thiết bị này. Ứng dụng vốn chỉ nói chuyện với ComfyUI và Ollama cục bộ.",
        "Blocks every request that would leave this device. The app already only talks to the local ComfyUI and Ollama servers.");
    $("#cleanup-temp")?.addEventListener("click", async () => {
        try {
            const data = await postMobile("maintenance/cleanup", { hours: 24 });
            toast(text(`Đã xóa ${data.removed} file tạm, giải phóng ${(data.freed_bytes / 1048576).toFixed(1)} MB.`,
                `Removed ${data.removed} temp files, freed ${(data.freed_bytes / 1048576).toFixed(1)} MB.`));
        } catch (error) { toast(text(`Không dọn được: ${error.message}`, `Cleanup failed: ${error.message}`)); }
    });
    $("#purge-data")?.addEventListener("click", async () => {
        const ok = await confirmAction({
            title: text("Xóa toàn bộ lịch sử và dữ liệu tạm?", "Delete all history and temporary data?"),
            body: text("Sẽ xóa nhật ký chạy, báo cáo lỗi, file ảnh tạm editor đã tải lên máy chủ, nháp mask trong IndexedDB và các tab đã lưu trong trình duyệt này. Ảnh gốc trên máy bạn không bị xóa.",
                "This removes the run journal, issue reports, editor temp uploads on the server, mask drafts in IndexedDB and the saved tabs in this browser. Your own files on disk are not touched."),
            detail: text("Không thể hoàn tác.", "This cannot be undone."),
            label: text("Xóa hết", "Delete all"), tone: "danger",
        });
        if (!ok) return;
        try { await postMobile("privacy/purge", { scope: "all" }); } catch { }
        try { const db = await maskDB(); const tx = db.transaction(MASK_STORE, "readwrite"); tx.objectStore(MASK_STORE).clear(); } catch { }
        sessionStorage.removeItem(STORAGE_KEY);
        localStorage.removeItem(PENDING_KEY);
        toast(text("Đã xóa lịch sử và dữ liệu tạm.", "History and temporary data cleared."));
        setTimeout(() => location.reload(), 700);
    });
    const commitControl = value => {
        const clean = Math.max(10, Math.min(120, Math.round(Number(value) || 55)));
        settings.controlStrength = clean / 100;
        saveSettings();
        $("#control-strength").value = clean;
        $("#control-strength-number").value = clean;
    };
    $("#control-strength")?.addEventListener("input", event => commitControl(event.target.value));
    $("#control-strength-number")?.addEventListener("change", event => commitControl(event.target.value));
    $("#color-lock")?.addEventListener("change", event => {
        settings.colorLock = event.target.checked;
        saveSettings();
        toast(settings.colorLock
            ? text("Giữ bảng màu gốc: bật.", "Keep original palette: on.")
            : text("Giữ bảng màu gốc: tắt.", "Keep original palette: off."));
    });
    $("#chroma-blend")?.addEventListener("change", event => {
        settings.chromaBlend = event.target.value;
        saveSettings();
    });
    $("#mask-snap-quick")?.addEventListener("click", () => {
        settings.maskSnap = settings.maskSnap === false;
        saveSettings();
        const checkbox = $("#mask-snap");
        if (checkbox) checkbox.checked = settings.maskSnap !== false;
        $("#mask-snap-quick").setAttribute("aria-pressed", String(settings.maskSnap !== false));
        toast(settings.maskSnap ? text("Bám biên: bật", "Edge snap: on") : text("Bám biên: tắt tạm thời", "Edge snap: off"));
    });
    $("#bg-file")?.addEventListener("change", event => {
        const file = event.target.files?.[0];
        event.target.value = "";
        if (file) chooseAppBackground(file);
    });
    $("#bg-remove")?.addEventListener("click", removeAppBackground);
    $("#set-app-bg")?.addEventListener("change", event => {
        settings.appBg = event.target.checked;
        saveSettings();
        applyAppBackground();
    });
    const commitBg = (id, key) => {
        const range = $(id);
        const number = $(`${id}-number`);
        const apply = value => {
            const min = Number(range?.min || 0);
            const max = Number(range?.max || 100);
            const clean = Math.max(min, Math.min(max, Math.round(Number(value) || 0)));
            settings[key] = clean;
            saveSettings();
            if (range) range.value = clean;
            if (number) number.value = clean;
            applyAppBackground();
        };
        range?.addEventListener("input", event => apply(event.target.value));
        number?.addEventListener("change", event => apply(event.target.value));
    };
    commitBg("#set-bg-opacity", "bgOpacity");
    commitBg("#set-bg-blur", "bgBlur");
    commitBg("#set-bg-dim", "bgDim");
    commitBg("#set-bg-x", "bgX");
    commitBg("#set-bg-y", "bgY");
    commitBg("#set-bg-zoom", "bgZoom");
    $("#set-bg-fit")?.addEventListener("change", event => {
        settings.bgFit = event.target.value;
        saveSettings();
        applyAppBackground();
    });
    $("#set-bg-position")?.addEventListener("change", event => {
        settings.bgPosition = event.target.value;
        saveSettings();
        applyAppBackground();
    });
    $("#set-bg-scroll")?.addEventListener("change", event => {
        settings.bgScroll = event.target.checked;
        saveSettings();
        applyAppBackground();
    });
    $("#bg-reset")?.addEventListener("click", () => {
        settings.bgOpacity = DEFAULT_SETTINGS.bgOpacity;
        settings.bgBlur = DEFAULT_SETTINGS.bgBlur;
        settings.bgDim = DEFAULT_SETTINGS.bgDim;
        settings.bgFit = DEFAULT_SETTINGS.bgFit;
        settings.bgPosition = DEFAULT_SETTINGS.bgPosition;
        settings.bgScroll = DEFAULT_SETTINGS.bgScroll;
        settings.bgX = DEFAULT_SETTINGS.bgX;
        settings.bgY = DEFAULT_SETTINGS.bgY;
        settings.bgZoom = DEFAULT_SETTINGS.bgZoom;
        saveSettings();
        applyAppBackground();
        renderSettings();
        toast(text("Đã đặt lại điều chỉnh hình nền.", "Background adjustments reset."));
    });
    $("#t2i-open")?.addEventListener("click", openTextToImage);
    $("#t2i-inline-run")?.addEventListener("click", runTextToImage);
    $("#t2i-close")?.addEventListener("click", () => $("#t2i-dialog").close());
    $("#t2i-run")?.addEventListener("click", runTextToImage);
    $("#recipes-open")?.addEventListener("click", openRecipes);
    $("#recipes-close")?.addEventListener("click", () => $("#recipes-dialog").close());
    $("#recipes-done")?.addEventListener("click", () => $("#recipes-dialog").close());
    $("#confirm-ok")?.addEventListener("click", () => resolveConfirm(true));
    $("#confirm-cancel")?.addEventListener("click", () => resolveConfirm(false));
    $("#confirm-dialog")?.addEventListener("cancel", event => { event.preventDefault(); resolveConfirm(false); });
    $("#confirm-dialog")?.addEventListener("click", event => {
        if (event.target === $("#confirm-dialog")) resolveConfirm(false);
    });
    $("#bg-ai")?.addEventListener("click", async () => {
        const tab = selected();
        if (!tab || tab.busy || !tab.images.length) {
            toast(text("Thêm ảnh gốc trước khi tách nền.", "Add a source image before removing the background."));
            return;
        }
        tab.mode = "combine";
        await ensureMaskCanvas(tab);
        if (!tab.maskCanvas) return;
        await toolMask(tab, "background");
        const bg = $("#bg-replace");
        if (bg) { bg.checked = true; tab.bgReplace = true; save(); renderMaskSummary(); }
    });
    document.querySelectorAll('.settings-nav button[data-panel="data"]').forEach(button =>
        button.addEventListener("click", renderNetworkLog));
    renderNetworkLog();
}

async function loadServerConfig() {
    try {
        const response = await fetch("/mobile/config", { cache: "no-store" });
        if (!response.ok) return;
        serverConfig = await response.json();
        applyHardwareTier(serverConfig);
        document.querySelectorAll('[data-mask-tool="sam"]').forEach(node => {
            node.hidden = serverConfig.tools?.sam === false;
        });
        const bgAi = $("#bg-ai");
        if (bgAi) bgAi.disabled = serverConfig.tools?.background_removal === false;
        renderSettings();
        renderForecast();
    } catch { }
}

function formatGb(bytes) {
    return (bytes / 1024 ** 3).toFixed(1);
}
async function refreshServerStatus(manual = false) {
    try {
        const response = await fetch("/system_stats", { cache: "no-store" });
        if (!response.ok) throw new Error(String(response.status));
        const data = await response.json();
        const device = data.devices?.[0];
        serverOnline = true;
        if (device) {
            const total = device.vram_total || device.torch_vram_total || 0;
            const free = device.vram_free ?? device.torch_vram_free ?? 0;
            serverVram = total ? { used: formatGb(total - free), total: formatGb(total) } : { used: null, total: null };
        }
        if (manual) toast(text("Máy chủ đang online.", "Server is online."));
    } catch {
        serverOnline = false;
        serverVram = { used: null, total: null };
        if (manual) toast(text("Không kết nối được máy chủ ComfyUI.", "Cannot reach the ComfyUI server."));
    }
    renderStatus();
    renderSettings();
}
async function stopJob() {
    const tab = selected();
    try {
        await fetch("/interrupt", { method: "POST" });
        if (tab) {
            tab.stage = "Đã dừng";
            tab.remaining = "";
            setTabStatus(tab, "Đã gửi lệnh dừng", "Đã dừng");
        }
        toast(text("Đã gửi lệnh dừng tới ComfyUI.", "Stop sent to ComfyUI."));
    } catch {
        toast(text("Không gửi được lệnh dừng.", "Could not send the stop request."));
    }
}

async function registerServiceWorker() {
    if (!("serviceWorker" in navigator)) return;
    try { await navigator.serviceWorker.register("/mobile/sw.js", { scope: "/mobile" }); } catch { }
}

/* Remote access gate: two opt-in locks (token or password) plus offline recovery. */
function applyAuthState(status) {
    if (!status) return;
    authState = { ...authState, ...status };
    authRequired = Boolean(status.required);
    const chip = $("#auth-chip");
    if (chip) {
        chip.hidden = !status.enabled;
        chip.textContent = status.authenticated
            ? text("Đã mở khoá", "Unlocked")
            : text("Đã khoá", "Locked");
        chip.classList.toggle("unlocked", Boolean(status.authenticated));
        chip.onclick = () => promptForToken();
    }
}

async function fetchAuthStatus() {
    try {
        const response = await fetch("/mobile/auth/status", { cache: "no-store", headers: authHeaders() });
        if (!response.ok) return null;
        return await response.json();
    } catch {
        return null;
    }
}

async function ensureAuth() {
    const status = await fetchAuthStatus();
    if (!status || !status.enabled) {
        applyAuthState(status || { enabled: false, authenticated: true });
        return true;
    }
    applyAuthState(status);
    if (!status.required || status.authenticated) return true;
    return promptForToken();
}

function openRecoveryHelp() {
    const dialog = $("#recovery-dialog");
    if (dialog && !dialog.open) dialog.showModal();
}

function promptForToken() {
    const dialog = $("#auth-dialog");
    if (!dialog) return Promise.resolve(false);
    const tokenField = $("#auth-token");
    const passwordField = $("#auth-password");
    const note = $("#auth-status");
    const tokenButton = $("#auth-save");
    const passwordButton = $("#auth-password-save");
    const tokenBlock = $("#auth-token-block");
    const passwordBlock = $("#auth-password-block");
    tokenField.value = "";
    passwordField.value = "";
    note.hidden = true;
    note.textContent = "";
    if (tokenBlock) tokenBlock.hidden = !authState.token_enabled;
    if (passwordBlock) passwordBlock.hidden = !authState.password_enabled;
    if (tokenButton) tokenButton.hidden = !authState.token_enabled;
    if (passwordButton) passwordButton.hidden = !authState.password_enabled;
    const recovery = $("#auth-recovery");
    if (recovery) recovery.onclick = openRecoveryHelp;
    if (!dialog.open) dialog.showModal();
    setTimeout(() => (authState.token_enabled ? tokenField : passwordField).focus(), 60);
    return new Promise(resolve => {
        let settled = false;
        const finish = value => {
            if (settled) return;
            settled = true;
            tokenButton.removeEventListener("click", submitToken);
            passwordButton.removeEventListener("click", submitPassword);
            tokenField.removeEventListener("keydown", onTokenKey);
            passwordField.removeEventListener("keydown", onPasswordKey);
            dialog.removeEventListener("close", onClose);
            if (dialog.open) dialog.close();
            resolve(value);
        };
        const fail = message => {
            note.hidden = false;
            note.textContent = message;
        };
        const submitToken = async () => {
            const candidate = tokenField.value.trim();
            if (!candidate) { tokenField.focus(); return; }
            tokenButton.disabled = true;
            tokenButton.textContent = text("Đang kiểm tra…", "Checking…");
            let ok = false;
            try {
                const response = await fetch("/mobile/auth/status", {
                    cache: "no-store",
                    headers: { Authorization: `Bearer ${candidate}` },
                });
                ok = response.ok ? Boolean((await response.json())?.authenticated) : false;
            } catch { ok = false; }
            tokenButton.disabled = false;
            tokenButton.textContent = text("Mở khoá", "Unlock");
            if (ok) {
                authToken = candidate;
                localStorage.setItem(AUTH_KEY, authToken);
                finish(true);
                location.reload();
            } else {
                fail(text("Token không đúng. Xem lại token trong cửa sổ console của ComfyUI.",
                    "That token is wrong. Check the token in the ComfyUI console window."));
            }
        };
        const submitPassword = async () => {
            const candidate = passwordField.value;
            if (!candidate) { passwordField.focus(); return; }
            passwordButton.disabled = true;
            passwordButton.textContent = text("Đang kiểm tra…", "Checking…");
            let session = "";
            try {
                const response = await fetch("/mobile/security/unlock", {
                    method: "POST",
                    cache: "no-store",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ password: candidate }),
                });
                if (response.ok) session = (await response.json()).session || "";
            } catch { session = ""; }
            passwordButton.disabled = false;
            passwordButton.textContent = text("Mở khoá", "Unlock");
            if (session) {
                authSession = session;
                try { sessionStorage.setItem(AUTH_SESSION_KEY, authSession); } catch { }
                finish(true);
                location.reload();
            } else {
                fail(text("Password không đúng. Thử lại hoặc dùng token.",
                    "That password is wrong. Try again or use the token."));
            }
        };
        const onTokenKey = event => { if (event.key === "Enter") { event.preventDefault(); submitToken(); } };
        const onPasswordKey = event => { if (event.key === "Enter") { event.preventDefault(); submitPassword(); } };
        const onClose = () => finish(false);
        tokenButton.addEventListener("click", submitToken);
        passwordButton.addEventListener("click", submitPassword);
        tokenField.addEventListener("keydown", onTokenKey);
        passwordField.addEventListener("keydown", onPasswordKey);
        dialog.addEventListener("close", onClose);
    });
}

/* ---------- Settings -> Data -> Security ---------- */
let passwordEntries = [];
let tokenInfoValue = "";
let passwordEditing = null;

async function loadSecurityState() {
    const status = await fetchAuthStatus();
    if (status) applyAuthState(status);
    try {
        const response = await fetch("/mobile/security/passwords", { cache: "no-store", headers: authHeaders() });
        if (response.ok) {
            const data = await response.json();
            passwordEntries = data.passwords || [];
            authState = { ...authState, ...data };
        }
    } catch { }
    renderSecurity();
}

function renderSecurity() {
    const tokenSwitch = $("#set-token-lock");
    const passwordSwitch = $("#set-password-lock");
    if (!tokenSwitch && !passwordSwitch) return;
    const locked = Boolean(authState.auth_env_locked);
    if (tokenSwitch) {
        tokenSwitch.checked = Boolean(authState.token_enabled);
        tokenSwitch.disabled = locked;
    }
    if (passwordSwitch) {
        passwordSwitch.checked = Boolean(authState.password_enabled);
        passwordSwitch.disabled = locked;
    }
    const tokenState = $("#token-lock-state");
    if (tokenState) tokenState.textContent = authState.token_enabled
        ? text("Đang bật: cần token để mở từ thiết bị khác.", "On: a token is required from another device.")
        : text("Đang tắt (mặc định). Bật để yêu cầu token.", "Off by default. Turn on to require the token.");
    const passwordState = $("#password-lock-state");
    if (passwordState) passwordState.textContent = authState.password_enabled
        ? text(`Đang bật: ${authState.password_count} password được chấp nhận.`, `On: ${authState.password_count} password(s) accepted.`)
        : text("Đang tắt (mặc định). Tạo password rồi bật.", "Off by default. Create a password, then turn it on.");
    const securityState = $("#security-state");
    if (securityState) {
        securityState.textContent = locked
            ? text("Bị khóa bởi LCIM_AUTH=off trong biến môi trường.", "Locked by LCIM_AUTH=off in the environment.")
            : authState.enabled
                ? text("Bảo vệ đang bật: thiết bị khác phải mở khóa.", "Protection is on: other devices must unlock.")
                : text("Bảo vệ đang tắt: cổng mở cho ai truy cập được.", "Protection is off: anyone who reaches the port has access.");
    }
    renderPasswordList();
}

function renderPasswordList() {
    const list = $("#password-list");
    if (!list) return;
    list.innerHTML = "";
    if (!passwordEntries.length) {
        const empty = document.createElement("p");
        empty.className = "settings-hint";
        empty.textContent = text("Chưa có password nào.", "No passwords yet.");
        list.appendChild(empty);
        return;
    }
    for (const entry of passwordEntries) {
        const row = document.createElement("div");
        row.className = "password-row";
        const copy = document.createElement("span");
        copy.className = "password-copy";
        const name = document.createElement("strong");
        name.textContent = entry.name || text("Không tên", "Unnamed");
        const meta = document.createElement("small");
        meta.textContent = entry.created ? `· ${entry.created.slice(0, 10)}` : "";
        copy.append(name, meta);
        const edit = document.createElement("button");
        edit.type = "button";
        edit.className = "action subtle";
        edit.textContent = text("Đổi", "Edit");
        edit.onclick = () => openPasswordDialog(entry);
        const remove = document.createElement("button");
        remove.type = "button";
        remove.className = "action danger";
        remove.textContent = text("Xóa", "Delete");
        remove.onclick = () => removePassword(entry);
        row.append(copy, edit, remove);
        list.appendChild(row);
    }
}

function openPasswordDialog(entry = null) {
    const dialog = $("#password-dialog");
    if (!dialog) return;
    passwordEditing = entry;
    $("#password-dialog-title").textContent = entry
        ? text("Đổi password", "Edit password") : text("Thêm password", "Add password");
    $("#password-name").value = entry?.name || "";
    $("#password-value").value = "";
    $("#password-status").textContent = "";
    $("#password-status").hidden = true;
    if (!dialog.open) dialog.showModal();
    setTimeout(() => $("#password-value").focus(), 50);
}

async function savePassword() {
    const name = $("#password-name").value.trim();
    const value = $("#password-value").value;
    const status = $("#password-status");
    if (!value) {
        status.hidden = false;
        status.textContent = text("Nhập password (1 ký tự trở lên).", "Enter a password (1 character or more).");
        return;
    }
    const button = $("#password-save");
    button.disabled = true;
    const url = passwordEditing ? "/mobile/security/passwords/update" : "/mobile/security/passwords";
    const body = passwordEditing
        ? { id: passwordEditing.id, password: value, name }
        : { password: value, name };
    try {
        const response = await fetch(url, {
            method: "POST",
            headers: { "Content-Type": "application/json", ...authHeaders() },
            body: JSON.stringify(body),
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || "request failed");
        passwordEntries = data.passwords || passwordEntries;
        authState = { ...authState, ...data };
        renderSecurity();
        $("#password-dialog").close();
        toast(passwordEditing ? text("Đã đổi password.", "Password updated.") : text("Đã thêm password.", "Password added."));
    } catch (error) {
        status.hidden = false;
        status.textContent = String(error.message || error);
    } finally {
        button.disabled = false;
    }
}

async function removePassword(entry) {
    const ok = await confirmAction({
        title: text("Xóa password", "Delete password"),
        body: text(`Xóa "${entry.name || entry.id}"?`, `Delete "${entry.name || entry.id}"?`),
        label: text("Xóa", "Delete"),
        tone: "danger",
    });
    if (!ok) return;
    try {
        const response = await fetch("/mobile/security/passwords/delete", {
            method: "POST",
            headers: { "Content-Type": "application/json", ...authHeaders() },
            body: JSON.stringify({ id: entry.id }),
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || "request failed");
        passwordEntries = data.passwords || [];
        authState = { ...authState, ...data };
        renderSecurity();
        toast(text("Đã xóa password.", "Password deleted."));
    } catch (error) {
        toast(String(error.message || error));
    }
}

async function postAuthToggle(body) {
    try {
        const response = await fetch("/mobile/security/auth", {
            method: "POST",
            headers: { "Content-Type": "application/json", ...authHeaders() },
            body: JSON.stringify(body),
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || "request failed");
        authState = { ...authState, ...data, ...(data.auth || {}) };
        renderSecurity();
        return true;
    } catch (error) {
        toast(String(error.message || error));
        return false;
    }
}

async function enableTokenLock() {
    let info = null;
    try {
        const response = await fetch("/mobile/security/token-info", { cache: "no-store", headers: authHeaders() });
        if (response.ok) info = await response.json();
    } catch { info = null; }
    if (!info?.token) {
        toast(text("Không lấy được token. Kiểm tra console của ComfyUI.", "Could not read the token. Check the ComfyUI console."));
        $("#set-token-lock").checked = false;
        return;
    }
    tokenInfoValue = info.token;
    $("#token-info-value").textContent = info.token;
    $("#token-info-file").textContent = info.file || "custom_nodes/local_mobile_editor/data/auth-token.txt";
    const link = `${location.origin}/mobile#token=${encodeURIComponent(info.token)}`;
    $("#token-info-link").textContent = link;
    const dialog = $("#token-info-dialog");
    if (!dialog.open) dialog.showModal();
}

async function confirmEnableTokenLock() {
    localStorage.setItem(AUTH_KEY, tokenInfoValue);
    authToken = tokenInfoValue;
    const ok = await postAuthToggle({ token_enabled: true });
    if (ok) {
        $("#token-info-dialog").close();
        toast(text("Đã bật khóa Token. Token đã lưu trong trình duyệt này.",
            "Token lock on. The token is saved in this browser."));
        setTimeout(() => location.reload(), 400);
    }
}

async function confirmTokenDisable() {
    const ok = await confirmAction({
        title: text("Cảnh báo rủi ro bảo mật", "Security risk warning"),
        body: text(
            "ComfyUI lõi không có đăng nhập. Tắt khóa đồng nghĩa ai truy cập được cổng 8188 hoặc link Tailscale Serve đều có thể gửi workflow (nguy cơ RCE). Giữ Tailscale ACL / phê duyệt thiết bị và chạy Remote-Access-Off.bat khi dùng xong.",
            "ComfyUI core has no login. Turning the lock off means anyone who reaches port 8188 or your Tailscale Serve link can submit workflows (RCE risk). Keep Tailscale ACLs / device approval on and run Remote-Access-Off.bat when finished."),
        label: text("Xác nhận tắt", "Turn off"),
        cancelLabel: text("Giữ bật", "Keep on"),
        tone: "danger",
    });
    if (!ok) {
        $("#set-token-lock").checked = true;
        return;
    }
    const done = await postAuthToggle({ token_enabled: false });
    if (done) {
        toast(text("Đã tắt khóa Token.", "Token lock off."));
        setTimeout(() => location.reload(), 300);
    }
}

async function confirmPasswordDisable() {
    if (authState.token_enabled) {
        const done = await postAuthToggle({ password_enabled: false });
        if (!done) $("#set-password-lock").checked = true;
        return;
    }
    const ok = await confirmAction({
        title: text("Cảnh báo rủi ro bảo mật", "Security risk warning"),
        body: text(
            "Tắt khóa Password khi không còn khóa Token sẽ mở cổng 8188 cho bất kỳ ai truy cập được. ComfyUI lõi không có đăng nhập; hãy giữ Tailscale ACL và chạy Remote-Access-Off.bat khi xong.",
            "Turning the password lock off with no token lock leaves port 8188 open to anyone who can reach it. ComfyUI core has no login; keep Tailscale ACLs on and run Remote-Access-Off.bat when finished."),
        label: text("Xác nhận tắt", "Turn off"),
        cancelLabel: text("Giữ bật", "Keep on"),
        tone: "danger",
    });
    if (!ok) {
        $("#set-password-lock").checked = true;
        return;
    }
    const done = await postAuthToggle({ password_enabled: false });
    if (!done) $("#set-password-lock").checked = true;
}

function downloadTextFile(name, content) {
    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 2000);
}

async function downloadRecoveryCard() {
    try {
        const response = await fetch("/mobile/security/recovery", { cache: "no-store", headers: authHeaders() });
        if (!response.ok) throw new Error("recovery unavailable");
        const data = await response.json();
        const lines = [
            "Yuuri-EDA - Recovery card",
            `Generated: ${new Date().toISOString()}`,
            "",
            `Token lock: ${data.token_enabled ? "on" : "off"}`,
            `Access token: ${data.token || "(none)"}`,
            `Token file: ${data.token_file || "custom_nodes/local_mobile_editor/data/auth-token.txt"}`,
            `Password lock: ${data.password_enabled ? "on" : "off"}`,
            "Password names (values are never stored in plain text):",
            ...(data.password_names?.length ? data.password_names.map(name => `- ${name || "(unnamed)"}`) : ["(none)"]),
            "",
            "If every token and password is lost, open http://127.0.0.1:8188/mobile on this PC",
            "or run Reset-Auth.bat in the repo root. It deletes auth-config.json and turns both locks off.",
        ];
        downloadTextFile("yuuri-eda-recovery.txt", lines.join("\n"));
        toast(text("Đã tải thẻ khôi phục.", "Recovery card downloaded."));
    } catch {
        toast(text("Không tải được thẻ khôi phục.", "Could not download the recovery card."));
    }
}

function bindSecurity() {
    $("#set-token-lock")?.addEventListener("change", event => {
        if (event.target.checked) enableTokenLock();
        else confirmTokenDisable();
    });
    $("#set-password-lock")?.addEventListener("change", async event => {
        if (event.target.checked) {
            if (!passwordEntries.length) {
                event.target.checked = false;
                toast(text("Tạo ít nhất một password trước.", "Create at least one password first."));
                openPasswordDialog();
                return;
            }
            const ok = await postAuthToggle({ password_enabled: true });
            if (!ok) event.target.checked = false;
        } else {
            confirmPasswordDisable();
        }
    });
    $("#password-add")?.addEventListener("click", () => openPasswordDialog());
    $("#password-save")?.addEventListener("click", savePassword);
    $("#password-close")?.addEventListener("click", () => $("#password-dialog").close());
    $("#download-recovery")?.addEventListener("click", downloadRecoveryCard);
    $("#token-copy")?.addEventListener("click", async () => {
        try { await navigator.clipboard.writeText(tokenInfoValue); toast(text("Đã sao chép token.", "Token copied.")); }
        catch { toast(text("Không sao chép được.", "Could not copy.")); }
    });
    $("#token-link-copy")?.addEventListener("click", async () => {
        const link = `${location.origin}/mobile#token=${encodeURIComponent(tokenInfoValue)}`;
        try { await navigator.clipboard.writeText(link); toast(text("Đã sao chép link.", "Link copied.")); }
        catch { toast(text("Không sao chép được.", "Could not copy.")); }
    });
    $("#token-info-enable")?.addEventListener("click", confirmEnableTokenLock);
    $("#token-info-cancel")?.addEventListener("click", () => {
        $("#token-info-dialog").close();
        $("#set-token-lock").checked = false;
    });
    $("#recovery-close")?.addEventListener("click", () => $("#recovery-dialog").close());
    $("#recovery-dialog")?.addEventListener("click", event => {
        if (event.target === $("#recovery-dialog")) $("#recovery-dialog").close();
    });
}

/* ===================================================================== */
/* v1.0.7: Prompt & knowledge library UI + opt-in web reference harvester */
/* ===================================================================== */
const libraryState = { data: null, moduleDraft: null, groupDraft: null, harvest: [] };

function moduleCategoryName(id) {
    const cat = (libraryState.data?.categories || []).find(item => item.id === id);
    return cat ? (cat.name?.[language] || cat.name?.en || id) : id;
}

async function libraryFetch(path, body) {
    const response = await fetch(`/mobile/${path}${body ? "" : ""}`, body
        ? { method: "POST", headers: { "Content-Type": "application/json", ...authHeaders() }, body: JSON.stringify(body) }
        : { cache: "no-store", headers: authHeaders() });
    return responseJSON(response);
}

async function loadLibrary(force = false) {
    if (libraryState.data && !force) return libraryState.data;
    try {
        const response = await fetch("/mobile/library", { cache: "no-store", headers: authHeaders() });
        libraryState.data = await responseJSON(response);
    } catch (error) {
        libraryState.data = { categories: [], modules: [], groups: [], web_enabled: false };
        $("#library-status").textContent = text(`Không tải được thư viện: ${error.message}`, `Could not load the library: ${error.message}`);
    }
    return libraryState.data;
}

function openLibrary() {
    const dialog = $("#library-dialog");
    if (!dialog) return;
    if (!dialog.open) dialog.showModal();
    $("#library-open").setAttribute("aria-expanded", "true");
    loadLibrary(true).then(() => {
        renderLibrary();
        $("#library-harvest").disabled = !libraryState.data?.web_enabled;
        $("#library-harvest").title = libraryState.data?.web_enabled
            ? "" : text("Bật LCIM_WEB_SEARCH=1 trên server để dùng tác vụ này.", "Set LCIM_WEB_SEARCH=1 on the server to use this task.");
    });
}

function closeLibrary() {
    const dialog = $("#library-dialog");
    if (dialog?.open) dialog.close();
    $("#library-open").setAttribute("aria-expanded", "false");
}

function moduleSelected(id) {
    const tab = selected();
    return Boolean(tab && Array.isArray(tab.modules) && tab.modules.includes(id));
}

function toggleModuleSelection(id) {
    const tab = selected();
    if (!tab || tab.busy) return;
    if (!Array.isArray(tab.modules)) tab.modules = [];
    if (tab.modules.includes(id)) tab.modules = tab.modules.filter(item => item !== id);
    else tab.modules.push(id);
    save();
    renderLibrary();
    syncActiveModules(tab);
    scheduleForecast();
}

function syncActiveModules(tab = selected()) {
    const host = $("#active-module-list");
    const wrap = $("#active-modules");
    if (!host || !wrap) return;
    const ids = Array.isArray(tab?.modules) ? tab.modules : [];
    const modules = (libraryState.data?.modules || []).filter(module => ids.includes(module.id));
    wrap.hidden = modules.length === 0;
    if (!modules.length) { host.replaceChildren(); return; }
    host.replaceChildren(...modules.map(module => {
        const chip = document.createElement("span");
        chip.className = "active-module-chip";
        chip.textContent = module.name;
        const remove = document.createElement("button");
        remove.type = "button";
        remove.className = "active-module-remove";
        remove.textContent = "×";
        remove.setAttribute("aria-label", text("Bỏ module", "Remove module"));
        remove.addEventListener("click", () => toggleModuleSelection(module.id));
        chip.append(remove);
        return chip;
    }));
}

function renderLibrary() {
    const data = libraryState.data;
    if (!data) return;
    $("#library-status").textContent = text(
        `${data.modules.length} module · ${data.groups.length} nhóm${data.web_enabled ? " · Học từ Internet đang bật" : " · Học từ Internet đang tắt"}`,
        `${data.modules.length} modules · ${data.groups.length} groups${data.web_enabled ? " · web learning on" : " · web learning off"}`);
    // Groups
    const groupsHost = $("#library-groups");
    groupsHost.replaceChildren();
    if (data.groups.length) {
        const heading = document.createElement("h3");
        heading.className = "library-heading";
        heading.textContent = text("Nhóm thư viện", "Library groups");
        groupsHost.append(heading);
        const row = document.createElement("div");
        row.className = "library-group-row";
        for (const group of data.groups) {
            const card = document.createElement("div");
            card.className = "library-group";
            const name = document.createElement("strong");
            name.textContent = group.name;
            const meta = document.createElement("small");
            meta.textContent = text(`${group.module_ids.length} module`, `${group.module_ids.length} modules`);
            const apply = document.createElement("button");
            apply.type = "button";
            apply.className = "action";
            apply.textContent = text("Áp dụng nhóm", "Apply group");
            apply.addEventListener("click", () => {
                const tab = selected();
                if (!tab || tab.busy) return;
                tab.modules = [...new Set(group.module_ids)];
                save();
                renderLibrary();
                syncActiveModules(tab);
                scheduleForecast();
                toast(text(`Đã áp dụng nhóm “${group.name}”.`, `Applied group “${group.name}”.`));
            });
            const edit = document.createElement("button");
            edit.type = "button";
            edit.className = "action subtle";
            edit.textContent = text("Sửa", "Edit");
            edit.addEventListener("click", () => openGroupEditor(group));
            card.append(name, meta, apply, edit);
            row.append(card);
        }
        groupsHost.append(row);
    }
    // Modules by category
    const catHost = $("#library-categories");
    catHost.replaceChildren();
    for (const category of data.categories) {
        const modules = data.modules.filter(module => module.category === category.id);
        if (!modules.length) continue;
        const section = document.createElement("section");
        section.className = "library-category";
        const heading = document.createElement("h3");
        heading.className = "library-heading";
        heading.textContent = category.name?.[language] || category.name?.en || category.id;
        section.append(heading);
        const grid = document.createElement("div");
        grid.className = "library-grid";
        for (const module of modules) {
            const card = document.createElement("div");
            card.className = "library-module" + (moduleSelected(module.id) ? " selected" : "");
            const title = document.createElement("strong");
            title.textContent = module.name;
            const spec = document.createElement("small");
            spec.textContent = module.visual_spec || "";
            const actions = document.createElement("div");
            actions.className = "library-module-actions";
            const toggle = document.createElement("button");
            toggle.type = "button";
            toggle.className = moduleSelected(module.id) ? "action" : "run";
            toggle.textContent = moduleSelected(module.id) ? text("Đang dùng ✓", "In use ✓") : text("Dùng", "Use");
            toggle.addEventListener("click", () => toggleModuleSelection(module.id));
            const edit = document.createElement("button");
            edit.type = "button";
            edit.className = "action subtle";
            edit.textContent = text("Sửa", "Edit");
            edit.addEventListener("click", () => openModuleEditor(module));
            actions.append(toggle, edit);
            card.append(title, spec, actions);
            grid.append(card);
        }
        section.append(grid);
        catHost.append(section);
    }
}

function openModuleEditor(module = null) {
    libraryState.moduleDraft = module ? { ...module } : {
        id: "", name: "", category: "human_portrait", variables: {},
        visual_spec: "", positive_rules: [], negative_rules: [], reference_images: [],
    };
    const draft = libraryState.moduleDraft;
    $("#module-title").textContent = module ? text("Sửa module", "Edit module") : text("Module mới", "New module");
    $("#module-name").value = draft.name || "";
    const catSelect = $("#module-category");
    catSelect.replaceChildren(...(libraryState.data?.categories || []).map(cat => {
        const option = document.createElement("option");
        option.value = cat.id;
        option.textContent = cat.name?.[language] || cat.name?.en || cat.id;
        return option;
    }));
    catSelect.value = draft.category || "human_portrait";
    $("#module-visual").value = draft.visual_spec || "";
    $("#module-positive").value = (draft.positive_rules || []).join("\n");
    $("#module-negative").value = (draft.negative_rules || []).join("\n");
    $("#module-variables").value = Object.entries(draft.variables || {}).map(([key, value]) => `${key} = ${value}`).join("\n");
    $("#module-delete").hidden = !module;
    $("#module-duplicate").hidden = !module;
    const dialog = $("#module-dialog");
    if (!dialog.open) dialog.showModal();
}

function readModuleEditor() {
    const draft = libraryState.moduleDraft || {};
    const variables = {};
    for (const line of $("#module-variables").value.split(/\n+/)) {
        const match = line.split("=");
        if (match.length >= 2 && match[0].trim()) variables[match[0].trim()] = match.slice(1).join("=").trim();
    }
    return {
        ...draft,
        name: $("#module-name").value.trim(),
        category: $("#module-category").value,
        visual_spec: $("#module-visual").value.trim(),
        positive_rules: $("#module-positive").value.split(/\n+/).map(s => s.trim()).filter(Boolean),
        negative_rules: $("#module-negative").value.split(/\n+/).map(s => s.trim()).filter(Boolean),
        variables,
    };
}

async function saveModuleEditor() {
    const module = readModuleEditor();
    if (!module.name) { toast(text("Đặt tên module trước.", "Name the module first.")); return; }
    try {
        const result = await postMobile("library/module", { action: "save", module });
        if (result.module) libraryState.moduleDraft = { ...result.module };
        await loadLibrary(true);
        renderLibrary();
        $("#module-dialog").close();
        toast(text("Đã lưu module.", "Module saved."));
    } catch (error) {
        toast(text(`Lưu module lỗi: ${error.message}`, `Could not save module: ${error.message}`));
    }
}

async function deleteModuleEditor() {
    const draft = libraryState.moduleDraft;
    if (!draft?.id) return;
    try {
        await postMobile("library/module", { action: "delete", id: draft.id });
        await loadLibrary(true);
        renderLibrary();
        $("#module-dialog").close();
        toast(text("Đã xóa module.", "Module deleted."));
    } catch (error) {
        toast(text(`Xóa module lỗi: ${error.message}`, `Could not delete module: ${error.message}`));
    }
}

async function duplicateModuleEditor() {
    const draft = libraryState.moduleDraft;
    if (!draft?.id) return;
    try {
        await postMobile("library/module", { action: "duplicate", id: draft.id });
        await loadLibrary(true);
        renderLibrary();
        $("#module-dialog").close();
        toast(text("Đã nhân bản module.", "Module duplicated."));
    } catch (error) {
        toast(text(`Nhân bản lỗi: ${error.message}`, `Could not duplicate: ${error.message}`));
    }
}

function openGroupEditor(group = null) {
    libraryState.groupDraft = group ? { ...group } : { id: "", name: "", module_ids: [] };
    const draft = libraryState.groupDraft;
    $("#group-name").value = draft.name || "";
    $("#group-delete").hidden = !group;
    const list = $("#group-module-list");
    list.replaceChildren(...(libraryState.data?.modules || []).map(module => {
        const label = document.createElement("label");
        label.className = "switch-row";
        const input = document.createElement("input");
        input.type = "checkbox";
        input.value = module.id;
        input.checked = (draft.module_ids || []).includes(module.id);
        const span = document.createElement("span");
        span.textContent = module.name;
        label.append(input, span);
        return label;
    }));
    const dialog = $("#group-dialog");
    if (!dialog.open) dialog.showModal();
}

async function saveGroupEditor() {
    const draft = libraryState.groupDraft || {};
    const moduleIds = [...document.querySelectorAll("#group-module-list input:checked")].map(input => input.value);
    try {
        await postMobile("library/group", {
            action: "save",
            group: { id: draft.id, name: $("#group-name").value.trim() || "Group", module_ids: moduleIds },
        });
        await loadLibrary(true);
        renderLibrary();
        $("#group-dialog").close();
        toast(text("Đã lưu nhóm.", "Group saved."));
    } catch (error) {
        toast(text(`Lưu nhóm lỗi: ${error.message}`, `Could not save group: ${error.message}`));
    }
}

async function deleteGroupEditor() {
    const draft = libraryState.groupDraft;
    if (!draft?.id) return;
    try {
        await postMobile("library/group", { action: "delete", id: draft.id });
        await loadLibrary(true);
        renderLibrary();
        $("#group-dialog").close();
        toast(text("Đã xóa nhóm.", "Group deleted."));
    } catch (error) {
        toast(text(`Xóa nhóm lỗi: ${error.message}`, `Could not delete group: ${error.message}`));
    }
}

async function libraryAutoselect() {
    const tab = selected();
    if (!tab?.images.length) { toast(text("Cần một ảnh gốc trước.", "Add a source image first.")); return; }
    const prompt = tab.prompt.trim() || backgroundPrompt(tab);
    if (!prompt) { toast(text("Nhập yêu cầu chỉnh sửa trước.", "Enter an edit request first.")); return; }
    const image = tab.images[0];
    if (!image.uploaded) {
        try { await uploadImages([image]); } catch (error) { toast(text(`Tải ảnh lỗi: ${error.message}`, `Upload failed: ${error.message}`)); return; }
    }
    $("#library-status").textContent = text("VLM đang chọn module phù hợp…", "VLM is choosing modules…");
    try {
        const data = await postMobile("library/autoselect", { image: image.uploaded, prompt, options: jobOptions(tab) });
        if (data.available && Array.isArray(data.module_ids)) {
            tab.modules = data.module_ids;
            save();
            renderLibrary();
            syncActiveModules(tab);
            toast(text(`AI chọn ${data.module_ids.length} module.`, `AI picked ${data.module_ids.length} modules.`));
        } else {
            toast(text("AI không chọn được module phù hợp.", "AI did not pick a fitting module."));
        }
    } catch (error) {
        toast(text(`AI chọn module lỗi: ${error.message}`, `AI module pick failed: ${error.message}`));
    }
}

/* Web harvester dialog */
function openHarvest() {
    if (!libraryState.data?.web_enabled) {
        toast(text("Học từ Internet đang tắt trên server (LCIM_WEB_SEARCH=0).", "Web learning is off on the server (LCIM_WEB_SEARCH=0)."));
        return;
    }
    const dialog = $("#harvest-dialog");
    if (!dialog.open) dialog.showModal();
    $("#harvest-flow").hidden = $("#harvest-enable").checked === false;
}

function renderHarvestGrid() {
    const grid = $("#harvest-grid");
    grid.replaceChildren(...libraryState.harvest.map((image, index) => {
        const label = document.createElement("label");
        label.className = "harvest-cell";
        const input = document.createElement("input");
        input.type = "checkbox";
        input.dataset.ref = image.ref;
        input.checked = true;
        const img = document.createElement("img");
        img.src = `/mobile/library/ref?name=${encodeURIComponent(image.ref)}${effectiveToken() ? `&token=${encodeURIComponent(effectiveToken())}` : ""}`;
        img.alt = text(`Ảnh mẫu ${index + 1}`, `Sample ${index + 1}`);
        img.loading = "lazy";
        label.append(input, img);
        return label;
    }));
    const distill = $("#harvest-distill");
    if (distill) distill.disabled = libraryState.harvest.length === 0;
}

async function searchHarvest() {
    const query = $("#harvest-query").value.trim();
    if (!query) return;
    $("#harvest-status").textContent = text("Đang tìm và tải ảnh…", "Searching and downloading images…");
    try {
        const data = await postMobile("library/web-search", { query, count: 8 });
        if (!data.available) {
            $("#harvest-status").textContent = data.error || text("Tìm ảnh thất bại.", "Image search failed.");
            return;
        }
        libraryState.harvest = data.images || [];
        renderHarvestGrid();
        $("#harvest-status").textContent = text(`Tìm thấy ${libraryState.harvest.length} ảnh. Tick ảnh ưng ý rồi chưng cất.`,
            `Found ${libraryState.harvest.length} images. Tick the ones you like, then distill.`);
    } catch (error) {
        $("#harvest-status").textContent = text(`Lỗi tìm ảnh: ${error.message}`, `Search failed: ${error.message}`);
    }
}

function harvestSelected() {
    return [...document.querySelectorAll("#harvest-grid input:checked")].map(input => input.dataset.ref).filter(Boolean);
}

function vlmPickHarvest() {
    // Mark every downloaded sample as selected; the distiller reads them all.
    document.querySelectorAll("#harvest-grid input").forEach(input => { input.checked = true; });
    $("#harvest-status").textContent = text("Đã chọn tất cả ảnh mẫu hợp lệ; bấm Chưng cất để VLM tổng hợp.",
        "Kept all valid samples; tap Distill to let the VLM combine them.");
}

async function distillHarvest() {
    const refs = harvestSelected();
    if (!refs.length) { toast(text("Tick ít nhất một ảnh mẫu.", "Tick at least one sample.")); return; }
    $("#harvest-status").textContent = text("VLM đang phân tích và biên dịch module…", "VLM is analyzing and compiling a module…");
    try {
        const data = await postMobile("library/distill", { images: refs, hint: $("#harvest-query").value.trim() });
        if (!data.available || !data.module) {
            $("#harvest-status").textContent = data.error || text("Chưng cất thất bại.", "Distill failed.");
            return;
        }
        libraryState.moduleDraft = data.module;
        $("#harvest-dialog").close();
        openModuleEditor(data.module);
        toast(text("Đã tạo module nháp; đặt tên và lưu.", "Draft module ready; name it and save."));
    } catch (error) {
        $("#harvest-status").textContent = text(`Lỗi chưng cất: ${error.message}`, `Distill failed: ${error.message}`);
    }
}

function bindV107() {
    $("#clear-sources")?.addEventListener("click", clearAllSources);
    // Locks
    $("#line-guide")?.addEventListener("change", event => { const tab = selected(); if (!tab || tab.busy) return; tab.lineGuide = event.target.checked; save(); scheduleForecast(); });
    $("#light-lock")?.addEventListener("change", event => { const tab = selected(); if (!tab || tab.busy) return; tab.lightLock = event.target.checked; save(); scheduleForecast(); });
    $("#skin-lock")?.addEventListener("change", event => { const tab = selected(); if (!tab || tab.busy) return; tab.skinLock = event.target.checked; save(); scheduleForecast(); });
    $("#garment-lock")?.addEventListener("change", event => { const tab = selected(); if (!tab || tab.busy) return; tab.garmentLock = event.target.checked; save(); scheduleForecast(); });
    // Library
    $("#library-open")?.addEventListener("click", openLibrary);
    $("#library-close")?.addEventListener("click", closeLibrary);
    $("#library-done")?.addEventListener("click", closeLibrary);
    $("#library-dialog")?.addEventListener("click", event => { if (event.target === $("#library-dialog")) closeLibrary(); });
    $("#library-autoselect")?.addEventListener("click", libraryAutoselect);
    $("#library-new-module")?.addEventListener("click", () => openModuleEditor(null));
    $("#library-new-group")?.addEventListener("click", () => openGroupEditor(null));
    $("#library-harvest")?.addEventListener("click", openHarvest);
    $("#module-close")?.addEventListener("click", () => $("#module-dialog").close());
    $("#module-save")?.addEventListener("click", saveModuleEditor);
    $("#module-delete")?.addEventListener("click", deleteModuleEditor);
    $("#module-duplicate")?.addEventListener("click", duplicateModuleEditor);
    $("#group-close")?.addEventListener("click", () => $("#group-dialog").close());
    $("#group-save")?.addEventListener("click", saveGroupEditor);
    $("#group-delete")?.addEventListener("click", deleteGroupEditor);
    $("#harvest-close")?.addEventListener("click", () => $("#harvest-dialog").close());
    $("#harvest-enable")?.addEventListener("change", event => { $("#harvest-flow").hidden = !event.target.checked; });
    $("#harvest-search")?.addEventListener("click", searchHarvest);
    $("#harvest-vlm-pick")?.addEventListener("click", vlmPickHarvest);
    $("#harvest-distill")?.addEventListener("click", distillHarvest);
}

async function boot() {
    const unlocked = await ensureAuth();
    bindSettings();
    bindSecurity();
    bindMask();
    bindUpgrade();
    bindV103();
    bindV107();
    bindStorageCleanup();
    restore();
    applyPreferences();
    loadAppBackground();
    if (unlocked) {
        loadServerConfig();
        loadSecurityState();
        loadLibrary().then(() => syncActiveModules()).catch(() => {});
        refreshServerStatus();
        registerServiceWorker();
        connectProgress();
        refreshTraces(selected());
        scanPending();
    }
    setInterval(() => { if (selected()?.busy) renderStatus(); }, 1000);
    setInterval(nextTip, 30000);
    setInterval(refreshServerStatus, 30000);
    for (const tab of tabs) {
        if (tab.jobId) track(tab);
        if (tab.mode === "sequence" && tab.busy) {
            if (tab.images.length !== tab.totalRounds || tab.images.some(image => !image.uploaded && !image.stored && !image.file)) {
                tab.busy = false;
                setTabStatus(tab, "Lỗi: Ảnh chưa tải xong trước khi trang được mở lại.", "Có lỗi");
                continue;
            }
            for (const task of tab.sequenceJobs) trackSequence(tab, task);
            dispatch(tab);
        }
    }
}
boot();
/* ---------- v1.0.7 Storage & permanent cleanup ---------- */
const STORAGE_DISK_META = {
    temp_inputs: { name: "Ảnh tạm đầu vào & Mask xử lý", nameEn: "Temp inputs & processing masks",
        desc: "input/editor-*, prepared-*, mask-*, sam-*, bgcut-*, control-*, t2i-* · temp/" },
    outputs: { name: "Ảnh kết quả đã render", nameEn: "Rendered result images",
        desc: "output/Qwen_Image_2.1/ · output/lcim-*", warn: true },
    journal: { name: "Nhật ký chạy, Suy luận VLM & Công thức Prompt", nameEn: "Run journal, VLM reasoning & prompt recipes",
        desc: "data/run-journal.jsonl (+ trace RAM)" },
    reports_logs: { name: "Báo cáo lỗi & Nhật ký kiểm tra bảo mật", nameEn: "Error reports & security audit log",
        desc: "data/reports.jsonl · data/audit.log · logs/*.log" },
    library_refs: { name: "Ảnh mẫu tải từ Internet & Module tự tạo", nameEn: "Downloaded references & custom modules",
        desc: "data/library-refs/ · module không phải built-in (giữ 6 danh mục mặc định)" },
    caches: { name: "Cache hệ thống & Dữ liệu kiểm thử", nameEn: "System caches & test data",
        desc: "__pycache__ · test-output/ · bản sao data/ trong source" },
};
const STORAGE_BROWSER_META = {
    album_files: { name: "Hàng đợi Album & Bản sao ảnh nguồn", nameEn: "Album queue & source image copies",
        desc: "IndexedDB: album-files" },
    mask_drafts: { name: "Bản nháp vùng tô Mask", nameEn: "Mask paint drafts", desc: "IndexedDB: mask-drafts" },
    app_bg: { name: "Hình nền ứng dụng & Cache xem trước", nameEn: "App background & preview cache",
        desc: "IndexedDB hình nền · forecastCache · thumbnail RAM" },
    session: { name: "Tab làm việc, Lịch sử job & Tùy chỉnh giao diện", nameEn: "Working tabs, job history & UI customisation",
        desc: "sessionStorage + localStorage (giữ token đăng nhập)" },
};
let storageServerStats = null;

function humanBytes(n) {
    n = Number(n) || 0;
    if (n < 1024) return `${Math.round(n)} B`;
    const units = ["KB", "MB", "GB", "TB"];
    let i = -1;
    do { n /= 1024; i++; } while (n >= 1024 && i < units.length - 1);
    return `${n.toFixed(1)} ${units[i]}`;
}
function idbStoreStats(dbPromise, store) {
    return dbPromise().then(db => new Promise(resolve => {
        try {
            const request = db.transaction(store, "readonly").objectStore(store).openCursor();
            let count = 0, bytes = 0;
            request.onsuccess = () => {
                const cursor = request.result;
                if (!cursor) { resolve({ count, bytes }); return; }
                const value = cursor.value;
                const size = value?.size || value?.file?.size || value?.blob?.size
                    || (value instanceof Blob ? value.size : 0) || 0;
                count += 1; bytes += size; cursor.continue();
            };
            request.onerror = () => resolve({ count, bytes });
        } catch { resolve({ count: 0, bytes: 0 }); }
    })).catch(() => ({ count: 0, bytes: 0 }));
}
function storageKeySizes() {
    let count = 0, bytes = 0;
    const skipSession = new Set([AUTH_SESSION_KEY]);
    const skipLocal = new Set([AUTH_KEY]);
    try {
        for (let i = 0; i < sessionStorage.length; i++) {
            const key = sessionStorage.key(i);
            if (skipSession.has(key)) continue;
            count += 1; bytes += (key.length + (sessionStorage.getItem(key) || "").length) * 2;
        }
    } catch { }
    try {
        for (let i = 0; i < localStorage.length; i++) {
            const key = localStorage.key(i);
            if (skipLocal.has(key)) continue;
            count += 1; bytes += (key.length + (localStorage.getItem(key) || "").length) * 2;
        }
    } catch { }
    return { count, bytes };
}
async function browserStorageStats() {
    const [album, mask, bg] = await Promise.all([
        idbStoreStats(maskDB, ALBUM_STORE),
        idbStoreStats(maskDB, MASK_STORE),
        idbStoreStats(appBgDB, APP_BG_STORE),
    ]);
    const forecastCount = typeof forecastCache !== "undefined" ? forecastCache.size : 0;
    const thumbCount = typeof bitmapCache !== "undefined" ? bitmapCache.size : 0;
    return {
        album_files: album,
        mask_drafts: mask,
        app_bg: { count: bg.count + forecastCount + thumbCount, bytes: bg.bytes },
        session: storageKeySizes(),
    };
}
function storageRow(kind, key, meta, stats) {
    const row = document.createElement("div");
    row.className = "storage-item" + (stats.bytes ? "" : " is-empty");
    const main = document.createElement("div");
    main.className = "storage-item-main";
    const name = document.createElement("strong");
    name.className = "storage-item-name";
    name.textContent = text(meta.name, meta.nameEn || meta.name);
    if (meta.warn) { const flag = document.createElement("span"); flag.className = "storage-warn"; flag.textContent = " · ⚠"; name.append(flag); }
    const desc = document.createElement("span");
    desc.className = "storage-item-desc";
    desc.textContent = meta.desc;
    const count = document.createElement("span");
    count.className = "storage-item-count";
    count.textContent = text(`${stats.count} mục`, `${stats.count} item(s)`);
    main.append(name, desc, count);
    const size = document.createElement("span");
    size.className = "storage-item-size";
    size.textContent = humanBytes(stats.bytes);
    const button = document.createElement("button");
    button.type = "button";
    button.className = "action danger storage-item-delete";
    button.dataset.kind = kind;
    button.dataset.target = key;
    button.textContent = text("Xóa vĩnh viễn", "Delete permanently");
    button.disabled = !stats.bytes && !stats.count;
    row.append(main, size, button);
    return row;
}
function renderStorageRows(diskItems, browserItems) {
    const diskList = $("#storage-disk-list");
    const browserList = $("#storage-browser-list");
    if (!diskList || !browserList) return;
    diskList.replaceChildren();
    browserList.replaceChildren();
    for (const key of Object.keys(STORAGE_DISK_META)) {
        const found = (diskItems || []).find(item => item.key === key) || { count: 0, bytes: 0 };
        diskList.append(storageRow("disk", key, STORAGE_DISK_META[key],
            { bytes: found.bytes || 0, count: found.files ?? found.count ?? 0 }));
    }
    for (const key of Object.keys(STORAGE_BROWSER_META)) {
        const found = (browserItems || {})[key] || { count: 0, bytes: 0 };
        browserList.append(storageRow("browser", key, STORAGE_BROWSER_META[key], found));
    }
}
function updateStorageTotal(diskBytes, browserBytes) {
    const total = (diskBytes || 0) + (browserBytes || 0);
    const label = $("#storage-total-text");
    const fill = $("#storage-bar-fill");
    if (label) label.textContent = humanBytes(total);
    if (fill) fill.style.width = `${Math.min(100, (total / (2 * 1024 ** 3)) * 100).toFixed(1)}%`;
    const summary = $("#purge-all-summary");
    if (summary) summary.textContent = text(
        `Toàn bộ ổ đĩa + trình duyệt · ${humanBytes(total)} · không thể hoàn tác`,
        `Disk + browser · ${humanBytes(total)} · irreversible`);
    return total;
}
async function refreshStorage() {
    if (!$("#storage-disk-list")) return;
    let diskBytes = 0;
    let browser = { album_files: { count: 0, bytes: 0 }, mask_drafts: { count: 0, bytes: 0 }, app_bg: { count: 0, bytes: 0 }, session: { count: 0, bytes: 0 } };
    try {
        storageServerStats = await fetch("/mobile/storage/stats").then(responseJSON);
        diskBytes = storageServerStats.total_bytes || 0;
        browser = await browserStorageStats();
        renderStorageRows(storageServerStats.items || [], browser);
    } catch (error) {
        browser = await browserStorageStats();
        renderStorageRows([], browser);
    }
    const browserBytes = Object.values(browser).reduce((sum, item) => sum + (item.bytes || 0), 0);
    updateStorageTotal(diskBytes, browserBytes);
}
async function deleteDiskTarget(key) {
    const meta = STORAGE_DISK_META[key];
    const ok = await confirmAction({
        title: text(`Xóa vĩnh viễn: ${meta.name}?`, `Delete permanently: ${meta.nameEn || meta.name}?`),
        body: text(`Dữ liệu của mục này (${meta.desc}) sẽ bị xóa vĩnh viễn khỏi ổ đĩa. Không thể hoàn tác.`,
            `This item (${meta.desc}) will be permanently deleted from disk. This cannot be undone.`),
        detail: text("Model AI, ComfyUI lõi và khóa bảo mật vẫn được giữ nguyên.", "AI models, the ComfyUI core and the security keys are kept."),
        label: text("Xóa vĩnh viễn", "Delete permanently"), tone: "danger",
    });
    if (!ok) return;
    try {
        const result = await postMobile("storage/purge", { targets: [key], confirm: true });
        toast(text(`Đã xóa vĩnh viễn ${humanBytes(result.freed_bytes)}.`, `Permanently deleted ${humanBytes(result.freed_bytes)}.`));
    } catch (error) {
        toast(text(`Không xóa được: ${error.message}`, `Delete failed: ${error.message}`));
    }
    refreshStorage();
}
async function deleteBrowserTarget(key) {
    const meta = STORAGE_BROWSER_META[key];
    const ok = await confirmAction({
        title: text(`Xóa vĩnh viễn: ${meta.name}?`, `Delete permanently: ${meta.nameEn || meta.name}?`),
        body: text(`Dữ liệu trong trình duyệt (${meta.desc}) sẽ bị xóa vĩnh viễn và không thể hoàn tác.`,
            `Browser data (${meta.desc}) will be permanently cleared. This cannot be undone.`),
        detail: key === "session" ? text("App sẽ tải lại về trạng thái sạch ban đầu (giữ token đăng nhập).", "The app reloads to a clean state (the login token is kept).") : "",
        label: text("Xóa vĩnh viễn", "Delete permanently"), tone: "danger",
    });
    if (!ok) return;
    let freed = 0;
    try {
        if (key === "album_files" || key === "mask_drafts") {
            const db = await maskDB();
            const store = key === "album_files" ? ALBUM_STORE : MASK_STORE;
            const before = await idbStoreStats(maskDB, store);
            freed = before.bytes;
            await new Promise(resolve => { const tx = db.transaction(store, "readwrite"); tx.objectStore(store).clear(); tx.oncomplete = resolve; tx.onerror = resolve; });
        } else if (key === "app_bg") {
            const before = await idbStoreStats(appBgDB, APP_BG_STORE);
            freed = before.bytes;
            const db = await appBgDB();
            await new Promise(resolve => { const tx = db.transaction(APP_BG_STORE, "readwrite"); tx.objectStore(APP_BG_STORE).clear(); tx.oncomplete = resolve; tx.onerror = resolve; });
            try { forecastCache.clear(); } catch { }
            try { bitmapCache.clear(); } catch { }
        } else if (key === "session") {
            const before = storageKeySizes();
            freed = before.bytes;
            try {
                for (const store of [sessionStorage, localStorage]) {
                    const keep = store === sessionStorage ? AUTH_SESSION_KEY : AUTH_KEY;
                    const saved = store.getItem(keep);
                    store.clear();
                    if (saved) store.setItem(keep, saved);
                }
            } catch { }
            toast(text(`Đã dọn sạch ${humanBytes(freed)}. Đang tải lại…`, `Cleared ${humanBytes(freed)}. Reloading…`));
            setTimeout(() => location.reload(), 800);
            return;
        }
    } catch (error) {
        toast(text(`Không xóa được: ${error.message}`, `Delete failed: ${error.message}`));
        return;
    }
    toast(text(`Đã xóa vĩnh viễn ${humanBytes(freed)}.`, `Permanently deleted ${humanBytes(freed)}.`));
    refreshStorage();
}
async function purgeAllData() {
    const first = await confirmAction({
        title: text("Dọn sạch tất cả dữ liệu (Từ trước tới nay)?", "Clean all data (everything to date)?"),
        body: text("Thao tác này xóa vĩnh viễn cả 10 mục: 6 mục trên ổ đĩa ComfyUI (ảnh tạm, ảnh kết quả, nhật ký chạy, báo cáo & audit, ảnh tham chiếu/module tự tạo, cache & dữ liệu test) và 4 mục bộ nhớ trình duyệt (album, nháp mask, hình nền & cache, tab/lịch sử/tùy chỉnh).",
            "This permanently deletes all 10 items: the 6 on-disk ComfyUI items (temp, rendered outputs, run journal, reports & audit, downloaded references/custom modules, caches & test data) and the 4 browser items (album, mask drafts, background & cache, tabs/history/customisation)."),
        detail: text("Model AI, ComfyUI lõi và Khóa bảo mật (auth-config / auth-token) vẫn được giữ nguyên. Không thể hoàn tác.",
            "Your AI models, the ComfyUI core and the security keys (auth-config / auth-token) are kept. This cannot be undone."),
        label: text("Tiếp tục", "Continue"), tone: "danger",
    });
    if (!first) return;
    const second = await confirmAction({
        title: text("Xác nhận lần cuối", "Final confirmation"),
        body: text("Bạn chắc chắn muốn xóa vĩnh viễn toàn bộ dữ liệu từ trước tới nay? Ảnh đã render cũng sẽ mất.",
            "Are you sure you want to permanently delete every piece of data to date? Rendered images are removed too."),
        detail: text("Bấm “Dọn sạch tất cả” để xóa ngay.", "Press “Clean everything” to delete now."),
        label: text("Dọn sạch tất cả", "Clean everything"), tone: "danger",
    });
    if (!second) return;
    let serverFreed = 0;
    try {
        const result = await postMobile("storage/purge", {
            targets: Object.keys(STORAGE_DISK_META), confirm: true,
        });
        serverFreed = result.freed_bytes || 0;
    } catch (error) {
        toast(text(`Không dọn được dữ liệu máy chủ: ${error.message}`, `Server cleanup failed: ${error.message}`));
        return;
    }
    const before = storageKeySizes();
    const browserBytes = Object.values(await browserStorageStats()).reduce((sum, item) => sum + (item.bytes || 0), 0);
    const total = serverFreed + Math.max(browserBytes, before.bytes);
    try {
        const db = await maskDB();
        for (const store of [ALBUM_STORE, MASK_STORE]) {
            await new Promise(resolve => { const tx = db.transaction(store, "readwrite"); tx.objectStore(store).clear(); tx.oncomplete = resolve; tx.onerror = resolve; });
        }
        const bg = await appBgDB();
        await new Promise(resolve => { const tx = bg.transaction(APP_BG_STORE, "readwrite"); tx.objectStore(APP_BG_STORE).clear(); tx.oncomplete = resolve; tx.onerror = resolve; });
        try { forecastCache.clear(); } catch { }
        try { bitmapCache.clear(); } catch { }
        for (const store of [sessionStorage, localStorage]) {
            const keep = store === sessionStorage ? AUTH_SESSION_KEY : AUTH_KEY;
            const saved = store.getItem(keep);
            store.clear();
            if (saved) store.setItem(keep, saved);
        }
    } catch { }
    toast(text(`Đã dọn sạch ${humanBytes(total)}. Đang tải lại…`, `Cleaned ${humanBytes(total)}. Reloading…`));
    setTimeout(() => location.reload(), 1000);
}
function bindStorageCleanup() {
    $("#storage-refresh")?.addEventListener("click", () => { refreshStorage(); toast(text("Đang làm mới dung lượng…", "Refreshing sizes…")); });
    $("#storage-disk-list")?.addEventListener("click", event => {
        const button = event.target.closest("button[data-kind='disk']");
        if (button) deleteDiskTarget(button.dataset.target);
    });
    $("#storage-browser-list")?.addEventListener("click", event => {
        const button = event.target.closest("button[data-kind='browser']");
        if (button) deleteBrowserTarget(button.dataset.target);
    });
    $("#purge-all-data")?.addEventListener("click", purgeAllData);
    // Populate once the settings dialog (or the Data panel) is shown.
    $("#settings-open")?.addEventListener("click", () => setTimeout(refreshStorage, 60));
    document.querySelectorAll('.settings-nav button[data-panel="data"]')
        .forEach(node => node.addEventListener("click", () => setTimeout(refreshStorage, 40)));
}
