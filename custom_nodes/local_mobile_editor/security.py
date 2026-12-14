"""Authentication, rate limiting and request hardening for Echapic Art (v1.0.5).

ComfyUI has no login: anyone who can reach the port can submit a graph and run
Python through custom nodes. The editor serves /mobile/* from the same origin, so
a single guard has to cover the editor routes *and* the ComfyUI routes they touch
(`/prompt`, `/upload/*`, `/history`, `/queue`, `/view`, `/interrupt`, `/ws`).

Design
------
* Two independent (opt-in) locks live in ``data/auth-config.json``:
  ``token_enabled`` accepts the access token, ``password_enabled`` accepts any of
  the saved PBKDF2 password hashes. Either one opens the editor.
* When both switches are off the middleware lets every request through, so the
  editor opens directly and the Locked/Unlocked chip stays hidden.
* Loopback traffic keeps working untouched, so the desktop workflow and the CDP
  tests never need a token. A request counts as remote when the peer is not a
  loopback address, when a forwarding header is present (Tailscale Serve proxies
  from 127.0.0.1), or when the Host header is not a loopback name.
* Remote requests need ``Authorization: Bearer <token>`` (or ``X-LCIM-Token``,
  or ``?token=`` for `<img>`/WebSocket URLs, which cannot carry headers). A
  password unlock returns a short-lived session token the client keeps in
  ``sessionStorage`` so a reload keeps the session but closing the tab does not.
* The token comes from ``LCIM_AUTH_TOKEN`` or a generated
   ``data/auth-token.txt`` kept out of startup logs.
* Heavy GPU/VLM routes are rate limited per client, and repeated bad tokens lock
  the client out for a while. Failures are appended to ``data/audit.log``.
* The config file is stat'ed on every request: editing or deleting it from
  outside (``Reset-Auth.bat``) takes effect immediately, no restart needed.

Environment switches (all optional)
-----------------------------------
LCIM_AUTH=off                     disable the guard entirely
LCIM_AUTH_TOKEN=<token>           fixed token instead of the generated file
LCIM_AUTH_ALLOW_LOCALHOST=0       also require the token from loopback
LCIM_ALLOWED_ORIGINS=a,b          extra allowed origins for cross-origin calls
LCIM_HEAVY_PER_MIN=12             heavy-route requests per minute per client
LCIM_UPLOAD_PER_MIN=30            uploads per minute per client
LCIM_READ_PER_MIN=240             other requests per minute per client
LCIM_SESSION_TTL=43200            password-unlock session lifetime, seconds
"""

from __future__ import annotations

import base64
import copy
import hashlib
import json
import logging
import os
import secrets
import threading
import time
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlsplit

from aiohttp import web
from server import PromptServer

FILES = Path(__file__).resolve().parent
DATA = FILES / "data"
TOKEN_FILE = DATA / "auth-token.txt"
CONFIG_FILE = DATA / "auth-config.json"
AUDIT_FILE = DATA / "audit.log"

DEFAULT_CONFIG = {"token_enabled": False, "password_enabled": False, "passwords": []}
PBKDF2_ITERATIONS = 200_000
PASSWORD_MAX_LENGTH = 512
PASSWORD_NAME_MAX = 60

AUDIT_MAX_BYTES = 256 * 1024
AUDIT_KEEP_BYTES = 64 * 1024
MAX_JSON_BYTES = 12 * 1024 * 1024
MAX_UPLOAD_BYTES = 64 * 1024 * 1024
MAX_BODY_BYTES = 96 * 1024 * 1024

LOOPBACK_HOSTS = {"127.0.0.1", "localhost", "::1", "[::1]", "0.0.0.0"}

