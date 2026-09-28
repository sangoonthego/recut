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

os.makedirs(USER_DATA_DIR, exist_ok=True)
os.makedirs(ARTIFACT_DIR, exist_ok=True)

def run_tests():
    port = 9445
    cmd = [
        CHROME_PATH,
        "--headless=new",
        "--disable-gpu",
        f"--remote-debugging-port={port}",
        "--remote-allow-origins=*",
        f"--user-data-dir={USER_DATA_DIR}",
        "--window-size=1440,900",
        "about:blank"
    ]
    proc = subprocess.Popen(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    
    ws_url = None
    for _ in range(25):
        time.sleep(0.4)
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
        send_cmd("Log.enable")

        test_cases = [
            ("home_1440", "http://localhost:5173/", 1440, 900),
            ("home_768", "http://localhost:5173/", 768, 1024),
            ("home_390", "http://localhost:5173/", 390, 844),
            ("magnific_1440", "http://localhost:5173/magnific", 1440, 900),
            ("magnific_768", "http://localhost:5173/magnific", 768, 1024),
            ("magnific_390", "http://localhost:5173/magnific", 390, 844),
            ("projects_1440", "http://localhost:5173/app/projects", 1440, 900),
        ]

        results = []

        for name, url, w, h in test_cases:
            print(f"\n--- Testing {name} ({url} at {w}x{h}) ---")
            send_cmd("Emulation.setDeviceMetricsOverride", {
                "width": w,
                "height": h,
                "deviceScaleFactor": 1,
                "mobile": w < 600,
            })
            send_cmd("Page.navigate", {"url": url})
            
            # Poll until page elements are ready
            for _ in range(30):
                time.sleep(0.2)
                check = send_cmd("Runtime.evaluate", {
                    "expression": "Boolean(document.querySelector('h1, h2, [data-ready], #root > *'))",
                    "returnByValue": True
                })
                if check.get("result", {}).get("value") is True:
                    break
            time.sleep(0.5)

            eval_script = """
            (() => {
                const getFont = (selector) => {
                    const el = document.querySelector(selector);
                    if (!el) return null;
                    const style = window.getComputedStyle(el);
                    return {
                        selector,
                        tagName: el.tagName,
                        fontFamily: style.fontFamily,
                        fontSize: style.fontSize,
                        fontWeight: style.fontWeight,
                        lineHeight: style.lineHeight,
                        text: (el.textContent || '').trim().slice(0, 40)
                    };
                };

                const h1 = getFont('h1');
                const h2 = getFont('h2');
                const h3 = getFont('h3');
                const p = getFont('p');
                const btn = getFont('button');
                const input = getFont('input');
                const nav = getFont('nav a, nav button');

                const bodyScrollWidth = document.body.scrollWidth;
                const docScrollWidth = document.documentElement.scrollWidth;
                const innerWidth = window.innerWidth;
                const hasOverflow = (docScrollWidth > innerWidth + 1) || (bodyScrollWidth > innerWidth + 1);

                return {
                    h1,
                    h2,
                    h3,
                    p,
                    btn,
                    input,
                    nav,
                    overflow: {
                        hasOverflow,
                        docScrollWidth,
                        bodyScrollWidth,
                        innerWidth
                    }
                };
            })()
            """
            eval_res = send_cmd("Runtime.evaluate", {
                "expression": eval_script,
                "returnByValue": True
            })

            data = eval_res.get("result", {}).get("value", {})
            results.append({
                "test": name,
                "url": url,
                "viewport": f"{w}x{h}",
                "data": data
            })

            # Capture screenshot
            shot = send_cmd("Page.captureScreenshot", {"format": "png"})
            if shot and "data" in shot:
                shot_path = os.path.join(ARTIFACT_DIR, f"typo_{name}.png")
                with open(shot_path, "wb") as f:
                    f.write(base64.b64decode(shot["data"]))
                print(f"Captured: {shot_path}")

        print("\n=== SUMMARY OF ALL TESTS ===")
        for r in results:
            ov = r['data'].get('overflow', {})
            print(f"[{r['test']}] {r['viewport']} - Overflow: {ov.get('hasOverflow')} (doc: {ov.get('docScrollWidth')}, inner: {ov.get('innerWidth')})")
            if r['data'].get('h1'):
                print(f"   h1: {r['data']['h1']['fontFamily']}")
            if r['data'].get('h2'):
                print(f"   h2: {r['data']['h2']['fontFamily']}")
            if r['data'].get('p'):
                print(f"   p : {r['data']['p']['fontFamily']}")
            if r['data'].get('btn'):
                print(f"   btn: {r['data']['btn']['fontFamily']}")

    finally:
        ws.close()
        proc.terminate()

if __name__ == "__main__":
    run_tests()
