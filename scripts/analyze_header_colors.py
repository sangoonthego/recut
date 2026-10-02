from PIL import Image
import numpy as np

img = Image.open(r"C:\Users\TUAN NGOC\.gemini\antigravity-ide\brain\9679f8dc-c7c7-4ebe-b350-e69085862c0a\header_crop.png")
w, h = img.size
arr = np.array(img)

print(f"Header crop size: {w}x{h}")

# The header in the right content panel has:
# 1. Height: approximately 40px - 48px
# 2. Promo / announcement pill on the left:
#    Badge: "25% OFF" in pink
#    Text: "Tiết kiệm với gói hàng năm" in bold
#    Subtext: "Tín dụng có giá trị trong 1 năm — không đặt lại hàng tháng."
#    Button: "Xem giá" (black rounded pill)
#    Close button: "X"
# 3. Action elements on the right:
#    - "Bảng giá" text link in pink
#    - "+ Mời" button
#    - Settings gear button
#    - Feedback / chat button
#    - Profile avatar

# Sample pink colors from the header:
pinks = []
for y in range(h):
    for x in range(w):
        r, g, b = arr[y, x, :3]
        # Pink: high red, lower green and blue
        if r > 220 and g < 100 and b > 100 and b < 200:
            pinks.append((r, g, b))

if pinks:
    print(f"Sample pink color in header: RGB = {pinks[len(pinks)//2]}, HEX = #{pinks[len(pinks)//2][0]:02x}{pinks[len(pinks)//2][1]:02x}{pinks[len(pinks)//2][2]:02x}")

# Sample light pink badge bg:
light_pinks = []
for y in range(h):
    for x in range(w):
        r, g, b = arr[y, x, :3]
        if r > 240 and 200 < g < 240 and 210 < b < 245:
            light_pinks.append((r, g, b))

if light_pinks:
    print(f"Sample light pink badge bg: RGB = {light_pinks[len(light_pinks)//2]}, HEX = #{light_pinks[len(light_pinks)//2][0]:02x}{light_pinks[len(light_pinks)//2][1]:02x}{light_pinks[len(light_pinks)//2][2]:02x}")

# Sample gray button bg for "+ Mời" and settings icons:
gray_btns = []
for y in range(h):
    for x in range(w - 200, w - 30):
        r, g, b = arr[y, x, :3]
        if 235 < r < 248 and 235 < g < 248 and 235 < b < 248:
            gray_btns.append((r, g, b))

if gray_btns:
    print(f"Sample gray button bg on right: RGB = {gray_btns[len(gray_btns)//2]}, HEX = #{gray_btns[len(gray_btns)//2][0]:02x}{gray_btns[len(gray_btns)//2][1]:02x}{gray_btns[len(gray_btns)//2][2]:02x}")
