# Polish log — round 1 (direction drafts)

## dir-1 Contact Sheet
- Grease-pencil circle read as a loose fish shape → redrew as an overlapping ellipse with a tail.
- Leica group was one 35-frame "roll" → split by month (M11·FEB, M11·MAY…), film rolls stay first.
- Keyboard hints showed on phones → hidden below 860px.

## dir-2 Sequence
- Missing photo id (L1000186 not in the curated set) crashed render → swapped for L1000285; verified all ids.
- Mobile "Index of all photographs" button too long → shortened to "Index".
- Right-aligned small images on mobile had left captions → captions follow image alignment.

## dir-3 Big Type
- Hero name measured as block width → only filled half the screen. Now measured inline and fit to width; switched to condensed (wdth 68) so letters are tall and show more photograph.
- Top half of hero empty → added a short statement + the current photograph with caption (poster composition).
- Index rows repeated "PEOPLE" in the big column → big column is now roll/frame or camera; chapter moved to a small column.
- iPhone EXIF ("back triple camera 6.765mm") leaked into captions → labelled "Instax print".
- Hero crossfade showed blank letters while the next image loaded → preload the next image.

Not run: the skill's `polish.py` / `design_lint.py` checks need Python Playwright, which isn't installed here; checked by eye from Node Playwright screenshots at 1440×900 and 390×844 instead.
