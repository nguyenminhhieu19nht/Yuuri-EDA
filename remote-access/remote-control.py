"""Enable/disable only the ComfyUI proxy configured by this project."""
import json
import pathlib
import subprocess
import sys
import urllib.request

CLI = r'C:\Program Files\Tailscale\tailscale.exe'
ROOT = pathlib.Path(__file__).resolve().parents[1]
TARGET = 'http://127.0.0.1:8188'

def run(*args):
    return subprocess.check_output([CLI, *args], text=True)

def main():
    action = sys.argv[1] if len(sys.argv) > 1 else 'status'
    if action not in ('on', 'off', 'status'):
        raise RuntimeError('Use on, off or status')
    if action == 'status':
        print(run('status'))
        print(run('serve', 'status'))
        return
    config = json.loads(run('serve', 'status', '--json'))
    for host, web in config.get('Web', {}).items():
        if host.endswith(':443'):
            handlers = web.get('Handlers', {})
            if handlers != {'/': {'Proxy': TARGET}}:
                raise RuntimeError('Another HTTPS service uses port 443. No changes made.')
    if action == 'off':
        if not any(host.endswith(':443') for host in config.get('Web', {})):
            print('ComfyUI HTTPS proxy is already off.')
            return
        print(run('serve', '--https=443', 'off'))
        print('Remote ComfyUI disabled. Local ComfyUI remains available.')
        return
    state = json.loads(run('status', '--json'))
    if any(config.get('AllowFunnel', {}).values()):
        raise RuntimeError('Funnel is enabled. Review your Tailscale settings before sharing.')
    if state.get('BackendState') != 'Running':
        raise RuntimeError('Sign in and connect Tailscale first.')
    owner = (state.get('Self') or {}).get('UserID')
    for peer in (state.get('Peer') or {}).values():
        if peer.get('UserID') != owner:
            raise RuntimeError('Tailnet has devices belonging to another account. Review access rules before sharing.')
    subprocess.run([sys.executable, str(ROOT / 'open-comfyui.py'), '--check-only'], check=True)
    with urllib.request.urlopen(TARGET + '/mobile/config', timeout=12) as response:
        if not json.load(response).get('auth', {}).get('enabled'):
            raise RuntimeError('Enable a token or password in Yuuri-EDA Settings > Data > Security first.')
    print(run('serve', '--bg', '--https=443', TARGET))
    verified = json.loads(run('serve', 'status', '--json'))
    if any(verified.get('AllowFunnel', {}).values()):
        raise RuntimeError('Unexpected Funnel configuration. Review it before using this link.')
    print(run('serve', 'status'))
    host = state['Self']['DNSName'].rstrip('.')
    print(f'Open on your phone: https://{host}/mobile')

if __name__ == '__main__':
    try:
        main()
    except Exception as error:
        print('ERROR:', error, file=sys.stderr)
        sys.exit(1)
