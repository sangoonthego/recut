import os
from PIL import Image, ImageChops, ImageEnhance

def create_visual_diff(ref_path, local_path, out_path):
    print(f"Comparing {ref_path} and {local_path}...")
    if not os.path.exists(ref_path):
        raise FileNotFoundError(f"Reference not found: {ref_path}")
    if not os.path.exists(local_path):
        raise FileNotFoundError(f"Local not found: {local_path}")

    ref = Image.open(ref_path).convert('RGB')
    local = Image.open(local_path).convert('RGB')

    # Match dimensions to the common bounding box
    width = min(ref.width, local.width)
    height = min(ref.height, local.height)

    ref = ref.crop((0, 0, width, height))
    local = local.crop((0, 0, width, height))

    # Compute difference
    diff = ImageChops.difference(ref, local)

    # Create a highlighted diff visualization:
    # 1. Dimmed grayscale background of reference image
    gray_ref = ImageEnhance.Color(ref).enhance(0.0)
    gray_ref = ImageEnhance.Brightness(gray_ref).enhance(0.35)

    # 2. Magenta mask for pixels with difference > threshold
    diff_data = diff.load()
    ref_data = gray_ref.load()
    diff_pixels = 0
    total_pixels = width * height

    # Threshold: delta > 30 on any channel or average > 25
    for y in range(height):
        for x in range(width):
            r, g, b = diff_data[x, y]
            delta = (r + g + b) / 3.0
            if delta > 25:
                diff_pixels += 1
                # Vivid magenta highlight (#ff007a)
                ref_data[x, y] = (255, 0, 122)

    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    gray_ref.save(out_path, format='PNG')
    diff_pct = (diff_pixels / total_pixels) * 100
    print(f"Saved {out_path}: {diff_pixels}/{total_pixels} pixels differ ({diff_pct:.2f}%)")
    return diff_pixels, total_pixels, diff_pct

if __name__ == '__main__':
    # 1440x900
    create_visual_diff(
        'reference/screenshots/reference_header_hero_1440x900.png',
        'reference/screenshots/local_header_hero_1440x900.png',
        'reference/screenshots/diff_header_hero_1440x900.png'
    )

    # 390x844
    create_visual_diff(
        'reference/screenshots/reference_header_hero_390x844.png',
        'reference/screenshots/local_header_hero_390x844.png',
        'reference/screenshots/diff_header_hero_390x844.png'
    )
