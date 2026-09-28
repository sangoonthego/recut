import requests
import websocket
import json
import time
import subprocess
import os
import base64

CHROME_PATH = r"C:\Program Files\Google\Chrome\Application\chrome.exe"
USER_DATA_DIR = os.path.abspath(r"D:\saves\PBL\PBL6\recut\.cdp_profile")
port = 9222

cmd = [
    CHROME_PATH,
    "--headless=new",
    "--disable-gpu",
    f"--remote-debugging-port={port}",
    "--remote-allow-origins=*",
    f"--user-data-dir={USER_DATA_DIR}",
    "--window-size=1440,900",
    "about:blank",
]
proc = subprocess.Popen(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1.0)

try:
    targets = requests.get(f"http://127.0.0.1:{port}/json").json()
    ws = websocket.create_connection(targets[0]["webSocketDebuggerUrl"], timeout=30)

    def send(method, params=None):
        payload = {"id": 1, "method": method, "params": params or {}}
        ws.send(json.dumps(payload))
        while True:
            resp = json.loads(ws.recv())
            if resp.get("id") == 1:
                return resp.get("result", {})

    send("Page.enable")
    send("Runtime.enable")
    
    # Track console messages
    errors = []
    
    send("Page.navigate", {"url": "http://localhost:5173/magnific"})
    
    start_t = time.time()
    while time.time() - start_t < 3.0:
        try:
            msg = json.loads(ws.recv())
            if msg.get("method") == "Runtime.exceptionThrown":
                errors.append(msg.get("params", {}))
            elif msg.get("method") == "Runtime.consoleAPICalled":
                if msg.get("params", {}).get("type") == "error":
                    errors.append(msg.get("params", {}))
        except Exception:
            pass
            
    print("Browser Errors:", json.dumps(errors, indent=2))

    # Check page state
    eval_res = send(
        "Runtime.evaluate",
        {
            "expression": """
        (() => {
            const ids = Array.from(document.querySelectorAll('[id]')).map(el => el.id);
            const workflow = document.querySelector('#workflow');
            let wfInfo = null;
            if (workflow) {
                const r = workflow.getBoundingClientRect();
                window.scrollTo(0, window.scrollY + r.top);
                wfInfo = { top: r.top, scrollY: window.scrollY, width: r.width, height: r.height };
            }
            return {
                url: window.location.href,
                title: document.title,
                allIds: ids,
                workflow: wfInfo
            };
        })()
        """,
            "returnByValue": True,
        },
    )
    print("Page evaluation:", json.dumps(eval_res.get("result", {}).get("value", {}), indent=2))

    time.sleep(0.8)
    res = send("Page.captureScreenshot", {"format": "png"})
    with open("reference/screenshots/local/workflow_inspect.png", "wb") as f:
        f.write(base64.b64decode(res["data"]))
    print("Captured reference/screenshots/local/workflow_inspect.png")
    ws.close()
finally:
    proc.terminate()
