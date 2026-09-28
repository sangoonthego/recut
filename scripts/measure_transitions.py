import cv2
import numpy as np
import glob
import os

t1_dir = r"C:\Users\TUAN NGOC\.gemini\antigravity-ide\brain\7131eea2-c000-4f84-bffd-8cd11327a3ac\video_analysis\transitions\T1_Creative_to_Desktop"
files = sorted(glob.glob(os.path.join(t1_dir, "*.jpg")))

print("=== T1: Creative Suite -> Desktop ===")
for f in files:
    img = cv2.imread(f)
    # Dimensions: 1874 x 1064
    # Let's check the tab bar region (y: ~180 to 240, x: ~500 to 1400)
    # And showcase card region (y: ~250 to 900, x: ~300 to 1600)
    # Let's measure average brightness of center of showcase card (x: 800-1200, y: 350-650)
    center_roi = img[350:650, 800:1200]
    mean_val = np.mean(center_roi)
    print(f"{os.path.basename(f)}: Mean brightness={mean_val:.1f}")

t5_dir = r"C:\Users\TUAN NGOC\.gemini\antigravity-ide\brain\7131eea2-c000-4f84-bffd-8cd11327a3ac\video_analysis\transitions\T5_Plugins_to_Stock"
files5 = sorted(glob.glob(os.path.join(t5_dir, "*.jpg")))
print("\n=== T5: Plugins -> Stock ===")
for f in files5:
    img = cv2.imread(f)
    center_roi = img[350:650, 800:1200]
    mean_val = np.mean(center_roi)
    print(f"{os.path.basename(f)}: Mean brightness={mean_val:.1f}")
