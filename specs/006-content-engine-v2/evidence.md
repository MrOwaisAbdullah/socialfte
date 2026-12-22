# Success criteria: what has been shown (T100, checked 2026-12-22)

"Shown" means an automated test or measurement in this repository. Nothing below was run
against a real model, social platform, voice service or image service.

| ID | State | Evidence or what is missing |
|---|---|---|
| SC-001 sign-in | Shown | The dashboard tests call every API route without signing in and each is refused |
| SC-002 no duplicate sends | Partly | A database test runs two publishing runs at once and sends once. Not run at 200 attempts |
| SC-003 70% approved | Waiting | Needs 50 real drafts per brand |
| SC-004 60-brief scoring | Waiting | Briefs and the blind scoring sheet are ready. The owner scores |
| SC-005 layout variety | Partly | A layout is not reused within four drafts when the post type has others. Post types with one or two layouts can repeat |
| SC-006 claims link to a source | Partly | The checks refuse numbers and claim words with no fact or source. Not measured on real model output |
| SC-007 phone review time | Waiting | The owner times it |
| SC-008 seven days unattended | Not met | The new engine drafts only when "Run now" is pressed, until it is switched on |
| SC-009 new brand in 60 minutes | Waiting | Needs a trial |
| SC-010 reels complete | Waiting | One retry and a visible failure exist. The 40 test renders are not run |
| SC-011 no leak between brands | Partly | Brand details come only from the brand's own row, and the database refuses another brand's photo. No automated scan of two brands' outputs |
| SC-012 metrics match | Waiting | Needs live accounts |
| SC-013 one brand's failure | Partly | Jobs handle each brand in turn and carry on past a failure. Not tried with ten brands |
| SC-014 cross-brand access refused | Partly | Constraints and per-request brand checks. Not every route has its own cross-brand test |
| SC-015 nothing covered or overflowing | Partly | Overflow, overlap, size and contrast are measured on every still. Faces and subjects are not detected, only the photo's focus point is used |
| SC-016 free AI images | Waiting | Needs the Cloudflare token. The daily limit keeps a fifth in reserve |
