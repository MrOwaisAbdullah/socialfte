# Feature Specification: Content Engine v2

**Feature Branch**: `006-content-engine-v2` (not created yet, spec written on `master`)
**Created**: 2026-12-22
**Status**: Draft. Owner decisions D1 to D4 recorded 2026-12-22 (see plan.md)
**Input**: "Analyze the full project. It needs a lot of improvements: bug fixes,
variation, quality and aesthetic of posts, for different types of posts like digital
services, news, facts, SaaS, products, beauty, institutes, health, real estate, etc.
Also improve the UI, and the backend engine that will autonomously create good posts
and reels. Research, and write a complete spec."

**Companion documents**

| Document | What it holds |
|---|---|
| [audit.md](./audit.md) | Every defect found, with location, evidence level and fix |
| [research.md](./research.md) | Outside research, sources, and the decisions taken from it |
| [plan.md](./plan.md) | Technical design and phase order |
| [data-model.md](./data-model.md) | New and changed records |
| [contracts/](./contracts/) | Brief, vertical pack, render and review formats |
| [tasks.md](./tasks.md) | Ordered work list |

## Summary

Today the system picks a photo, picks the next template in a list, and writes a caption
to fit. Nothing decides what the post is about or why anyone would stop for it. That is
why output looks repetitive, and why it only works for furniture.

Version 2 reverses the order. It plans a topic, picks the format and layout that suit
it, writes structured copy, renders, looks at its own render, fixes or discards weak
work, then hands a small set of good drafts to a person. It learns from what the person
approves and from how posts perform.

**Human approval before publish stays. "Autonomous" in this spec means autonomous
creation, never autonomous publishing.**

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Nothing unsafe, broken or duplicated reaches the public (Priority: P1)

The owner can trust that only signed-in people control the system, that each approved
post is published once, to the right audience, and that the numbers shown are real.

**Why this priority**: Better content on top of these faults makes the damage larger.
Some controls are currently open to anyone who can reach the dashboard.

**Independent Test**: Run the P1 checks in [audit.md](./audit.md) against a staging
install. No content feature is needed.

**Acceptance Scenarios**:

1. **Given** a visitor who is not signed in, **When** they try to run a job, change a
   schedule or change settings, **Then** every attempt is refused and logged.
2. **Given** one approved post, **When** two publishing runs overlap, **Then** the post
   appears on the platform exactly once.
3. **Given** a publishing attempt whose outcome is unknown, **When** the next run
   starts, **Then** the post is held for a person to check, not sent again.
4. **Given** a credential with less than 7 days left, **When** a post is due, **Then**
   it is held with a clear reason.
5. **Given** a brand-new install, **When** setup is run from the documented schema,
   **Then** it completes without manual repair.
6. **Given** a post with known platform figures, **When** metrics are collected,
   **Then** each stored figure matches the platform, and missing figures show as missing.

---

### User Story 2 - The system proposes good posts without being asked (Priority: P1)

The owner opens the dashboard and finds a small, varied set of finished drafts. Each has
a clear subject, a reason for existing, and suits the brand's plan for the week.

**Why this priority**: This is the core request.

**Independent Test**: With one configured brand and 20 approved media items, let the
system run for seven days with no input. Review what it produced.

**Acceptance Scenarios**:

1. **Given** a brand with content pillars and a weekly target, **When** planning runs,
   **Then** the week has a dated plan whose mix is within 10 percentage points of the
   pillar shares.
2. **Given** a planned topic, **When** a draft is created, **Then** the visual headline,
   caption and call to action all express that one topic.
3. **Given** a draft in review, **When** the owner opens it, **Then** they see why it
   was made: pillar, angle, sources and template choice.
4. **Given** no suitable media for a topic, **When** drafting runs, **Then** the system
   uses a layout that needs no photo or asks for media. It never uses an unrelated photo.
