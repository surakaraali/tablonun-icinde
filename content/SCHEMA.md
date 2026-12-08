# Painting files

One JSON file per painting in `content/paintings/<id>.json`. `scripts/cut.py` cuts the images from
`source/<id>/scan.jpg` using the frames below, and `scripts/build.mjs` turns the file into one Turkish
and one English page. `kaplumbaga-terbiyecisi.json` is the reference example.

## Fields

| Field | Type | Notes |
|---|---|---|
| `id` | string | Folder name in `source/` and `assets/img/`. ASCII, kebab-case. |
| `slug` | `{tr, en}` | URL paths: `/<tr>/` and `/en/<en>/`. ASCII, kebab-case. |
| `year` | number | Used to sort the home page. For a date range, the start year. |
| `date` | `{tr, en}`, optional | Shown instead of `year` when the date is a range or approximate, e.g. `"y. 1490–1510"` / `"c. 1490–1510"`. |
| `artist` | string or `{tr, en}` | |
| `title` | `{tr, en}` | Usual title in each language. |
| `titleLines` | `{tr: [], en: []}` | The title broken into 1–3 lines for the opening screen. The longest line sets the type size, so keep lines short and balanced. |
| `museum` | `{tr, en}` | Collection and city. |
| `palette` | `{ground, paper, accent}` | Hex colors taken from the painting. `ground`: dark page background, cream text (#e8e2d4) must read on it (contrast 10:1 or more). `paper`: light background of one section, dark ink (#1d1a16) on it. `accent`: one color used for small labels on `ground` (contrast 3:1 or more). |
| `lead` | `{tr, en}` | One sentence under the title on the opening screen, at most 70 characters. |
| `alt` | `{tr, en}` | Description of the whole painting for screen readers. |
| `hero.frame` | `[desktop, mobile]` | Opening view. The painting fills the screen; only the center of each frame matters. Put it on the most characteristic part. |
| `stops` | array of 7 | The tour, see below. |
| `outro` | `{tr: {lines, body}, en: …}` | Shown over the whole painting at the end. Same rules as a stop's text. |
| `readings` | `{tr: {statement, items}, en: …}` | `statement`: one sentence. `items`: exactly 3 `{h, p}`, `h` at most 3 words, `p` at most 300 characters. Interpretations, or the key facts. |
| `figures` | array, optional | Extra images with text. Only when an extra image is in `source/<id>/extra/`. |
| `extras` | array, optional | Extra images to convert: `{src, out, long}`. |
| `timeline` | `{tr: {statement, items}, en: …}` | `statement` at most 30 characters. `items`: exactly 3 `{y, p}`. |
| `visit` | `{tr, en}` | Where the painting hangs today, one sentence. |
| `credits` | `{tr, en}` | Scan source and license, fact sources in short. |
| `sources` | array of URLs | Every page a fact came from. Not shown on the site. |

## Frames

A frame is `[x, y, w, h]`: left, top, width and height as fractions (0–1) of the painting's width and height.
Each stop has two: `[desktop, mobile]`. The frame is shown whole, with some margin.

- Desktop: shown in an area about as wide as it is tall, right of the text. Aim for a frame whose shape in
  pixels, `(w × scanWidth) / (h × scanHeight)`, is between 0.8 and 1.3.
- Mobile: shown in the top 60% of a phone screen. Aim for a pixel shape between 0.6 and 0.95.
- Resolution: `w × scanWidth` should be at least 900 scan pixels (1200 or more is better), or the detail looks soft.
- What the opening shows: on a 16:10 desktop the painting covers the screen; on a phone (375 × 812) it fills the
  height, and you see a vertical strip `0.46 / A` of the painting's width, where `A = scanWidth / scanHeight`.

## Stops

Exactly 7, ordered as a walk: neighbouring stops close to each other, at most one long jump.

- `id`: ASCII, kebab-case, unique in the file.
- `name`: 1–2 words, shown as the stop's label ("3/7 Adam").
- `lines`: the headline, 2–3 lines, **each at most 21 characters including spaces**. A plain statement of what
  is visible in the frame: "Elinde bir ney. / Üflemiyor."
- `body`: 1–2 sentences, at most 160 characters. One fact or piece of context the eye cannot get alone.

## Writing

- Short, plain, declarative. Say what is there. No rhetorical questions, exclamations or praise
  ("büyüleyici", "ustalık", "masterpiece", "stunning").
- Turkish and English are each written to read naturally, not translated word for word.
- Facts must be checked in at least two reliable sources (Wikipedia in both languages, the museum's own page,
  Smarthistory, a museum catalogue). When sources disagree, leave the fact out.
- Interpretations are marked as interpretations ("… diye okunur", "some read it as …").
- Turkish typography: ’ for apostrophes, “ ” for quotes, – for ranges.
