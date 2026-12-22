# Implementation Plan: Content Engine v2

**Spec**: [spec.md](./spec.md). **Date**: 2026-12-22. **Status**: proposed, nothing built.

## Approach

Keep the stack: Next.js dashboard, Python worker, Neon Postgres, R2, Puppeteer stills,
Remotion on GitHub Actions. Replace the middle, which is how content is decided and made.

```
facts, media, calendar, sources, results
        │
   1 PLAN      weekly topics by pillar          (new)
        │
   2 GROUND    attach facts, sources, media     (new)
        │
   3 WRITE     one structured message           (replaces caption + headline)
        │
   4 GUARD     claims, language, vertical rules (new)
        │
   5 DESIGN    choose layout by fit             (replaces list order)
        │
   6 RENDER    still, carousel or reel
        │
   7 INSPECT   measured checks, vision review   (new) ──repair, max 2──► 3 or 5
        │
   8 REVIEW    a person approves one version
        │
   9 PUBLISH   once per platform                (rebuilt)
        │
  10 LEARN     measure, adjust, explain         (rebuilt) ──► 1
```

Each stage saves its result, so a failure resumes from that stage and does not pay for
earlier ones again. Stages are ordinary code calling a model where judgement is needed.
There is no free-roaming agent, which keeps cost and behaviour predictable.

## Key design choices

| Choice | Why | Rejected |
|---|---|---|
| Fixed pipeline | Testable, bounded cost | One agent with many tools |
| Designed layouts filled with typed content | Reliable quality. AI may supply the picture, never the words | Model-written page code. Image models drawing text |
| Packs as data files | New industry without engine changes | If-statements per industry |
| Postgres rows as the queue, with claims and leases | Already have Postgres. Low volume | Adding Redis, Celery or Temporal |
| One registry for all layouts | Ends the mismatch behind B13 and B14 | Three hand-kept lists |
| Fetched text is data only, no tools during ground and write | Stops web pages instructing the system | Trusting source text |

## Components

**Worker**

```
apps/worker/
  engine/     planner.py ground.py writer.py guard.py designer.py inspector.py pipeline.py
  verticals/  retail.yaml saas.yaml health.yaml ...
  sources/    fetch.py feeds.py
  media/      describe.py voice.py
  publishing/ claim.py dispatch.py
  prompts/    writer.md planner.md inspector.md   (inside the image, fixes B19)
  db/migrations/
```

`compose_batch.py` and `create_concepts.py` retire when the engine takes over. Publishers
stay, behind `publishing/`.

**Source fetching**: approved feeds and pages only, with no private network addresses, size
and time limits, and robots rules respected. Store a short excerpt and link, never a full
article.

**Rendering**: one long-lived browser with a separate context per render, and at most two at
once because the container has 1 GB. Fonts are bundled, including an Urdu face. Production
renders use the same fonts as local ones.

**Remotion**: one `SceneReel` composition driven by the scene list, with length from
`calculateMetadata()`. Brand values arrive as input. Square compositions BentoGallery,
CardConverge, DetailFocus, LifestyleFrame, ProductSplit, PromoHighlight and ShaderDissolve
are rebuilt as vertical scene types or retired.

**Models**: names stay in settings. Use the cheaper text model for drafting and a stronger one
for planning and claim checks. Current models are the starting point. Change them only after
comparing on the test set. Record cost per draft from the first phase.

## Dashboard

Five places, in a bottom bar on phones and a sidebar on desktop:

| Place | Purpose |
|---|---|
| **Review** (home) | Queue with one large preview, caption, reason, claims, and Approve, Edit, Reject |
| **Plan** | Week and month, planned topics and scheduled posts, quick request box |
| **Library** | Media, facts and offers, sources |
| **Results** | What worked, by pillar, layout and format, in plain sentences with the numbers |
| **Settings** | Brand, accounts, limits, jobs, health |

- **Phone review**: preview fills the width. Actions sit in a fixed bottom bar, at least
  44 px high. Swiping is optional, and buttons always exist.
- **Desktop review**: list on the left, preview in the centre, details on the right. Keys:
  `A` approve, `E` edit, `R` reject, `J` and `K` to move.
- **Editing**: changes show in a live preview using the same layout code as the renderer. The
  final render follows on save.
- **Look**: neutral greys, one accent, system-like sans text, no client colours in the app
  frame. Client artwork is the only strong colour on screen.
- **States**: every screen has loading, empty, error and "nothing to do" designs. Pop-ups are
  replaced by inline messages and Undo.
- **Status words**: Needs review, Scheduled, Publishing, Published, Needs attention, Rejected.

## Phases

Each phase ships on its own and can be stopped after.

