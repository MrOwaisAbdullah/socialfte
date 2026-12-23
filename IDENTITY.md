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
| Judgement model | `google/gemini-3.8-flash` |
| Embed model | `openai/text-embedding-3-small` |

### Pricing (as of Aug 2026)

| Model | Input $/M | Output $/M | Discount | Notes |
|---|---|---|---|---|
| `deepseek/deepseek-v4.1-flash-1214` | 0.02 | 0.10 | n/a | Writing and image review. Checked 2026-12-24 |
| `google/gemini-3.8-flash` | 0.825 | 4.125 | n/a | Planning and headline ranking. Checked 2026-12-24 |
| `deepseek/deepseek-v4-pro-0423` | 0.3969 | 0.7938 | **77% off (limited time)** | Backup judgement model |
| `openai/text-embedding-3-small` | 0.02 | — | — | Embeddings |

Planning and headline ranking use Gemini 3.8 Flash. In a comparison on 2026-12-24 it and 3.7 gave more specific topics than the cheaper models.
