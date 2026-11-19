# Wenlanbo — gallery redesign · spec + direction cards

## Spec (shared input for every direction)

- **What**: personal photography website, "Foto by Wenlanbo". Replaces the current white masonry grid + modal.
- **Content (real, from /images)**: 123 photos; 68 curated for the demos (`design-demos/photos/`).
  - 35mm colour-negative scans, rolls **8419** and **8420** (Noritsu QSS scans): warm, grainy, New York streets, friends, dogs.
  - **Kodak 400 B&W** roll (3 frames, film rebate visible).
  - Leica M11-P with Summilux 35 / vintage R glass, mostly processed **monochrome**, hard contrast, deep vignettes: coworkers, portraits, office life, dogs.
  - Fuji X-T30, Sony A7 IV, Ricoh GR III: night/bar colour work, Manhattan Bridge, Instax prints.
- **Subjects (tagged)**: people (most), dogs (a real recurring theme), city, night.
- **Audience**: friends, people photographed, potential portrait / editorial clients, other photographers. Viewed on phones as often as desktop (Farcaster mini-app link exists).
- **Core message**: candid, warm, human New York — and a photographer who cares about film and the frame.
- **Tone**: intimate, playful, a bit of grit; *not* corporate, *not* template-portfolio.
- **Format**: responsive single-page web prototype, validated at 1440×900 and 390×844. Photos load lazily from `photos/s` (grid) and `photos/l` (full view).
- **Must-have interactions**: browse all, open a photo large with prev/next + keyboard + swipe, filter by subject or tone, metadata visible (camera / roll / frame / date — only real EXIF, nothing invented).
- **Assumptions (not confirmed by the user)**: city = New York (visible landmarks); name shown as "Wenlanbo"; no about text provided → short honest placeholder; contact = email placeholder.

## Six candidates

| # | Logic & source | What is borrowed | Hero material | Skeleton | Where the nerve goes | Form comes from |
|---|---|---|---|---|---|---|
| 1 | Best designer — **Irma Boom** (photobook maker) | Book sequencing: radical scale jumps on a spread, tiny image on a vast field next to a full bleed; pairs that rhyme (B&W against colour) | the photos, sequenced in pairs | horizontal "spreads", wheel/drag moves the book, thumb index at the foot | one spread holds a 9 % image next to a full bleed | photographers think in sequences, not grids |
| 2 | Best designer — **Hattori Kazunari** | Playful misregistration, hand-cut offsets, type that sits slightly wrong on purpose | loose prints scattered on a table | free canvas of prints you can drag, shuffle, stack | prints are draggable, rotate on pickup | candid photos of friends — informal, handled |
| 3 | Real reference — **Magnum Contact Sheets** (Kristen Lubben, Thames & Hudson 2011) + darkroom light table. *Not screenshotted; known from the book.* | strips of frames with rebate numbers, grease-pencil circles marking selects, a loupe | the real rolls 8419 / 8420 / Kodak 400 as strips | dark light-table canvas; strips per roll; loupe follows cursor; click a frame to print it big | loupe magnifier + red grease-pencil selects | filenames literally are roll+frame numbers |
| 4 | Real reference — hover-index portfolio pattern (studio/photographer sites) | a typographic list where the image follows the cursor | names of subjects / places | full-width text index, image floats under cursor | the list is the page | — (kept as alternate) |
| 5 | Roulette web #9 — **Pixel-game side-scroller** (S=28) | horizontal level, "levels" per chapter | a street that scrolls past with photos in windows | side-scroll world | the walk | the street is where these were made — but gimmicky, kept as alternate |
| 6 | Roulette east #5 — **Experimental Hanzi poster** → adapted to Latin experimental type | giant cropped glyphs as masks, extreme scale contrast, poster rhythm | the name WENLANBO cut out of photographs | vertical chapters, each opens with a glyph-mask; chapter index with hover-follow image | headline letters filled with moving photographs | the name is the signature on the work |

## Picked for full versions

- **dir-1 = #3 Contact Sheet** — dark, spatial, the boldest metaphor (but it *is* the content: these really are rolls and frames).
- **dir-2 = #1 Sequence** — white, horizontal, quiet; pacing and pairings.
- **dir-3 = #6 Big Type** — black/white poster, vertical, loud typography + chapter index (absorbs #4's hover index).

Alternates shown as thumbnails: #2, #4, #5.
