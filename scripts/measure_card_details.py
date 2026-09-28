import cv2
import numpy as np

img = cv2.imread(r"C:\Users\TUAN NGOC\.gemini\antigravity-ide\brain\7131eea2-c000-4f84-bffd-8cd11327a3ac\video_analysis\magnific_frames\frame_0000_0.00s.jpg")

# In the video, the background outside the card is #F4F3EF / #F5F5F3 (light beige / warm off-white, approx BGR [240, 243, 245])
# Let's find rows where the card is present
# Sample along x=1000 (center of video)
col = img[:, 1000]
is_dark = np.all(col < 60, axis=1) # dark card pixels
y_indices = np.where(is_dark)[0]
card_top = y_indices[0]
card_bottom = y_indices[-1]
card_height = card_bottom - card_top + 1

# Sample along y = card_top + 100
row = img[card_top + 100, :]
is_dark_row = np.all(row < 60, axis=1)
x_indices = np.where(is_dark_row)[0]
card_left = x_indices[0]
card_right = x_indices[-1]
card_width = card_right - card_left + 1

print(f"Exact Card Coordinates:")
print(f"  Top: {card_top}px, Bottom: {card_bottom}px, Height: {card_height}px")
print(f"  Left: {card_left}px, Right: {card_right}px, Width: {card_width}px")
print(f"  Aspect ratio: {card_width / card_height:.3f} (approx 16:9 is 1.778, here is {card_width}:{card_height})")

# Sample card background color at (card_left + 50, card_top + 50)
card_bg_bgr = img[card_top + 50, card_left + 50]
print(f"Card background color HEX: #{card_bg_bgr[2]:02x}{card_bg_bgr[1]:02x}{card_bg_bgr[0]:02x}")

# Let's inspect the layout inside: Left column vs Right area
# Let's find the dividing line or right content start
# In frame 0, where do the images start?
# In frame 0, the 4 images start at some x
# Let's sample along horizontal line y = card_top + 300
row_mid = img[card_top + 300, :]
# The images are bright (> 60), the left panel is dark (< 50)
bright_in_card = np.where((np.mean(row_mid[card_left:card_right], axis=1) > 70))[0] + card_left
if len(bright_in_card) > 0:
    right_content_start = bright_in_card[0]
    left_col_width = right_content_start - card_left
    right_area_width = card_right - right_content_start
    print(f"  Left Column Width: {left_col_width}px ({left_col_width / card_width * 100:.1f}%)")
    print(f"  Right Area Width: {right_area_width}px ({right_area_width / card_width * 100:.1f}%)")
