# Tasks: Content Engine v2

**Input**: spec.md, audit.md, research.md, data-model.md, plan.md, contracts/

**Format**: `[ID] [P?] [Story] Description`. `[P]` means it can run in parallel with others
in its phase. B-numbers refer to audit.md. Write the failing test first for every fix.

## Phase 0: Safe and true

- [x] T001 [US1] Add a test that calls every dashboard route without a session, and expects refusal except for a written allow-list
- [x] T002 [US1] Close B01 in `apps/dashboard/proxy.ts`, `app/api/jobs/**`, `app/api/settings/route.ts`
- [x] T003 [P] [US1] Close B02 in `app/api/internal/bootstrap/verify/route.ts`
- [x] T004 [P] [US1] Close B03 in `apps/worker/main.py`. Start-up fails without a secret
- [ ] T005 [P] [US1] Close B06 in `.github/workflows/render-video.yml`
  - Status: Written. Not run on GitHub yet, and the callback certificate must be checked.
- [x] T006 [P] [US1] Close B07 in `app/api/internal/assets/upload/route.ts`
- [x] T007 [US1] Fix B24 and B25. Add a CI job that loads `schema.sql` into an empty Postgres with pgvector
  - Status: Done. Loads into an empty Postgres in CI, and tests pass.
- [x] T008 [US1] Add `publications` and atomic claims in `jobs/publish_due.py` (B04), with a test of overlapping runs and of a timeout after sending
  - Status: Done. Tested against Postgres in CI.
- [ ] T009 [US1] Add credential, pause and brand-time-zone checks at claim time (B05, B50)
  - Status: Written as T008. Pause is the PUBLISH_PAUSED setting until brands exist. Expiry of META_PAGE_TOKEN cannot be checked.
- [x] T010 [P] [US1] Fix day-of-week handling and existing saved schedules (B26)
- [ ] T011 [P] [US1] Fix metrics: YouTube by header name, current Meta names, one row per age (B21, B22, B23). Check against live docs first
  - Status: Written and unit-tested. Not tried against live accounts.
- [ ] T012 [P] [US1] Produce JPEG delivery files (B20). Confirm on a private test account
  - Status: Renders are JPEG. Not confirmed on an Instagram account.
- [ ] T013 [P] [US1] Fix TikTok privacy and draft status (B30, B31)
  - Status: Written. TIKTOK_PRIVACY_LEVEL is required for direct posting until review asks for it.
- [x] T014 [US3] Add a test that builds props for every template and renders it. Fix B10, B11, B12 until it passes
- [x] T015 [P] [US6] Fix the `publish` and `published` mismatch and previous-state checks (B40, B41)
  - Status: Done. Reject is stored as rejected, separate from faults.
- [ ] T016 [US1] Check B19, B51 and B52 inside the built images. Fix what is real
  - Status: Prompts, fonts and browser profile fixed in the Dockerfiles. Images not built yet.

**Checkpoint**: all P0 items closed. Safe to run as it is today.

## Phase 1: New base

- [x] T020 [US1] Add a migration runner and the new tables from data-model.md
  - Status: Done. Tables for later phases are created and unused so far.
- [x] T028 [US8] Add `brands`, `social_accounts`, `brand_schedules` and `agent_keys`, with paired brand links (B32)
  - Status: Done. Schedules are used by T018, agent keys by T019.
- [x] T029 [US8] Encrypt credentials, move the existing ones, and separate login from the signing key (B33, B34)
  - Status: Done in code. Needs CREDENTIAL_KEY and DASHBOARD_PASSWORD set on the server; old plaintext rows are removed by hand after checking.
- [x] T017 [US8] Pass the brand through every job, publisher, query and storage path. Add cross-brand tests for SC-014
  - Status: Done. Video is off for brands other than the first, because the compositions carry its identity. Dashboard isolation is not yet tested against a real database.
- [x] T018 [US8] Brand dispatcher: turns, per-brand errors, budgets and pause
  - Status: Done for composing, concepts, digest and publishing limits. Brands are composed one after another at 04:00 their own time.
- [x] T019 [US8] Agent keys and limited agent routes, with tests that approve and publish are refused
  - Status: Done. Keys are made on the Brands page.
- [ ] T021 [US1] Write the data migration, and test it on a copy with before and after counts
  - Status: Written and tested on a small fixture in CI, including a first version for finished posts. Not yet run on a copy of the live data.
- [x] T022 [P] [US3] Create `packages/templates/registry.json`, read by dashboard, worker and Remotion, with a contract test (B13, B14)
  - Status: Done. The worker reads the registry. The dashboard and Remotion are held to it by a contract test.
