import requests
import websocket
import json
import time
import subprocess
import os
import base64

CHROME_PATH = r"C:\Program Files\Google\Chrome\Application\chrome.exe"
port = 9333
url = "http://localhost:5173/magnific"
out_path = os.path.abspath("reference/screenshots/local/workflow_verified_rendered.png")
os.makedirs(os.path.dirname(out_path), exist_ok=True)

cmd = [
    CHROME_PATH,
    "--headless=new",
    "--disable-gpu",
    "--disable-extensions",
    f"--remote-debugging-port={port}",
    "--remote-allow-origins=*",
    "--window-size=1440,900",
    url,
]
proc = subprocess.Popen(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(3.0)

try:
    targets = requests.get(f"http://127.0.0.1:{port}/json").json()
    print(f"Target URL: {targets[0]['url']}")
    ws = websocket.create_connection(targets[0]["webSocketDebuggerUrl"], timeout=30)

    def send(method, params=None):
        payload = {"id": 1, "method": method, "params": params or {}}
        ws.send(json.dumps(payload))
        while True:
            resp = json.loads(ws.recv())
            if resp.get("id") == 1:
                return resp.get("result", {})

    send("Page.enable")
    time.sleep(2.0)

    # Scroll to #workflow
    send(
        "Runtime.evaluate",
        {
            "expression": "document.querySelector('#workflow')?.scrollIntoView({ block: 'start', behavior: 'instant' });"
        },
    )
    time.sleep(0.8)

    screenshot = send("Page.captureScreenshot", {"format": "png"})
    with open(out_path, "wb") as f:
        f.write(base64.b64decode(screenshot["data"]))
    print(f"Captured {out_path} ({os.path.getsize(out_path)} bytes) successfully!")
    ws.close()
finally:
    proc.terminate()
