# Teal Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give the lawyer app the locked teal, Canopy-style look: a dark teal icon bar with coral states, section menus and pop-ups, a Home with real charts, and every other screen re-skinned.

**Architecture:** Navigation becomes data (`src/nav.ts`) that both the icon bar and the section menus read. One `Content` wrapper in `ui.tsx` puts the section menu beside each page's content, so pages only swap their `<div className="content">` for `<Content>`. Home's chart numbers come from pure functions in `src/homeData.ts`; the charts are small SVG components in `src/charts.tsx`. Most re-skinning is CSS on the class names pages already use.

**Tech Stack:** React 19, Vite, TypeScript, lucide-react, vitest (node environment, no DOM).

**Spec:** `docs/superpowers/specs/2026-12-16-teal-redesign-design.md` (reference screens in `docs/superpowers/specs/2026-12-16-teal-redesign/`, live mock at `http://127.0.0.1:5181/mocks/teal-nav.html`).

## Global Constraints

- Sidebar gradient `#0a3b36` → `#062523`; labels white at 90% opacity, selected 100%.
- Coral `#ff7a63` only for menu items being pointed at or selected; tint `rgba(255,122,99,.16)` (hover) and `rgba(255,122,99,.22)` (selected) on the dark bar; on white, text `#c4462f` on `#fff0ec`.
- Accent teal `#0b9f8a`, darker `#087a6a`, tint `#e3f6f2`; second chart color `#3d6bff`; mint `#5eead4` for the **+** button and badges; page background `#f3f5f8`.
- No chart or number that isn't computed from the cases. No "▲" deltas.
- Every existing `#/…` URL keeps working; the client portal keeps its own layout.
- No new dependencies.
- `pnpm -r test`, `pnpm -r typecheck` and `pnpm --filter @expunction/web build` stay green after every task.

## Review Focus

1. **No eligible or upcoming clients** (an empty firm, or "as of" moved far ahead): Home tiles show 0, the stepped chart draws a flat line with no labels, the donut shows an empty ring; nothing throws. → tests in Task 3.
2. **Two clients eligible on the same day:** one step of height 2, both names in its label. → test in Task 3.
3. **A client eligible exactly on the "as of" date or exactly 90 days out:** the first counts as eligible now, the second inside the window. → test in Task 3.
4. **Keyboard use of the icon bar:** Tab onto a section icon opens its pop-up, Esc closes it, Enter follows the link. → check in Task 2 step 6.
5. **Old Library links and the search box:** `#/library` with no tab shows All; typing in search still jumps to the library and keeps the chosen tab. → test in Task 1 and check in Task 2.

---

### Task 1: Navigation data

**Files:**
- Create: `packages/web/src/nav.ts`
- Modify: `packages/web/src/pages/Library.tsx:7-14` (move `TABS` out)
- Test: `packages/web/test/nav.test.ts`

**Interfaces:**
- Produces:
  - `type SectionId = "home" | "cases" | "clients" | "filing" | "firm" | "ai"`
  - `type NavPage = { label: string; href: string; page: Route["page"] }`
  - `type Section = { id: SectionId; label: string; pages: NavPage[] }`
  - `const SECTIONS: Section[]` in this order: Home `[#/]`; Cases `[Case library #/library, Import cases #/import, Screening reports #/reports]`; Clients `[Outreach #/outreach, Leads #/leads, Inbox #/inbox]`; Filing `[Petitions #/petitions, Court tracker #/court]`; Firm `[Payments #/payments, Integrations #/integrations]`; AI activity `[#/ai]`
  - `function sectionOf(route: Route): SectionId` (`case` and `reports` belong to `cases`)
  - `const LIBRARY_TABS: { id: Bucket | "all"; label: string }[]` (the current `TABS`, "All" renamed "All cases")
  - `function libraryTab(hash: string): Bucket | "all"` (reads `?tab=`; anything unknown or missing is `"all"`)
  - `function libraryHref(tab: Bucket | "all"): string` (`"#/library"` for all, else `"#/library?tab=<id>"`)

- [ ] **Step 1: Write the failing tests**