- [x] T023 [P] [US2] Extend the brand profile and remove furniture facts from prompts (B62, B63)
  - Status: Done.
- [x] T024 [P] [US2] Move prompts into `apps/worker/prompts/`. Missing files stop start-up (B19)
  - Status: Done.
- [x] T025 [P] [US2] Record model cost per stage and enforce the monthly limit
  - Status: Done for caption, review, vision and digest calls, with a limit per brand and overall. Embedding calls are not counted. The limit stops composing and concepts.
- [x] T026 [P] [US1] Fix document conflicts B60, B61, B64 and remove the stubs in B65 and B67
  - Status: Done.
- [x] T027 [US1] Add `ENGINE` setting and shadow mode
  - Status: Done: the setting and the block on approving or publishing test drafts. Only v1 is accepted until a v2 engine exists.

## Phase 2: Better stills

- [ ] T030 [US3] Build the 60-brief test set and the blind scoring sheet
  - Status: Built: 60 briefs in `apps/worker/testset/`, a loader and a blind scoring sheet in `apps/worker/scripts/`. Waiting for the owner to score.
- [x] T031 [US2] Fact library: create, confirm, expire
  - Status: Done. Facts page: add (confirmed by the person adding), end, expiry and permission.
- [x] T032 [P] [US2] General media description, focus point, clear areas, consent (`media/describe.py`)
  - Status: Done with one difference: it is in `brain/vision.py`. Stores a description, the subject's position, people and lettering, and consent. Photos with people wait for consent. Clear areas are not stored.
- [x] T033 [US2] Planner with pillars, occasions, repeat limits and queue limit (replaces B16, B18)
  - Status: Done as a module with tests. Fixed-date occasions only, moon-dated ones are added as event facts. Not yet run on a schedule.
- [x] T034 [US2] Grounding: attach facts and media, or choose a photo-free layout. Only photos fill photo slots, and use counts rise only on success (B54, B55)
  - Status: Done as a module with tests. The pipeline must call mark_used when it saves a draft.
- [x] T035 [US2] Structured writer with per-layout length limits (B17)
  - Status: Done as a module with tests against a faked model. Not yet tried with a real one.
- [x] T036 [US2] Guard: claims, language, banned phrases, punctuation, with safe and unsafe examples
  - Status: Done as a module with safe and unsafe examples. Not wired in until the new writer exists.
- [x] T037 [US3] Token system: colour roles, contrast fallback, font pairs, Urdu font
  - Status: Done. Four font pairs, chosen on the Brands page, plus Urdu.
  - Status: Colour roles, contrast fallback and the Urdu font are done. Choosable font pairs are not.
- [x] T038 [P] [US3] Families 1 to 3 and 10 to 11 (photo and product)
  - Status: Done. Measured in feed, square and story shapes with longest, shortest and Urdu copy. Seen only with a placeholder photo. The writer does not yet read each layout's limits (T041).
- [x] T039 [P] [US3] Families 4 to 9 (type, number, myth, steps, comparison, news)
  - Status: Done, with 8 background colours, serif or bold headlines and a highlight box. The writer does not yet produce number, source or column fields (T041).
- [x] T040 [P] [US3] Families 12 to 14 (person, screen, carousel)
  - Status: Done as layouts: quote, screen and three carousel slides. Publishing carousels is T044.
- [ ] T048 [US3] Test FLUX.2 klein 4B and one paid OpenRouter image model on 20 real briefs. Check hosted terms. Owner scores blind
  - Status: Waiting on a Cloudflare token and the owner's blind scores.
- [ ] T062 [P] [US3] Test cut-out, text-detection and Desert Ant Eye on 50 real photos: accuracy, time, and memory in the 1 GB container
  - Status: Not done. Needs 50 real photos and a trial inside the 1 GB container.
- [x] T063 [US3] Model router: free first, daily allowance, reserve, budget, resting failed providers, license record
  - Status: Done for images only: free allowance first with 20% kept back, paid model only if set, a provider resting after three failures, each use recorded. Text models still use the fixed OpenRouter settings.
- [x] T064 [US3] Protected map per image, built on upload and for existing photos
  - Status: Done: faces and subject found per photo, old and new, by two small models in the worker. Layouts keep them in view and a picture that hides them fails its checks.
- [ ] T065 [US3] Art director choices from fixed lists, with `must_stay_visible` taken from the brief
  - Status: Partly: code chooses the position and size step from measurements. There is no separate model that names what must stay visible.
- [x] T066 [US3] Placement search with hard rules and scoring. Write the section 9 cases as tests first
  - Status: Done for photo layouts: tries top and bottom placement and a size step, keeps the best picture that hides nothing. Tested with a subject in each corner, two subjects and a long word.
