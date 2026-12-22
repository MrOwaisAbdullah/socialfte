# Success criteria: what has been shown (T100, checked 2026-12-23)

"Shown" means an automated test or measurement in this repository. Nothing below was run
against a real model, social platform, voice service or image service.

| ID | State | Evidence or what is missing |
|---|---|---|
| SC-001 sign-in | Shown | The dashboard tests call every API route without signing in and each is refused |
| SC-002 no duplicate sends | Shown | A database test in CI runs ten publishing runs at once over twenty posts, 200 attempts, and each post is sent once |
| SC-003 70% approved | Waiting | Needs 50 real drafts per brand |
| SC-004 60-brief scoring | Waiting | Briefs and the blind scoring sheet are ready. The owner scores |
| SC-005 layout variety | Partly | A layout is not reused within four drafts when the post type has others. Post types with one or two layouts can repeat |
| SC-006 claims link to a source | Partly | The checks refuse numbers and claim words with no fact or source. Not measured on real model output |
| SC-007 phone review time | Waiting | The owner times it |
| SC-008 seven days unattended | Waiting | A brand can be switched to the new engine on the Brands page. Seven days have not been observed |
| SC-009 new brand in 60 minutes | Waiting | Needs a trial |
| SC-010 reels complete | Waiting | One retry and a visible failure exist. The 40 test renders are not run |
| SC-011 no leak between brands | Partly | An automated check builds two brands' render details and finds no name, colour, logo or contact of one in the other. Model output is not scanned |
| SC-012 metrics match | Waiting | Needs live accounts |
| SC-013 one brand's failure | Shown | A test runs ten brands with one failing and one hanging, and the other eight are drafted |
| SC-014 cross-brand access refused | Partly | Constraints and per-request brand checks. Not every route has its own cross-brand test |
| SC-015 nothing covered or overflowing | Partly | Layout tests show a subject at the edge or nearly as wide as the photo stays whole and uncovered in every photo layout. Finding faces and subjects is tested on simple pictures, not on the test set. Text in photos is judged by the image tagger |
| SC-016 free AI images | Waiting | Needs the Cloudflare token. The daily limit keeps a fifth in reserve |