```ts
test("every lawyer page sits in exactly one section", () => {
  const pages = SECTIONS.flatMap((s) => s.pages.map((p) => p.page));
  expect(new Set(pages).size).toBe(pages.length);
  expect(pages.sort()).toEqual(["ai","court","home","import","inbox","integrations","leads","library","outreach","payments","petitions","reports"]);
});
test("routes map to their section", () => {
  expect(sectionOf({ page: "case", caseId: "bell-marcus" })).toBe("cases");
  expect(sectionOf({ page: "reports", caseId: "bell-marcus" })).toBe("cases");
  expect(sectionOf({ page: "inbox" })).toBe("clients");
  expect(sectionOf({ page: "court" })).toBe("filing");
  expect(sectionOf({ page: "integrations" })).toBe("firm");
  expect(sectionOf({ page: "home" })).toBe("home");
});
test("library tab comes from the URL and round-trips", () => {
  expect(libraryTab("#/library")).toBe("all");
  expect(libraryTab("#/library?tab=later")).toBe("later");
  expect(libraryTab("#/library?tab=bogus")).toBe("all");
  for (const t of LIBRARY_TABS) expect(libraryTab(libraryHref(t.id))).toBe(t.id);
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `pnpm --filter @expunction/web exec vitest run test/nav.test.ts`
Expected: FAIL, cannot resolve `../src/nav.ts`.

- [ ] **Step 3: Implement `src/nav.ts`** with the exports above; import `Route` with `import type` from `./ui.tsx` and `Bucket` from `./lib.ts`. In `Library.tsx`, import `LIBRARY_TABS` instead of the local `TABS`.

- [ ] **Step 4: Run the tests to see them pass**

Run: `pnpm --filter @expunction/web exec vitest run test/nav.test.ts` → 3 passed. Then `pnpm -r typecheck` → clean.

- [ ] **Step 5: Commit**

```bash
git add packages/web/src/nav.ts packages/web/src/pages/Library.tsx packages/web/test/nav.test.ts
git commit -m "Add navigation sections for the new sidebar"
```

### Task 2: The new shell (icon bar, pop-ups, section menus, colors)

**Files:**
- Modify: `packages/web/src/ui.tsx` (replace `Sidebar` with `Rail`; add `SectionMenu`, `Content`; add `route` to `AppState`)
- Modify: `packages/web/src/App.tsx:146-172` (pass `route` into state, render `Rail`)
- Modify: every page's `<div className="content">` → `<Content>` (16 places in 13 pages, listed by `grep -n 'className="content' src/pages/*.tsx`)
- Modify: `packages/web/src/pages/Library.tsx` (tab from `libraryTab(location.hash)`; remove the in-page tab bar; listen to `hashchange`)
- Modify: `packages/web/src/styles.css` (new tokens at the top; rail, flyout, section menu; delete `.side`, `.brand`, `.firm`, `.nav*`, `.usage*`, `.me` lavender rules)

**Interfaces:**
- Consumes: `SECTIONS`, `sectionOf`, `LIBRARY_TABS`, `libraryHref`, `libraryTab` from Task 1.
- Produces:
  - `AppState.route: Route`
  - `function Rail({ route, data }: { route: Route; data: CheckResponse | null }): JSX.Element`
  - `function Content({ children, className }: { children: ReactNode; className?: string }): JSX.Element`: with a section that has more than one page, renders `<div className="content with-menu"><SectionMenu/><div className="content-body">…</div></div>`; otherwise `<div className="content">…</div>`.
  - CSS classes later tasks use: `.panel`, `.kpi`, `.big`, `.tag ok|warn|bad|later|gray|acc` (Task 4 maps the old `.card` and `.pill tone-*` onto these looks).

- [ ] **Step 1: Tokens and rail CSS.** Replace the `:root` block with the Global Constraints values (`--accent`, `--accent-ink`, `--accent-soft`, `--accent-2`, `--mint`, `--coral`, `--coral-ink`, `--coral-soft`, `--rail`, `--bg`), then add rail, flyout and section menu rules matching `packages/web/mocks/teal-nav.html` (copy its `.rail`, `.flyout`, `.menu`, `.with-menu` rules, renamed to the classes below).

- [ ] **Step 2: `Rail` in `ui.tsx`.** Markup: logo (lucide `Scale`), **+** link to `#/import` (mint), one link per section (icons: `House`, `FolderOpen`, `Users`, `Landmark`, `BriefcaseBusiness`, and `Sparkles` for AI at the bottom), the user's initials. Each section link has `href` = its first page, `aria-current="page"` when `sectionOf(route)` matches, and, for sections with more than one page, a pop-up `<div role="menu">` listing its pages, shown on `:hover` and `:focus-within` (CSS), hidden on Esc (a `keydown` handler that blurs the link). Badge: Clients shows the clients-to-contact count from today's `Sidebar` (`toContact`), only when above 0.

- [ ] **Step 3: `SectionMenu` and `Content`.** `SectionMenu` reads `route` from `useApp()`, lists the section's pages with the counts today's `Sidebar` computes (move those count expressions into one helper `navCounts(data): Partial<Record<Route["page"], number>>` in `ui.tsx`). Under Case library, list `LIBRARY_TABS` as sub-items linking to `libraryHref(id)`, each with its count (move Library's `inTab`/`count` logic to `lib.ts` as `inLibraryTab(c: CaseView, id: Bucket | "all"): boolean`), the current one marked by `libraryTab(location.hash)`.

- [ ] **Step 4: Wire it up.** `App.tsx` puts `route` into `AppState` and renders `<Rail route={route} data={data} />` instead of `<Sidebar …/>`. Swap every page's content `div` for `<Content>`. Library drops its tab bar and reads the tab from the URL; the search box in `Top` keeps the current `?tab=` when it jumps to the library.

- [ ] **Step 5: Run checks.** `pnpm -r test` → all pass (reader 60, judge 29, web 74). `pnpm -r typecheck` → clean.

- [ ] **Step 6: Look at it.** With the dev server running, open `#/`, `#/library`, `#/library?tab=later`, `#/cases/bell-marcus`, `#/outreach`, `#/petitions`, `#/payments`, `#/ai` in the browser pane at 1440×900. Expect: dark teal bar, coral on the current section, pop-up on hover and on Tab focus, Esc closes it, the section menu on every section page with the right item in coral, Library filtering by the menu.

- [ ] **Step 7: Commit**

```bash
git add packages/web/src
git commit -m "Replace the sidebar with a teal icon bar, section menus and pop-ups"
```

### Task 3: Home with real charts

**Files:**
- Create: `packages/web/src/homeData.ts`
- Create: `packages/web/src/charts.tsx`
- Modify: `packages/web/src/pages/Home.tsx` (layout of the mock's Home)
- Test: `packages/web/test/homeData.test.ts`

**Interfaces:**
- Consumes: `Content`, `.panel`/`.kpi`/`.tag` from Task 2; `collect()` and `FLAT_FEE` already in `Home.tsx`; `bucketOf`, `bestOf` from `lib.ts`.
- Produces:
  - `type Upcoming = { name: string; eligibleOn: Day; review: boolean }`
  - `type Step = { day: number; value: number; who: Upcoming[] }`
  - `function stepSeries(asOf: Day, startCount: number, upcoming: Upcoming[], days = 90): Step[]`: first point `{ day: 0, value: startCount, who: [] }`, one point per distinct date with `0 < day <= days` (same-day clients share a point), values cumulative; dates after the window are dropped.
  - `type Standing = Record<Bucket, number> & { total: number; pctNow: number }`
  - `function standing(buckets: Bucket[]): Standing` (`pctNow` = round(now / total × 100), 0 when total is 0)
  - `function countSeries(dates: Day[], asOf: Day, months = 12): number[]`: for each of the last `months` month-ends up to `asOf` (the last point is `asOf` itself), how many dates are on or before it.
  - `const STAGE_LABEL: Record<Stage, string>`: new "Ready to contact", drafted "Email drafted", contacted "Email sent", opened "Email opened", verified "Identity confirmed", said_yes "Said yes", paid "Paid", petition "Petition drafted", filed "Filed", hearing_set "Hearing set", granted "Granted", denied "Denied".
  - In `charts.tsx`: `Sparkline({ values, color, step? })`, `StepChart({ asOf, steps, days })`, `Donut({ slices, center, caption })`, all plain SVG with `viewBox` and no fixed pixel width.

- [ ] **Step 1: Write the failing tests**

```ts
const up = (name: string, eligibleOn: string, review = false) => ({ name, eligibleOn, review });
test("steps climb one per date inside 90 days", () => {
  const s = stepSeries("2026-12-15", 10, [up("Priya", "2026-12-18"), up("Kofi", "2027-01-06"), up("Late", "2027-04-01")]);
  expect(s.map((p) => [p.day, p.value])).toEqual([[0, 10], [3, 11], [22, 12]]);
});
test("clients on the same day share one step", () => {
  const s = stepSeries("2026-12-15", 0, [up("A", "2027-01-06"), up("B", "2027-01-06")]);
  expect(s[1]).toEqual({ day: 22, value: 2, who: [up("A", "2027-01-06"), up("B", "2027-01-06")] });
});
test("day 90 is inside the window and the as-of day is not a step", () => {
  const s = stepSeries("2026-12-15", 1, [up("Edge", "2027-03-15"), up("Today", "2026-12-15")]);
  expect(s.map((p) => p.day)).toEqual([0, 90]);
});
test("no clients gives a flat line", () => {
  expect(stepSeries("2026-12-15", 0, [])).toEqual([{ day: 0, value: 0, who: [] }]);
});
test("standing counts buckets and the eligible share", () => {
  const st = standing(["now", "now", "later", "no"]);
  expect([st.now, st.later, st.needs, st.missing, st.no, st.total, st.pctNow]).toEqual([2, 1, 0, 0, 1, 4, 50]);
  expect(standing([]).pctNow).toBe(0);
});
test("countSeries counts dates up to each month end", () => {
  expect(countSeries(["2026-01-10", "2026-11-02", "2026-12-14"], "2026-12-15", 3)).toEqual([1, 2, 3]);
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `pnpm --filter @expunction/web exec vitest run test/homeData.test.ts` → FAIL, cannot resolve `../src/homeData.ts`.

- [ ] **Step 3: Implement `homeData.ts`** with the exports above (`daysBetween` and `addDays` from `lib.ts`). Note the "as of" day itself is not a step: a client eligible on that day already counts in `startCount`.

- [ ] **Step 4: Run the tests to see them pass** → 6 passed.

- [ ] **Step 5: Build `charts.tsx` and the new `Home.tsx`.** Layout from the mock, top to bottom:
  - Header: greeting, firm line, the tools from `Top`, "Import cases" and the solid "Run check"; under it in-page links (Overview, Needs you with its count, Becoming eligible, Eligible now, AI activity) that scroll to the panels.
  - Four tiles: Eligible now (Sparkline of `countSeries` over eligible-since dates), Eligible in the next 90 days (step Sparkline of `stepSeries`, "Next: <name> · <date>"), Needs you (a two-part bar: facts to confirm, questions of law), Fees at stake (eligible clients × `FLAT_FEE`, in teal, Sparkline of the eligible series × `FLAT_FEE`).
  - "Eligible clients, next 90 days": `StepChart`, labels name + date, amber for `review`; under it fees opening up (count × `FLAT_FEE`), clients to line up, needing review first.
  - "Where your N cases stand": `Donut` over `standing()` of each case's best bucket, with **five** slices (Eligible now teal, Eligible later blue, Needs you amber, Missing facts red, Not eligible gray) because a case's best result can be "needs you". This is one more slice than the spec lists; it keeps every case counted.
  - Needs you table (as today: Open / Decide / Review), AI activity panel (steps, open-model share, latest 3 steps with model chip), Eligible now table (client, charge, remedy, eligible since, rule, `STAGE_LABEL[c.lead.stage]`).

- [ ] **Step 6: Run checks and look.** `pnpm -r test` → web 80. `pnpm -r typecheck` → clean. Open `#/` at 1440×900; Eligible now = the Library's "Eligible now" count; the donut total = the Library's "All cases" count; move "as of" +1 week and see the chart and tiles update.

- [ ] **Step 7: Commit**

```bash
git add packages/web/src/homeData.ts packages/web/src/charts.tsx packages/web/src/pages/Home.tsx packages/web/test/homeData.test.ts
git commit -m "Rebuild Home with real charts in the teal layout"
```

### Task 4: Re-skin the other screens and the portal

**Files:**
- Modify: `packages/web/src/styles.css` (cards, tables, pills, buttons, header, banners, portal)
- Modify: page files only where a hard-coded lavender or violet color is in TSX (find with `grep -rnE '#(7c5cff|6246ea|625b8c|f0edff|4a31c8|ede8ff|e2dafa)' src/`)

**Interfaces:**
- Consumes: tokens and classes from Task 2.
- Produces: nothing new; every existing class takes the new look.

- [ ] **Step 1: Restyle shared classes in `styles.css`.** `.card` takes the `.panel` look (white, `1px var(--line)`, 10 px corners, light shadow); `.top` becomes the white page header of the mock; `.btn.primary` solid teal; `table.t` header row `#f7f8fa` with bold dark labels; `.pill.tone-violet` becomes the teal tint, `.tone-green/amber/pink/grey/blue` take the status colors from the spec table; `.portal` background becomes `#f3f5f8` with teal accents.

- [ ] **Step 2: Replace hard-coded lavender/violet colors** found by the grep above with the CSS variables.

- [ ] **Step 3: Run checks.** The grep returns nothing. `pnpm -r test`, `pnpm -r typecheck`, `pnpm --filter @expunction/web build` → all clean.

- [ ] **Step 4: Commit**

```bash
git add packages/web/src
git commit -m "Re-skin every screen and the client portal in teal"
```

### Task 5: Screenshot every screen

**Files:** none in the repo; screenshots go to the session scratchpad.

- [ ] **Step 1: Take screenshots** of `#/`, `#/library`, `#/library?tab=needs`, `#/cases/bell-marcus`, `#/import`, `#/reports`, `#/outreach`, `#/leads`, `#/inbox`, `#/petitions`, `#/court`, `#/payments`, `#/ai`, `#/integrations`, and one client portal page, at 1280 px wide, scale 1.5, with headless Edge as used for the mocks.
- [ ] **Step 2: Check each one** against the reference screens: no lavender left, coral only on the menus, nothing overlapping or cut off. Fix and re-shoot anything off.
- [ ] **Step 3: Send them to Vamshi** with `SendUserFile`.
