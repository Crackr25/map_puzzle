import os
import shutil
from PIL import Image, ImageEnhance

def process_assets():
    # Paths
    base_dir = os.path.dirname(os.path.abspath(__file__))
    assets_dir = os.path.join(base_dir, 'assets')
    regions_dir = os.path.join(assets_dir, 'regions')
    
    if not os.path.exists(regions_dir):
        os.makedirs(regions_dir)

    # Source image path (Artifact)
    source_path = r"C:/Users/CK-2/.gemini/antigravity/brain/9ac1ba5b-b09f-48aa-a5ea-92c0343c712a/philippines_map_puzzle_1764298191441.png"
    local_map_path = os.path.join(assets_dir, 'original_map.png')

    if os.path.exists(source_path):
        print(f"Copying from {source_path} to {local_map_path}")
        shutil.copy2(source_path, local_map_path)
    elif os.path.exists(local_map_path):
        print(f"Using existing {local_map_path}")
    else:
        print(f"Error: Source image not found at {source_path} or {local_map_path}")
        return

    img = Image.open(local_map_path).convert("RGBA")
    
    # Resize to 400x500 (matches 4 cols * 100px, and enough rows for 17 pieces)
    target_width = 400
    target_height = 500
    
    # Resize with resampling
    img_resized = img.resize((target_width, target_height), Image.Resampling.LANCZOS)
    
    # 1. Create Background (Ghost version)
    background = img_resized.copy()
    
    # Reduce opacity
    alpha = background.split()[3]
    alpha = ImageEnhance.Brightness(alpha).enhance(0.3) # 30% opacity
    background.putalpha(alpha)
    
    bg_path = os.path.join(assets_dir, 'background-ph-outline.png')
    background.save(bg_path, "PNG")
    print(f"Saved background to {bg_path}")

    # 2. Slice Regions
    piece_size = 100
    cols = 4
    rows = 5 
    
    count = 0
    max_pieces = 17
    
    for r in range(rows):
        for c in range(cols):
            if count >= max_pieces:
                break
                
            left = c * piece_size
            top = r * piece_size
            right = left + piece_size
            bottom = top + piece_size
            
            piece = img_resized.crop((left, top, right, bottom))
            
            piece_path = os.path.join(regions_dir, f"region_{count}.png")
            piece.save(piece_path, "PNG")
            print(f"Saved piece {count} to {piece_path}")
            
            count += 1

if __name__ == "__main__":
    process_assets()
