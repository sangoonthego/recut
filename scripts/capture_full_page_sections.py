import sys
import os
import time
import json
import base64
import subprocess
import requests
import websocket

CHROME_PATH = r"C:\Program Files\Google\Chrome\Application\chrome.exe"
USER_DATA_DIR = os.path.abspath(r"D:\cdp_profile_temp")

SECTIONS = [
    {"name": "01_hero", "selector": "#top", "scroll_y": 0},
    {"name": "03_one_place", "selector": "#one-place-header", "scroll_y": None},
    {"name": "04_pro_production", "selector": "#pro-production", "scroll_y": None},
    {"name": "05_desktop", "selector": "#desktop-app", "scroll_y": None},
    {"name": "06_mcp_api", "selector": "#mcp-api", "scroll_y": None},
    {"name": "07_agents", "selector": "#agents", "scroll_y": None},
    {"name": "08_plugins", "selector": "#plugins", "scroll_y": None},
    {"name": "09_stock", "selector": "#stock", "scroll_y": None},
    {"name": "10_models", "selector": "#models", "scroll_y": None},
    {"name": "11_workflow", "selector": "#workflow", "scroll_y": None},
    {"name": "12_tool_selector", "selector": "#tool-selector", "scroll_y": None},
    {"name": "13_use_cases", "selector": "#use-cases", "scroll_y": None},
    {"name": "14_originals", "selector": "#gallery", "scroll_y": None},
    {"name": "15_enterprise", "selector": "#enterprise", "scroll_y": None},
    {"name": "16_pricing", "selector": "#pricing", "scroll_y": None},
    {"name": "17_footer", "selector": "footer", "scroll_y": None},
]

def run_suite(viewport_name, width, height, url="http://localhost:5173/magnific"):
    os.makedirs(USER_DATA_DIR, exist_ok=True)
    out_dir = os.path.abspath(f"reference/screenshots/local/{viewport_name}")
    os.makedirs(out_dir, exist_ok=True)
    
    port = 9222
    cmd = [
        CHROME_PATH,
        "--headless=new",
        "--disable-gpu",
        f"--remote-debugging-port={port}",
        "--remote-allow-origins=*",
        f"--user-data-dir={USER_DATA_DIR}",
        f"--window-size={width},{height}",
        "about:blank"
    ]
    proc = subprocess.Popen(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    
    ws_url = None
    for _ in range(20):
        time.sleep(0.5)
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
        send_cmd("Emulation.setDeviceMetricsOverride", {
            "width": width,
            "height": height,
            "deviceScaleFactor": 1,
            "mobile": width < 600,
        })
        send_cmd("Page.navigate", {"url": url})
        time.sleep(2.0)
        
        # Check horizontal overflow
        overflow_eval = send_cmd("Runtime.evaluate", {
            "expression": "JSON.stringify({ scrollWidth: document.documentElement.scrollWidth, clientWidth: document.documentElement.clientWidth, innerWidth: window.innerWidth })"
        })
        overflow_data = json.loads(overflow_eval.get("result", {}).get("value", "{}"))
        print(f"[{viewport_name} {width}x{height}] Dimensions: {overflow_data}")
        has_overflow = overflow_data.get("scrollWidth", 0) > overflow_data.get("clientWidth", 0)
        print(f"[{viewport_name}] Document Horizontal Overflow: {'FAIL' if has_overflow else 'PASS'}")

        # Check console errors
        # Now capture each section
        for sec in SECTIONS:
            sec_name = sec["name"]
            selector = sec["selector"]
            out_file = os.path.join(out_dir, f"{sec_name}.png")
            
            if sec.get("scroll_y") is not None:
                send_cmd("Runtime.evaluate", {"expression": f"window.scrollTo(0, {sec['scroll_y']});"})
            else:
                send_cmd("Runtime.evaluate", {
                    "expression": f"document.querySelector('{selector}')?.scrollIntoView({{ block: 'start', behavior: 'instant' }});"
                })
            time.sleep(0.4)
            
            res = send_cmd("Page.captureScreenshot", {"format": "png"})
            if res and "data" in res:
                img_data = base64.b64decode(res["data"])
                with open(out_file, "wb") as f:
                    f.write(img_data)
                print(f"Captured {viewport_name} -> {sec_name}.png")
            else:
                print(f"Failed to capture {sec_name}")

        ws.close()
    finally:
        proc.terminate()
        proc.wait(timeout=3)

if __name__ == "__main__":
    print("Running Desktop Suite (1440x900)...")
    run_suite("desktop_1440x900", 1440, 900)
    print("Running Mobile Suite (390x844)...")
    run_suite("mobile_390x844", 390, 844)
    print("ALL SUITES COMPLETED.")
