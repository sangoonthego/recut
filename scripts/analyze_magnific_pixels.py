import sys
from PIL import Image
import numpy as np

img_path = r"C:\Users\TUAN NGOC\.gemini\antigravity-ide\brain\9679f8dc-c7c7-4ebe-b350-e69085862c0a\.user_uploaded\media_1790914075636.png"

img = Image.open(img_path)
w, h = img.size
print(f"Image dimensions: {w} x {h}")

arr = np.array(img)

# 1. Sample outer background pixels:
# Let's inspect rows near top (e.g. y=5, y=10) and columns near left (e.g. x=2, x=5)
# And the gap between left panel and right panel
# Let's find where the left panel starts and ends horizontally:
# Looking across y = h // 2 (horizontal line across the middle)
middle_y = h // 2
row = arr[middle_y, :, :3]

# Print colors across middle_y
# Left panel should be white [255, 255, 255] or close
# Background should be the outer color
print("\n--- Scanning horizontally across y =", middle_y, "---")

# Find transition points where color changes from outer bg to white panel, and then back to outer bg, then to right panel
# Let's check x = 0..w-1
outer_samples = []
transitions = []
prev_is_white = False

for x in range(w):
    rgb = arr[middle_y, x, :3]
    is_white = (rgb[0] > 250 and rgb[1] > 250 and rgb[2] > 250)
    if is_white != prev_is_white:
        transitions.append((x, list(rgb)))
        prev_is_white = is_white

print("Horizontal transitions at y =", middle_y, ":")
for t in transitions:
    print(f"  x = {t[0]}: RGB = {t[1]}")

# Let's scan top-to-bottom at x = 100 (inside left panel) and at x = w // 2 (inside right panel)
# and at x = 5 (in the outer left padding)
col_left_margin = arr[:, 2, :3]
print("\n--- Sampling outer left margin (x = 2) at various y ---")
for y in [5, 10, 20, 50, 100, 200, 400, 600, 800]:
    if y < h:
        print(f"  y = {y}: RGB = {list(arr[y, 2, :3])}, HEX = #{arr[y, 2, 0]:02x}{arr[y, 2, 1]:02x}{arr[y, 2, 2]:02x}")

# Let's sample top padding (y = 2) at various x
print("\n--- Sampling outer top margin (y = 2) at various x ---")
for x in [5, 50, 100, 200, 300, 500, 800, 1200]:
    if x < w:
        print(f"  x = {x}: RGB = {list(arr[2, x, :3])}, HEX = #{arr[2, x, 0]:02x}{arr[2, x, 1]:02x}{arr[2, x, 2]:02x}")

# Find vertical boundaries of the panels:
# At x = 50 (left panel):
col_left_panel = arr[:, 50, :3]
print("\n--- Vertical scan inside left panel (x = 50) ---")
v_transitions_left = []
prev_white = False
for y in range(h):
    rgb = arr[y, 50, :3]
    is_white = (rgb[0] > 248 and rgb[1] > 248 and rgb[2] > 248)
    if is_white != prev_white:
        v_transitions_left.append((y, list(rgb)))
        prev_white = is_white
for t in v_transitions_left:
    print(f"  y = {t[0]}: RGB = {t[1]}")

# At x = 500 (right panel):
v_transitions_right = []
prev_white = False
for y in range(h):
    rgb = arr[y, 500, :3]
    is_white = (rgb[0] > 248 and rgb[1] > 248 and rgb[2] > 248)
    if is_white != prev_white:
        v_transitions_right.append((y, list(rgb)))
        prev_white = is_white
print("\n--- Vertical scan inside right panel (x = 500) ---")
for t in v_transitions_right:
    print(f"  y = {t[0]}: RGB = {t[1]}")

# Let's inspect the channel gap between left panel and right panel:
# Between the right edge of left panel and left edge of right panel
if len(transitions) >= 4:
    left_panel_left = transitions[0][0]
    left_panel_right = transitions[1][0]
    right_panel_left = transitions[2][0]
    right_panel_right = transitions[3][0] if len(transitions) > 3 else w
    
    gap = right_panel_left - left_panel_right
    print(f"\n=== EXACT GEOMETRY (at image resolution {w}x{h}) ===")
    print(f"Outer Left Padding: {left_panel_left} px")
    print(f"Left Panel Width: {left_panel_right - left_panel_left} px (from x={left_panel_left} to x={left_panel_right})")
    print(f"Channel Gap between panels: {gap} px (from x={left_panel_right} to x={right_panel_left})")
    print(f"Right Panel Width: {right_panel_right - right_panel_left} px (from x={right_panel_left} to x={right_panel_right})")
    print(f"Outer Right Padding: {w - right_panel_right} px")

    # Sample colors inside the gap
    mid_gap_x = (left_panel_right + right_panel_left) // 2
    print(f"\n--- Sampling Channel Gap at x = {mid_gap_x} ---")
    for y in [100, 200, 300, 400, 500, 600, 700]:
        if y < h:
            print(f"  y = {y}: RGB = {list(arr[y, mid_gap_x, :3])}, HEX = #{arr[y, mid_gap_x, 0]:02x}{arr[y, mid_gap_x, 1]:02x}{arr[y, mid_gap_x, 2]:02x}")

# Let's inspect the Right Content Panel Header (y from top of right panel down to ~120px):
if len(transitions) >= 3:
    rp_x = transitions[2][0]
    print(f"\n--- Inspecting Right Panel Header Elements (x from {rp_x} to {w}) ---")
    # Let's check y from 10 to 100 in the right panel
    # Right panel top:
    top_y = v_transitions_right[0][0] if v_transitions_right else 10
    print(f"Right Panel Top Y = {top_y}")
    
    # Check rows inside the header area (e.g. top_y + 15, top_y + 30, top_y + 45)
    for sample_y in [top_y + 10, top_y + 25, top_y + 40, top_y + 60, top_y + 80]:
        row_slice = arr[sample_y, rp_x:w, :3]
        # Check non-white elements in this row
        non_white = [(rp_x + i, list(row_slice[i])) for i in range(len(row_slice)) if not (row_slice[i][0] > 250 and row_slice[i][1] > 250 and row_slice[i][2] > 250)]
        print(f"Header Y = {sample_y}: {len(non_white)} non-white pixels found")