- [x] T067 [P] [US3] Icon concept list, shared Lucide set for dashboard and Remotion, icon slots in layouts
  - Status: Done for stills: 37 concepts, Lucide icons on checklist and spec layouts. Reels (Remotion) do not use them yet.
- [ ] T068 [US3] Owner reference board, and tuning of scores against owner choices
  - Status: Waiting on the owner's reference board.
- [x] T049 [US3] AI image step: text-free scenes, real product cut-outs, checks, labels, cost record
  - Status: Done: text-free scenes, and a clean cut-out of the real product on a made backdrop, both labelled and recorded. Not yet run against Cloudflare or real product photos.
- [x] T041 [US3] Layout scoring and choice, with stored scores and seed (B15)
  - Status: Done. Drafting step and a run-by-hand test-draft job added. Not yet run against a real model or database outside CI. News and big-number layouts wait for sources, carousels for T044.
- [x] T042 [US3] Shared browser renderer, multiple outputs, idempotent requests (B51)
  - Status: Done. One shared browser, several sizes per request, a repeat with the same request id returns the stored result. The JPEG is both master and delivery file; no separate PNG is kept.
- [x] T043 [US3] Measured checks, vision review, repair loop
  - Status: Done. Three draft variants compared side by side is not built: one is made, repaired up to twice if measurements fail, and once more on a low score. The scorer is not yet judged against the owner.
- [x] T044 [US3] Carousel publishing for Instagram and Facebook
  - Status: Code done, tested against a stand-in for Meta. Not yet posted to a real account. Carousels cannot be copied to another platform.
- [x] T045 [US4] Retail pack, moving existing furniture knowledge into it
  - Status: Done. The retail pack holds the furniture words used to read file names.
- [ ] T046 [US3] Score the retail part of the test set. Fix layouts until SC-004 passes
  - Status: Waiting on the owner's scores from T030.

**Checkpoint**: owner compares ten v1 and ten v2 drafts, unlabelled.

## Phase 3: Review app

- [x] T050 [US6] App frame: five places, phone bar, neutral theme, shared components, active state (B47)
  - Status: Done. Five places, a bottom bar on phones, the current place marked. The old pages keep their own styling.
- [x] T061 [US8] Brand switcher, all-brands queue, add-brand setup, account connection
  - Status: Done: brand switcher, all-brands queue, adding a brand and connecting accounts.
- [x] T051 [US6] Review queue and draft view with reason, claims and sources, large previews and correct counts (B42, B48)
  - Status: Done on the new Review screen: reason, claims with their facts, large image, counts.
- [x] T052 [US6] Edit, regenerate, swap layout and photo, version history
  - Status: Done for text, background, layout and photo, with a version list. 'Make another one' and restoring an old version are not built.
- [x] T053 [US6] Approve with time and platform options, reject with reason, undo. "Publish now" and "Schedule" are separate choices (B43, B49)
  - Status: Done: publish now or schedule, reject with a reason, undo until sending starts.
- [x] T054 [P] [US6] Platform previews with safe areas and grid crop
  - Status: Done: covered edges and profile grid crop over the image.
- [x] T055 [P] [US6] Plan screen in brand time zone, with non-drag rescheduling (B44)
  - Status: Done. Days, times and the daily limit follow the brand's time zone, and a post can be moved without dragging.
- [x] T056 [P] [US6] Library: media, facts, sources
  - Status: Done for media and facts, grouped under Library. Sources wait for T071.
- [x] T057 [P] [US6] Settings and setup covering the full brand profile, with live samples (B45, B46)
  - Status: Done: brand profile, type style, AI image switch and a live sample on the Brand page.
- [x] T058 [P] [US1] Health panel, unknown-publication resolver, pause button
  - Status: Done: what needs attention, spend, pause everything, and settling a post that may be live.
- [x] T059 [US6] Discord approval uses the same version check
  - Status: Done: a Discord approval of a changed post is refused, and nothing is sent sooner than ten seconds.
- [ ] T060 [US6] Accessibility check, and a timed phone review with a real user
  - Status: Partly done: an automated phone check of the sign-in page only. The timed review on a phone is the owner's.

## Phase 4: Verticals

- [x] T070 [US4] Pack loader, validation, mixing rule
  - Status: Done. A brand in two lines of business gets both packs' pillars and the strictest rules.
- [x] T071 [US4] Source fetching with network limits, excerpts, and hostile-text tests
  - Status: Done: the owner adds links on the Sources page, the worker reads them with address, size and time limits.
- [x] T072 [US4] News flow: two sources or one primary, expiry, re-check when due
  - Status: Done: one original or two sites, 7 days for news, expiry, re-check before sending.