5. **Given** a run that yields fewer drafts than planned, **When** it ends, **Then** the
   owner sees the shortfall and its reasons.

---

### User Story 3 - Posts look professionally designed and varied (Priority: P1)

Drafts look like the work of one good designer for that brand: clear hierarchy, strong
photo treatment, readable at phone size, and different from each other.

**Why this priority**: The owner named quality and aesthetics. The supplied good samples
(`Sample-posts/`) and bad samples (`post-problem.png`, `post-problem-2.png`) set the bar.

**Independent Test**: Render the fixed 60-brief test set. Two people score each render
blind, mixed with the supplied good samples.

**Acceptance Scenarios**:

1. **Given** any template and the longest allowed copy, **When** it is rendered,
   **Then** no text is clipped, overlapped, or below the minimum readable size.
2. **Given** missing optional information such as price or phone, **When** rendered,
   **Then** that element is absent and the layout still looks complete. No empty badge.
3. **Given** a render with a visible fault, **When** the system inspects it, **Then** it
   repairs it, or discards it after two repairs. The owner never sees it as ready.
4. **Given** nine consecutive drafts for a brand, **When** viewed as a grid, **Then** at
   least four layout families appear and no family is used twice in a row.
5. **Given** a discount, price, rating or statistic in a visual, **When** checked,
   **Then** it matches a fact the owner entered or a recorded source.
6. **Given** a photo with a clear subject, **When** text, icons, a badge or a button are
   added, **Then** none covers a face or a detail the buyer needs to see, and the subject is
   not cropped away.
7. **Given** a point such as delivery or warranty, **When** an icon is used, **Then** it
   matches the meaning, has a label, and shares one style with the others.

---

### User Story 4 - The system suits my industry (Priority: P2)

A clinic, a school, a SaaS firm, a salon, a property dealer, an agency, a shop or a news
page can each choose their industry and get suitable topics, layouts, tone and limits.

**Why this priority**: Explicitly requested, but it depends on Stories 2 and 3.

**Independent Test**: Configure one sample brand per vertical. Generate ten drafts each.
Someone who knows that field reviews them.

**Acceptance Scenarios**:

1. **Given** a brand with vertical "real estate", **When** drafts are made, **Then** they
   use listing details such as area, size and price, and contain no furniture language.
2. **Given** a health brand, **When** copy promises a cure, diagnoses the reader or
   claims a guaranteed result, **Then** the draft is blocked with the reason.
3. **Given** a news or facts post, **When** it reaches review, **Then** every factual
   claim shows a source, its publisher and its date.
4. **Given** a new vertical, **When** it is added, **Then** this needs only a new
   vertical pack, with no change to the engine.

---

### User Story 5 - Reels that tell a short story (Priority: P2)

The system makes vertical videos with a hook, a few scenes and an ending. They can have
voiceover, on-screen captions and music, and they carry the brand's own identity.

**Why this priority**: Reels are requested, and cost more to produce than stills.

**Independent Test**: Make one reel for each of five story shapes for two brands. Watch
them on a phone with sound on, then off.

**Acceptance Scenarios**:

1. **Given** an approved reel brief, **When** rendered, **Then** its length follows its
   script, between 7 and 45 seconds.
2. **Given** a reel watched on mute, **When** it ends, **Then** the viewer has
   understood the message from on-screen text.
3. **Given** a voiceover, **When** played, **Then** captions stay within 0.2 seconds of
   speech and music drops under the voice.
4. **Given** any platform's overlay buttons, **When** the reel is viewed, **Then** no
   key text or logo is covered.
5. **Given** a second brand, **When** its reel is rendered, **Then** nothing from the
   first brand appears.
6. **Given** a render that never finishes, **When** 30 minutes pass, **Then** it is
   marked failed with a retry option.

---

### User Story 6 - Review on a phone in minutes (Priority: P2)

The owner clears a day's drafts from a phone, sees each one as it will appear, and fixes
small things without starting again.

