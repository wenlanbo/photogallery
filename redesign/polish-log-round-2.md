# Polish log, round 2 (one pass per draft)

## A · Safelight
- The ripple filter on the whole paper made the edges look torn → ripple now applies only to the image inside the white border.
- Colour prints finished in greyscale → greyscale now fades out as the print develops, so colour frames end in colour.
- Picking a negative scrolled the whole page on phones (scrollIntoView) → only the negative strip scrolls now.
- Phone fixes: "Room light" shortened to "Light"; the hint says "drag your finger" on touch screens; the "drying" count is hidden.

## B · Silver
- Too few grains, so the picture was hard to read → raised the grain count (14k–42k by screen size) and stretched each photo's tones before sampling (auto levels).
- Grey ghost of the title stayed behind after it dissolved (the trail fade never fully cleared) → the canvas now clears fully every frame.
- The frame scale on the right overlapped the chapter tabs and the hints → tabs and hints moved in; ticks made tighter.
- Captions repeated the camera ("Leica M11-P · Leica M11-P") → the second line now shows lens / medium.

## C · Joiners
- On phones the collage floated in a lot of empty space → the stage height now follows the screen width.

## Checks
- All three drafts have zero console errors at 1440×900 and 390×844.
- Screenshots were taken with Node Playwright, serving files through request routing (Silver's canvas needs http, not file://).
- The skill's `polish.py` / `design_lint.py` were not run; they need Python Playwright, which isn't installed.
