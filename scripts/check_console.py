import os
import sys
import time
import json
import subprocess
import requests
import websocket

CHROME_PATH = r"C:\Program Files\Google\Chrome\Application\chrome.exe"
USER_DATA_DIR = os.path.abspath(r"D:\cdp_profile_temp")

def check_console():
    port = 9447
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
    errors = []

    def send_cmd(method, params=None):
        msg_id = int(time.time() * 1000) % 1000000
        payload = {"id": msg_id, "method": method, "params": params or {}}
        ws.send(json.dumps(payload))
        start_t = time.time()
        while time.time() - start_t < 25:
            try:
                raw = ws.recv()
                resp = json.loads(raw)
                if resp.get("method") == "Runtime.exceptionThrown":
                    errors.append(resp.get("params", {}))
                elif resp.get("method") == "Log.entryAdded":
                    entry = resp.get("params", {}).get("entry", {})
                    if entry.get("level") == "error":
                        errors.append(entry)
                elif resp.get("id") == msg_id:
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

        for route in ["http://localhost:5173/", "http://localhost:5173/magnific", "http://localhost:5173/app/projects"]:
            send_cmd("Page.navigate", {"url": route})
            time.sleep(2.0)
            
        print(f"Total uncaught errors collected: {len(errors)}")
        for e in errors:
            print(f"Error: {e}")
    finally:
        ws.close()
        proc.terminate()

if __name__ == "__main__":
    check_console()
