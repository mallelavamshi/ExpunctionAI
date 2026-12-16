# Teal redesign of the lawyer app

Date: 2026-12-16. Status: approved by Vamshi ("Good, fixed", "Go ahead").

Reference screens: `2026-12-16-teal-redesign/home.png` and `2026-12-16-teal-redesign/case-library.png` next to this file. The HTML mock they were taken from is `packages/web/mocks/teal-nav.html` (kept out of git; open it at `http://127.0.0.1:5181/mocks/teal-nav.html` while the dev server runs).

## Why

The app is the buildathon demo (submission due Mon Dec 21, 07:59 UTC), so the first screen judges see matters. Vamshi finds the current look flat: plain white cards and a pale lavender sidebar. He likes the dashboard of Canopy, a practice-management platform for CPA firms: a slim dark icon bar, crisp white panels, big bold numbers with small charts, and one strong action color. He also wants section menus like Canopy's Billing page.

## Goals

- Give every lawyer screen the Canopy-style structure and the locked teal look below.
- Regroup the sidebar into 5 sections, each with a section menu, plus a pop-up when pointing at an icon.
- Add real charts to Home.

## Non-goals

- No change to how cases are read or judged, to the API, or to the data store.
- No change to URLs: every `#/…` route keeps working as today.
- No phone-width layouts, dark mode or print styles in this pass.
- No Canopy logo, name or exact colors. We borrow the structure only.

## Anti-goals (a failure even if it works)

- A chart or number that isn't computed from the cases. The mock has a few made-up details (the "▲ 3" delta, the "Email drafted" and "Petition drafted" labels, the petition proofread in AI activity, the trend lines in the top tiles); none of them ship unless real data backs them.
- Coral used anywhere except menu items being pointed at or selected.
- Any existing flow breaking (import, check, outreach approval, portal, petitions, court tracker).

## Constraints

- React 19 + Vite, one stylesheet (`packages/web/src/styles.css`, colors as CSS variables at the top), icons from `lucide-react`.
- The 71 web tests, `pnpm -r typecheck` and the web build must stay green.
- About 5 days to the deadline; the redesign has to leave time for the submission write-up.

## Approaches

1. **Colors only:** swap the CSS variables to teal. Cheap, but no icon bar, section menus or charts, so it doesn't reach the look Vamshi asked for.
2. **New shell + Home charts + re-skin (picked, my call):** build the dark icon bar, section menus and pop-ups once in the shared layout, rebuild Home to match the mock, and re-skin every other page with the new panels, tables and labels while keeping each page's current content and layout.
3. **Rebuild every page:** redesign each of the 14 screens from scratch. Most Canopy-like, but too slow for the deadline and risky for flows that work today.

## Locked look (Vamshi's decisions)

| Token | Value | Use |
|---|---|---|
| Sidebar | gradient `#0a3b36` → `#062523` | icon bar background ("a little darker" than the first teal mock) |
| Sidebar labels | white, 90% opacity; selected 100% | icon labels |
| Coral | `#ff7a63` | icon and left bar of the selected or pointed-at menu item; tint `rgba(255,122,99,.16–.22)` behind it on the dark bar |
| Coral text on white | `#c4462f` on `#fff0ec` | section menu and pop-up items being pointed at or selected (meets contrast) |
| Accent (teal) | `#0b9f8a`, darker `#087a6a`, tint `#e3f6f2` | primary buttons, links, client names, main chart color |
| Second chart color | `#3d6bff` | "eligible later" and second series |
| Mint | `#5eead4` | the **+** button and count badges on the dark bar |
| Page background | `#f3f5f8` | behind panels |
| Status colors | green eligible, amber needs you, red missing facts, gray not eligible, blue eligible later | labels in tables |

Layout, as in the mock:

- **Icon bar** 76 px wide on the left: logo, **+** (Import cases), the 5 section icons with labels under them, then AI activity and the user's initials at the bottom.
- **Page header** in white: page title and subtitle, search, the "as of" date with +1 day / +1 week, page buttons, and the solid teal main button on the right.
- **Panels**: white, 10 px corners, thin border, almost no shadow. Big numbers 38 px bold. Tables with a light gray header row and colored status labels.