# The editor shell has to load before a token can be typed, so only the assets
# needed to draw the gate are public. Everything else needs the token.
PUBLIC_EXACT = {
    "/mobile",
    "/mobile/",
    "/editor",
    "/mobile/style.css",
    "/mobile/app.js",
    "/mobile/develop.js",
    "/mobile/develop.css",
    "/mobile/interface.js",
    "/mobile/studio.js",
    "/mobile/studio.css",
    "/mobile/zh.js",
    "/mobile/workflow.json",
    "/mobile/manifest.webmanifest",
    "/mobile/sw.js",
    "/mobile/auth/status",
    "/mobile/security/token-info",
    "/mobile/security/unlock",
}
PUBLIC_PREFIXES = ("/mobile/icons/", "/mobile/auth/")

HEAVY_PATHS = {
    "/prompt",
    "/mobile/sam-mask",
    "/mobile/background-cutout",
    "/mobile/vlm-analyze",
    "/mobile/vlm-forecast",
    "/mobile/vlm-autotune",
    "/mobile/vlm-review",
    "/mobile/vram/release",
    "/mobile/privacy/purge",
    "/mobile/maintenance/cleanup",
    "/mobile/storage/purge",
    "/mobile/batch-zip",
    "/mobile/library/web-search",
    "/mobile/library/distill",
    "/mobile/library/autoselect",
}
UPLOAD_PATHS = {"/upload/image", "/upload/mask"}

GENERATED_HEADER = "X-Echapic-Token"


def _env(name: str, default: str = "") -> str:
    return str(os.environ.get(name, default) or "").strip()


def _flag(name: str, default: bool = True) -> bool:
    value = _env(name, "1" if default else "0").lower()
    return value not in ("0", "off", "false", "no", "disabled")


def _int_env(name: str, default: int) -> int:
    try:
        return max(1, int(_env(name, str(default))))
    except ValueError:
        return default


def _auth_switch() -> bool:
    """LCIM_AUTH=off is the master kill switch for the whole guard."""
    return _flag("LCIM_AUTH", True)


def auth_env_locked() -> bool:
    """True when an environment variable forces authentication off."""
    raw = _env("LCIM_AUTH")
    return bool(raw) and raw.lower() in ("0", "off", "false", "no", "disabled")


def auth_enabled() -> bool:
    """True only when one of the two configured locks is on."""
    if not _auth_switch():
        return False
    config = read_config()
    return bool(config["token_enabled"] or config["password_enabled"])


def allow_localhost() -> bool:
    return _flag("LCIM_AUTH_ALLOW_LOCALHOST", True)


_config_lock = threading.Lock()
_config_cache: dict | None = None
_config_stamp: int | None = None


def _clean_name(value) -> str:
    text = " ".join(str(value or "").split())
    return text[:PASSWORD_NAME_MAX]


def _sanitize_config(raw) -> dict:
    config = copy.deepcopy(DEFAULT_CONFIG)
    if not isinstance(raw, dict):
        return config
    config["token_enabled"] = bool(raw.get("token_enabled"))
    config["password_enabled"] = bool(raw.get("password_enabled"))
    entries = []
    for item in raw.get("passwords") or []:
        if not isinstance(item, dict):
            continue
        salt = str(item.get("salt") or "").strip()
        digest = str(item.get("hash") or "").strip()
        if not salt or not digest:
            continue
        entries.append({
            "id": str(item.get("id") or secrets.token_hex(6)),
            "name": _clean_name(item.get("name")),
            "salt": salt,
            "hash": digest,
            "created": str(item.get("created") or ""),
        })
    config["passwords"] = entries
    return config


def read_config() -> dict:
    """Load data/auth-config.json, re-reading it whenever its mtime changes."""
    global _config_cache, _config_stamp
    try:
        stamp = CONFIG_FILE.stat().st_mtime_ns
    except OSError:
        stamp = None
    with _config_lock:
        if stamp is not None and _config_cache is not None and stamp == _config_stamp:
            return copy.deepcopy(_config_cache)
        raw = None
        if stamp is not None:
            try:
                raw = json.loads(CONFIG_FILE.read_text(encoding="utf-8"))
            except (OSError, ValueError):
                raw = None
        config = _sanitize_config(raw) if raw is not None else copy.deepcopy(DEFAULT_CONFIG)
        _config_cache = config
        _config_stamp = stamp
        return copy.deepcopy(config)


