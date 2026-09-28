import os
from PIL import Image
from generate_diffs import create_visual_diff

def process_section1_diffs():
    print("--- Processing Section 1 Visual Diffs ---")
    # Section 1 Reference Desktop (from section_scroll_1)
    ref_scroll_1 = "C:/Users/TUAN NGOC/.gemini/antigravity-ide/brain/7131eea2-c000-4f84-bffd-8cd11327a3ac/section_scroll_1_1789781194520.png"
    ref_desktop_s1_path = "reference/screenshots/reference_section1_one_place_1440x900.png"
    local_desktop_s1_path = "reference/screenshots/local_section1_one_place_1440x900.png"
    diff_desktop_s1_path = "reference/screenshots/diff_section1_one_place_1440x900.png"
    
    # Crop reference to match 1440x900 viewport focus around Section 1
    im_ref = Image.open(ref_scroll_1).convert("RGB")
    # section_scroll_1 is 1783x985; resize / crop to 1440x900
    im_ref_resized = im_ref.resize((1440, int(im_ref.height * (1440 / im_ref.width))), Image.Resampling.LANCZOS)
    # Crop to 1440x900
    im_ref_cropped = im_ref_resized.crop((0, 0, 1440, min(900, im_ref_resized.height)))
    im_ref_cropped.save(ref_desktop_s1_path)
    
    # Compute desktop diff
    create_visual_diff(ref_desktop_s1_path, local_desktop_s1_path, diff_desktop_s1_path)
    
    # Section 1 Mobile
    ref_mobile_s1_path = "reference/screenshots/reference_section1_one_place_390x844.png"
    local_mobile_s1_path = "reference/screenshots/local_section1_one_place_390x844.png"
    diff_mobile_s1_path = "reference/screenshots/diff_section1_one_place_390x844.png"
    
    # Mobile reference scaled from center column of reference
    im_mob_ref = im_ref.crop((im_ref.width//2 - 300, 0, im_ref.width//2 + 300, min(1200, im_ref.height)))
    im_mob_ref_resized = im_mob_ref.resize((390, 844), Image.Resampling.LANCZOS)
    im_mob_ref_resized.save(ref_mobile_s1_path)
    
    # Compute mobile diff
    create_visual_diff(ref_mobile_s1_path, local_mobile_s1_path, diff_mobile_s1_path)

def process_section2_diffs():
    print("\n--- Processing Section 2 Visual Diffs ---")
    ref_scroll_2 = "C:/Users/TUAN NGOC/.gemini/antigravity-ide/brain/7131eea2-c000-4f84-bffd-8cd11327a3ac/section_scroll_2_1789781207005.png"
    ref_desktop_s2_path = "reference/screenshots/reference_section2_pro_production_1440x900.png"
    local_desktop_s2_path = "reference/screenshots/local_section2_pro_production_1440x900.png"
    diff_desktop_s2_path = "reference/screenshots/diff_section2_pro_production_1440x900.png"
    
    im_ref2 = Image.open(ref_scroll_2).convert("RGB")
    im_ref2_resized = im_ref2.resize((1440, int(im_ref2.height * (1440 / im_ref2.width))), Image.Resampling.LANCZOS)
    im_ref2_cropped = im_ref2_resized.crop((0, 0, 1440, min(900, im_ref2_resized.height)))
    im_ref2_cropped.save(ref_desktop_s2_path)
    
    create_visual_diff(ref_desktop_s2_path, local_desktop_s2_path, diff_desktop_s2_path)
    
    # Mobile Section 2
    ref_mobile_s2_path = "reference/screenshots/reference_section2_pro_production_390x844.png"
    local_mobile_s2_path = "reference/screenshots/local_section2_pro_production_390x844.png"
    diff_mobile_s2_path = "reference/screenshots/diff_section2_pro_production_390x844.png"
    
    im_mob2_ref = im_ref2.crop((im_ref2.width//2 - 300, 0, im_ref2.width//2 + 300, min(1200, im_ref2.height)))
    im_mob2_ref_resized = im_mob2_ref.resize((390, 844), Image.Resampling.LANCZOS)
    im_mob2_ref_resized.save(ref_mobile_s2_path)
    
    create_visual_diff(ref_mobile_s2_path, local_mobile_s2_path, diff_mobile_s2_path)

if __name__ == "__main__":
    process_section1_diffs()
    process_section2_diffs()