**Why this priority**: Human approval is mandatory, so review speed limits everything.

**Independent Test**: A person new to the product reviews ten drafts on a 375 px wide
phone with no help.

**Acceptance Scenarios**:

1. **Given** drafts awaiting review, **When** the owner opens the dashboard, **Then** the
   first screen is the review queue with large previews.
2. **Given** a draft, **When** the owner edits the headline or caption, swaps the photo
   or layout, or asks for another version, **Then** the preview updates and the original
   can be restored.
3. **Given** a rejection, **When** the owner picks a reason, **Then** the reason is
   stored and influences later drafts.
4. **Given** an accidental approval, **When** the owner taps Undo within 10 seconds,
   **Then** the draft returns to review and was never eligible to publish.
5. **Given** an approved post, **When** its content changes, **Then** it returns to
   review.
6. **Given** a keyboard or screen-reader user, **When** they review a draft, **Then**
   every action is available to them, including rescheduling.

---

### User Story 7 - The system improves from results (Priority: P3)

Over time, the mix shifts towards what this brand's audience and owner respond to, and
the owner can see why.

**Why this priority**: It needs correct metrics and enough history first.

**Independent Test**: Replay 60 past posts with known results and check the suggested mix.

**Acceptance Scenarios**:

1. **Given** at least 20 measured posts, **When** the weekly plan is made, **Then**
   stronger pillars, layouts and hooks are favoured, and 20% of slots still explore.
2. **Given** fewer than 20, **When** planning, **Then** the owner's shares are used
   unchanged, and the screen says there is not enough data yet.
3. **Given** any suggested change, **When** the owner opens it, **Then** they see the
   posts and numbers behind it, and can refuse it.

### User Story 8 - Run many brands from one dashboard (Priority: P1)

The operator, who works mostly alone with AI agents, runs several brands in one place.
Each brand has its own accounts, look, facts, plan, limits and budget.

**Why this priority**: The owner confirmed many brands. It changes how every record is
stored, so it must come before the new engine, not after.

**Independent Test**: Set up two brands with different industries and test accounts. Run
both through a full week together.

**Acceptance Scenarios**:

1. **Given** several brands, **When** the operator opens Review, **Then** they can see all
   brands together or one brand, and every draft clearly shows its brand.
2. **Given** a draft for brand A, **When** it is published, **Then** it can only go to brand
   A's connected accounts.
3. **Given** brand A is paused, over budget or has a broken account, **When** jobs run,
   **Then** other brands continue normally.
4. **Given** any draft for brand A, **When** its content is traced, **Then** no fact, photo,
   source, past caption or learned preference came from brand B.
5. **Given** an AI agent with its own access key, **When** it proposes topics or drafts,
   **Then** they enter the normal queue under its name. **When** it tries to approve,
   publish or read account credentials, **Then** it is refused.
6. **Given** a brand is archived, **When** jobs run, **Then** nothing is made or published
   for it, and its history remains.

### Edge Cases

- An AI-made image contains lettering, a fake logo, or malformed hands or objects: discard
  it and try again, at most twice, then use a photo-free layout.
- Two brands connect the same social account: warn, and require confirmation.
- The operator approves in the "all brands" view: the brand name sits beside the button.

- A story used as a source is corrected or removed after drafting: re-check sources when
  the post is due. If one is gone, hold the post.
- News goes stale: each news draft has an expiry. Expired drafts leave the queue.
- A caption mixes Urdu script and English: direction and font must be right for both.
- The uploaded photo is small, dark, has a watermark, or shows a face: flag it, exclude
  it from full-bleed layouts, and require recorded consent for identifiable people.
- The model provider is down or over budget: stop, keep finished drafts, tell the owner.
- A source web page contains text aimed at the AI: treat all fetched text as data.
- Every draft in a run fails quality checks: produce none, and explain.
- The owner does not review for a week: stop drafting at the queue limit.
- An event is sensitive (disaster, death, unrest): the owner can pause everything at once.
- Two people review the same draft: the second sees that it has already changed.