def write_config(config: dict) -> dict:
    """Atomically save the config so external edits and resets stay simple."""
    global _config_cache, _config_stamp
    clean = _sanitize_config(config)
    with _config_lock:
        try:
            DATA.mkdir(parents=True, exist_ok=True)
            temp = CONFIG_FILE.with_suffix(".json.tmp")
            temp.write_text(json.dumps(clean, indent=2), encoding="utf-8")
            os.replace(temp, CONFIG_FILE)
        except OSError as error:
            logging.warning("LCIM auth config cannot be written: %s", error)
            return clean
        _config_cache = clean
        try:
            _config_stamp = CONFIG_FILE.stat().st_mtime_ns
        except OSError:
            _config_stamp = None
    return copy.deepcopy(clean)


def _ensure_config_file() -> None:
    if CONFIG_FILE.exists():
        return
    try:
        DATA.mkdir(parents=True, exist_ok=True)
        CONFIG_FILE.write_text(json.dumps(DEFAULT_CONFIG, indent=2), encoding="utf-8")
    except OSError:
        pass


def _load_token() -> tuple[str, str]:
    env_token = _env("LCIM_AUTH_TOKEN")
    if env_token:
        return env_token, "env"
    try:
        if TOKEN_FILE.is_file():
            existing = TOKEN_FILE.read_text(encoding="utf-8").strip()
            if existing:
                return existing, "file"
        DATA.mkdir(parents=True, exist_ok=True)
        token = secrets.token_urlsafe(18)
        TOKEN_FILE.write_text(token + "\n", encoding="utf-8")
        try:
            os.chmod(TOKEN_FILE, 0o600)
        except OSError:
            pass
        return token, "generated"
    except OSError as error:
        logging.warning("LCIM auth token unavailable: %s", error)
        return "", "unavailable"


TOKEN, TOKEN_SOURCE = _load_token()

_ensure_config_file()

_session_lock = threading.Lock()
_sessions: dict[str, float] = {}


def _session_ttl() -> float:
    try:
        return max(60.0, float(_env("LCIM_SESSION_TTL", "43200")))
    except ValueError:
        return 43200.0


def session_ttl() -> int:
    return int(_session_ttl())


def issue_session() -> tuple[str, int]:
    token = secrets.token_urlsafe(24)
    ttl = _session_ttl()
    with _session_lock:
        cutoff = _now()
        for key, expiry in list(_sessions.items()):
            if expiry <= cutoff:
                _sessions.pop(key, None)
        _sessions[token] = cutoff + ttl
    return token, int(ttl)


def session_valid(token: str) -> bool:
    if not token:
        return False
    with _session_lock:
        expiry = _sessions.get(token)
        if expiry is None:
            return False
        if expiry <= _now():
            _sessions.pop(token, None)
            return False
        return True


def _digest_password(password: str, salt: bytes) -> bytes:
    return hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, PBKDF2_ITERATIONS)


def password_matches(password: str, entry: dict) -> bool:
    try:
        salt = base64.b64decode(entry.get("salt") or "")
        expected = base64.b64decode(entry.get("hash") or "")
    except (ValueError, TypeError):
        return False
    if not salt or not expected:
        return False
    return secrets.compare_digest(_digest_password(password, salt), expected)


def add_password(password: str, name: str = "") -> dict:
    password = str(password or "")
    if not password or len(password) > PASSWORD_MAX_LENGTH:
        raise ValueError(f"password must be 1-{PASSWORD_MAX_LENGTH} characters")
    salt = secrets.token_bytes(16)
    entry = {
        "id": secrets.token_hex(6),
        "name": _clean_name(name),
        "salt": base64.b64encode(salt).decode("ascii"),
        "hash": base64.b64encode(_digest_password(password, salt)).decode("ascii"),
        "created": datetime.now(timezone.utc).isoformat(timespec="seconds"),
    }
    config = read_config()
    config["passwords"].append(entry)
    write_config(config)
    return _public_password(entry)


