from PIL import Image

img = Image.open(r"C:\Users\TUAN NGOC\.gemini\antigravity-ide\brain\9679f8dc-c7c7-4ebe-b350-e69085862c0a\.user_uploaded\media_1790914075636.png")
w, h = img.size

# Right panel starts around x = 155, y = 5
# Header is approximately y from 5 to 60, x from 160 to w - 10
header_crop = img.crop((160, 5, w - 10, 55))
header_crop.save(r"C:\Users\TUAN NGOC\.gemini\antigravity-ide\brain\9679f8dc-c7c7-4ebe-b350-e69085862c0a\header_crop.png")

# Also crop the left panel header (top 60px of left panel):
left_header_crop = img.crop((5, 5, 160, 60))
left_header_crop.save(r"C:\Users\TUAN NGOC\.gemini\antigravity-ide\brain\9679f8dc-c7c7-4ebe-b350-e69085862c0a\left_header_crop.png")

# Also crop the gap between left panel and right panel:
gap_crop = img.crop((140, 5, 180, 100))
gap_crop.save(r"C:\Users\TUAN NGOC\.gemini\antigravity-ide\brain\9679f8dc-c7c7-4ebe-b350-e69085862c0a\gap_crop.png")

print("Cropped header and gap images saved successfully!")