## Requirements *(mandatory)*

### Functional Requirements

**Safety and correctness**

- **FR-001**: System MUST refuse every state-changing or data-reading dashboard action
  from anyone not signed in, except explicitly listed signed callbacks.
- **FR-002**: System MUST refuse internal calls when the shared secret is missing or wrong.
- **FR-003**: System MUST publish each approved post at most once per platform.
- **FR-004**: System MUST hold a post whose publish outcome is unknown until a person
  resolves it.
- **FR-005**: System MUST NOT publish with less than 7 days of credential life left.
- **FR-006**: System MUST publish only the exact version a person approved.
- **FR-007**: System MUST apply daily limits and schedules in the brand's own time zone.
- **FR-008**: System MUST deliver media in a format each platform accepts.
- **FR-009**: System MUST NOT report a post as public when the platform kept it private.
- **FR-010**: System MUST store each performance figure under its correct meaning, with
  separate values at 24 hours and 7 days.
- **FR-011**: System MUST be installable from one schema source, and upgradable without
  losing data.
- **FR-012**: System MUST record every action in the audit log and `AGENT_LOG.md`.

**Planning**

- **FR-013**: Users MUST be able to define content pillars with target shares, weekly
  volume per platform and format, and preferred times.
- **FR-014**: System MUST produce a weekly plan of dated topics, each with a pillar,
  angle, format and goal.
- **FR-015**: System MUST draw topics from owner facts, offers and media, an occasions
  calendar, approved sources and past performance.
- **FR-016**: Users MUST be able to add, edit, pin, skip or reorder planned topics, and
  to request a post from a short prompt.
- **FR-017**: System MUST stop drafting when the review queue reaches its limit
  (default 15).

**Copy and facts**

- **FR-018**: System MUST write one structured message per draft, from which visual text,
  caption, alt text and each platform's variant are produced.
- **FR-019**: System MUST enforce the brand's language, tone, banned phrases and
  punctuation rules, including no em dashes, on every text field, visuals included.
- **FR-020**: System MUST tie every price, discount, date, statistic, rating, testimonial
  and result to an owner-entered fact or a stored source. Unsupported claims MUST be
  removed or the draft blocked.
- **FR-021**: News and facts posts MUST show their source to the reviewer and credit it
  in the post. Statistics and news claims MUST have two independent sources, or one
  primary source.
- **FR-022**: System MUST apply each vertical's claim rules, and require a stated
  reviewer role for health content.
- **FR-023**: System MUST keep to platform limits for length, hashtags and links.

**Visual quality and variety**

- **FR-024**: System MUST offer at least 12 distinct layout families across stills and
  carousels at launch, each with at least two variants.
- **FR-025**: System MUST take every colour, font, logo and contact detail from the brand
  profile. Readable contrast MUST be guaranteed for any palette.
- **FR-026**: System MUST produce portrait feed, square, vertical story and carousel
  outputs. Portrait is the feed default.
- **FR-027**: System MUST pick a layout by fit with content, photo and recent use, not by
  list order.
- **FR-028**: System MUST enforce the documented repeat limits (template 4, asset 10,
  caption similarity 0.85 within 30), counting drafts and approved posts as well as
  published ones.
- **FR-029**: System MUST check each render for clipping, contrast, missing elements,
  safe areas and overall quality before review, and repair or discard failures.
- **FR-030**: System MUST support carousels of 2 to 10 slides with a cover, a consistent
  body and a closing slide.
- **FR-031**: System MUST render English, Roman Urdu and Urdu script correctly.

**Media**

- **FR-032**: System MUST describe each media item in general terms (subject, setting,
  focus point, clear space, people, text), not only as furniture.
