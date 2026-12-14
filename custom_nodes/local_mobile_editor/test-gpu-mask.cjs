/* Real GPU smoke test for the masked inpaint path (VAEEncode + SetLatentNoiseMask + KSampler).
   Run: node test-gpu-mask.cjs
   Requires a running ComfyUI with the Qwen Image 2.1 models. It creates a tiny source
   image and a small white mask, uploads them, submits one fast job, then polls /history.
   Set YUURI_SMART_SMOKE=1 to also exercise local VLM and reference conditioning. */
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const zlib = require("node:zlib");

const ROOT = __dirname;
const BASE = process.env.BASE_URL || "http://127.0.0.1:8188";
const SIZE = 256;
const MASK_BOX = 96;
const TIMEOUT_MS = Number(process.env.SMOKE_TIMEOUT_MS || 900000);
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

const CRC_TABLE = (() => {
    const table = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
        let c = n;
        for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
        table[n] = c >>> 0;
    }
    return table;
})();

function crc32(buffer) {
    let c = 0xffffffff;
    for (const byte of buffer) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body));
    return Buffer.concat([length, body, crc]);
}

function encodePng(width, height, rgba) {
    const header = Buffer.alloc(13);
    header.writeUInt32BE(width, 0);
    header.writeUInt32BE(height, 4);
    header[8] = 8;
    header[9] = 6;
    const raw = Buffer.alloc((width * 4 + 1) * height);
    for (let y = 0; y < height; y++) {
        raw[y * (width * 4 + 1)] = 0;
        rgba.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
    }
    return Buffer.concat([
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
        chunk("IHDR", header),
        chunk("IDAT", zlib.deflateSync(raw, { level: 6 })),
        chunk("IEND", Buffer.alloc(0)),
    ]);
}

function sourceImage() {
    const rgba = Buffer.alloc(SIZE * SIZE * 4);
    for (let y = 0; y < SIZE; y++) {
        for (let x = 0; x < SIZE; x++) {
            const index = (y * SIZE + x) * 4;
            rgba[index] = 40 + Math.round(180 * x / SIZE);
            rgba[index + 1] = 60 + Math.round(120 * y / SIZE);
            rgba[index + 2] = 90;
            rgba[index + 3] = 255;
        }
    }
    return encodePng(SIZE, SIZE, rgba);
}

function maskImage() {
    const rgba = Buffer.alloc(SIZE * SIZE * 4);
    const from = Math.floor((SIZE - MASK_BOX) / 2);
    const to = from + MASK_BOX;
    for (let y = 0; y < SIZE; y++) {
        for (let x = 0; x < SIZE; x++) {
            const index = (y * SIZE + x) * 4;
            const inside = x >= from && x < to && y >= from && y < to;
            const value = inside ? 255 : 0;
            rgba[index] = value;
            rgba[index + 1] = value;
            rgba[index + 2] = value;
            rgba[index + 3] = 255;
        }
    }
    return encodePng(SIZE, SIZE, rgba);
}

async function upload(name, bytes) {
    const form = new FormData();
    form.append("image", new Blob([bytes], { type: "image/png" }), name);
    form.append("type", "input");
    const response = await fetch(`${BASE}/upload/image`, { method: "POST", body: form });
    if (!response.ok) throw new Error(`upload failed: ${response.status} ${await response.text()}`);
    const data = await response.json();
    return data.subfolder ? `${data.subfolder}/${data.name}` : data.name;
}

async function main() {
    const imageName = await upload("gpu-smoke-source.png", sourceImage());
    const maskName = await upload("gpu-smoke-mask.png", maskImage());
    const graph = JSON.parse(fs.readFileSync(path.join(ROOT, "workflow.json"), "utf8"));
    graph["4"].inputs.image = imageName;
    graph["5"].inputs.prompt = "Edit <image1>: paint the masked square solid red, match the surrounding lighting.";
    graph["5"].inputs.negative_prompt = "";
    graph["5"].inputs.resolution = 0;
    graph["20"] = { class_type: "LoadImageMask", inputs: { image: maskName, channel: "red" } };
    graph["21"] = { class_type: "VAEEncode", inputs: { pixels: ["4", 0], vae: ["3", 0] } };
    graph["22"] = { class_type: "SetLatentNoiseMask", inputs: { samples: ["21", 0], mask: ["20", 0] } };
    graph["11"] = { class_type: "KSampler", inputs: {
        model: ["6", 0], positive: ["5", 0], negative: ["5", 1], latent_image: ["22", 0],
        seed: 20261203, steps: 8, cfg: 1.0, sampler_name: "euler", scheduler: "simple", denoise: 0.9,
    } };
    graph["13"].inputs.filename_prefix = "Qwen_Image_2.1/smoke-mask";
    const smart = process.env.YUURI_SMART_SMOKE === '1';
    if (smart) {
        graph['50'] = structuredClone(graph['4']);
        graph['5'].inputs['images.image_2'] = ['50', 0];
    }
    const promptId = crypto.randomUUID();
    const started = Date.now();
    const response = await fetch(`${BASE}/prompt`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            prompt: graph,
            prompt_id: promptId,
            client_id: crypto.randomUUID(),
            extra_data: { lcim_profile: "fast", lcim_skip_vlm: !smart, lcim: { mode: "inpaint", preset: "balanced",
                offline_mode: true, thinking: false, reference_roles: smart ? ['texture'] : [] } },
        }),
    });
    if (!response.ok) throw new Error(`/prompt failed: ${response.status} ${await response.text()}`);
    console.log(`submitted ${promptId}, waiting up to ${Math.round(TIMEOUT_MS / 1000)}s`);
    while (Date.now() - started < TIMEOUT_MS) {
        await sleep(3000);
        const historyResponse = await fetch(`${BASE}/history/${promptId}`);
        const history = await historyResponse.json();
        const job = history[promptId];
        if (!job) {
            const queue = await (await fetch(`${BASE}/queue`)).json();
            const present = [...(queue.queue_running || []), ...(queue.queue_pending || [])].some(entry => entry[1] === promptId);
            if (!present) throw new Error("job disappeared from the queue without a history entry");
            continue;
        }
        if (job.status?.status_str !== "success") {
            const error = (job.status?.messages || []).findLast(entry => entry[0] === "execution_error")?.[1];
            throw new Error(`job failed: ${error?.exception_message || job.status?.status_str}`);
        }
        const image = job.outputs?.["13"]?.images?.[0];
        if (!image) throw new Error("job succeeded without an output image");
        if (smart) {
            const trace = await (await fetch(`${BASE}/mobile/vlm-trace?prompt_id=${promptId}`)).json();
            console.log({model: trace.model, status: trace.status, fallback: trace.fallback, roles: trace.roles?.map(item => [item.role, item.status])});
            if (!trace.available || !trace.final_prompt?.includes('texture')) throw new Error('Missing reference in smart prompt');
        }
        console.log(`PASS masked GPU smoke test in ${Math.round((Date.now() - started) / 1000)}s`, image);
        return;
    }
    throw new Error(`timed out after ${Math.round(TIMEOUT_MS / 1000)}s`);
}

main().catch(error => { console.error("FAIL", error.message); process.exitCode = 1; });
