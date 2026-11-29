"""Make a depth map for every web copy in photos/l/, for the site's 3D view.

Uses Apple's SHARP model (https://github.com/apple/ml-sharp): it turns one photo into a
3D Gaussian scene, and we render that scene's depth from the original camera position.

Output: photos/d/<id>.png (8-bit grayscale, half the size of photos/l/, white = near)
        photos/d/depth.json (list of ids that have a depth map; the site reads it)

Run it with the ml-sharp virtual environment's Python (needs a CUDA GPU):
  CUDA_HOME=/usr/local/cuda-12.8 PATH=~/personal/ml-sharp/.venv/bin:/usr/local/cuda-12.8/bin:$PATH \
    ~/personal/ml-sharp/.venv/bin/python scripts/make-depth.py [--force] [ids...]
Existing depth maps are skipped unless --force. Pass ids to do only those photos.
"""

from __future__ import annotations

import json
import sys
import time
from pathlib import Path

import numpy as np
import torch
from PIL import Image, ImageFilter
from scipy import ndimage

from sharp.cli.predict import DEFAULT_MODEL_URL, predict_image
from sharp.models import PredictorParams, create_predictor
from sharp.utils import io
from sharp.utils.gsplat import GSplatRenderer

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "photos" / "l"
OUT = ROOT / "photos" / "d"
SCALE = 0.5  # depth map size relative to the 1600px web copy


def depth_map(predictor, renderer, path: Path) -> Image.Image:
    image, _, f_px = io.load_rgb(path)
    height, width = image.shape[:2]
    gaussians = predict_image(predictor, image, f_px, torch.device("cuda"))

    w, h = round(width * SCALE), round(height * SCALE)
    k = torch.tensor(
        [[f_px * SCALE, 0, w / 2, 0], [0, f_px * SCALE, h / 2, 0], [0, 0, 1, 0], [0, 0, 0, 1]],
        device="cuda",
        dtype=torch.float32,
    )
    out = renderer(gaussians, torch.eye(4, device="cuda")[None], k[None], w, h)
    depth = out.depth[0, 0].float().cpu().numpy()
    alpha = out.alpha[0, 0].float().cpu().numpy()

    # Disparity (1/depth), stretched between the farthest 1% and the nearest 0.1%. White = near.
    # Pixels covered only by thin, see-through splats report the background's depth (dark specks
    # in faces and hair), so they take the value of the nearest well-covered pixel instead.
    disp = 1.0 / np.clip(depth, 1e-3, None)
    valid = alpha > 0.9
    if valid.any() and not valid.all():
        _, (iy, ix) = ndimage.distance_transform_edt(~valid, return_indices=True)
        disp = disp[iy, ix]
    lo, hi = np.percentile(disp, [1, 99.9])
    norm = np.clip((disp - lo) / max(hi - lo, 1e-6), 0, 1)
    # The model sometimes puts a few pixels of a face at the depth of the skyline behind it. A grey
    # closing fills small far-away specks inside near areas without moving outlines; a median
    # filter then smooths what is left.
    norm = ndimage.grey_closing(norm, size=(9, 9))
    img = Image.fromarray((norm * 255 + 0.5).astype(np.uint8)).filter(ImageFilter.MedianFilter(5))
    # Depth edges sit a couple of pixels inside the real outline of a person, so the outline
    # would stay behind on the background as a faint ghost. Growing near areas by 2px fixes it.
    return Image.fromarray(ndimage.grey_dilation(np.asarray(img), size=(5, 5)))


def main() -> None:
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    force = "--force" in sys.argv
    OUT.mkdir(exist_ok=True)

    files = sorted(SRC.glob("*.jpg"))
    if args:
        files = [f for f in files if f.stem in args]
    todo = [f for f in files if force or not (OUT / f"{f.stem}.png").exists()]
    print(f"{len(files)} photos, {len(todo)} to do", flush=True)

    if todo:
        state = torch.hub.load_state_dict_from_url(DEFAULT_MODEL_URL, progress=True)
        predictor = create_predictor(PredictorParams())
        predictor.load_state_dict(state)
        predictor.eval().to("cuda")
        renderer = GSplatRenderer()

        for n, f in enumerate(todo, 1):
            t = time.time()
            try:
                depth_map(predictor, renderer, f).save(OUT / f"{f.stem}.png", optimize=True)
                print(f"[{n}/{len(todo)}] {f.stem} {time.time() - t:.1f}s", flush=True)
            except Exception as e:  # keep going; report at the end
                print(f"[{n}/{len(todo)}] {f.stem} FAILED: {e}", flush=True)
            torch.cuda.empty_cache()

    # The manifest lists every photo that has a depth map and still has a web copy.
    ids = sorted(p.stem for p in OUT.glob("*.png") if (SRC / f"{p.stem}.jpg").exists())
    (OUT / "depth.json").write_text(json.dumps(ids) + "\n")
    print(f"{len(ids)} depth maps listed in photos/d/depth.json")


if __name__ == "__main__":
    main()