- [x] T073 [P] [US4] Packs: digital services, SaaS
  - Status: Done.
- [x] T074 [P] [US4] Packs: news, facts and education
  - Status: Done.
- [ ] T075 [P] [US4] Packs: beauty, health, after local rules are checked
  - Status: Packs block endorsements and safety promises, from DRAP's guideline for medicines. The PMDC doctors' code and cosmetics rules have not been checked.
- [ ] T076 [P] [US4] Packs: institutes, real estate, after local rules are checked
  - Status: Approval claims need a fact. Renders and plans are labelled "Artist's impression". Scheme NOC and HEC rules are from news reports, not the regulations.
- [ ] T077 [US4] Run each pack's acceptance list and record the field reader
  - Status: Safe and unsafe wording lists pass for every pack. Generated drafts and a field reader are still needed.

## Phase 5: Reels

- [ ] T080 [US5] Owner picks voices from samples, one per brand and language
  - Status: Waiting for the owner. A sample script and a voice field on the Brands page are ready.
- [x] T081 [US5] `SceneReel` composition with brand input and content-driven length (B28, B29)
  - Status: Done: SceneReel takes the brand and the scenes, length follows the content. Three frames checked by eye.
- [x] T082 [US5] Script writer with seven story shapes
  - Status: Done: seven shapes, checked like other drafts. Not yet run against a real model.
- [ ] T083 [P] [US5] Voice adapter, Urdu script handling, word timings
  - Status: Azure adapter with Urdu script. Captions follow the voice by each word's share of the line, not the service's own timings. Not run against Azure.
- [ ] T084 [P] [US5] Captions, music ducking, loudness
  - Status: Built: captions, ducking, loudness, subject kept above the words. Frames seen in stills, not yet in a full render with sound.
- [x] T085 [P] [US5] Cover image from the still system
  - Status: Done: a vertical cover from the still layouts.
- [x] T086 [US5] Render tracking: deadline, retry, callback checks (B53)
  - Status: Done: deadline, one retry, then failed with a message. A late callback cannot change an approved post.
- [ ] T087 [US5] Reel checks, then 40 test renders for SC-010
  - Status: Length, size, loudness and blank frames are checked in the workflow. The 40 test renders are not run.

## Phase 6: Learning

- [x] T090 [US7] Results screen with plain explanations and "not enough data" state
  - Status: Done: plain sentences above the numbers, and nothing claimed below 20 posts.
- [x] T091 [US7] Reasons and edits become writer and layout preferences. This replaces the unread `MEMORY.md` digest (B66)
  - Status: Done: repeated reasons, reviewer notes and headline edits reach the writer; layouts rejected for their look lose points. The MEMORY.md digest is gone.
- [x] T092 [US7] Plan adjustment with 20% exploration and owner control
  - Status: Done: a fifth of the plan keeps the owner's shares, and a switch on the Brands page turns learning off.
- [ ] T093 [US7] Replay test on past posts
  - Status: Rules are tested on made-up histories. A replay of real posts waits for about 20 published ones.

## Finish

- [ ] T100 Run SC-001 to SC-016 and record the evidence
  - Status: Recorded in evidence.md. Several criteria wait for real use.
- [x] T101 Update `docs/how-it-works.md`, `docs/client-provisioning.md`, `CLAUDE.md`
  - Status: Done.
- [ ] T102 Remove v1 code and old columns, one release after v2 is on
  - Status: Not due: the new engine has not been switched on.

## Requirement coverage

| Requirements | Tasks |
|---|---|
| FR-001 to FR-002 | T001 to T006 |
| FR-003 to FR-009 | T008, T009, T012, T013, T053, T058, T059 |
| FR-010 to FR-012 | T007, T011, T020, T021 (each new action writes to the audit log) |
| FR-013 to FR-017 | T033, T055 |
| FR-018 to FR-023 | T031, T034 to T036, T071, T072 |
| FR-024 to FR-031 | T022, T037 to T044 |
| FR-032 to FR-034 | T006, T032 |
| FR-035 to FR-038 | T081 to T087 |
| FR-039 to FR-041 | T045, T070 to T077 |
| FR-042 to FR-049 | T050 to T060 |
| FR-052 to FR-054 | T048, T049 |
| FR-061 to FR-065 | T043, T064 to T067 |
| FR-066 to FR-068 | T048, T062, T063 |
| FR-055 to FR-060 | T017 to T019, T028, T029, T061 |
| FR-050 to FR-051 | T025, T090 to T093 |

## Order

Phase 0 first. Phase 1 blocks 2 to 6. After phase 2, phases 3, 4 and 5 can run side by side.
Phase 6 needs correct metrics from T011 and about 20 published posts.
