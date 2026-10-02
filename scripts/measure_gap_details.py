from PIL import Image
import numpy as np

img = Image.open(r"C:\Users\TUAN NGOC\.gemini\antigravity-ide\brain\9679f8dc-c7c7-4ebe-b350-e69085862c0a\gap_crop.png")
w, h = img.size
arr = np.array(img)

print(f"Gap crop size: {w}x{h}")

# Let's inspect a horizontal row in the straight section (e.g. y = 50)
row50 = arr[50, :, :3]
for x in range(w):
    print(f"x={x}: RGB={list(row50[x])}, HEX=#{row50[x,0]:02x}{row50[x,1]:02x}{row50[x,2]:02x}")

# Find width of the gap at straight section (y = 50):
# Left side is white, then transition, then #f5f5f5, then transition, then white
gap_pixels = []
for x in range(w):
    c = row50[x]
    if 240 <= c[0] <= 248 and 240 <= c[1] <= 248 and 240 <= c[2] <= 248:
        gap_pixels.append(x)

print(f"\nGap pixels at y=50: {gap_pixels}")
print(f"Gap width in crop: {len(gap_pixels)} pixels (from x={gap_pixels[0]} to x={gap_pixels[-1]})")

# Measure corner radius:
# Look at top corner: at what y does the corner start to curve away from x?
# For the left panel (left side of crop), find the rightmost white pixel at each y from 0 to 40
print("\nLeft panel rightmost white pixel per row (top corner curve):")
for y in range(0, 30):
    row = arr[y, :, :3]
    # find rightmost pixel with brightness > 250
    whites = [x for x in range(w // 2) if row[x, 0] > 250 and row[x, 1] > 250 and row[x, 2] > 250]
    if whites:
        print(f"y={y}: rightmost white x={whites[-1]}")
    else:
        print(f"y={y}: no white")

# For the right panel (right side of crop), find the leftmost white pixel at each y from 0 to 40
print("\nRight panel leftmost white pixel per row (top corner curve):")
for y in range(0, 30):
    row = arr[y, :, :3]
    whites = [x for x in range(w // 2, w) if row[x, 0] > 250 and row[x, 1] > 250 and row[x, 2] > 250]
    if whites:
        print(f"y={y}: leftmost white x={whites[0]}")
    else:
        print(f"y={y}: no white")
