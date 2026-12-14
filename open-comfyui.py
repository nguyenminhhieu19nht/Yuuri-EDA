"""Start the local portable server once, then open the mobile editor."""
import ctypes
import datetime
import json
import os
import pathlib
import socket
import subprocess
import sys
import time
import urllib.request
import webbrowser

ROOT = pathlib.Path(__file__).resolve().parent
BASE = ROOT / 'ComfyUI_windows_portable'
RUNTIME = BASE / 'ComfyUI'
PYTHON = BASE / 'python_embeded' / 'python.exe'
URL = 'http://127.0.0.1:8188'
PID_FILE = ROOT / 'logs' / 'server-detached.pid'
MUTEX_NAME = 'Local\\YuuriEDAComfyUIStarter'
START_TIMEOUT = 240
STILL_ACTIVE = 259
OPENER = urllib.request.build_opener(urllib.request.ProxyHandler({}))
KERNEL32 = ctypes.WinDLL('kernel32', use_last_error=True)
KERNEL32.OpenProcess.argtypes = (ctypes.c_ulong, ctypes.c_int, ctypes.c_ulong)
KERNEL32.OpenProcess.restype = ctypes.c_void_p
KERNEL32.GetExitCodeProcess.argtypes = (ctypes.c_void_p, ctypes.POINTER(ctypes.c_ulong))
KERNEL32.GetExitCodeProcess.restype = ctypes.c_int
KERNEL32.CloseHandle.argtypes = (ctypes.c_void_p,)
KERNEL32.CloseHandle.restype = ctypes.c_int
KERNEL32.CreateMutexW.argtypes = (ctypes.c_void_p, ctypes.c_int, ctypes.c_wchar_p)
KERNEL32.CreateMutexW.restype = ctypes.c_void_p
KERNEL32.WaitForSingleObject.argtypes = (ctypes.c_void_p, ctypes.c_ulong)
KERNEL32.WaitForSingleObject.restype = ctypes.c_ulong
KERNEL32.ReleaseMutex.argtypes = (ctypes.c_void_p,)
KERNEL32.ReleaseMutex.restype = ctypes.c_int


def ready():
    try:
        with OPENER.open(URL + '/system_stats', timeout=3) as response:
            stats = json.load(response)
        return 'comfyui_version' in stats.get('system', {})
    except (OSError, ValueError):
        return False


def port_open():
    with socket.socket() as connection:
        connection.settimeout(1.5)
        return connection.connect_ex(('127.0.0.1', 8188)) == 0


def process_alive(pid):
    if not pid or pid <= 0:
        return False
    handle = KERNEL32.OpenProcess(0x1000, False, int(pid))
    if not handle:
        return False
    try:
        code = ctypes.c_ulong()
        return bool(KERNEL32.GetExitCodeProcess(handle, ctypes.byref(code))) and code.value == STILL_ACTIVE
    finally:
        KERNEL32.CloseHandle(handle)


def recorded_pid():
    try:
        return int(PID_FILE.read_text(encoding='utf-8').strip())
    except (OSError, ValueError):
        return None


def starter_lock(wait_seconds=5.0):
    handle = KERNEL32.CreateMutexW(None, False, MUTEX_NAME)
    if not handle:
        return None
    if KERNEL32.WaitForSingleObject(handle, int(wait_seconds * 1000)) not in (0, 0x80):
        KERNEL32.CloseHandle(handle)
        return None
    return handle


def release_lock(handle):
    if handle:
        KERNEL32.ReleaseMutex(handle)
        KERNEL32.CloseHandle(handle)


def wait_ready(timeout, process=None):
    deadline = time.monotonic() + timeout
    while not ready():
        if process is not None and process.poll() is not None:
            raise RuntimeError('ComfyUI stopped during startup. Check the latest logs/server-*.stderr.log.')
        if time.monotonic() >= deadline:
            return False
        time.sleep(2)
    return True


def sync_nodes():
    result = subprocess.run([str(PYTHON), '-s', str(ROOT / 'launcher.py'), '--runtime', str(RUNTIME), '--sync-nodes'],
                            cwd=ROOT, stdin=subprocess.DEVNULL)
    if result.returncode:
        raise RuntimeError('Could not sync Yuuri-EDA nodes. Check that source files and portable Python are available.')


def check_studio():
    # A running pre-upgrade server can serve the new HTML without its new routes.
    for asset, types in (('studio.js', {'application/javascript', 'text/javascript'}),
                         ('studio.css', {'text/css'})):
        try:
            with OPENER.open(URL + '/mobile/' + asset, timeout=5) as response:
                if response.status == 200 and response.headers.get_content_type() in types:
                    continue
        except OSError:
            pass
        raise RuntimeError(f'ComfyUI is running, but /mobile/{asset} is unavailable. '
                           'After an upgrade, stop the old server and run Start-Yuuri-EDA.bat again. '
                           'Otherwise check the server log for node import errors.')


