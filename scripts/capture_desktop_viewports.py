import os
import sys
import time
import json
import base64
import subprocess
import requests
import websocket

if sys.platform == "win32":
    try:
        sys.stdout.reconfigure(encoding='utf-8')
    except Exception:
        pass

CHROME_PATH = r"C:\Program Files\Google\Chrome\Application\chrome.exe"
USER_DATA_DIR = os.path.abspath(r"D:\cdp_profile_temp")
ARTIFACT_DIR = r"C:\Users\TUAN NGOC\.gemini\antigravity-ide\brain\7131eea2-c000-4f84-bffd-8cd11327a3ac"

def capture_target(name, url, w, h):
    port = 9446
    cmd = [
        CHROME_PATH,
        "--headless=new",
        "--disable-gpu",
        f"--remote-debugging-port={port}",
        "--remote-allow-origins=*",
        f"--user-data-dir={USER_DATA_DIR}",
        f"--window-size={w},{h}",
        url
    ]
    proc = subprocess.Popen(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    
    ws_url = None
    for _ in range(25):
        time.sleep(0.3)
        try:
            targets = requests.get(f"http://127.0.0.1:{port}/json", timeout=2).json()
            if targets and "webSocketDebuggerUrl" in targets[0]:
                ws_url = targets[0]["webSocketDebuggerUrl"]
                break
        except Exception:
            pass

    if not ws_url:
        proc.terminate()
        raise RuntimeError("Could not connect to Chrome debugging port")

    ws = websocket.create_connection(ws_url, timeout=30)

    def send_cmd(method, params=None):
        msg_id = int(time.time() * 1000) % 1000000
        payload = {"id": msg_id, "method": method, "params": params or {}}
        ws.send(json.dumps(payload))
        start_t = time.time()
        while time.time() - start_t < 25:
            try:
                resp = json.loads(ws.recv())
                if resp.get("id") == msg_id:
                    if "error" in resp:
                        raise RuntimeError(f"CDP Error: {resp['error']}")
                    return resp.get("result", {})
            except Exception:
                time.sleep(0.05)
        raise TimeoutError(f"Command {method} timed out")

    try:
        send_cmd("Page.enable")
        send_cmd("Runtime.enable")
        time.sleep(2.5)

        eval_script = """
        (() => {
            const h1 = document.querySelector('h1');
            const h2 = document.querySelector('h2');
            const p = document.querySelector('p');
            const btn = document.querySelector('button');
            const docScrollWidth = document.documentElement.scrollWidth;
            const innerWidth = window.innerWidth;
            return {
                h1Font: h1 ? window.getComputedStyle(h1).fontFamily : null,
                h1Text: h1 ? h1.textContent.trim().slice(0, 50) : null,
                h2Font: h2 ? window.getComputedStyle(h2).fontFamily : null,
                pFont: p ? window.getComputedStyle(p).fontFamily : null,
                btnFont: btn ? window.getComputedStyle(btn).fontFamily : null,
                hasOverflow: docScrollWidth > innerWidth + 1,
                docScrollWidth,
                innerWidth
            };
        })()
        """
        res = send_cmd("Runtime.evaluate", {"expression": eval_script, "returnByValue": True})
        val = res.get("result", {}).get("value", {})
        print(f"[{name}] Result: {json.dumps(val, ensure_ascii=False)}")

        shot = send_cmd("Page.captureScreenshot", {"format": "png"})
        if shot and "data" in shot:
            shot_path = os.path.join(ARTIFACT_DIR, f"typo_{name}.png")
            with open(shot_path, "wb") as f:
                f.write(base64.b64decode(shot["data"]))
            print(f"[{name}] Saved screenshot: {shot_path}")
    finally:
        ws.close()
        proc.terminate()

if __name__ == "__main__":
    capture_target("magnific_desktop_1440", "http://localhost:5173/magnific", 1440, 900)
    capture_target("projects_desktop_1440", "http://localhost:5173/app/projects", 1440, 900)
