import asyncio
import base64
import json
import os
import subprocess
import time
import urllib.request
import websockets
import cv2

CHROME_PATH = r"C:\Program Files\Google\Chrome\Application\chrome.exe"
OUTPUT_DIR = r"d:\saves\PBL\PBL6\recut\video_analysis\recut_after_frames"
VIDEO_DIR = r"d:\saves\PBL\PBL6\recut\reference\video"
STATIC_DIR = r"d:\saves\PBL\PBL6\recut\video_analysis\static_snapshots"

os.makedirs(OUTPUT_DIR, exist_ok=True)
os.makedirs(VIDEO_DIR, exist_ok=True)
os.makedirs(STATIC_DIR, exist_ok=True)

class CDPClient:
    def __init__(self, ws_url):
        self.ws_url = ws_url
        self.ws = None
        self.req_id = 0
        self.frames = []
        self.is_recording = False

    async def connect(self):
        self.ws = await websockets.connect(self.ws_url, max_size=50*1024*1024)

    async def send(self, method, params=None):
        self.req_id += 1
        msg = {"id": self.req_id, "method": method}
        if params:
            msg["params"] = params
        await self.ws.send(json.dumps(msg))
        while True:
            resp = json.loads(await self.ws.recv())
            if resp.get("id") == self.req_id:
                return resp.get("result", {})
            elif resp.get("method") == "Page.screencastFrame" and self.is_recording:
                session_id = resp["params"]["sessionId"]
                data = resp["params"]["data"]
                ts = resp["params"]["metadata"]["timestamp"]
                self.frames.append((ts, base64.b64decode(data)))
                # Acknowledge screencast frame
                ack = {"id": 999999, "method": "Page.screencastFrameAck", "params": {"sessionId": session_id}}
                await self.ws.send(json.dumps(ack))

    async def listen_loop(self):
        while self.is_recording:
            try:
                raw = await asyncio.wait_for(self.ws.recv(), timeout=0.1)
                resp = json.loads(raw)
                if resp.get("method") == "Page.screencastFrame":
                    session_id = resp["params"]["sessionId"]
                    data = resp["params"]["data"]
                    ts = resp["params"]["metadata"]["timestamp"]
                    self.frames.append((ts, base64.b64decode(data)))
                    ack = {"id": 999999, "method": "Page.screencastFrameAck", "params": {"sessionId": session_id}}
                    await self.ws.send(json.dumps(ack))
            except asyncio.TimeoutError:
                pass
            except Exception:
                break

    async def evaluate(self, expr):
        res = await self.send("Runtime.evaluate", {"expression": expr, "returnByValue": True})
        return res.get("result", {}).get("value")

    async def click_selector(self, selector):
        js = f"""
        (() => {{
            const el = document.querySelector("{selector}");
            if (el) {{
                el.scrollIntoView({{ behavior: 'instant', block: 'center' }});
                el.click();
                return true;
            }}
            return false;
        }})()
        """
        return await self.evaluate(js)

    async def capture_screenshot(self, filename):
        res = await self.send("Page.captureScreenshot", {"format": "png", "quality": 100})
        data = base64.b64decode(res["data"])
        with open(filename, "wb") as f:
            f.write(data)
        print(f"Captured static snapshot: {filename}")

