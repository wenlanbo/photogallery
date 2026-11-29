"""Turn every web copy in photos/l/ into a 3D Gaussian splat scene for the site's 3D view.

Uses Apple's SHARP model (https://github.com/apple/ml-sharp), which predicts a 3D scene from a
single photo, then PlayCanvas splat-transform to keep the most useful half of the splats and
compress them to SOG (about 5–6 MB a photo instead of 66 MB).

Output (git-ignored; upload with `npm run splats`, which also writes photos/splats.json):
  splats/<id>.sog   the scene
  splats/<id>.json  {"fov": vertical field of view in degrees, "z": distance to the subject}

Run it with the ml-sharp virtual environment's Python (needs a CUDA GPU, the CUDA 12.8 toolkit and Node):
  CUDA_HOME=/usr/local/cuda-12.8 PATH=~/personal/ml-sharp/.venv/bin:/usr/local/cuda-12.8/bin:$PATH \
    ~/personal/ml-sharp/.venv/bin/python scripts/make-splats.py [--force] [ids...]
Photos that already have a scene are skipped unless --force. Pass ids to do only those photos.
"""

from __future__ import annotations

import json
import math
import subprocess
import sys
import tempfile
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import torch

from sharp.cli.predict import DEFAULT_MODEL_URL, predict_image
from sharp.models import PredictorParams, create_predictor
from sharp.utils import io
from sharp.utils.gaussians import save_ply

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "photos" / "l"
OUT = ROOT / "splats"
KEEP = "50%"  # share of splats kept; 25% looked visibly blotchy on detailed buildings
SPLAT_TRANSFORM = ["npx", "--yes", "@playcanvas/splat-transform@3.11.2", "-q", "-w"]


def compress(ply: Path, sog: Path) -> None:
    """Thin the scene (dropping splats where it changes the picture least) and write SOG."""
    half = ply.with_suffix(".half.ply")
    for args in ([str(ply), "--decimate-adaptive", KEEP, str(half)], [str(half), str(sog)]):
        r = subprocess.run(SPLAT_TRANSFORM + args, capture_output=True, text=True)
        if r.returncode != 0:
            raise RuntimeError(f"splat-transform failed: {(r.stderr or r.stdout).strip()[-400:]}")
    ply.unlink(missing_ok=True)
    half.unlink(missing_ok=True)


def view(gaussians, f_px: float, width: int, height: int) -> dict:
    """Camera settings for the viewer: its field of view, and the distance to orbit around.

    The orbit centre is the subject: the nearer quarter of solid splats seen in the middle of
    the frame. (A plain median lands on the skyline in photos of a person in front of a city.)
    """
    xyz = gaussians.mean_vectors[0]
    opacity = gaussians.opacities[0].reshape(-1)
    x, y, z = xyz[:, 0], xyz[:, 1], xyz[:, 2].clamp(min=1e-3)
    middle = ((x / z * f_px).abs() < width * 0.15) & ((y / z * f_px).abs() < height * 0.2) & (opacity > 0.5)
    zs = z[middle] if middle.sum() > 100 else z[opacity > 0.5]
    return {
        "fov": round(math.degrees(2 * math.atan(height / 2 / f_px)), 3),
        "z": round(float(torch.quantile(zs.float()[:: max(1, len(zs) // 200000)], 0.25)), 3),
    }


def main() -> None:
    ids = [a for a in sys.argv[1:] if not a.startswith("--")]
    force = "--force" in sys.argv
    OUT.mkdir(exist_ok=True)

    files = sorted(SRC.glob("*.jpg"))
    if ids:
        files = [f for f in files if f.stem in ids]
    todo = [f for f in files if force or not (OUT / f"{f.stem}.sog").exists()]
    print(f"{len(files)} photos, {len(todo)} to do", flush=True)
    if not todo:
        return

    state = torch.hub.load_state_dict_from_url(DEFAULT_MODEL_URL, progress=True)
    predictor = create_predictor(PredictorParams())
    predictor.load_state_dict(state)
    predictor.eval().to("cuda")

    tmp = Path(tempfile.mkdtemp(prefix="splats-"))
    failed = []
    # The GPU predicts the next photo while the CPU compresses the previous one.
    with ThreadPoolExecutor(max_workers=2) as pool:
        jobs = []
        for n, f in enumerate(todo, 1):
            t = time.time()
            try:
                image, _, f_px = io.load_rgb(f)
                height, width = image.shape[:2]
                gaussians = predict_image(predictor, image, f_px, torch.device("cuda"))
                meta = view(gaussians, f_px, width, height)
                ply = tmp / f"{f.stem}.ply"
                save_ply(gaussians, f_px, (height, width), ply)
                del gaussians
                torch.cuda.empty_cache()
            except Exception as e:
                failed.append(f.stem)
                print(f"[{n}/{len(todo)}] {f.stem} FAILED: {e}", flush=True)
                continue

            def finish(f=f, ply=ply, meta=meta, n=n, t=t):
                sog = OUT / f"{f.stem}.sog"
                compress(ply, sog)
                (OUT / f"{f.stem}.json").write_text(json.dumps(meta) + "\n")
                print(f"[{n}/{len(todo)}] {f.stem} {sog.stat().st_size / 1048576:.1f} MB, {time.time() - t:.0f}s", flush=True)

            jobs.append((f.stem, pool.submit(finish)))
            # don't let finished-but-uncompressed scenes (66 MB each) pile up on disk
            while sum(not j.done() for _, j in jobs) > 2:
                time.sleep(0.2)
        for stem, j in jobs:
            try:
                j.result()
            except Exception as e:
                failed.append(stem)
                print(f"{stem} FAILED: {e}", flush=True)

    done = len(list(OUT.glob("*.sog")))
    print(f"\n{done} scenes in splats/. Upload them with: npm run splats")
    if failed:
        print(f"Failed ({len(failed)}): {' '.join(failed)}  (run again with these ids)")


if __name__ == "__main__":
    main()
