# Contract: Drafts, Layouts, Renders and Review

## 1. Structured message

The writer returns this and nothing else. Every output is built from it.

```json
{
  "headline": "Your wardrobe should fit your wall",
  "emphasis": ["fit your wall"],
  "support": "Made to your measurements in Karachi.",
  "body_points": [],
  "cta": "Send your room size",
  "caption": {"instagram": "...", "facebook": "...", "tiktok": "...", "youtube_shorts": "..."},
  "video_title": "...",
  "hashtags": ["..."],
  "alt_text": "...",
  "claims": [{"text": "Made in Karachi", "fact_id": "..."}]
}
```

- Each layout states the longest text for each field. The writer gets those limits before
  writing, so copy is written to fit, not cut to fit.
- Any number, price, date or superlative found in the text but absent from `claims` fails.
- `emphasis` must be an exact part of `headline`.

## 2. Layout registry

One JSON file read by dashboard, worker and video code: `packages/templates/registry.json`.

```json
{
  "family": "photo_hero",
  "variant": "lower_third",
  "formats": ["feed", "square", "story"],
  "needs": {"photo": "required", "min_width": 1080, "clear_area": "bottom"},
  "limits": {"headline": 42, "support": 90, "cta": 24},
  "suits": ["product", "listing", "service"],
  "scripts": ["latin", "arabic"]
}
```

### Launch families

| # | Family | Carries | Photo |
|---|---|---|---|
| 1 | Photo hero | Full-bleed photo, short line | Required |
| 2 | Framed product | Large framed photo, two-tone headline (from "Sweet Dreams") | Required |
| 3 | Shape window | Photo in a circle or arch with badge (from "Light Circle Frame") | Required |
| 4 | Type-led | Headline as the artwork | None |
| 5 | Big number | One figure, meaning, source | None |
| 6 | Myth and fact | Two contrasting halves | None |
| 7 | Steps or checklist | 3 to 5 short points | Optional |
| 8 | Comparison | Two columns, honest rows | Optional |
| 9 | News card | Headline, date, source | Optional |
| 10 | Price plate | Item, price, validity | Required |
| 11 | Spec grid | Photo and 3 to 6 details | Required |
| 12 | Quote or person | Portrait or quote with attribution | Optional |
| 13 | Screen frame | Product screenshot in a device | Required |
| 14 | Carousel story | Cover, body slides, closing slide | Mixed |

Existing templates map into families 1, 2, 3, 10, 11, 12 and 14. Weak ones are retired.

Added in December 2026. The registry (`packages/templates/registry.json`) is the full list.

| Family | Carries | Photo |
|---|---|---|
| Poster | 3 to 7 words as large as the page allows | None |
| Number poster | A figure that fills the page | None |
| Versus | Two halves, matching rows | None |
| Myth, crossed out | The myth struck through, the fact below | None |
| Bands | 3 to 5 steps, one coloured band each | None |
| Speech | A customer's words in a speech bubble | None |
| Chat | A customer's question and the answer | None |
| Photo trio | Three photos of one thing | Required, at least 2 |
| Ticket | A saving or a price, as a ticket | None |
| Tiles | Photo and words in a grid | Required |
| Strips | Full photo, each line on its own strip | Required |
| Front page | News set as a newspaper | Optional |

### Design rules for all layouts

- One focal point. Headline at least three times the size of supporting text.
- At 1080 px wide: headline 72 px or more, support 36 px, small print 26 px.
- Text over photos needs a clear area or a scrim, and at least 4.5:1 measured contrast.
- An empty field removes its element and the space closes up. Never an empty badge.
- Colours come by role (surface, text, accent), so any palette works. If a pair fails
  contrast, a tested alternative is used.
- Variety comes from family, crop, alignment, surface and scale, not random colours.

### Choosing a layout

Placement inside a layout follows [art-direction.md](./art-direction.md), which wins if the two
differ.

