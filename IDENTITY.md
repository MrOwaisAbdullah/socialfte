# IDENTITY

| Field | Value |
|---|---|
| Product name | SocialFTE |
| Version | 0.1.0 |
| Author | Owais Abdullah |
| Base repo | Fork of [`hassancs91/claude-youtube-editor`](https://github.com/hassancs91/claude-youtube-editor) (MIT) |

## Supported platforms

| Platform | Status |
|---|---|
| Facebook | Active |
| Instagram | Active |
| YouTube Shorts | Active |
| TikTok | Draft-only until audited |

## Notification channels

| Channel | Status |
|---|---|
| Discord | Active |
| WhatsApp | Available |
| Telegram | Available, off by default — requires a VPN in Pakistan |

## LLM gateway

| Field | Value |
|---|---|
| Gateway | OpenRouter |
| Primary model | `deepseek/deepseek-v4.1-flash-1214` |
| Vision model | `deepseek/deepseek-v4.1-flash-1214` |
| Judgement model | `google/gemini-3.7-flash` |
| Embed model | `openai/text-embedding-3-small` |

### Pricing (as of Aug 2026)

| Model | Input $/M | Output $/M | Discount | Notes |
|---|---|---|---|---|
| `deepseek/deepseek-v4.1-flash-1214` | 0.02 | 0.10 | n/a | Writing and image review. Checked 2026-12-24 |
| `google/gemini-3.7-flash` | 0.375 | 1.875 | **75% off (limited time)** | Reverts to ~$1.50/$7.50 when promo ends |
| `deepseek/deepseek-v4-pro-0423` | 0.3969 | 0.7938 | **77% off (limited time)** | Backup judgement model |
| `openai/text-embedding-3-small` | 0.02 | — | — | Embeddings |

Gemini 3.7 Flash stays on planning: in a comparison on 2026-12-24 its topics were more specific to the business than the cheaper models.