- **FR-033**: System MUST prefer the owner's media, then licensed stock with its license
  recorded. AI-made images are allowed (see FR-052 to FR-054). They never stand in for the actual product, property,
  patient or result, and are labelled.
- **FR-034**: System MUST validate the real type and size of each upload.

**Reels**

- **FR-035**: System MUST build reels from a scene list (hook, body, ending) with length
  driven by content.
- **FR-036**: System MUST offer voiceover, timed captions and ducked music, each optional.
- **FR-037**: System MUST detect stuck or failed renders and offer a retry.
- **FR-038**: System MUST produce a cover image for each reel that also works in the
  profile grid.

**Verticals**

- **FR-039**: System MUST ship packs for: retail products, digital services, SaaS, news,
  facts and education, beauty, institutes, health, and real estate.
- **FR-040**: Each pack MUST define pillars, story shapes, facts needed, tone, suitable
  layouts, claim rules and review requirements.
- **FR-041**: A brand MUST be able to combine a main vertical with extra content types,
  for example a clinic that also posts facts.

**Dashboard**

- **FR-042**: Dashboard MUST open on the review queue and work fully at 375 px width.
- **FR-043**: Users MUST be able to edit text, change media or layout, request another
  version, approve, schedule, reject with a reason, and undo.
- **FR-044**: System MUST preview each draft as each target platform will show it.
- **FR-045**: Calendar MUST use the brand's time zone, show planned and approved items,
  and allow rescheduling without dragging.
- **FR-046**: Users MUST be able to edit the complete brand profile and see sample posts
  update.
- **FR-047**: Dashboard MUST show system health: credential life, last job results,
  render status and monthly spend against a limit.
- **FR-048**: Users MUST be able to pause all publishing with one action.
- **FR-049**: Dashboard MUST meet WCAG 2.2 AA.

**AI-made images**

- **FR-052**: System MUST be able to create images for scenes, backgrounds and concepts, as
  a setting per brand.
- **FR-053**: AI-made images MUST contain no text, logo, price or contact detail. Those MUST
  be added separately by the layout, so they stay exact, editable and on brand. An image
  found to contain lettering MUST be discarded.
- **FR-054**: Where a real item is being sold, the item itself MUST come from a real photo.
  AI may create the setting around it. The reviewer MUST see that an image is AI-made, and
  the platform's AI label MUST be applied where required.

**Smart composition and icons**

- **FR-061**: System MUST identify, for every image, the subject and the details that must
  stay visible, and store them with the image.
- **FR-062**: System MUST place text, icons, badges and buttons so that protected details
  stay visible and nothing overflows, overlaps or leaves the safe area. The limits are in
  contracts/art-direction.md, and are measured on the finished image.
- **FR-063**: When copy does not fit, system MUST rewrite or re-lay it. It MUST NOT cut text
  off or shrink it below the minimum size.
- **FR-064**: System MUST support icons in stills, carousels and reels, from one approved
  family, chosen by meaning, each with a text label.
- **FR-065**: System MUST produce several candidates for each draft and pass on only the best
  one that meets every measured rule.

**Model choice**

- **FR-066**: System MUST use local and free models first, then paid ones within budget, in
  an order the owner can change.
- **FR-067**: System MUST apply the same quality limits to every model. It MUST NOT lower
  them to stay free.
- **FR-068**: System MUST only use models whose license allows commercial use, and record the
  license of each.

**Many brands**

- **FR-055**: Users MUST be able to add, edit, pause and archive brands, and switch between
  them or view all.
- **FR-056**: System MUST keep each brand's facts, media, sources, drafts, results, learning
  and accounts separate, and refuse any action that mixes two brands.
- **FR-057**: System MUST give each brand its own schedule, time zone, limits and budget,
  plus one overall budget.
- **FR-058**: System MUST process brands fairly, so one brand's backlog or failure does not
  stop the others.
- **FR-059**: System MUST store account credentials encrypted, and never show them again
  after entry.
