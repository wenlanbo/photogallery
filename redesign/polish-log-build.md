# Polish log: Silver, full build

Approved in direction-approved.md ("I like B generative Silver!").

## Round 1 (first full build)
- The index panel covered the site header and its Close button scrolled away → a sticky bar with the title and Close.
- The grain preview behind the index ran under the frame scale → the picture area now keeps 70px clear on the right.
- On phones the "scroll to develop" hint sat on top of the name, and the Print button showed on the intro and chapter cards → the hint moved above the caption (it says "swipe" on touch screens); Print shows only on photos.

## Round 2
- Mid-tone frames (e.g. Roll 8420 frame 6) looked muddy, with grains everywhere → steeper tone curve (L^1.4), so shadows stay clean.
- Fuji lens read "50.0 mm" → tidied to "50mm" in the build script.
- Headless Chromium (software rendering) ran about 33 fps at 41k grains → added an adaptive budget: if moving frames average over 24 ms, grain count drops by 30% (at most twice), with brighter, larger grains to compensate. Settled pictures stop drawing entirely (zero CPU when idle).

## Checks
- No JS errors at 1440×900 and 390×844. The only console line is the expected 404 for /api/photos when no server runs; the page carries on without it.
- Deep links (#L1000111), chapter tabs, index hover preview, ISO switch, About panel and the hold / F print reveal all checked in screenshots.
- Not run: the skill's polish.py / design_lint.py (they need Python Playwright).
