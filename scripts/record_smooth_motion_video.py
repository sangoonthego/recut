import asyncio
import base64
import json
import os
import subprocess
import time
import urllib.request
import websockets
import cv2
import numpy as np

CHROME_PATH = r"C:\Program Files\Google\Chrome\Application\chrome.exe"
OUTPUT_DIR = r"d:\saves\PBL\PBL6\recut\video_analysis\recut_motion_frames"
MP4_OUTPUT = r"d:\saves\PBL\PBL6\recut\reference\video\recut-after-motion-pass.mp4"

os.makedirs(OUTPUT_DIR, exist_ok=True)
os.makedirs(os.path.dirname(MP4_OUTPUT), exist_ok=True)

class ChromeTester:
    def __init__(self, ws_url):
        self.ws_url = ws_url
        self.ws = None
        self.req_id = 0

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

    async def evaluate(self, expr):
        res = await self.send("Runtime.evaluate", {"expression": expr, "returnByValue": True})
        return res.get("result", {}).get("value")

    async def capture_frame(self):
        res = await self.send("Page.captureScreenshot", {"format": "jpeg", "quality": 90})
        data = base64.b64decode(res["data"])
        img = cv2.imdecode(np.frombuffer(data, np.uint8), cv2.IMREAD_COLOR)
        return img

async def main():
    print("Launching Chrome...")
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
        print(f"Connected to {ws_url}")

        client = ChromeTester(ws_url)
        await client.connect()

        await client.send("Page.enable")
        await client.send("Runtime.enable")
        await client.send("Emulation.setDeviceMetricsOverride", {
            "width": 1440,
            "height": 900,
            "deviceScaleFactor": 1,
            "mobile": False,
        })

        # Scroll to #one-place section
        await client.evaluate("""
            const sec = document.getElementById('one-place');
            if (sec) {
                sec.scrollIntoView({ behavior: 'instant', block: 'center' });
            }
        """)
        await asyncio.sleep(0.5)

        # Reset to Creative Suite
        await client.evaluate("""
            const btns = Array.from(document.querySelectorAll('#one-place button'));
            const btn = btns.find(b => b.textContent.includes('Creative Suite'));
            if (btn) btn.click();
        """)
        await asyncio.sleep(0.5)

        captured_images = []

        print("Capturing initial settled state (Creative Suite)...")
        for _ in range(8):
            img = await client.capture_frame()
            captured_images.append(img)
            await asyncio.sleep(0.04)

        tabs = ["Desktop", "MCP & API", "Agents", "Plugins", "Stock", "Creative Suite"]

        for label in tabs:
            print(f"Triggering transition to -> {label}...")
            # Click tab
            await client.evaluate(f"""
                const btns = Array.from(document.querySelectorAll('#one-place button'));
                const btn = btns.find(b => b.textContent.includes('{label}'));
                if (btn) btn.click();
            """)

            # Sample densely across the 350ms transition
            # 140ms exit + 180ms enter
            for _ in range(12):
                img = await client.capture_frame()
                captured_images.append(img)
                await asyncio.sleep(0.025)

            # Settle frames (1.0 second)
            for _ in range(10):
                img = await client.capture_frame()
                captured_images.append(img)
                await asyncio.sleep(0.08)

        # Rapid interruption sequence test: Desktop -> MCP -> Agents
        print("Testing rapid interruption sequence...")
        await client.evaluate("""
            const btns = Array.from(document.querySelectorAll('#one-place button'));
            const b1 = btns.find(b => b.textContent.includes('Desktop'));
            if (b1) b1.click();
        """)
        for _ in range(2):
            img = await client.capture_frame()
            captured_images.append(img)

        await client.evaluate("""
            const btns = Array.from(document.querySelectorAll('#one-place button'));
            const b2 = btns.find(b => b.textContent.includes('MCP & API'));
            if (b2) b2.click();
        """)
        for _ in range(2):
            img = await client.capture_frame()
            captured_images.append(img)

        await client.evaluate("""
            const btns = Array.from(document.querySelectorAll('#one-place button'));
            const b3 = btns.find(b => b.textContent.includes('Agents'));
            if (b3) b3.click();
        """)
        for _ in range(14):
            img = await client.capture_frame()
            captured_images.append(img)
            await asyncio.sleep(0.05)

        print(f"Total motion frames captured: {len(captured_images)}")

        # Save sampled frames and write MP4
        fh, fw = captured_images[0].shape[:2]
        fourcc = cv2.VideoWriter_fourcc(*"mp4v")
        out = cv2.VideoWriter(MP4_OUTPUT, fourcc, 20.0, (fw, fh))

        for idx, img in enumerate(captured_images):
            fpath = os.path.join(OUTPUT_DIR, f"frame_{idx:04d}.jpg")
            cv2.imwrite(fpath, img)
            out.write(img)

        out.release()
        print(f"Saved {MP4_OUTPUT}, file size: {os.path.getsize(MP4_OUTPUT)} bytes")

    finally:
        proc.terminate()
        print("Done.")

if __name__ == "__main__":
    asyncio.run(main())
