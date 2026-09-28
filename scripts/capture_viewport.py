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

def capture(url, output_path, width=1440, height=900, scroll_selector=None, scroll_y=None, wait_sec=3.0):
    os.makedirs(USER_DATA_DIR, exist_ok=True)
    os.makedirs(os.path.dirname(os.path.abspath(output_path)), exist_ok=True)
    
    port = 9333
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
    # Wait for Chrome debug port to be ready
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
            except Exception as e:
                time.sleep(0.1)
        raise TimeoutError(f"Command {method} timed out waiting for response")

    try:
        # Enable required domains
        send_cmd("Page.enable")

        # Set viewport
        send_cmd("Emulation.setDeviceMetricsOverride", {
            "width": width,
            "height": height,
            "deviceScaleFactor": 1,
            "mobile": width < 600,
        })

        # Navigate
        send_cmd("Page.navigate", {"url": url})
        time.sleep(wait_sec)

        # Scroll if requested
        if scroll_selector:
            script = f"document.querySelector('{scroll_selector}')?.scrollIntoView({{ block: 'start' }});"
            send_cmd("Runtime.evaluate", {"expression": script})
            time.sleep(0.5)
        elif scroll_y is not None:
            script = f"window.scrollTo(0, {scroll_y});"
            send_cmd("Runtime.evaluate", {"expression": script})
            time.sleep(0.5)

        # Capture screenshot
        result = send_cmd("Page.captureScreenshot", {"format": "png"})
        if not result or "data" not in result:
            raise RuntimeError("Capture screenshot returned empty data")
        img_data = base64.b64decode(result["data"])
        
        with open(output_path, "wb") as f:
            f.write(img_data)
            
        print(f"Successfully captured {output_path} ({width}x{height})")
        ws.close()
    finally:
        proc.terminate()
        proc.wait(timeout=3)

if __name__ == "__main__":
    if len(sys.argv) < 3:
        print("Usage: python capture_viewport.py <url> <out_path> [width] [height] [scroll_selector] [scroll_y]")
        sys.exit(1)
        
    url = sys.argv[1]
    out_path = sys.argv[2]
    width = int(sys.argv[3]) if len(sys.argv) > 3 else 1440
    height = int(sys.argv[4]) if len(sys.argv) > 4 else 900
    selector = sys.argv[5] if len(sys.argv) > 5 and sys.argv[5] != "None" else None
    scroll_y = int(sys.argv[6]) if len(sys.argv) > 6 else None
    
    capture(url, out_path, width, height, selector, scroll_y)