def update_password(entry_id: str, password: str | None = None, name: str | None = None) -> dict:
    config = read_config()
    for entry in config["passwords"]:
        if entry["id"] != entry_id:
            continue
        if name is not None:
            entry["name"] = _clean_name(name)
        if password is not None:
            password = str(password)
            if not password or len(password) > PASSWORD_MAX_LENGTH:
                raise ValueError(f"password must be 1-{PASSWORD_MAX_LENGTH} characters")
            salt = secrets.token_bytes(16)
            entry["salt"] = base64.b64encode(salt).decode("ascii")
            entry["hash"] = base64.b64encode(_digest_password(password, salt)).decode("ascii")
        write_config(config)
        return _public_password(entry)
    raise KeyError("password not found")


def delete_password(entry_id: str) -> bool:
    config = read_config()
    kept = [entry for entry in config["passwords"] if entry["id"] != entry_id]
    if len(kept) == len(config["passwords"]):
        return False
    config["passwords"] = kept
    if not kept:
        config["password_enabled"] = False
    write_config(config)
    return True


def _public_password(entry: dict) -> dict:
    return {"id": entry["id"], "name": entry.get("name", ""), "created": entry.get("created", "")}


def password_list() -> list[dict]:
    return [_public_password(entry) for entry in read_config()["passwords"]]


def unlock_with_password(password: str) -> str | None:
    config = read_config()
    if not config["password_enabled"]:
        return None
    for entry in config["passwords"]:
        if password_matches(str(password or ""), entry):
            token, _ttl = issue_session()
            return token
    return None


def is_blocked(client: str) -> bool:
    return _blocked(client)


def note_failure(client: str) -> None:
    _note_failure(client)


def client_id(request: web.Request) -> str:
    return _peer(request) or "unknown"


def audit(event: str, **fields) -> None:
    _audit(event, **fields)


def config_state() -> dict:
    return _config_state()


def reset_limits() -> None:
    with _lock:
        _buckets.clear()
        _failures.clear()
        _blocked_until.clear()


def token_info() -> dict:
    return {
        "token": TOKEN,
        "source": TOKEN_SOURCE,
        "file": str(TOKEN_FILE),
        "env_token": bool(_env("LCIM_AUTH_TOKEN")),
        "auth_enabled": auth_enabled(),
        **_config_state(),
    }


def _config_state() -> dict:
    config = read_config()
    return {
        "token_enabled": bool(config["token_enabled"]),
        "password_enabled": bool(config["password_enabled"]),
        "password_count": len(config["passwords"]),
        "auth_env_locked": auth_env_locked(),
    }

_lock = threading.Lock()
_buckets: dict[tuple[str, str], list[float]] = {}
_failures: dict[str, list[float]] = {}
_blocked_until: dict[str, float] = {}

FAILURE_WINDOW = 300.0
FAILURE_LIMIT = 20
BLOCK_SECONDS = 300.0


def _now() -> float:
    return time.monotonic()


def _audit(event: str, **fields) -> None:
    try:
        DATA.mkdir(parents=True, exist_ok=True)
        if AUDIT_FILE.is_file() and AUDIT_FILE.stat().st_size > AUDIT_MAX_BYTES:
            tail = AUDIT_FILE.read_bytes()[-AUDIT_KEEP_BYTES:]
            cut = tail.find(b"\n")
            AUDIT_FILE.write_bytes(tail[cut + 1:] if cut >= 0 else tail)
        line = json.dumps(
            {
                "ts": datetime.now(timezone.utc).isoformat(timespec="seconds"),
                "event": event,
                **fields,
            },
            ensure_ascii=False,
        )
        with AUDIT_FILE.open("a", encoding="utf-8") as handle:
            handle.write(line + "\n")
    except OSError:
        pass
    logging.warning("LCIM auth %s %s", event, " ".join(f"{k}={v}" for k, v in fields.items()))


def _peer(request: web.Request) -> str:
    transport = request.transport
    peer = transport.get_extra_info("peername") if transport is not None else None
    if isinstance(peer, (tuple, list)) and peer:
        return str(peer[0])
    return ""