async def run():
    print("Launching headless Chrome on port 9222...")
    proc = subprocess.Popen([
        CHROME_PATH,
        "--headless=new",
        "--remote-debugging-port=9222",
        "--window-size=1440,900",
        "--disable-gpu",
        "--no-sandbox",
        "http://localhost:5173/magnific"
    ])
    time.sleep(2)

    try:
        req = urllib.request.Request("http://127.0.0.1:9222/json")
        with urllib.request.urlopen(req) as response:
            targets = json.loads(response.read().decode("utf-8"))

        target = next((t for t in targets if "magnific" in t.get("url", "")), targets[0])
        ws_url = target["webSocketDebuggerUrl"]
        print(f"Connecting to CDP WebSocket: {ws_url}")

        client = CDPClient(ws_url)
        await client.connect()

        # Enable Page & Runtime
        await client.send("Page.enable")
        await client.send("Runtime.enable")
        await client.send("Emulation.setDeviceMetricsOverride", {
            "width": 1440,
            "height": 900,
            "deviceScaleFactor": 1,
            "mobile": False,
        })

        # Wait for page readiness
        await asyncio.sleep(1.0)

        # Scroll to #one-place
        await client.evaluate("""
            const sec = document.getElementById('one-place');
            if (sec) {
                sec.scrollIntoView({ behavior: 'instant', block: 'center' });
            }
        """)
        await asyncio.sleep(0.5)

        # -------------------------------------------------------------
        # 1. Static snapshots of all 6 settled tabs at 1440x900
        # -------------------------------------------------------------
        tabs = [
            ("creative-suite", "button:has-text('Creative Suite')", "Creative Suite"),
            ("desktop", "button:has-text('Desktop')", "Desktop"),
            ("mcp-api", "button:has-text('MCP & API')", "MCP & API"),
            ("agents", "button:has-text('Agents')", "Agents"),
            ("plugins", "button:has-text('Plugins')", "Plugins"),
            ("stock", "button:has-text('Stock')", "Stock"),
        ]

        print("Capturing 1440x900 settled snapshots for each tab...")
        for tab_id, _, label in tabs:
            # Click by finding button whose text contains label
            js_click = f"""
            (() => {{
                const btns = Array.from(document.querySelectorAll('#one-place button'));
                const btn = btns.find(b => b.textContent.includes('{label}'));
                if (btn) {{ btn.click(); return true; }}
                return false;
            }})()
            """
            await client.evaluate(js_click)
            await asyncio.sleep(0.5)
            await client.capture_screenshot(os.path.join(STATIC_DIR, f"1440x900_{tab_id}.png"))

        # Tablet (768x1024)
        print("Capturing tablet 768x1024 snapshot...")
        await client.send("Emulation.setDeviceMetricsOverride", {
            "width": 768,
            "height": 1024,
            "deviceScaleFactor": 1,
            "mobile": False,
        })
        await client.evaluate("document.getElementById('one-place').scrollIntoView({ behavior: 'instant', block: 'center' });")
        await asyncio.sleep(0.5)
        await client.capture_screenshot(os.path.join(STATIC_DIR, "768x1024_creative_suite.png"))

        # Mobile (390x844)
        print("Capturing mobile 390x844 snapshot...")
        await client.send("Emulation.setDeviceMetricsOverride", {
            "width": 390,
            "height": 844,
            "deviceScaleFactor": 2,
            "mobile": True,
        })
        await client.evaluate("document.getElementById('one-place').scrollIntoView({ behavior: 'instant', block: 'center' });")
        await asyncio.sleep(0.5)
        await client.capture_screenshot(os.path.join(STATIC_DIR, "390x844_creative_suite.png"))

        # -------------------------------------------------------------
        # 2. Motion Recording of complete 10s Tab Switching Sequence
        # -------------------------------------------------------------
        print("Resetting to 1440x900 for high-fidelity motion recording...")
        await client.send("Emulation.setDeviceMetricsOverride", {
            "width": 1440,
            "height": 900,
            "deviceScaleFactor": 1,
            "mobile": False,
        })
        await client.evaluate("document.getElementById('one-place').scrollIntoView({ behavior: 'instant', block: 'center' });")
        await asyncio.sleep(0.5)

        # Reset to Creative Suite
        await client.evaluate("""
            const btns = Array.from(document.querySelectorAll('#one-place button'));
            const btn = btns.find(b => b.textContent.includes('Creative Suite'));
            if (btn) btn.click();
        """)
        await asyncio.sleep(0.6)

        print("Starting screencast recording...")
        client.is_recording = True
        listen_task = asyncio.create_task(client.listen_loop())
        await client.send("Page.startScreencast", {
            "format": "jpeg",
            "quality": 95,
            "maxWidth": 1440,
            "maxHeight": 900,
            "everyNthFrame": 1
        })

        # Sequence matching Magnific reference video:
        # Creative Suite (wait 1.2s) -> Desktop (wait 1.5s) -> MCP & API (wait 1.5s) -> Agents (wait 1.5s) -> Plugins (wait 1.5s) -> Stock (wait 1.5s) -> Creative Suite (wait 1.5s)
        tab_sequence = ["Desktop", "MCP & API", "Agents", "Plugins", "Stock", "Creative Suite"]
        
        await asyncio.sleep(1.2)
        for label in tab_sequence:
            print(f"Motion action: Click {label}")
            await client.evaluate(f"""
                const btns = Array.from(document.querySelectorAll('#one-place button'));
                const btn = btns.find(b => b.textContent.includes('{label}'));
                if (btn) btn.click();
            """)
            await asyncio.sleep(1.4)

        # Rapid interruption sequence
        print("Motion action: Rapid retargeting test (Desktop -> MCP & API -> Agents)...")
        await client.evaluate("""
            const btns = Array.from(document.querySelectorAll('#one-place button'));
            const b1 = btns.find(b => b.textContent.includes('Desktop'));
            if (b1) b1.click();
        """)
        await asyncio.sleep(0.06)
        await client.evaluate("""
            const btns = Array.from(document.querySelectorAll('#one-place button'));
            const b2 = btns.find(b => b.textContent.includes('MCP & API'));
            if (b2) b2.click();
        """)
        await asyncio.sleep(0.06)
        await client.evaluate("""
            const btns = Array.from(document.querySelectorAll('#one-place button'));
            const b3 = btns.find(b => b.textContent.includes('Agents'));
            if (b3) b3.click();
        """)
        await asyncio.sleep(1.5)

        # Stop screencast
        client.is_recording = False
        await client.send("Page.stopScreencast")
        listen_task.cancel()

        print(f"Captured {len(client.frames)} motion frames during interaction!")

        # Save frames and compile MP4
        mp4_path = os.path.join(VIDEO_DIR, "recut-after-motion-pass.mp4")
        if client.frames:
            print("Writing frames to disk and encoding MP4...")
            # Determine dimensions from first frame
            first_frame = cv2.imdecode(np.frombuffer(client.frames[0][1], np.uint8), cv2.IMREAD_COLOR)
            fh, fw = first_frame.shape[:2]
            fourcc = cv2.VideoWriter_fourcc(*"mp4v")
            # Target 30fps
            out_writer = cv2.VideoWriter(mp4_path, fourcc, 30.0, (fw, fh))

            for idx, (ts, frame_bytes) in enumerate(client.frames):
                frame_path = os.path.join(OUTPUT_DIR, f"frame_{idx:04d}.jpg")
                with open(frame_path, "wb") as f:
                    f.write(frame_bytes)
                img = cv2.imdecode(np.frombuffer(frame_bytes, np.uint8), cv2.IMREAD_COLOR)
                if img is not None:
                    out_writer.write(img)

            out_writer.release()
            print(f"Successfully compiled {mp4_path}! File size: {os.path.getsize(mp4_path)} bytes")

    finally:
        proc.terminate()
        print("Chrome closed.")

if __name__ == "__main__":
    import numpy as np
    asyncio.run(run())