| Phase | Result | Stories | Gate to continue |
|---|---|---|---|
| 0. Safe and true | Security, single publish, valid schema, right metrics, crash fixes | 1 | All P0 closed. Tests render every template |
| 1. New base | Many brands, encrypted accounts, migrations, versions, registry, prompts shipped | 1, 3, 8 | Old posts intact after a trial migration. SC-014 passes |
| 2. Better stills | Planner, writer, guard, designer, inspector, 14 families, retail pack | 2, 3 | SC-004 on the retail part of the test set |
| 3. Review app | Review-first dashboard, editing, undo, Plan, Library | 6 | SC-007 with one real user |
| 4. Verticals | Remaining eight packs, sources, news flow | 4 | Each pack passes its acceptance list |
| 5. Reels | Scene reels, voice, captions, covers | 5 | SC-010 over 40 renders |
| 6. Learning | Results screen, plan adjustment | 7 | 20 or more measured posts |

Phase 0 should ship even if the rest is not approved.

**Rollout**: a setting, `ENGINE=v1|v2`, per install. V2 first runs in shadow, producing
drafts marked "test" that cannot be published. Rollback is switching the setting. Migrations
only add in the first release, and old columns go one release later.

## Testing

| Level | What |
|---|---|
| Unit | Guard rules, layout scoring, claim matching, time zones, state changes |
| Contract | Brief schema, pack files, registry against dashboard and Remotion |
| Database | Fresh install, migration from a copy, overlapping publish claims |
| Security | Every route without a session, wrong secret, missing secret |
| Visual | 60-brief test set: nine verticals, three scripts, long and short copy, missing fields, light and dark photos |
| Failure | Provider down, timeout after sending, render never returns, budget reached |
| People | Blind scoring, phone review timing, one field reader per vertical |

The test set needs media the project may legally use. Platform tests use private or test
accounts. No test publishes publicly.

## Risks

| Risk | Response |
|---|---|
| The vision reviewer has poor taste | Measured checks decide. The scorer only advises until proven (R4) |
| Polished but false claims | Claims need a fact or source, and the reviewer sees each one |
| Costs grow with retries | Two-repair limit, monthly stop, saved stages |
| Free allowance runs out or changes | Router waits for the reset or uses paid models in budget. Limits are settings |
| Local models need too much memory | One at a time, measured in T062. Fallback is a framed layout |
| Too few good photos | Six photo-free families, and media requests in the plan |
| TikTok audit is refused | Deliver as inbox drafts, labelled honestly |
| A post reaches the wrong brand's account | Database-level separation, brand shown at approval, SC-014 tests |
| Scope is large | Phase gates. Phases 0 to 3 are useful on their own |

## Owner decisions

Answered 2026-12-22.

| # | Decision | Effect |
|---|---|---|
| D1 | **Many brands in one dashboard** | Story 8, FR-055 to FR-060. Brand separation moves into phase 1 |
| D2 | **AI images allowed. Text and other elements are added separately** | FR-052 to FR-054 |
| D3 | **Voices allowed** | Voiceover is in scope. The owner still picks a voice from samples in phase 5 |
| D4 | **Fewer than three people, mostly the owner with AI agents** | Remotion's free license fits. Re-check if the team reaches four |

Two readings of these answers to correct if wrong:

- Clients do not get their own logins yet. The operator runs all brands.
- AI agents may propose and draft, but never approve. This follows the approval rule in
  `CLAUDE.md`.

## Many brands

- One worker loops over due brands. Each job takes one brand, with its own time limit and
  error handling. Brands take turns, so a large backlog cannot starve a small brand.
- The brand is a required argument in every stage. There is no "current brand" global.
- Discord messages name the brand. A brand can use its own channel.
- One YouTube or TikTok app serves all brands, so **their quotas and audits are shared**.
  Check current limits before adding many brands.

## AI images

```
brief → scene description → image without text → check → layout adds text, logo, price
```

- Three uses: a background for type-led posts, a setting around a cut-out of a real product,
  and concept pictures for services, SaaS and facts.
- The prompt never includes the headline, so the model has nothing to write. The check looks
  for lettering, false logos, broken objects and a clear area for text.
- A cut-out keeps the real product's pixels. The system does not redraw the product.
- News, health results, testimonials, property photos and before-and-after never use AI
  images as evidence.
- First choice is Cloudflare's FLUX.2 klein 4B on the free allowance, then OpenRouter within
  budget. T048 tests both on real brand photos before either is relied on.

## Smart composition

Full rules: [contracts/art-direction.md](./contracts/art-direction.md).

- **Models see, code places, measurement decides.** The model never sets coordinates.
- A stored protected map per image marks the subject, faces, named details and calm areas.
- Three candidates per draft. Measured rules remove bad ones, then the best is chosen.
- Lucide icons everywhere, from a fixed concept list.
- New code: `engine/art_director.py`, `engine/placement.py`, `media/protected_map.py`,
  `models/router.py`. Desert Ant Eye runs on the dashboard side, because it has a JavaScript SDK.
- New settings: `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_AI_TOKEN` (limited to Workers AI),
  `MODEL_ROUTES`. The free allowance is for the whole account, so all brands share it.
