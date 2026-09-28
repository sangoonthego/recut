import os
import requests

out_dir = os.path.abspath(r"public/magnific/workflow")
os.makedirs(out_dir, exist_ok=True)

ASSETS = {
    # Swirl marble texture
    "swirl-marble.jpg": "https://images.unsplash.com/photo-1541701494587-cb58502866ab?w=600&q=85&auto=format&fit=crop",
    # 3D colorful portrait / sculpture
    "sculpture-portrait.jpg": "https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=600&q=85&auto=format&fit=crop",
    # Boxer with gloves
    "boxer.jpg": "https://images.unsplash.com/photo-1549719386-74dfcbf7dbed?w=600&q=85&auto=format&fit=crop",
    # Red sports car
    "red-car.jpg": "https://images.unsplash.com/photo-1617814076367-b759c7d7e738?w=700&q=85&auto=format&fit=crop",
    # Cyclist in motion
    "cyclist.jpg": "https://images.unsplash.com/photo-1517649763962-0c623266ddc0?w=600&q=85&auto=format&fit=crop",
    # Emerald coast / aurora
    "brand-coast.jpg": "https://images.unsplash.com/photo-1507525428034-b723cf961d3e?w=600&q=85&auto=format&fit=crop",
    # Dove / bird flight / campaign
    "campaign-dove.jpg": "https://images.unsplash.com/photo-1509198397868-475647b2a1e5?w=600&q=85&auto=format&fit=crop",
    # Basketball shooter in action
    "basketball.jpg": "https://images.unsplash.com/photo-1546519638-68e109498ffc?w=800&q=85&auto=format&fit=crop",
}

for name, url in ASSETS.items():
    dest = os.path.join(out_dir, name)
    if os.path.exists(dest) and os.path.getsize(dest) > 1000:
        print(f"Already exists: {name}")
        continue
    try:
        print(f"Downloading {name}...")
        resp = requests.get(url, timeout=15)
        if resp.status_code == 200:
            with open(dest, "wb") as f:
                f.write(resp.content)
            print(f"Saved {name} ({len(resp.content)} bytes)")
        else:
            print(f"Failed to download {name}: status {resp.status_code}")
    except Exception as e:
        print(f"Error downloading {name}: {e}")

print("Workflow assets download completed.")
