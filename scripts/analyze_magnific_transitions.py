import cv2
import numpy as np
import os

MAGNIFIC_VIDEO = r"C:\Users\TUAN NGOC\.gemini\antigravity-ide\brain\7131eea2-c000-4f84-bffd-8cd11327a3ac\video_analysis\magnific_frames"

# Let's inspect frames around each transition:
# Transition 1: Creative Suite -> Desktop (around 0.5s - 1.0s, frames 15 - 35)
# Transition 2: Desktop -> MCP & API (around 2.0s - 3.0s, frames 60 - 90)
# Transition 3: MCP & API -> Agents (around 4.0s - 5.0s, frames 120 - 150)
# Transition 4: Agents -> Plugins (around 5.5s - 6.5s, frames 165 - 195)
# Transition 5: Plugins -> Stock (around 6.8s - 7.8s, frames 200 - 235)
# Transition 6: Stock -> Creative Suite (around 8.5s - 9.5s, frames 255 - 285)

cap = cv2.VideoCapture(r"C:\Users\TUAN NGOC\Videos\Screen Recordings\Screen Recording 2026-09-20 081113.mp4")

transitions = [
    ("T1_Creative_to_Desktop", 10, 35),
    ("T2_Desktop_to_MCP", 60, 90),
    ("T3_MCP_to_Agents", 120, 150),
    ("T4_Agents_to_Plugins", 165, 195),
    ("T5_Plugins_to_Stock", 200, 235),
    ("T6_Stock_to_Creative", 255, 285),
]

out_dir = r"C:\Users\TUAN NGOC\.gemini\antigravity-ide\brain\7131eea2-c000-4f84-bffd-8cd11327a3ac\video_analysis\transitions"
os.makedirs(out_dir, exist_ok=True)

for name, start_f, end_f in transitions:
    t_dir = os.path.join(out_dir, name)
    os.makedirs(t_dir, exist_ok=True)
    for f_idx in range(start_f, end_f + 1, 2): # every 2 frames = 66ms
        cap.set(cv2.CAP_PROP_POS_FRAMES, f_idx)
        ret, frame = cap.read()
        if ret:
            sec = f_idx / 30.0
            cv2.imwrite(os.path.join(t_dir, f"frame_{f_idx:04d}_{sec:.3f}s.jpg"), frame)

cap.release()
print("Extracted detailed transition frames!")
