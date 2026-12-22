# Contract: Vertical Packs

A pack is data, not code: `apps/worker/verticals/<name>.yaml`, validated at start-up. An
invalid pack stops the worker with a clear message. Adding an industry means adding a file.

## Format

```yaml
name: real_estate
version: 1
pillars:            # starting shares, the owner can change them
  - {name: Listings, share: 0.40, content_types: [listing]}
  - {name: Buyer guidance, share: 0.30, content_types: [how_to, checklist, faq]}
  - {name: Area insight, share: 0.20, content_types: [statistic, comparison]}
  - {name: Trust, share: 0.10, content_types: [testimonial, behind_the_scenes]}
required_facts:
  listing: [location, size, size_unit, price_or_price_on_request, status]
layout_families: {prefer: [photo_hero, spec_grid, carousel_story], avoid: [quote_plate]}
tone: [plain, specific, no pressure]
claims:
  block: [guaranteed_return, group_preference]
  needs_source: [market_statistic, growth_rate]
review: {role_required: null}
story_shapes: [tour, checklist, question_answer]
```

A pack may tighten the global rules, never loosen them. When a brand mixes verticals, the
strictest rule wins.

## Launch packs

| Vertical | Main posts | Facts needed | Blocked or restricted | Layouts that suit it |
|---|---|---|---|---|
| Retail products | Product focus, offer, set breakdown, care tips, comparison | Price, offer dates, stock, material | Invented discounts, false urgency, "best in" claims | Photo hero, framed product, price plate |
| Digital services | Problem and fix, process, case study, checklist, teardown | Services, scope, client consent for results | Guaranteed rankings or income, unnamed "clients say" | Type-led, steps, before/after metric |
| SaaS | Feature, use case, release note, comparison, tip | Features, plans, real screenshots | Unreleased features shown as live, unsourced rival claims | Screen frame, steps, comparison |
| News | What happened, why it matters, what to do | Two sources or one primary, expiry | Undated claims, rumours, copied article text, sensational wording | News card, source footer, carousel |
| Facts and education | Myth and fact, number of the day, explainer | Source and date | "Studies show" without a named study | Big number, myth/fact split, explainer |
| Beauty | Routine, ingredient, service menu, result | Ingredients, prices, consent for results | Skin-lightening, body shaming, medical claims, retouched results | Soft photo, texture detail, menu card |
| Institutes | Admission, course, faculty, student work, deadline | Dates, fees, accreditation, consent | Guaranteed jobs or grades, unapproved accreditation. Guardian consent for under-18s | Deadline card, course grid, portrait |
| Health | Prevention, service, doctor introduction, FAQ | Reviewer name and role, sources | Diagnosis, cures, "you have", miracle results, patient identity, dosage advice | Calm type-led, FAQ, portrait |
| Real estate | Listing, area guide, buyer checklist, progress | Location, size, price or "on request", status | Guaranteed returns, preferring or excluding groups, renders shown as photos | Photo hero, spec grid, tour |

Health drafts always need a named reviewer role. Real estate renders and plans carry an
"artist's impression" label.

## Acceptance for each pack

1. Ten generated drafts contain no term from another vertical.
2. A set of at least 10 unsafe examples is fully blocked.
3. A set of at least 10 safe examples passes, so the rules are not simply blocking everything.
4. One person who knows the field has reviewed the drafts, and is recorded by role.
