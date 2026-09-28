import cv2
import numpy as np
import glob
import os

transitions = [
    ("T1_Creative_to_Desktop", r"C:\Users\TUAN NGOC\.gemini\antigravity-ide\brain\7131eea2-c000-4f84-bffd-8cd11327a3ac\video_analysis\transitions\T1_Creative_to_Desktop"),
    ("T2_Desktop_to_MCP", r"C:\Users\TUAN NGOC\.gemini\antigravity-ide\brain\7131eea2-c000-4f84-bffd-8cd11327a3ac\video_analysis\transitions\T2_Desktop_to_MCP"),
    ("T3_MCP_to_Agents", r"C:\Users\TUAN NGOC\.gemini\antigravity-ide\brain\7131eea2-c000-4f84-bffd-8cd11327a3ac\video_analysis\transitions\T3_MCP_to_Agents"),
    ("T4_Agents_to_Plugins", r"C:\Users\TUAN NGOC\.gemini\antigravity-ide\brain\7131eea2-c000-4f84-bffd-8cd11327a3ac\video_analysis\transitions\T4_Agents_to_Plugins"),
    ("T5_Plugins_to_Stock", r"C:\Users\TUAN NGOC\.gemini\antigravity-ide\brain\7131eea2-c000-4f84-bffd-8cd11327a3ac\video_analysis\transitions\T5_Plugins_to_Stock"),
    ("T6_Stock_to_Creative", r"C:\Users\TUAN NGOC\.gemini\antigravity-ide\brain\7131eea2-c000-4f84-bffd-8cd11327a3ac\video_analysis\transitions\T6_Stock_to_Creative"),
]

for name, folder in transitions:
    files = sorted(glob.glob(os.path.join(folder, "*.jpg")))
    print(f"\n=== {name} ===")
    prev_content = None
    for f in files:
        img = cv2.imread(f)
        # Card inner content ROI: x in [350, 1500], y in [300, 850]
        content_roi = img[300:850, 350:1500]
        tab_roi = img[180:240, 500:1350]
        
        # Mean intensity of content
        mean_content = np.mean(content_roi)
        
        # Diff with previous
        if prev_content is not None:
            diff = np.mean(np.abs(content_roi.astype(float) - prev_content.astype(float)))
        else:
            diff = 0.0
        prev_content = content_roi.copy()
        
        print(f"  {os.path.basename(f)}: Mean={mean_content:5.1f} | Diff={diff:5.1f}")
