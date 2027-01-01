import json, os, sys
from PIL import Image
proof_dir, out_dir = sys.argv[1], sys.argv[2]
os.makedirs(out_dir, exist_ok=True)
manifest = json.load(open(os.path.join(proof_dir, 'manifest.json')))
for entry in manifest:
    base = Image.open(os.path.join(proof_dir, 'parts', entry['chrome'])).convert('RGB')
    # chrome capture may be at device scale; normalize to window size
    scale = base.width / entry['width']
    for view in entry['views']:
        img = Image.open(os.path.join(proof_dir, 'parts', view['file'])).convert('RGB')
        b = view['bounds']
        target = (max(1, round(b['width'] * scale)), max(1, round(b['height'] * scale)))
        if img.size != target:
            img = img.resize(target, Image.LANCZOS)
        base.paste(img, (round(b['x'] * scale), round(b['y'] * scale)))
    out = os.path.join(out_dir, entry['name'] + '.png')
    base.save(out)
    print(out, base.size)