- **FR-060**: AI agents MUST use their own revocable keys, limited to chosen brands. They
  can propose and draft. They cannot approve, publish, or read credentials.

**Learning and cost**

- **FR-050**: System MUST use approvals, rejection reasons, edits and results to adjust
  later plans, within limits the owner sets, and explain each change.
- **FR-051**: System MUST record cost per draft and stop at a monthly limit.

### Key Entities

- **Brand profile**: identity, language, contacts, time zone, visual tokens, vertical.
- **Vertical pack**: reusable rules and patterns for one industry.
- **Pillar**: a recurring theme with a target share.
- **Fact**: an owner-confirmed statement such as a price or offer, with validity dates.
- **Source**: an outside reference with publisher, date and the text relied on.
- **Brief**: one planned topic with angle, format, goal, facts and sources.
- **Draft**: a versioned piece of content made from a brief.
- **Rendition**: one rendered output of a draft for one format or slide.
- **Review decision**: who decided what, on which version, and why.
- **Publication**: one attempt chain to publish one version to one platform.
- **Measurement**: results for a publication at a fixed age.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 100% of attempts to control the system without signing in are refused.
- **SC-002**: Zero duplicate publications across 200 overlapping publishing attempts in test.
- **SC-003**: At least 70% of drafts are approved with no edit or a small text edit, over
  the last 50 drafts per brand.
- **SC-004**: On the 60-brief test set, reviewers score at least 80% of renders 4 of 5 or
  better, and none has clipped text, an empty element or an unreadable line.
- **SC-005**: In any nine consecutive drafts, at least four layout families appear.
- **SC-006**: 100% of prices, statistics and news claims in review link to a fact or source.
- **SC-007**: A person reviews ten drafts on a phone in under 5 minutes.
- **SC-008**: For seven days without input, the system fills at least 90% of planned slots
  with drafts that pass its own checks.
- **SC-009**: A new brand in a supported vertical goes from sign-in to first ten drafts in
  under 60 minutes, with no engineer.
- **SC-010**: At least 95% of reels complete without manual help. All failures are visible
  within 30 minutes.
- **SC-011**: Two brands' outputs share no name, colour, logo, contact or price in an
  automated leak check.
- **SC-012**: Stored metrics match the platforms' own figures for 20 sampled posts, within
  the platform's reporting delay.
- **SC-013**: With ten brands configured, one brand's failure causes no missed slot for the others.
- **SC-014**: 100% of cross-brand access attempts in test are refused.
- **SC-015**: On the test set, no render covers a face or named detail, crops more than 5% of
  the subject, or has overflowing text, icon or button.
- **SC-016**: Up to 15 drafts using AI images a day are made with no image-model charge.

## Scope

**In scope**: everything above, for Facebook, Instagram, TikTok and YouTube Shorts.

**Out of scope for this feature**: publishing without approval, paid ads management,
replying to comments or messages, new networks such as LinkedIn or X, avatar or
face-swap video, separate client logins, and billing. Client logins can be added later,
because every record already belongs to a brand.

## Assumptions

- **One install serves many brands**, run by one operator plus AI agents (owner decision).
  Clients do not log in themselves in this version.
- The existing brand becomes the first brand, with nothing lost.
- `CLAUDE.md` wins where documents disagree. Story reposts therefore also need approval,
  although `AGENTS.md` currently exempts them.
- Existing posts, assets and approved concepts are kept and migrated.
- News means sourced commentary for a brand's audience, not a breaking-news service.
- Vertical claim rules lower risk. They are not legal or medical advice.
- Numeric targets not found in project documents (for example 70% approval) are proposals
  for the owner to confirm, not measured baselines.

## Dependencies

- Platform approvals. TikTok keeps posts private until the app passes its audit.
- A voice provider for voiceover. Reels work without one.
- Remotion licensing: free up to three people, paid above that. See research.md.
- The owner supplies real facts, prices, media and consent.
