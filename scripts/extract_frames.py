import cv2
import os

RECUT_VIDEO = r"C:\Users\TUAN NGOC\Videos\Screen Recordings\Screen Recording 2026-09-20 081015.mp4"
MAGNIFIC_VIDEO = r"C:\Users\TUAN NGOC\Videos\Screen Recordings\Screen Recording 2026-09-20 081113.mp4"
ARTIFACT_DIR = r"C:\Users\TUAN NGOC\.gemini\antigravity-ide\brain\7131eea2-c000-4f84-bffd-8cd11327a3ac"

out_mag = os.path.join(ARTIFACT_DIR, "video_analysis", "magnific_frames")
out_rec = os.path.join(ARTIFACT_DIR, "video_analysis", "recut_frames")
os.makedirs(out_mag, exist_ok=True)
os.makedirs(out_rec, exist_ok=True)

def extract_frames(video_path, out_dir, step=5):
    cap = cv2.VideoCapture(video_path)
    idx = 0
    saved = 0
    while True:
        ret, frame = cap.read()
        if not ret:
            break
        if idx % step == 0:
            timestamp = idx / 30.0
            filename = f"frame_{idx:04d}_{timestamp:.2f}s.jpg"
            cv2.imwrite(os.path.join(out_dir, filename), frame)
            saved += 1
        idx += 1
    cap.release()
    print(f"Extracted {saved} frames to {out_dir}")

print("Extracting Magnific frames...")
extract_frames(MAGNIFIC_VIDEO, out_mag, step=5) # 30fps / 5 = 6 fps

print("Extracting ReCut frames...")
extract_frames(RECUT_VIDEO, out_rec, step=5)
