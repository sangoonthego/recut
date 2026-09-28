import cv2
import os
import sys

RECUT_VIDEO = r"C:\Users\TUAN NGOC\Videos\Screen Recordings\Screen Recording 2026-09-20 081015.mp4"
MAGNIFIC_VIDEO = r"C:\Users\TUAN NGOC\Videos\Screen Recordings\Screen Recording 2026-09-20 081113.mp4"
ARTIFACT_DIR = r"C:\Users\TUAN NGOC\.gemini\antigravity-ide\brain\7131eea2-c000-4f84-bffd-8cd11327a3ac"

os.makedirs(os.path.join(ARTIFACT_DIR, "video_analysis"), exist_ok=True)

def inspect_video(path, label):
    cap = cv2.VideoCapture(path)
    if not cap.isOpened():
        print(f"Failed to open {path}")
        return
    fps = cap.get(cv2.CAP_PROP_FPS)
    count = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
    w = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
    h = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
    duration = count / fps if fps > 0 else 0
    print(f"=== {label} ===")
    print(f"Path: {path}")
    print(f"Resolution: {w}x{h}")
    print(f"FPS: {fps:.2f}")
    print(f"Total Frames: {count}")
    print(f"Duration: {duration:.2f}s")
    cap.release()

inspect_video(RECUT_VIDEO, "CURRENT RECUT VIDEO")
inspect_video(MAGNIFIC_VIDEO, "TARGET MAGNIFIC REFERENCE VIDEO")