1. Remove layouts that cannot carry the content, photo, script or format.
2. Remove those that break repeat limits.
3. Score the rest: whether the photo shows the subject, time since last use, whether the last two
   posts were built the same way, an amount on record that can be the picture, and what this
   brand's reviewer and readers thought of the layout.
4. Choose at random among the top three, the better ones more often. Store the scores and seed.

### Making and comparing two designs

1. The writer proposes eight headlines. Those that break a rule or repeat a recent one are
   dropped, and a second model puts the rest in order.
2. Two finished designs are made, each with its own layout, colours and headline. A design that
   fails its measurements is replaced, at most twice.
3. The vision model sees both together, in a random order, scores each and names the better one.
4. A winner that scores below 3.5 gets one repair and is compared with its repair.
5. The scores are stored with the picture. A person still approves every post.

If the vision model is not available the first design is used. If only one design can be made, it
is used.

## 3. Render request

`POST /api/internal/render`, shared secret required.

```json
{
  "draft_version_id": "uuid",
  "layout": {"family": "photo_hero", "variant": "lower_third"},
  "content": {},
  "tokens": {},
  "outputs": [{"role": "feed", "width": 1080, "height": 1350}]
}
```

Returns one result per output: `url` (PNG master), `delivery_url` (JPEG, sRGB), size, and
`measured` (overflow, overlaps, smallest text, lowest contrast, failed images).
Repeating a request for the same version and output returns the stored result.

## 4. Checks before review

**Measured, must pass**: nothing clipped or overlapping, sizes and contrast met, all images
loaded, correct dimensions, key content inside the safe area, no unresolved placeholder, and
visible text equal to the intended text.

**Vision review**, scored 1 to 5 against the brief: hierarchy, photo treatment, balance,
brand fit, message match. It returns specific repairs from a fixed list: `shorten_headline`,
`change_variant`, `change_crop`, `change_photo`, `increase_contrast`, `change_surface`.

Measured failure: repair, at most twice, then discard. Low vision score: repair once, then
send to review with a visible note until the scorer is trusted (research.md, R4).

## 5. Reel scene list

```json
{
  "shape": "problem_fix",
  "voice": {"enabled": true, "language": "ur", "voice_id": "..."},
  "music": {"track": "...", "duck_db": -12},
  "scenes": [
    {"role": "hook", "on_screen": "...", "spoken": "...", "visual": {"asset_id": "...", "move": "push_in"}},
    {"role": "body", "on_screen": "...", "spoken": "..."},
    {"role": "end", "on_screen": "...", "cta": "..."}
  ],
  "tokens": {}
}
```

- Scene length is the longer of spoken time plus 0.3 s and reading time at 3 words per
  second, with a minimum of 1.5 s.
- The hook is on screen in the first second. 3 to 7 scenes, 7 to 45 seconds.
- Shapes: problem and fix, listicle, reveal, tour, myth and fact, news brief, how-to.
- `spoken` may be Urdu script while `on_screen` is Roman Urdu.
- Checks: first, middle and last frame of each scene, sound level, silence, length, size.

## 6. Dashboard actions

All need an operator session. Agent keys are refused here. Every request names its brand, and
a mismatch returns 404. Changes include `state_version` and return 409 if it is out of date.

| Action | Route | Notes |
|---|---|---|
| Edit | `POST /api/posts/:id/versions` | New version, new render, back to review |
| Another version | `POST /api/posts/:id/regenerate` | Scope: copy, layout, photo or all |
| Approve | `POST /api/posts/:id/approve` | Needs `content_hash`, time, platform options |
| Undo | `POST /api/posts/:id/undo` | Until publishing starts |
| Reject | `POST /api/posts/:id/reject` | Needs `reason_code` |
| Resolve unknown | `POST /api/publications/:id/resolve` | "It is live" or "It is not" |
| Pause all | `POST /api/publishing/pause` | Checked immediately before each send |

Approval makes a post eligible no sooner than 10 seconds later, so Undo is always real.
Discord approval uses the same rules and the same `content_hash`.
