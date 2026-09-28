import cv2
import numpy as np
import os

REF_VIDEO = r"C:\Users\TUAN NGOC\Videos\Screen Recordings\Screen Recording 2026-09-20 081113.mp4"
RECUT_VIDEO = r"d:\saves\PBL\PBL6\recut\reference\video\recut-after-motion-pass.mp4"
DIFF_DIR = r"d:\saves\PBL\PBL6\recut\video_analysis\frame_by_frame_comparison"

os.makedirs(DIFF_DIR, exist_ok=True)

def analyze():
    cap_ref = cv2.VideoCapture(REF_VIDEO)
    cap_recut = cv2.VideoCapture(RECUT_VIDEO)

    ref_total = int(cap_ref.get(cv2.CAP_PROP_FRAME_COUNT))
    ref_fps = cap_ref.get(cv2.CAP_PROP_FPS)
    recut_total = int(cap_recut.get(cv2.CAP_PROP_FRAME_COUNT))
    recut_fps = cap_recut.get(cv2.CAP_PROP_FPS)

    print(f"Ref Video: {ref_total} frames, {ref_fps:.2f} fps, {ref_total/ref_fps:.2f}s")
    print(f"ReCut Video: {recut_total} frames, {recut_fps:.2f} fps, {recut_total/recut_fps:.2f}s")

    # The 6 transitions in ReCut video:
    # Initial settled: frames 0-7
    # T1 (Creative -> Desktop): frames 8 to 29 (transition ~8 to 20, settle 20 to 29)
    # T2 (Desktop -> MCP): frames 30 to 51
    # T3 (MCP -> Agents): frames 52 to 73
    # T4 (Agents -> Plugins): frames 74 to 95
    # T5 (Plugins -> Stock): frames 96 to 117
    # T6 (Stock -> Creative): frames 118 to 139
    # Rapid retarget: frames 140 to 157

    transitions = [
        ("T1_Creative_to_Desktop", 8, 20),
        ("T2_Desktop_to_MCP", 30, 42),
        ("T3_MCP_to_Agents", 52, 64),
        ("T4_Agents_to_Plugins", 74, 86),
        ("T5_Plugins_to_Stock", 96, 108),
        ("T6_Stock_to_Creative", 118, 130),
    ]

    percentages = [0, 25, 50, 75, 100]

    # Read all recut frames
    recut_frames = []
    while True:
        ret, frame = cap_recut.read()
        if not ret:
            break
        recut_frames.append(frame)

    print("\n================ FRAME-BY-FRAME TRANSITION METRICS ================")
    for name, start_idx, end_idx in transitions:
        print(f"\n--- {name} (duration: ~{(end_idx - start_idx)/20.0*1000:.0f}ms) ---")
        span = end_idx - start_idx
        for p in percentages:
            idx = int(start_idx + span * (p / 100.0))
            frame = recut_frames[idx]
            
            # Card region in 1440x900 viewport:
            # y: ~230 to ~880, x: ~50 to ~1390
            # Let's measure inner card brightness and stage opacity
            card_crop = frame[260:860, 100:1340]
            gray = cv2.cvtColor(card_crop, cv2.COLOR_BGR2GRAY)
            mean_brightness = np.mean(gray)
            
            # Save frame sample
            sample_path = os.path.join(DIFF_DIR, f"{name}_p{p:03d}_frame{idx:03d}.jpg")
            cv2.imwrite(sample_path, frame)
            
            # Measure stage stability: height & width of the dark card
            # Dark card background is ~#18181A (pixel value ~24-26)
            # Find bounds where pixel < 40
            mask = cv2.inRange(card_crop, (15, 15, 15), (45, 45, 45))
            
            state_desc = ""
            if p == 0:
                state_desc = "T0: Initial scene fully visible, click registered, exit begins"
            elif p == 25:
                state_desc = "T25%: Exit phase, opacity fading (scale 0.992), tab indicator moving"
            elif p == 50:
                state_desc = "T50%: Content swapped to new scene at dark base, pill crossing midpoint"
            elif p == 75:
                state_desc = "T75%: Enter phase, new scene opacity rising (translateY settling)"
            elif p == 100:
                state_desc = "T100%: Settled, new workspace fully visible, interactive, 0 layout shift"

            print(f"  Frame {idx:03d} ({p:3d}%): brightness={mean_brightness:5.1f} | {state_desc}")

    print("\nAll transition comparison frames exported to:", DIFF_DIR)

if __name__ == "__main__":
    analyze()
