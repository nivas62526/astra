# ASTRA Screen Inventory and Design Freeze Baseline

**Status:** Design baseline draft — requires owner ratification.  
**Product direction:** Premium desktop-first Personal AI OS; visual language informed by Linear, Cursor, Notion, Bloomberg Terminal, TradingView, Microsoft Fabric, and GitHub Desktop. Preserve existing AWE/workspace and AI Dock architecture; do not replace them with a generic dashboard.

## Global shell (all authenticated workspace screens)

- Left navigation: ASTRA identity/mark, collapsible navigation, active state, iconography, workspace destinations.
- Top bar: global search/command entry, market/system status, notifications, profile/session controls.
- Main workspace: responsive content canvas with consistent spacing, typography, elevation, cards, tables, empty/loading/error states.
- AI Dock: persistent assistant access; must not obscure core task content.
- AWE/workspace: preserve current information architecture and interaction model; polish rather than redesign away.
- Accessibility: keyboard navigation, visible focus, semantic labels, sufficient contrast, reduced-motion support.

## Screen inventory

| Screen | Primary purpose | Required regions / components | Key states |
|---|---|---|---|
| Dashboard | Operational overview | portfolio/value summary where configured, market status, watchlist, news, AI insights, quick actions | loading, empty, partial data, error |
| Market Intelligence | Analyze instruments/markets | instrument selector, price/chart region, timeframe, indicators, support/resistance, news/context, confidence/evidence panel | live, delayed, stale, unavailable |
| Portfolio | View holdings/exposure | holdings table, allocation, P&L, risk/exposure summaries, filters | no holdings, loading, broker disconnected |
| Research | Investigate a question/company/theme | research prompt, source list, synthesized report, citations/evidence, saved research | running, complete, partial, failed |
| Assistant / JARVIS | Reasoning and conversation | conversation history, composer, agent identity, attachments/context, response/evidence | idle, listening, thinking, streaming, error |
| Automation / FRIDAY | Review and manage device tasks | task queue, target device, action preview, policy result, execution state, audit trail | proposed, rejected, approved, running, completed, failed |
| Watchlist | Track selected instruments | sortable instrument list, quote freshness, alerts, quick chart access | empty, stale, disconnected |
| News | Market/company news | feed, filters, source/time, related instruments, relevance/context | loading, no results, source unavailable |
| Calendar | Events and reminders | calendar/list toggle, event detail, reminder creation | empty, permission denied, sync error |
| Settings | Configure account and providers | identity/devices, voice, AI providers, data sources, notifications, security | saved, unsaved, validation error |

## Visual system to freeze

- Dark-first theme with restrained accent color; avoid excessive gradients/glows.
- Clear typographic hierarchy; consistent 4/8-point spacing scale.
- Dense data tables and charts may be information-rich, but cards must remain readable.
- Consistent icon family and button/input/table primitives.
- Shared tokens for color, spacing, typography, radius, borders, elevation, motion, breakpoints.
- Define chart color semantics (up/down/neutral/unknown) and never use color as the only signal.

## Freeze acceptance checklist

- [ ] Product owner approves navigation labels/order and AWE/AI Dock placement.
- [ ] High-fidelity reference for each screen above is attached/linked in the project design source.
- [ ] Desktop primary viewport and mobile adaptation are specified.
- [ ] Component/token library and chart semantics are documented.
- [ ] Accessibility and empty/loading/error states are represented.
- [ ] Any change to frozen architecture or navigation is processed under GOV-001/GOV-002.

**Important:** This document is an inventory and visual-direction baseline, not a claim that pixel-level designs already exist or have been approved.
