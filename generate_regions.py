import os
import json
import urllib.request
from PIL import Image, ImageDraw

def download_file(url, dest):
    try:
        print(f"Downloading {url}...")
        urllib.request.urlretrieve(url, dest)
        print("Download successful.")
        return True
    except Exception as e:
        print(f"Failed to download {url}: {e}")
        return False

def process_regions():
    base_dir = os.path.dirname(os.path.abspath(__file__))
    assets_dir = os.path.join(base_dir, 'public', 'assets') # Update to public/assets
    regions_dir = os.path.join(assets_dir, 'regions_new')
    
    if not os.path.exists(regions_dir):
        os.makedirs(regions_dir)

    json_path = os.path.join(base_dir, 'ph_regions.json')
    
    # Try GADM source
    url_gadm = "https://geodata.ucdavis.edu/gadm/gadm4.1/json/gadm41_PHL_1.json"
    # Try Faeldon source (backup)
    url_faeldon = "https://raw.githubusercontent.com/faeldon/philippines-json-maps/master/2023/geojson/regions/lowres/regions.0.1.json"
    
    if not os.path.exists(json_path):
        if not download_file(url_gadm, json_path):
             # Try a known working raw url if GADM fails
             # This is a fallback to a very likely existing file if the specific versioned one fails
             if not download_file("https://raw.githubusercontent.com/faeldon/philippines-json-maps/master/geojson/regions/lowres/regions.json", json_path):
                 print("Could not download GeoJSON.")
                 return

    with open(json_path, 'r', encoding='utf-8') as f:
        data = json.load(f)

    features = data.get('features', [])
    print(f"Found {len(features)} regions.")

    # 1. Calculate Bounds
    min_lon, min_lat = 180, 90
    max_lon, max_lat = -180, -90

    for feature in features:
        geometry = feature['geometry']
        coords = geometry['coordinates']
        
        def update_bounds(sub_coords):
            nonlocal min_lon, min_lat, max_lon, max_lat
            for c in sub_coords:
                if isinstance(c[0], list):
                    update_bounds(c)
                else:
                    lon, lat = c
                    min_lon = min(min_lon, lon)
                    min_lat = min(min_lat, lat)
                    max_lon = max(max_lon, lon)
                    max_lat = max(max_lat, lat)

        update_bounds(coords)

    print(f"Bounds: {min_lon},{min_lat} to {max_lon},{max_lat}")

    # 2. Setup Canvas
    # Aspect ratio
    width_geo = max_lon - min_lon
    height_geo = max_lat - min_lat
    
    target_height = 800
    scale = target_height / height_geo
    target_width = int(width_geo * scale)
    
    print(f"Target Image Size: {target_width}x{target_height}")

    # 3. Draw Regions
    metadata = []
    
    # Create a full map for the background
    full_map = Image.new('RGBA', (target_width, target_height), (0, 0, 0, 0))
    full_draw = ImageDraw.Draw(full_map)

    for i, feature in enumerate(features):
        props = feature['properties']
        # GADM uses NAME_1, Faeldon uses REGION_NAME or similar
        name = props.get('NAME_1') or props.get('REGION_NAME') or f"Region_{i}"
        
        # Clean name
        safe_name = "".join([c if c.isalnum() else "_" for c in name])
        
        # Create individual region image
        region_img = Image.new('RGBA', (target_width, target_height), (0, 0, 0, 0))
        draw = ImageDraw.Draw(region_img)
        
        # Random color for full map
        import random
        color = (random.randint(50, 255), random.randint(50, 255), random.randint(50, 255), 255)
        
        geometry = feature['geometry']
        coords = geometry['coordinates']
        
        def transform(lon, lat):
            x = (lon - min_lon) * scale
            y = (max_lat - lat) * scale # Flip Y because image coords go down
            return x, y

        def draw_poly(sub_coords, ctx, fill_color):
            # Flatten if MultiPolygon
            if isinstance(sub_coords[0][0], list):
                for part in sub_coords:
                    draw_poly(part, ctx, fill_color)
                return

            poly_points = [transform(c[0], c[1]) for c in sub_coords]
            ctx.polygon(poly_points, fill=fill_color, outline='white')

        draw_poly(coords, draw, color)
        draw_poly(coords, full_draw, color) # Add to full map
        
        # Crop to content
        bbox = region_img.getbbox()
        if bbox:
            cropped = region_img.crop(bbox)
            filename = f"{safe_name}.png"
            out_path = os.path.join(regions_dir, filename)
            cropped.save(out_path)
            
            # Calculate center relative to the full map center
            # Full map center
            map_cx = target_width / 2
            map_cy = target_height / 2
            
            # Piece center (bbox center)
            piece_cx = (bbox[0] + bbox[2]) / 2
            piece_cy = (bbox[1] + bbox[3]) / 2
            
            # Offset from map center
            offset_x = piece_cx - map_cx
            offset_y = piece_cy - map_cy
            
            metadata.append({
                'id': safe_name,
                'name': name,
                'image': f"/assets/regions_new/{filename}",
                'correctX': offset_x, # Store offset!
                'correctY': offset_y,
                'width': bbox[2] - bbox[0],
                'height': bbox[3] - bbox[1]
            })
            print(f"Processed {name}")

    # Save Full Map Background
    bg_path = os.path.join(assets_dir, 'regions_new', 'full_map_guide.png')
    full_map.save(bg_path)
    
    # Save Metadata
    meta_path = os.path.join(assets_dir, 'regions_new', 'data.json')
    with open(meta_path, 'w') as f:
        json.dump(metadata, f, indent=2)
        
    print("Processing complete.")

if __name__ == "__main__":
    process_regions()