def _hostname(host: str) -> str:
    host = (host or "").strip().lower()
    if host.startswith("["):
        end = host.find("]")
        return host[: end + 1] if end >= 0 else host
    return host.rsplit(":", 1)[0] if host.count(":") == 1 else host


def _peer_is_loopback(request: web.Request) -> bool:
    peer = _peer(request)
    return peer in ("127.0.0.1", "::1", "::ffff:127.0.0.1", "localhost")


def _force_remote(request: web.Request) -> bool:
    """Test hook: a loopback client may pretend to be remote to exercise the guard."""
    return request.headers.get("X-LCIM-Force-Remote") == "1" and _peer_is_loopback(request)


def is_remote(request: web.Request) -> bool:
    """True when the request did not come from this machine's loopback interface."""
    if _force_remote(request):
        return True
    if request.headers.get("X-Forwarded-For") or request.headers.get("X-Real-Ip"):
        return True
    if not _peer_is_loopback(request):
        return True
    if not allow_localhost():
        return True
    return _hostname(request.host or "") not in LOOPBACK_HOSTS


def _origin_ok(request: web.Request) -> bool:
    origin = request.headers.get("Origin")
    if not origin or origin == "null":
        return True
    extra = {item.strip().rstrip("/") for item in _env("LCIM_ALLOWED_ORIGINS").split(",") if item.strip()}
    if origin.rstrip("/") in extra:
        return True
    try:
        parsed = urlsplit(origin)
    except ValueError:
        return False
    return parsed.netloc.lower() == (request.host or "").lower()


def _public(path: str) -> bool:
    if path in PUBLIC_EXACT:
        return True
    return any(path.startswith(prefix) for prefix in PUBLIC_PREFIXES)


def _group(path: str) -> str:
    if path in HEAVY_PATHS:
        return "heavy"
    if path in UPLOAD_PATHS:
        return "upload"
    return "read"


def _limit_for(group: str) -> int:
    if group == "heavy":
        return _int_env("LCIM_HEAVY_PER_MIN", 12)
    if group == "upload":
        return _int_env("LCIM_UPLOAD_PER_MIN", 30)
    return _int_env("LCIM_READ_PER_MIN", 240)


def _rate_ok(client: str, group: str) -> bool:
    limit = _limit_for(group)
    key = (client, group)
    cutoff = _now() - 60.0
    with _lock:
        stamps = [stamp for stamp in _buckets.get(key, []) if stamp >= cutoff]
        if len(stamps) >= limit:
            _buckets[key] = stamps
            return False
        stamps.append(_now())
        _buckets[key] = stamps
    return True


def _blocked(client: str) -> bool:
    with _lock:
        until = _blocked_until.get(client, 0.0)
        if until and until > _now():
            return True
        if until:
            _blocked_until.pop(client, None)
        return False


def _note_failure(client: str) -> None:
    cutoff = _now() - FAILURE_WINDOW
    with _lock:
        stamps = [stamp for stamp in _failures.get(client, []) if stamp >= cutoff]
        stamps.append(_now())
        _failures[client] = stamps
        if len(stamps) >= FAILURE_LIMIT:
            _blocked_until[client] = _now() + BLOCK_SECONDS
            _failures.pop(client, None)


def _presented_token(request: web.Request) -> str:
    header = request.headers.get("Authorization", "")
    if header.lower().startswith("bearer "):
        return header[7:].strip()
    direct = request.headers.get(GENERATED_HEADER) or request.headers.get("X-LCIM-Token")
    if direct:
        return direct.strip()
    query = request.query.get("token") if request.query else None
    return (query or "").strip()


def _token_ok(token: str) -> bool:
    if not token:
        return False
    if session_valid(token):
        return True
    if not read_config()["token_enabled"]:
        return False
    if not TOKEN:
        return False
    return secrets.compare_digest(token, TOKEN)


