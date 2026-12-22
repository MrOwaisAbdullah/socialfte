# Contract: Art Direction

How the system decides what goes where, so nothing overflows, nothing important is hidden,
and every post has a clear focal point.

**Principle**: models understand the picture, code does the placing, measurement has the
final word. No model's opinion can pass a layout that fails a measurement.

```
photo or AI image
   → SEE      what is the subject, what must stay visible, where is it calm
   → PLAN     which layout, crop, icons and emphasis suit the message
   → PLACE    try many positions in code, keep only legal ones
   → RENDER   top 3 candidates
   → MEASURE  the real pixels and real text boxes
   → CHOOSE   best candidate, or repair, or discard
```

## 1. See: the protected map

Built once per image and stored with it, so it costs nothing on reuse.

| Layer | How | Rule |
|---|---|---|
| Subject outline | Small cut-out model | Protected |
| Faces and hands | Small photo model, vision model as second check | Protected, never cropped through |
| Named details | Vision model answers "what must a buyer see here?" from the brief, for example headboard, legs, screen, view | Protected |
| Existing lettering and logos | Text-detection model | Owner photo: protected or flagged. AI image: discard |
| Calm areas | Edge density and brightness variation, plain image maths | Preferred for text |
| Best crops | Photo model suggestions for 4:5, 1:1 and 9:16 | Candidates only |

If the subject outline is uncertain (covers under 3% or over 85% of the image, or disagrees
with the vision model), full-bleed layouts are not allowed for that image. A framed layout,
where text never touches the photo, is used instead.

## 2. Plan: choices, not coordinates

The art-direction model returns choices from fixed lists. It never returns pixel positions.

```json
{
  "layout_family": "framed_product",
  "mood": "calm",
  "surface": "dark",
  "focal_point": "subject",
  "emphasis": ["fit your wall"],
  "must_stay_visible": ["headboard", "left side table"],
  "icons": [{"for": "Free delivery", "concept": "truck"}],
  "avoid": ["badge"]
}
```

## 3. Place: search with hard rules

For the chosen family, code tries combinations of crop, text block position, alignment and
size step. Each combination is thrown away if any hard rule fails.

**Hard rules**

| Rule | Limit |
|---|---|
| Text, icon, badge or button over the protected area | None on faces and named details. At most 2% of the subject outline |
| Subject visible after cropping | At least 95%, unless the layout is a deliberate close-up |
| Text outside its box or the canvas | None, measured with the real font |
| Gap between separate elements | At least 24 px at 1080 px wide |
| Canvas margin | At least 60 px, plus platform safe areas |
| Text contrast | At least 4.5:1, measured on the actual pixels behind the text |
| Minimum sizes | Headline 72, support 36, small print 26, icon 40 px |
| Lines | Headline at most 3, no single-word last line, no word broken |
| Button | One only. Text on one line, with at least 24 px side padding |

**When copy does not fit**, in this order: rebalance the lines, step down one size, try
another variant, ask the writer for a shorter line, change family. Text is never cut off,
squeezed or shrunk below the minimum.

**Scoring the legal ones** (starting weights, tuned on the test set):

| Factor | Weight |
|---|---|
| Clear order: headline, subject, action | 30 |
| Subject size and placement | 25 |
| Balance and alignment to the grid | 20 |
| Useful empty space | 15 |
| Difference from recent posts | 10 |

## 4. Icons

- One family for posts, videos and dashboard: **Lucide**, already used in
  `packages/remotion`. Line icons, one stroke width per post.
- Icons come from an approved concept list (for example `delivery → truck`,
  `warranty → shield-check`). The model picks a concept, code picks the icon. An unknown
  concept means no icon, never a guess.
- An icon must explain something: a feature, step, contact or detail. None as decoration.
- At most 5 per image, and 1 per point. All the same size, aligned to the first line of text.
- Every icon has a text label beside it. Meaning never depends on the icon.
- Platform and payment logos are not icons. They come from an approved brand-asset folder.
- Medical, religious and national symbols are allowed only when an owner fact supports them.
- No emoji as icons, because they look different on each system.

## 5. AI images

- The prompt is built from parts: subject, setting, light, camera, colours from the brand,
  and **where to leave empty space**, taken from the chosen layout.
- The layout is chosen first. The image is then made to fit it, not the other way round.
- Real products are cut out and placed on the scene, with a contact shadow and matched
  light. After placing, the product's pixels are compared with the original to prove it was
  not altered.
- Two images per draft, then the better one continues. Each is checked for lettering, false
  logos, broken anatomy or objects, empty space in the right place, and sharpness.
- Prompts contain no client secrets, customer names or patient details.

## 6. Which model runs

Every job goes through one router. The order is a setting. Quality limits are the same for
every provider: **a free model that fails the checks is a failure, not a saving**.

| Job | First | Then | Last |
|---|---|---|---|
| Subject cut-out | Local, BiRefNet lite or IS-Net | Local, the other one | Framed layout |
| Photo quality, faces, crops | Local, Desert Ant Eye (trial) | Vision model | Framed layout |
| Lettering in image | Local, PP-OCR mobile | Vision model | Discard image |
| Scene images | Cloudflare FLUX.2 klein 4B, free allowance | Wait for the daily reset if the post is not urgent | OpenRouter image model, within budget |
| Copy, planning, visual review | Free model that has passed the test set | Current OpenRouter models, already connected | Stop and tell the owner |

- The router tracks free use per day. Cloudflare resets at 00:00 UTC, which is 05:00 in
  Karachi, so daily drafting starts after that.
- It keeps a reserve of 20% for edits the owner asks for.
- It records provider, model, version, cost and result for each job. A provider that fails
  three times in a row is rested for 15 minutes.
- Local models run one at a time and are unloaded after use, because the worker has 1 GB.

## 7. Final measurement

Run on the finished render, never on the plan:

1. Read every text, icon and button box from the page. Check overflow, overlap and margins.
2. Lay the protected map over the render. Check cover and crop limits.
3. Measure contrast on real pixels.
4. Read the image back with text detection. It must match the intended words.
5. View at 360 px wide, as on a phone. The headline must still be read correctly.
6. Vision review: compare the 3 candidates side by side, which is more reliable for a model
   than giving one image a score.

Steps 1 to 5 must pass. Step 6 picks the winner.

## 8. The quality bar

"Award-winning" is judged by people, with a repeatable method:

- A reference board per vertical, at least 20 strong posts the owner likes, **used for
  judging and never copied**.
- Blind scoring from 1 to 5 on: stops the scroll, clear message, craft, brand fit.
- Launch target is SC-004. A layout averaging under 4 is fixed or removed.
- Owner choices feed the scoring weights, so taste improves with use.

## 9. Test cases that must pass

Longest and shortest copy. One very long word. Urdu, and Urdu mixed with English. Subject in
each corner, and filling the frame. Two subjects. Subject the same colour as the background.
White, black and busy photos. Transparent or glass product. A face near the edge. Missing
price, logo or button. Five icons with long labels. Every family in every size.