## Navigation (approved)

| Sidebar icon | Pages in its section menu |
|---|---|
| Home | none (Home has no section menu) |
| Cases | Case library, with its filters as sub-items (All, Eligible now, Eligible later, Needs you, Missing facts, Not eligible, with counts); Import cases; Screening reports |
| Clients | Outreach; Leads; Inbox |
| Filing | Petitions; Court tracker |
| Firm | Payments; Integrations |
| AI activity | its own page, icon at the bottom of the bar |

- **Section menu:** a white column on the left of the content on every page of a section, like Canopy's Billing menu. The selected page shows coral text and a coral left bar; its sub-items sit indented on a light gray block.
- **Pop-up:** pointing at or keyboard-focusing a section icon opens a small menu of that section's pages beside the bar; Esc or moving away closes it. Clicking the icon opens the section's first page.
- **Counts:** the counts the sidebar shows today move onto the section menu items. On the icon bar, a section shows one mint badge only when something needs action (Clients: clients to contact).
- The Case library's tabs become its sub-items in the section menu; filtering works as today.

## Home

Built from the case data the app already has (the `/api/check` response):

- Four tiles: Eligible now, Eligible in the next 90 days (with the next client and date), Needs you (facts to confirm and questions of law), Fees at stake (eligible clients × flat fee, shown in teal). Each tile's small chart must come from the cases, for example the count of clients eligible over time from their eligible dates; a tile with no real series gets no chart.
- **Eligible clients, next 90 days:** a stepped line from the "as of" date, one step per client whose waiting period ends, labeled with name and date; a client that needs review is marked amber. Below it: fees opening up, clients to line up, needing review first.
- **Where your cases stand:** a donut of Eligible now / Eligible later / Missing facts / Not eligible, with the eligible-today percentage in the middle.
- **Needs you** table with Open / Decide / Review buttons, as today.
- **AI activity** panel: total AI steps, share of open models, the latest steps with their model.
- **Eligible now** table: client, charge, remedy, eligible since, rule, and a status label taken from the firm's records (for example outreach sent or petition drafted), otherwise "Ready to contact".

Charts are small hand-made SVG components (sparkline, stepped line, donut), not a new chart library (my call: no dependency, and they only need these three shapes).

## Other screens

Every other lawyer screen (Case page, Import, Screening reports, Outreach, Leads, Inbox, Petitions, Court tracker, Payments, AI activity, Integrations) keeps its content and layout, moves inside its section, and takes the new panels, tables, buttons and labels. The case page sits under Cases with Case library selected. The client portal (`#/portal/…`) keeps its own client-facing layout without the sidebar, and only switches to the teal colors.

## Done means

- All lawyer screens use the new shell; the old lavender styles are gone from `styles.css`.
- Tests, typecheck and the web build pass.
- Every screen is screenshotted at 1440 px wide and sent to Vamshi, and Home's numbers match the Case library's.

## Calls made after the builder check (my calls)

- **Home tabs** (Overview, Needs you, Becoming eligible, Eligible now, AI activity) are links that scroll to those panels on the same page, not separate views.
- **Today's Home sections not in the mock:** the stepped chart replaces the "Becoming eligible" list (it names the same clients by date). The "From file to order" chart stays, restyled as a panel, because it is the one place the whole outreach-to-court flow shows.
- **The 90-day chart counts clients.** A client who is already eligible gets no step, even if another of their results opens later. A step is amber when the result that opens it needs review. With today's data no step is amber, which is correct.
- **"Needs you" tile = clients with facts to confirm or a question of law** (2 today), the same as the Case library's "Needs you"; its subtitle counts clients. The table below is titled "Open items" and keeps every open item as today, missing facts included (3 today).
- **Order if time runs short:** shell, then Home, then the re-skin. The re-skin is mostly shared CSS, so it lands even when page-by-page polish doesn't.

## Left to the builder

Spacing details, which lucide icon each section uses, chart axis ticks and label placement, small animations, and how the section menu collapses on narrow windows.
