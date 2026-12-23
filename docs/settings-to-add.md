# Settings to add after all phases

Everything that has to be set by hand on the server or in outside accounts. Each phase adds
to this file. Secrets are never written here, only names.

## Changed on the dashboard, not the server

Posts a day, posting times and days, limits per platform and picture shape are on **Brand
settings**, under Posting schedule. AI models, pausing all publishing, AI backgrounds a day and
the Discord batch size are on **System**. A value saved there wins over the variable of the same
name. `WORKER_INTERNAL_URL` and `RENDER_INTERNAL_SECRET` must be set on the dashboard app for the
System page to reach the worker.

## Worker app (Dokploy)

| Name | Value | Needed for | If left out |
|---|---|---|---|
| `COMPOSE_BATCH_CRON` | `*/15 * * * *` | Drafting each brand at 04:00 its own time | With `0 4 * * *` drafts arrive hours late. A schedule saved on the Automations page does the same: reset it there |
| `CREDENTIAL_KEY` | 32 random bytes in base64. In the worker container: `python -m db.accounts new-key` | Encrypted accounts, and any second brand | Only the first brand can connect accounts, and tokens stay unencrypted. Keep a copy of the key |
| `MODEL_CAPTION`, `MODEL_JUDGEMENT`, `MODEL_VISION` | Leave out, or copy from `apps/worker/.env.example` | Writing, planning and comparing designs | The defaults in `config.py` are used. An older root `.env.example` had names OpenRouter now refuses. The worker replaces those and logs a warning |
| `MONTHLY_BUDGET_USD` | A number, optional | One spending limit across all brands | Only each brand's own limit applies |
| `TIKTOK_PRIVACY_LEVEL` | e.g. `SELF_ONLY` | TikTok direct posting | Direct posting is refused |
| `PUBLISH_PAUSED` | `true` or `false` | Stopping all publishing | `false` |

## Dashboard app (Dokploy)

| Name | Value | Needed for | If left out |
|---|---|---|---|
| `DASHBOARD_PASSWORD` | A password you choose | Sign-in separate from the session secret | `SESSION_SECRET` is still accepted as the password |

`WORKER_INTERNAL_URL`, `APP_URL`, `SESSION_SECRET` and `RENDER_INTERNAL_SECRET` should
already be set. Connecting accounts from the Brand settings page needs `WORKER_INTERNAL_URL`.

## GitHub repository secrets (video rendering)

| Name | Value |
|---|---|
| `CALLBACK_URL` | `https://<dashboard domain>/api/render-complete`. The certificate must be valid, the workflow checks it |
| `RENDER_INTERNAL_SECRET` | Same value as on both apps |

## One-time steps, after `CREDENTIAL_KEY` is set and the worker has restarted

1. Check the accounts appear on the Brand settings page.
2. Remove the old unencrypted tokens: in the worker container, `python -m db.accounts clear-plaintext`.

## Trying the new engine

On the Automations page press Run now next to "Make 3 test posts". It needs `RENDER_INTERNAL_URL`
and `R2_PUBLIC_URL` on the worker, which the current drafting already uses. The drafts appear in
Posts marked "Test draft". They cannot be approved or published.

## Checks that need the live accounts

- Sign in to the dashboard, open Brands and Jobs.
- Publish one JPEG to a private Instagram test account (T012).
- Check metrics come back from YouTube and Meta (T011).
- Try one TikTok upload (T013).
- Confirm one video render calls back successfully.

## AI background images (optional)

Set on the **worker**, then tick "Make AI backgrounds when there is no photo" on the Brand settings page.

| Name | Value |
|---|---|
| `CLOUDFLARE_ACCOUNT_ID` | From the Cloudflare dashboard |
| `CLOUDFLARE_AI_TOKEN` | An API token with Workers AI permission |
| `CLOUDFLARE_IMAGES_PER_DAY` | Default 40. 20% is kept back |
| `IMAGE_FALLBACK_MODEL` | Empty means never pay. An OpenRouter image model to use when the free one cannot |

## Industry packs and sources

Nothing to set. The pack is chosen from the brand's line of business on the Brand settings page (for
example "furniture store" or "dental clinic"). News and number posts need links added under
Library, Sources. Posts for health brands ask for the approver's role before approval.

## Reels

| Name | Where | Value | If left out |
|---|---|---|---|
| `AZURE_SPEECH_KEY` | Worker | Key of an Azure Speech resource (it has a free tier) | Reels have music and words, no voice |
| `AZURE_SPEECH_REGION` | Worker | The resource's region, e.g. `eastus` | Same |

`GITHUB_TOKEN` and `GITHUB_REPO` on the worker are needed for any video render.

To pick a voice: on a machine with the two values set, run in `apps/worker`
`uv run python -m scripts.voice_samples "Your sample line" ur-PK-UzmaNeural ur-PK-AsadNeural en-US-AvaNeural`,
listen to the files in `voice-samples/`, then choose it in "Voice in reels" on the Brand settings page.

To try one reel: Automations page, Run now next to "Make 1 test reel". It appears under Review
as a test draft once the video has rendered.

## Switching a brand to the new engine

After the test drafts look right, tick "Use the new drafting engine" on the Brand settings page.
Nothing is published without your approval. Untick it to go back.

"Make another one" in Review needs `WORKER_INTERNAL_URL` on the dashboard.

The worker now loads two small models to find faces and subjects. It needs no new setting, but
watch its memory in Dokploy for the first day.
