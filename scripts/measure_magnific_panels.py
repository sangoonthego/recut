from PIL import Image
import numpy as np

img = Image.open(r"C:\Users\TUAN NGOC\.gemini\antigravity-ide\brain\9679f8dc-c7c7-4ebe-b350-e69085862c0a\.user_uploaded\media_1790914075636.png")
w, h = img.size
arr = np.array(img)

# Let's inspect rows around y = 20 (where both panels are visible with their top edges and corners)
# Let's scan y = 10 to find where left panel and right panel are
# A pixel is considered part of the outer background if it's #F5F5F5 (around 243-247 on all channels)
# or if it's the gap

# Let's look at the outer border of the left panel:
# Find first column x where color is NOT #f5f5f5
# Let's sample along y = 100 (well below top corners)
y = 100
row100 = arr[y, :, :3]

# Print first 20 pixels of row 100
for x in range(20):
    print(f"x={x}: RGB={list(row100[x])}, HEX=#{row100[x,0]:02x}{row100[x,1]:02x}{row100[x,2]:02x}")

# Let's find the left panel's left border:
# Left border is where color transitions from #f5f5f5 to border color then to white #ffffff
for x in range(1, 30):
    if not (244 <= row100[x, 0] <= 246 and 244 <= row100[x, 1] <= 246 and 244 <= row100[x, 2] <= 246):
        print(f"Left panel left edge starts at x={x} with color {list(row100[x])}")
        break

# Let's find the left panel's right border:
# Scanning x from 100 to 250
for x in range(120, 200):
    # If pixel transitions from white to border/gap
    c = row100[x]
    if 243 <= c[0] <= 247 and 243 <= c[1] <= 247 and 243 <= c[2] <= 247:
        print(f"Left panel ends / Gap starts around x={x}")
        # print previous 5 and next 10 pixels
        for dx in range(-3, 15):
            px = x + dx
            print(f"  x={px}: RGB={list(row100[px])}, HEX=#{row100[px,0]:02x}{row100[px,1]:02x}{row100[px,2]:02x}")
        break

# Let's find the right panel's left border:
# Scanning x from 140 to 220
for x in range(140, 220):
    c = row100[x]
    # Check when it transitions to white
    if c[0] > 250 and c[1] > 250 and c[2] > 250:
        print(f"Right panel starts around x={x}")
        for dx in range(-5, 5):
            px = x + dx
            print(f"  x={px}: RGB={list(row100[px])}, HEX=#{row100[px,0]:02x}{row100[px,1]:02x}{row100[px,2]:02x}")
        break

# Let's find top and bottom padding:
# Scan y along x = 50 (middle of left panel)
col50 = arr[:, 50, :3]
for y in range(20):
    print(f"y={y}: RGB={list(col50[y])}, HEX=#{col50[y,0]:02x}{col50[y,1]:02x}{col50[y,2]:02x}")

# Scan bottom of col50:
for y in range(h-20, h):
    print(f"y={y}: RGB={list(col50[y])}, HEX=#{col50[y,0]:02x}{col50[y,1]:02x}{col50[y,2]:02x}")

# Scan right edge of right panel:
row100_end = arr[100, w-30:w, :3]
for idx, c in enumerate(row100_end):
    px = w - 30 + idx
    print(f"x={px}: RGB={list(c)}, HEX=#{c[0]:02x}{c[1]:02x}{c[2]:02x}")