def _cors(request: web.Request) -> dict[str, str]:
    origin = request.headers.get("Origin")
    headers = {"Cache-Control": "no-store"}
    if origin and _origin_ok(request):
        headers.update(
            {
                "Access-Control-Allow-Origin": origin,
                "Access-Control-Allow-Headers": "Authorization, Content-Type, X-LCIM-Token",
                "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
                "Vary": "Origin",
            }
        )
    return headers


def _deny(request: web.Request, status: int, event: str, message: str) -> web.Response:
    if status in (401, 403):
        _note_failure(_peer(request) or "unknown")
        _audit(event, ip=_peer(request), path=request.path, method=request.method, host=request.host)
    elif status == 429:
        _audit(event, ip=_peer(request), path=request.path, method=request.method)
    return web.json_response(
        {"error": message, "auth": True, "status": status},
        status=status,
        headers=_cors(request),
    )


@web.middleware
async def guard(request: web.Request, handler):
    if request.method == "OPTIONS":
        return web.Response(status=204, headers=_cors(request))
    if request.headers.get("X-LCIM-Reset-Rate") == "1" and _peer_is_loopback(request):
        with _lock:
            _buckets.clear()
            _failures.clear()
            _blocked_until.clear()
    if not auth_enabled() or not is_remote(request):
        return await handler(request)

    client = _peer(request) or "unknown"
    if _blocked(client):
        return _deny(request, 429, "blocked", "Too many failed attempts. Try again later.")
    if not _origin_ok(request):
        return _deny(request, 403, "bad-origin", "Cross-origin request rejected.")

    length = request.content_length or 0
    cap = MAX_UPLOAD_BYTES if request.path in UPLOAD_PATHS else MAX_JSON_BYTES
    if length > MAX_BODY_BYTES or length > cap:
        _audit("payload", ip=client, path=request.path, bytes=length)
        return web.json_response(
            {"error": "Payload too large", "status": 413},
            status=413,
            headers=_cors(request),
        )

    if _public(request.path):
        return await handler(request)

    token = _presented_token(request)
    if not token:
        return _deny(request, 401, "missing-token", "Authentication required.")
    if not _token_ok(token):
        return _deny(request, 403, "bad-token", "Invalid token.")

    if not _rate_ok(client, _group(request.path)):
        return _deny(request, 429, "rate-limit", "Too many requests. Slow down.")

    response = await handler(request)
    response.headers.setdefault("Cache-Control", "no-store")
    return response


def install() -> None:
    """Register the guard first in the middleware chain. Must run before app start.

    The guard is installed whenever ``LCIM_AUTH`` is not off, even when both
    locks are disabled, so turning a lock on from Settings works without a
    ComfyUI restart. The guard itself is a no-op while both switches are off.
    """
    if not _auth_switch():
        logging.warning("LCIM auth disabled by LCIM_AUTH=off; remote access is unprotected")
        return
    if not TOKEN:
        logging.warning("LCIM auth token missing; remote requests will be rejected")
    app = getattr(PromptServer.instance, "app", None)
    if app is None:
        return
    middlewares = getattr(app, "middlewares", None)
    if middlewares is None:
        logging.warning("LCIM auth: PromptServer app has no middleware chain; guard skipped")
        return
    if guard not in middlewares:
        middlewares.insert(0, guard)
    if TOKEN_SOURCE in ("generated", "file"):
        logging.info("Yuuri-EDA mobile access token available in local settings (%s)", TOKEN_SOURCE)
    state = _config_state()
    if not auth_enabled():
        logging.warning("LCIM auth locks are off by default; enable one in Settings -> Data -> Security")
    else:
        logging.warning("LCIM auth locks: token=%s password=%s (%s password(s))",
                        state["token_enabled"], state["password_enabled"], state["password_count"])


def status_for(request: web.Request) -> dict:
    token = _presented_token(request)
    local = not is_remote(request)
    enabled = auth_enabled()
    return {
        "enabled": enabled,
        "required": enabled and not local,
        "local": local,
        "authenticated": (not enabled) or local or _token_ok(token),
        "source": TOKEN_SOURCE,
        "session": session_valid(token),
        **_config_state(),
    }
