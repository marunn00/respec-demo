#!/usr/bin/env python3
"""Headless Blender 3.6 LTS spike script: render a CC-BY character rig into
4-direction orthographic 64x64 pixel-art frames with 16-color quantization and 1px outline.

Usage (requires Blender 3.6 LTS + Pillow):
  blender -b dog_rig.blend -P render_4dir_pixel.py -- --out ./out_sprites --actions idle:2,walk:4,talk:2,happy:4,rest:2

Attribution (required when using Blender Studio Wing It! rigs):
  Dog Rig (CC-BY) Blender Foundation | studio.blender.org
  Cat Rig (CC-BY) Blender Foundation | studio.blender.org
"""
import argparse
import json
import math
import sys
from pathlib import Path

OUTLINE_RGBA = (34, 32, 52, 255)  # #222034 shared re:spec pixel ink


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="./rendered_lumi")
    ap.add_argument("--size", type=int, default=64)
    ap.add_argument("--colors", type=int, default=16)
    ap.add_argument("--ortho-scale", type=float, default=2.6)
    ap.add_argument("--actions", default="idle:2,walk:4,talk:2,happy:4,rest:2")
    return ap.parse_args(argv)


def postprocess_pixel_art(raw_png: Path, out_png: Path, size: int, colors: int):
    from PIL import Image

    img = Image.open(raw_png).convert("RGBA")
    small = img.resize((size, size), Image.Resampling.NEAREST)
    # Hard alpha threshold (binary alpha 0 or 255)
    alpha = small.getchannel("A").point(lambda a: 255 if a >= 128 else 0)
    rgb = small.convert("RGB").quantize(colors=colors, method=Image.Quantize.MEDIANCUT).convert("RGBA")
    rgb.putalpha(alpha)

    # Apply crisp 1px #222034 outline on transparent pixels touching opaque neighbors
    px = rgb.load()
    outline_pts = []
    for y in range(size):
        for x in range(size):
            if px[x, y][3] == 255:
                continue
            for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                nx, ny = x + dx, y + dy
                if 0 <= nx < size and 0 <= ny < size and px[nx, ny][3] == 255:
                    outline_pts.append((x, y))
                    break
    for x, y in outline_pts:
        px[x, y] = OUTLINE_RGBA
    rgb.save(out_png)


def main():
    import bpy  # Available inside Blender runtime

    args = parse_args()
    out_dir = Path(args.out)
    raw_dir = out_dir / "_raw"
    raw_dir.mkdir(parents=True, exist_ok=True)

    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.film_transparent = True
    scene.render.resolution_x = args.size * 4
    scene.render.resolution_y = args.size * 4
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"

    cam_data = bpy.data.cameras.new("PixelOrthoCam")
    cam_data.type = "ORTHO"
    cam_data.ortho_scale = args.ortho_scale
    cam_obj = bpy.data.objects.new("PixelOrthoCam", cam_data)
    scene.collection.objects.link(cam_obj)
    scene.camera = cam_obj

    dirs = [("front", 0), ("right", 90), ("back", 180), ("left", 270)]
    actions = [tuple(part.split(":")) for part in args.actions.split(",") if ":" in part]
    manifest = {"gridSize": args.size, "colors": args.colors, "frames": []}

    radius = 6.0
    for dir_name, deg in dirs:
        rad = math.radians(deg)
        cam_obj.location = (math.sin(rad) * radius, -math.cos(rad) * radius, 1.35)
        cam_obj.rotation_euler = (math.radians(82), 0.0, rad)
        for act_name, count_str in actions:
            count = int(count_str)
            for idx in range(count):
                scene.frame_set(idx + 1)
                raw_path = raw_dir / f"{dir_name}_{act_name}_{idx}.png"
                final_path = out_dir / f"{dir_name}_{act_name}_{idx}.png"
                scene.render.filepath = str(raw_path)
                bpy.ops.render.render(write_still=True)
                postprocess_pixel_art(raw_path, final_path, args.size, args.colors)
                manifest["frames"].append(
                    {"facing": dir_name, "state": act_name, "frame": idx, "file": final_path.name}
                )

    (out_dir / "atlas-manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print(f"Rendered {len(manifest['frames'])} pixel frames to {out_dir}")


if __name__ == "__main__":
    main()
