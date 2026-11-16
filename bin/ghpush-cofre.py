#!/usr/bin/env python3
"""Push de Cofre a GitHub (rama main) via Git Data API.

Uso: ghpush-cofre.py "<mensaje del commit>"
- Si el repo esta vacio (sin main), crea la rama main con el primer commit.
- Si main ya existe, crea un commit nuevo encima.
No contiene secretos: usa la credencial `custom.github` del entorno.
"""
import sys, json, base64, os
sys.path.insert(0, '/opt/hatch/skills/skill-creator/bin')
from dynamic_credentials import add_surrogate_to_request, read_json_response
import urllib.request, urllib.error

ALLOWED = ["api.github.com"]
OWNER, REPO = "pabloroche", "Cofre"
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SKIP_DIRS = {".git", "node_modules", "dist", "__pycache__", ".idea", ".vscode"}
SKIP_FILES = {".DS_Store", ".env"}

def api(method, path, body=None):
    url = f"https://api.github.com/repos/{OWNER}/{REPO}{path}"
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(url, data=data, method=method,
        headers={"Accept": "application/vnd.github+json",
                 "User-Agent": "muse-cofre-push"})
    add_surrogate_to_request(req, "custom.github", allowed_hosts=ALLOWED)
    try:
        return read_json_response(urllib.request.urlopen(req, timeout=60))
    except urllib.error.HTTPError as e:
        print(f"HTTP {e.code} {method} {path}: {e.read()[:300].decode(errors='replace')}")
        raise

def collect():
    files = []
    for dirpath, dirnames, filenames in os.walk(ROOT):
        dirnames[:] = [d for d in dirnames if d not in SKIP_DIRS]
        for fn in filenames:
            if fn in SKIP_FILES:
                continue
            full = os.path.join(dirpath, fn)
            rel = os.path.relpath(full, ROOT)
            files.append((full, rel))
    return sorted(files)

def main():
    message = sys.argv[1] if len(sys.argv) > 1 else "update"
    files = collect()
    tree_items = []
    for local, rel in files:
        with open(local, "rb") as f:
            content = f.read()
        blob = api("POST", "/git/blobs", {
            "content": base64.b64encode(content).decode(), "encoding": "base64"})
        tree_items.append({"path": rel, "mode": "100644",
                           "type": "blob", "sha": blob["sha"]})
    print(f"subiendo {len(files)} archivos...")
    try:
        ref = api("GET", "/git/ref/heads/main")
        base_sha = ref["object"]["sha"]
        base = api("GET", f"/git/commits/{base_sha}")
        tree = api("POST", "/git/trees", {"base_tree": base["tree"]["sha"], "tree": tree_items})
        commit = api("POST", "/git/commits", {"message": message, "tree": tree["sha"], "parents": [base_sha]})
        api("PATCH", "/git/refs/heads/main", {"sha": commit["sha"]})
        print(f"pushed commit {commit['sha'][:8]} sobre main: {message}")
    except urllib.error.HTTPError as e:
        if e.code == 404:
            tree = api("POST", "/git/trees", {"tree": tree_items})
            commit = api("POST", "/git/commits", {"message": message, "tree": tree["sha"], "parents": []})
            api("POST", "/git/refs", {"ref": "refs/heads/main", "sha": commit["sha"]})
            print(f"primer commit {commit['sha'][:8]} en main (repo vacio): {message}")
        else:
            raise

main()
