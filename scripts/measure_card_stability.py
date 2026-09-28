import cv2
import numpy as np

img = cv2.imread(r"C:\Users\TUAN NGOC\.gemini\antigravity-ide\brain\7131eea2-c000-4f84-bffd-8cd11327a3ac\video_analysis\magnific_frames\frame_0000_0.00s.jpg")
h, w, _ = img.shape
print(f"Video frame size: {w}x{h}")

# The card has a dark border / background on a light canvas (#F5F5F3 or similar)
# Let's find the card's bounding box
gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
# Find pixels darker than 60
mask = gray < 60
coords = np.argwhere(mask)
y_min, x_min = coords.min(axis=0)
y_max, x_max = coords.max(axis=0)

card_w = x_max - x_min
card_h = y_max - y_min
card_aspect = card_w / card_h

print(f"Outer Dark Card Bounds in video:")
print(f"  x: [{x_min}, {x_max}] (width: {card_w})")
print(f"  y: [{y_min}, {y_max}] (height: {card_h})")
print(f"  Card width as % of video: {card_w / w * 100:.2f}%")
print(f"  Card Aspect Ratio: {card_aspect:.3f} (approx {card_w}:{card_h})")

# Let's check across other scenes to see if card_h and card_w remain EXACTLY CONSTANT!
scenes = [
    ("Creative", r"C:\Users\TUAN NGOC\.gemini\antigravity-ide\brain\7131eea2-c000-4f84-bffd-8cd11327a3ac\video_analysis\magnific_frames\frame_0000_0.00s.jpg"),
    ("Desktop", r"C:\Users\TUAN NGOC\.gemini\antigravity-ide\brain\7131eea2-c000-4f84-bffd-8cd11327a3ac\video_analysis\magnific_frames\frame_0030_1.00s.jpg"),
    ("MCP", r"C:\Users\TUAN NGOC\.gemini\antigravity-ide\brain\7131eea2-c000-4f84-bffd-8cd11327a3ac\video_analysis\magnific_frames\frame_0090_3.00s.jpg"),
    ("Agents", r"C:\Users\TUAN NGOC\.gemini\antigravity-ide\brain\7131eea2-c000-4f84-bffd-8cd11327a3ac\video_analysis\magnific_frames\frame_0150_5.00s.jpg"),
    ("Plugins", r"C:\Users\TUAN NGOC\.gemini\antigravity-ide\brain\7131eea2-c000-4f84-bffd-8cd11327a3ac\video_analysis\magnific_frames\frame_0180_6.00s.jpg"),
    ("Stock", r"C:\Users\TUAN NGOC\.gemini\antigravity-ide\brain\7131eea2-c000-4f84-bffd-8cd11327a3ac\video_analysis\magnific_frames\frame_0240_8.00s.jpg"),
]

print("\n--- Card Stability Across Scenes ---")
for name, path in scenes:
    im = cv2.imread(path)
    g = cv2.cvtColor(im, cv2.COLOR_BGR2GRAY)
    m = g < 60
    c = np.argwhere(m)
    ymin, xmin = c.min(axis=0)
    ymax, xmax = c.max(axis=0)
    print(f"[{name:8s}] x: {xmin}-{xmax} (w={xmax-xmin}), y: {ymin}-{ymax} (h={ymax-ymin})")
