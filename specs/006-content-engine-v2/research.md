# Research and Decisions: Content Engine v2

**Checked**: 2026-12-22. Platform rules change. Re-check anything marked * before building.
"Official" means the platform's own page. "Secondary" means a third-party article.

## 1. Comparable projects

| Project | License | What it does well | What we take |
|---|---|---|---|
| [Postiz](https://github.com/gitroomhq/postiz-app) | AGPL-3.0 | Calendar, per-network versions and previews, many networks | Ideas only: one message with per-platform variants, true previews. **Do not copy code** |
| [MoneyPrinterTurbo](https://github.com/harry0703/MoneyPrinterTurbo) | MIT | Topic, script, footage, voice, subtitles, music, render | The stage order, and saving each stage so it can be retried |
| [short-video-maker](https://github.com/gyoridavid/short-video-maker) | MIT | Scene list, voice, timed captions, Remotion | The scene format. Its README asks for at least 3 GB RAM and 2 vCPU, and is English only |
| [Remotion TikTok template](https://github.com/remotion-dev/template-tiktok) | None stated | Word-timed captions | Look only |

None of these combines brand facts, industry rules, visual self-checking and mandatory
approval. That combination is where SocialFTE can be different.

**Decision R1**: extend this codebase. Do not adopt or fork another product.

## 2. Automatic design quality

- **Paper2Poster** (NeurIPS 2025, [slides](https://neurips.cc/media/neurips-2025/Slides/121461.pdf)):
  a painter and commenter loop. Removing the visual commenter or the structured layout
  caused overflow, blank gaps and clutter.
- **VFLM** (CVPR 2026, [paper](https://openaccess.thecvf.com/content/CVPR2026/papers/Guo_Seeing_is_Improving_Visual_Feedback_for_Iterative_Text_Layout_Refinement_CVPR_2026_paper.pdf)):
  render, look, revise beat methods that only see code.
- **PosterCraft** ([paper](https://arxiv.org/html/2506.10741v1)): image and text feedback
  improved both content and style.

**Decision R2**: designed layouts filled with structured content, plus a look-and-repair
loop. The model picks from layouts and options. It does not write free-form page code,
because results would be less predictable and harder to keep on brand.

**Decision R3**: measured checks first (overflow, contrast, missing images), then a vision
model for taste. Measured checks are cheap and repeatable. At most two repairs.

**Decision R4**: do not trust the vision score until it is compared with the owner's
choices. Until agreement reaches 75% on 50 drafts, it can flag and rank, but only measured
faults and obvious breakage can discard a draft.

## 3. Sizes and safe areas

| Output | Size | Source |
|---|---|---|
| Feed post, carousel slide | 1080 x 1350 | [Secondary](https://opentoolslibrary.com/guides/instagram-post-size-2026-grid-reels-carousel) |
| Square | 1080 x 1080 | same |
| Reel, story, Short | 1080 x 1920 | same |

- The Instagram profile grid crops to about 3:4. A 4:5 post loses about 34 px per side.
- Secondary sources say Meta's API does not accept 3:4 images, so 4:5 is the safe choice*.
- No official organic safe area is published. Meta's ad guidance, as quoted by
  [secondary sources](https://ecommerce.socialee.in/instagram-post-size), is 14% top,
  35% bottom and 6% sides.

**Decision R5**: portrait 4:5 default. On feed images keep key content at least 60 px from
the sides. On vertical video keep it out of the top 270 px, the bottom 670 px, the left
65 px and the right 120 px. One master then suits Reels, TikTok and Shorts.

## 4. Platform rules

**Instagram** ([official](https://developers.facebook.com/docs/instagram-platform/content-publishing/), updated 20 Oct 2026)

- JPEG is the only supported image format.
- Carousels take up to 20 items, cropped to match the first.
- Alt text works for image posts, not reels or stories.
- The page gives two daily limits (secondary readers quote 100, and the carousel section
  says 50). Ask the account's own limit endpoint instead of hardcoding.
- Secondary sources report an AI-content flag and trial reels in the API*.

**Meta metrics** ([official list](https://developers.facebook.com/docs/platforminsights/page/deprecated-metrics))

| Retired | Use |
|---|---|
| `post_impressions` | `post_media_view` |
| `post_impressions_unique` | `post_total_media_view_unique` |
| `page_impressions` | `page_media_view` |
| `page_fans` | `page_follows` |
| Instagram `impressions`, `plays` | `views` (secondary) |

Meta also [announced](https://developers.facebook.com/blog/post/2026/02/18/introducing-graph-api-v25-and-marketing-api-v25)
that older Post and Page reach metrics were due to end in June 2026*.

**YouTube** ([official client docs](https://googleapis.github.io/google-api-python-client/docs/dyn/youtubeAnalytics_v2.reports.html)):
columns are dimensions first, then metrics. No data means `rows` is left out.

**TikTok** ([official](https://developers.tiktok.com/doc/content-sharing-guidelines))

- Before the audit, posts are private only, for up to 5 users in 24 hours.
- The person must choose the privacy level, with no default.

**Decision R6**: ask for TikTok privacy in review and store it with the approval. Show
"private only until TikTok approves the app" until then.

## 5. Voice, captions and render

- **Urdu voice**: Azure lists Pakistani Urdu voices (Uzma, Asad) with a free monthly
  allowance. ElevenLabs lists Urdu, but its free plan has no commercial license. Kokoro,
  as used by short-video-maker, is English only. All secondary
  ([1](https://www.sonexlabs.com/blog/urdu-ai-voice-agent-pakistan),
  [2](https://www.8frame.co/blog/best-free-ai-urdu-text-to-speech-2026)).
- **Roman Urdu** is a risk. Voices are trained on Urdu script, so the script must be
  written in Urdu script for the voice, and shown in Roman Urdu on screen.
- **Video length from content**: Remotion's `calculateMetadata()` sets duration and size
  from input ([docs](https://www.remotion.dev/docs/dynamic-metadata)).
- **Remotion license**: free for companies of up to three people. From four, automated
  rendering is US$0.01 per render with a US$100 monthly minimum
  ([secondary](https://useformato.com/is-remotion-free)).

**Decision R7**: keep Remotion and GitHub Actions. A swappable voice adapter, Azure first,
off until the owner has listened to samples. Captions come from the script text plus the
voice provider's word timings, not from transcribing our own audio.

## 6. Claims by industry

- **Health and beauty**: Meta's ad policy bars implying knowledge of a reader's condition.
  "Do you have diabetes?" fails, "New diabetes treatment available" passes
  ([secondary](https://primores.org/blog/meta-personal-attributes-policy)).
  Sources disagree on before-and-after images after a July 2026 rewrite.
- These are **ad** rules. We apply them to normal posts too, because posts get boosted.
- **Housing, jobs and credit** are special ad categories. Real estate and institute packs
  must avoid wording that prefers or excludes groups.

**Decision R8**: strict defaults. Before-and-after is off for health, and allowed for
beauty only with recorded consent and real, unedited results.

**Not researched**: Pakistani rules for medical advertising, property marketing and
education claims. A local professional should confirm them before health or real estate
brands go live.

## 7. Dashboard

The interface skills used for this spec agreed on: at least 44 px touch targets, 4.5:1
contrast, no more than five phone tabs, visible current location, undo over confirmation,
bulk actions, and a non-drag option for every drag. Their generated palette (teal and
orange) was rejected. The app should stay neutral so client artwork stands out.

**Decision R9**: neutral app theme, separate from client brand colours.

## 8. Free and small models

**Cloudflare Workers AI** ([official pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/)):
10,000 free neurons a day, reset at 00:00 UTC. On the free plan, calls fail after that.
Images per day below are **our calculation** for 1088 x 1360, from listed prices. The range
covers two ways part-tiles may be rounded.

| Model | Free images a day | License notes |
|---|---|---|
| FLUX.2 klein 4B | 42 to 68 | [Apache 2.0](https://github.com/black-forest-labs/flux2). Also edits images |
| FLUX.1 schnell | 104 to 173, at 1024 x 1024 | Cheapest. No size option found in its documented inputs |
| FLUX.2 klein 9B | about 6 | Weights are non-commercial. Hosted terms need checking |
| Leonardo Phoenix, Lucid Origin | 1 to 3, at 25 steps | Partner terms need checking |
| FLUX.2 dev | about 1, at 25 steps | Weights are non-commercial. Hosted terms need checking |

**Decision R10**: start with klein 4B. Two images per draft, less a 20% reserve, gives about 16 to 27 drafts a day
free, shared across all brands. The allowance is per Cloudflare account, not per brand.

**OpenRouter** ([official](https://openrouter.ai/collections/free-models)): free variants
allow 20 requests a minute and 50 a day, or 1,000 a day after buying US$10 of credit. Failed
attempts count. These are mainly text and vision models. Plan for image fallback to be paid.

**Desert Ant Labs** ([site](https://desertant.com/), [Eye](https://huggingface.co/desert-ant-labs/eye)):
small models that run on our own machine. Three correct points matter:

- They are **source-available, not open source**. Free below 100,000 monthly users per model,
  and [use by our own staff does not count](https://huggingface.co/desert-ant-labs/who/raw/main/LICENSE.md).
  That fits us.
- They do not generate images. **Eye** rates photos and finds faces, crops, sharpness and
  duplicates, which is what we need for choosing and cropping. It was
  [listed as beta](https://ai-tldr.dev/releases/desert-ant-labs-on-device-models) at launch.
- SDKs are Swift, Kotlin and JavaScript, so Eye runs beside the dashboard renderer, not in
  the Python worker. Word timing, filler removal and clip finding may help reels later.

**Subject cut-out** ([independent test](https://buffermint.com/articles/remove-background-browser-models), 8 images):
BiRefNet lite (MIT, 68 MB) scored about the same as the full model. IS-Net (Apache 2.0) was
over ten times faster than full BiRefNet, with slightly rougher edges. **Avoid RMBG 2.0**: it
is non-commercial, and it is the default inside the popular `rembg` tool, so the model must be
named explicitly.

**Text detection**: PP-OCR mobile models,
[Apache 2.0](https://rapidai.github.io/RapidOCRDocs/latest/en/model_licenses). Urdu accuracy
is not confirmed. For Urdu, compare the page's own text and use the vision model.

**Why placement is done by code**: layout research measures the same three faults the owner
named: covering the subject, unreadable text and overlap. In
[PosterO](https://openaccess.thecvf.com/content/CVPR2025/papers/Hsu_PosterO_Structuring_Layout_Trees_to_Enable_Language_Models_in_Generalized_CVPR_2025_paper.pdf)'s
tables, learned layout models still cover the subject far more than human designs do.

**Decision R11**: models describe the image, code places elements within hard limits, and the
finished render is measured. See contracts/art-direction.md.

**Not tested by us**: no model above has been run on this project's photos. T048 does that.

## 9. What reviewers should challenge

- The claim that planning improves quality more than new templates do. Phase 2 tests it
  first, on the current design range plus four new layouts.
- Size and metric facts marked *.
- The 75% agreement threshold in R4, which is a judgement.
