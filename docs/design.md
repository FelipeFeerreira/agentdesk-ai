# Design notes

Audience: banks, insurers and consultancies. Trust before novelty: dense, quiet, auditable.
No gradients, no "AI purple", no emoji, no heavy shadows, no large radii, no attention-grabbing
animation, no all-caps labels.

## Tokens (`src/app/globals.css`, Tailwind 4 `@theme`)

| Token | Value | Use |
|---|---|---|
| `brand-600` | `#1e5593` institutional blue | The only accent: primary button, links, active nav, focus, chart bars |
| `brand-50/200/800` | `#f1f5fa` / `#bfd1e7` / `#163a63` | Accent badge and secondary button |
| `ink-900` | `#111827` | Text, monogram |
| `ink-500` | `#5b6472` | Secondary text (≥ 4.5:1 on white and on `ink-50`) |
| `ink-400` | `#6e7683` | Placeholder and hints only (≥ 4.5:1 on white) |
| `ink-200` | `#e1e4e9` | 1px borders and dividers |
| `ink-50` / background | `#f7f8fa` | Page background, table headers, code blocks |
| Radius | 3–6px (`--radius-sm` … `--radius-xl`) | Pills only for avatars |
| Shadow | `0 1px 1px rgb(16 24 40 / .03)` | Elevation comes from the 1px border |
| Focus | 2px `brand-600` outline, 2px offset (base layer) | Every focusable element |

## Typography

IBM Plex Sans (400/500/600) and IBM Plex Mono (400/500) via `next/font/google`. No new dependency.

| Role | Size / line | Weight |
|---|---|---|
| Page title | 20 / 28px | 600 |
| KPI value | 22 / 28px, tabular figures | 600 |
| Body, chat | 14 / 24px | 400 |
| Tables, cards, labels | 13px | 400–500 |
| Meta, badges, table headers | 11–12px | 500 |
| Ids, tool names, events, JSON trace | Plex Mono 11–12px | 400–500 |

Money, counts and durations use tabular figures (`.tabular`).

## Semantic colour — risk only

| Colour | Meaning | Examples |
|---|---|---|
| Amber | Needs a human decision | Needs Review, Escalated, Awaiting decision, `policy.refund.blocked` |
| Red | Blocked or failed | Blocked by rule, Failed, Rejected, Dead Letter |
| Green | Completed | Executed, Success, Resolved, Approved |
| Neutral / accent | Everything else | AI Active, Open, Processing, Retrying, channel |

One `Badge` (square, 1px border, optional dot) is used for every status in the app; the
status → tone mapping lives in `src/components/ui/badge.tsx`.

## What changed, screen by screen

- **All screens:** Plex type, the blue accent replaces indigo, tighter radii, hairline shadow, "AD" monogram replaces the sparkle icon, visible keyboard focus, `aria-current` on the active nav item.
- **Sidebar / header:** flat white rail, active item marked by a 2px accent bar instead of a tinted pill.
- **Page header:** title + description over a 1px rule, aligned with actions.
- **Demo banner:** from a full amber box to a white note with an amber edge — informative, not alarming.
- **Tables:** sentence-case headers on a light band, 13px rows, tabular figures — denser, easier to scan.
- **/chat:** square bubbles (accent for the customer, bordered neutral for the agent), static "Agent is working…" instead of bouncing dots, fixed-height frame.
- **/overview:** KPIs in one ruled grid (Stripe-style) instead of eight floating cards; status breakdown as a compact table with thin bars; activity list with a link to the audit log.
- **Conversation detail:** the escalation is now an approval record — reason, proposed action, order, amount, opened — with the decision buttons in a footer; tool calls are a numbered trace with duration and an outcome in audit language (Executed / Blocked by rule / Failed); customer as a definition list.
- **/demo/injection:** attempt (quoted, red edge), decision (definition list: tool requested, rule applied, human approval, money moved, reply) and the audit record as a timestamped table.

Screenshots: `docs/screenshots/design-before-*.png` and `design-after-*.png` (plus
`design-after-chat-mobile.png`, 390px), captured from a production build with
`scripts/capture-design-screens.mjs`.

- **Landing (`/`):** the AD monogram replaces the sparkle icon; the rounded pill label becomes plain accent text; hero left-aligned; "How it works" as one ruled, numbered row; features as a ruled grid without decorative icons; square buttons.
- **Open Graph image:** no gradient — light surface, 8px accent rule, AD monogram, three plain facts in a ruled row. The image renderer cannot read the app's woff2 fonts, so it uses its bundled neutral sans, not IBM Plex (no font file added).

## Not changed

Business rules, routes, functional copy and behaviour tests.
