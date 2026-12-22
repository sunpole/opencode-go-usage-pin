# Media assets — Go Usage Pin

Already captured and used in README: `docs/assets/go-usage-pin-dark.png` (real OpenCode Desktop 2.6.6, dark theme; top usage bar).
Social banner captured: `docs/assets/go-usage-pin-social.png` (1280×640 PNG, generated background + exact text; upload in GitHub Settings → Social preview).

These assets are for GitHub README, npm page and social previews. Screenshots/demo GIFs must be captured from the real plugin in OpenCode Desktop 2.6.6; do not generate fake UI screenshots with AI. Hide account names, emails, workspace IDs, personal paths and any unrelated chat text.

## Needed files

| File | Size / format | What to show |
|---|---|---|
| `docs/assets/go-usage-pin-light.png` | 1200×800 PNG, light theme | The pinned top bar with 5-hour/weekly/monthly meters, percentage labels and the compact details panel. Use a clean test account or blur identifiers. |
| `docs/assets/go-usage-pin-dark.png` | 1200×800 PNG, dark theme | Same bar in dark theme, including a threshold state (e.g. 90% or `limited`) and visible Console button. |
| `docs/assets/go-usage-pin-social.png` | 1280×640 PNG | Text-only banner: title «Go Usage Pin», subtitle «OpenCode Desktop plugin — OpenCode Go 5h / weekly / monthly limits and accurate alerts», MIT / unofficial. AI-generated typography/abstract background is fine; no fake UI. |
| `docs/assets/go-usage-pin-demo.gif` | 800 px wide, ≤ 5 MB, 8–12 s | Real capture: pinned bar visible, details toggle, threshold/limited alert appearance, Console link click (opens allowlisted site). No audio needed. |

## 30–45 s video script

1. 0–4 s — hook: «How much of my OpenCode Go limit is left right now?»
2. 4–12 s — show the pinned bar: 5-hour, weekly and monthly limits at a glance.
3. 12–24 s — open details, show accurate threshold states and explain no false alerts on reset/jitter; mention per-workspace history.
4. 24–34 s — show the limited notification and the safe Console button (`https://opencode.ai` only).
5. 34–45 s — install command `opencode plugin add opencode-go-usage-pin@1.0.4`, MIT/unofficial note, honest limits (multi-window/24–48 h verification pending).

Record 16:9 1080p/30 fps for GitHub/YouTube with English captions; for a vertical short re-record/reframe at 1080×1920 keeping the same 5 beats.