def launch(console=False):
    ROOT.joinpath('logs').mkdir(exist_ok=True)
    stamp = datetime.datetime.now().strftime('%Y%m%d-%H%M%S')
    args = [str(PYTHON), '-s', str(RUNTIME / 'main.py'), '--windows-standalone-build',
            '--listen', '127.0.0.1', '--port', '8188', '--offline', '--fast-disk',
            '--cache-none', '--preview-method', 'none', '--disable-auto-launch']
    if console:
        process = subprocess.Popen(args, cwd=BASE)
    else:
        with (ROOT / f'logs/server-{stamp}.stdout.log').open('ab') as stdout, \
                (ROOT / f'logs/server-{stamp}.stderr.log').open('ab') as stderr:
            process = subprocess.Popen(args, cwd=BASE, stdin=subprocess.DEVNULL,
                                       stdout=stdout, stderr=stderr,
                                       creationflags=subprocess.DETACHED_PROCESS | subprocess.CREATE_NEW_PROCESS_GROUP)
    PID_FILE.write_text(str(process.pid), encoding='ascii')
    print('Starting ComfyUI locally. Please wait...', flush=True)
    return process


def comfyui_pids():
    try:
        import psutil
    except ImportError:
        raise RuntimeError('Cannot verify server ownership without psutil. Stop ComfyUI manually.')
    found = []
    for item in psutil.process_iter(['pid', 'cmdline']):
        try:
            command = item.info.get('cmdline') or []
            if not command or pathlib.Path(command[0]) != PYTHON or '--port' not in command:
                continue
            if command[command.index('--port') + 1] != '8188':
                continue
            if any(pathlib.Path(arg) in (RUNTIME / 'main.py', pathlib.Path('ComfyUI/main.py')) for arg in command):
                found.append(item.info['pid'])
        except (psutil.Error, IndexError):
            continue
    return found


def stop_servers(timeout=20.0):
    pids = comfyui_pids()
    for pid in pids:
        try:
            subprocess.run(['taskkill', '/F', '/T', '/PID', str(pid)], capture_output=True,
                           timeout=15, creationflags=subprocess.CREATE_NO_WINDOW)
        except (OSError, subprocess.SubprocessError):
            pass
    deadline = time.monotonic() + timeout
    while port_open() and time.monotonic() < deadline:
        time.sleep(0.5)
    return pids


def ensure_server(console=False):
    if ready():
        return None
    lock = starter_lock()
    if lock is None:
        if wait_ready(START_TIMEOUT):
            return None
        raise RuntimeError('Another start attempt is running. Wait, then retry.')
    try:
        if ready():
            return None
        pid = recorded_pid()
        if process_alive(pid) and pid in comfyui_pids():
            if wait_ready(START_TIMEOUT):
                return None
            raise RuntimeError('ComfyUI is running but not answering HTTP; use --force-restart.')
        if port_open():
            deadline = time.monotonic() + 30
            while port_open() and time.monotonic() < deadline:
                time.sleep(1)
            if port_open():
                raise RuntimeError('Port 8188 is held by an unresponsive process. No duplicate server was started.')
        process = launch(console)
        if not wait_ready(START_TIMEOUT, process):
            raise RuntimeError('ComfyUI is still starting. Check the latest server log.')
        return process
    finally:
        release_lock(lock)


def restart_server(console=False):
    lock = starter_lock()
    if lock is None:
        raise RuntimeError('Another start attempt is running. Wait, then retry.')
    try:
        stopped = stop_servers()
        if port_open() or comfyui_pids():
            raise RuntimeError('Port 8188 or this server is still active. No duplicate server was started.')
        if stopped:
            print('Stopped ComfyUI process(es): ' + ', '.join(str(pid) for pid in stopped), flush=True)
        process = launch(console)
        if not wait_ready(START_TIMEOUT, process):
            raise RuntimeError('ComfyUI is still starting. Check the latest server log.')
        return process
    finally:
        release_lock(lock)


def main():
    if not PYTHON.is_file() or not (RUNTIME / 'main.py').is_file():
        raise RuntimeError('Portable ComfyUI was not found. Run Setup-Yuuri-EDA.bat first.')
    sync_nodes()
    console = '--console' in sys.argv
    force_restart = '--force-restart' in sys.argv
    process = restart_server(console) if force_restart else ensure_server(console)
    check_studio()
    print('ComfyUI ready: ' + URL, flush=True)
    if not {'--check-only', '--no-browser'}.intersection(sys.argv) and not force_restart:
        for variable in ('ProgramFiles(x86)', 'ProgramFiles'):
            if variable not in os.environ:
                continue
            edge = pathlib.Path(os.environ[variable]) / 'Microsoft/Edge/Application/msedge.exe'
            if not edge.is_file():
                continue
            subprocess.Popen([str(edge), URL + '/mobile'], creationflags=subprocess.CREATE_NO_WINDOW)
            break
        else:
            webbrowser.open(URL + '/mobile')
    if console and process is not None:
        try:
            process.wait()
        except KeyboardInterrupt:
            process.terminate()
            try:
                process.wait(timeout=10)
            except subprocess.TimeoutExpired:
                process.kill()
                process.wait()
        return process.returncode
    return 0


if __name__ == '__main__':
    try:
        sys.exit(main())
    except Exception as error:
        print('ERROR:', error, file=sys.stderr)
        sys.exit(1)
