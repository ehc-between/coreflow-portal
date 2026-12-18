# Shell accessibility review (S6 "PATTERN", #151)

Scope: the application shell (`layout/**`), the shared page header and the design tokens,
against WCAG 2.1 AA. Reviewed 2026-12-18 on the dev API with the demo org (nb), at 1440 px
and 375 px, keyboard only, plus a token contrast calculation. Pages inside features were
not audited here (each pilot owns its page); feature-level findings are listed at the end
for the owning agents.

Status legend: **Fixed** (in this change) · **OK** (meets the rule, no change) ·
**Open** (needs a decision or belongs to another item).

## 1. Summary

| #   | Area                      | Finding                                                                                                                                                           | WCAG               | Status                |
| --- | ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------ | --------------------- |
| 1   | Route change              | Focus stayed on the clicked menu link; screen readers did not hear the new page                                                                                   | 2.4.3, 4.1.3       | **Fixed**             |
| 2   | Route change              | `<main>` is the scroll container, so a new page opened at the old scroll position                                                                                 | 2.4.3              | **Fixed**             |
| 3   | Contrast                  | `fg-subtle` (#6b7383) was 4.37:1 on `bg`, 4.25:1 on `surface-2`, 3.96:1 on `surface-3`                                                                            | 1.4.3              | **Fixed**             |
| 4   | Contrast                  | Base tones used as text: `warn` 3.84:1, `pass` 4.39:1 on white; `info`, `fail` < 4.5:1 on `bg`                                                                    | 1.4.3              | **Fixed**             |
| 5   | Contrast                  | Primary hover (`accent-2`) put white text at 3.91:1                                                                                                               | 1.4.3              | **Fixed**             |
| 6   | Contrast (dark theme)     | White on filled accent 3.46:1, on danger 2.87:1 (every primary button)                                                                                            | 1.4.3              | **Fixed**             |
| 7   | Contrast                  | `app-alert` text used base tones on soft backgrounds (< 4.5:1)                                                                                                    | 1.4.3              | **Fixed**             |
| 8   | Focus visible             | Top-menu dropdown rows showed focus only as a background change (~1.1:1)                                                                                          | 2.4.7, 1.4.11      | **Fixed**             |
| 9   | Focus visible             | No global focus style: plain buttons got the browser default, other elements none                                                                                 | 2.4.7              | **Fixed**             |
| 10  | Wayfinding                | No consistent way back to the area overview; a redirect (Bedriften › Policyer) moved the user to Dokumenter silently                                              | 2.4.8 (AAA), 3.2.3 | **Fixed**             |
| 11  | Consistent identification | Menu labels differed from page titles (Risikovurderinger / Risiko og muligheter, Lover og regler / Lover og forskrifter, Leverandørrisiko / Leverandørevaluering) | 3.2.4              | **Fixed**             |
| 12  | Target size               | Area ▾ toggles were 22 px wide                                                                                                                                    | 2.5.8 (2.2)        | **Fixed**             |
| 13  | Skip link                 | "Hopp til innholdet" is the first focusable element and moves focus into `<main>`; white text on the dark accent was 3.46:1                                       | 2.4.1              | OK / **Fixed** colour |
| 14  | 375 px                    | No horizontal scroll (`scrollWidth` 375 = `innerWidth`); header actions wrap; "‹ Bedriften" back link                                                             | 1.4.10             | OK                    |
| 15  | 375 px                    | The wrapped top menu takes 4 rows (~190 px) before the page starts                                                                                                | 1.4.10             | **Open**              |
| 16  | Target size               | "Vis krav" switch is 34 × 20 px (spacing exception applies)                                                                                                       | 2.5.8 (2.2)        | Open                  |
| 17  | Keyboard order            | Top bar: brand → areas (label, ▾) → Vis krav → search → Å gjøre → chat → avatar; page: trail → actions (secondary, primary, ⋯, ⚙) → sub-nav → help → content      | 2.4.3              | OK                    |

## 2. Fixes in this change

**Route change focus and scroll** (`layout/route-focus.ts`, installed by `MainLayout`).
On a path change `<main>` scrolls to the top (not for `#fragment` links) and focus moves to
the new page's h1 (`tabindex="-1"`), falling back to `<main>`. Not on query-only changes
(tabs, filters), not on the first load, and not when focus is somewhere the page placed it
(an autofocused field, a dialog, the assistant panel): only when focus is lost (`<body>`)
or still in the top bar. Verified: Tab to "Dokumenter" in the menu, Enter → focus on the
h1 "Dokumenter", `scrollTop` 0.

**Tokens** (`src/styles.scss`, light theme; ratios on `surface` / `bg` / `surface-2`):

| Token         | Before  | After   | Ratios after                                           |
| ------------- | ------- | ------- | ------------------------------------------------------ |
| `--fg-subtle` | #6b7383 | #626a7a | 5.44 / 4.99 / 4.85 (4.51 on `surface-3`)               |
| `--pass`      | #108a52 | #0e8049 | 5.00 / 4.58                                            |
| `--warn`      | #b5740a | #9a6300 | 5.05 / 4.63                                            |
| `--fail`      | #cf3a3a | #c43232 | 5.46 / 5.00; white on it 5.46                          |
| `--info`      | #2f6fdb | #2b67d4 | 5.26 / 4.82                                            |
| `--accent-2`  | #7c6ef2 | #4b3dd8 | white on it 7.10 (hover darkens instead of lightening) |

New tokens `--on-accent` / `--on-fail` (Tailwind `text-on-accent`, `text-on-fail`): white
in light, #0b0d12 in dark (5.61:1 on the dark accent, 6.76:1 on the dark fail).
`app-button` uses them; feature markup that writes `bg-accent text-white` or
`bg-fail text-white` follows them in the dark theme through one rule in `styles.scss`, so
no feature file had to change. The `*-ink` tones were already AA and are unchanged.

**Focus ring**: one global `:focus-visible` outline (2 px `accent`, offset 2 px) in the
Tailwind base layer (`src/tailwind.css`), so components that draw their own
`focus-visible:ring-2 ring-accent` still win. Top-menu dropdown rows got an inset ring.

**Wayfinding**: `layout/area-trail.ts` derives the area of the URL from `areas.ts` (longest
prefix, the visible menu only). `app-page-header` leads every trail with it ("Bedriften ›
Risiko og muligheter"; "‹ Bedriften" on phones). A guard redirect into another area shows
"‹ Tilbake til Bedriften" at every width, so the jump of the highlighted area is explained.
Search knows every area and item by plain words (`layout/area-search-words.ts`: "saker",
"avvik", "frister", "bevis", "revisor" …).

**Labels**: menu items now use the page titles / glossary: Bedriften › "Risiko og
muligheter", "Lover og forskrifter"; Sikkerhet › "Leverandørevaluering" (same as under
Kontakter). No area renamed, regrouped or removed.

**QA round 1 (same item).** A page that passes only its linked parent as a crumb
(`/assets/changes`, `/assets/access-reviews`, `/assets/calibration`) now gets its h1 as
the current page after it, instead of showing the parent as the current page. The h1 is
not repeated when it is the area's name ("Dokumenter › Dokumenter"). The separate "‹" link
hides from 640 px whenever the trail shows the same target. The context interview wizard
opts out (`[areaCrumb]="false"`). Moving between tabs of a module's tab bar
(`app-module-nav`, `[role=tablist]`) keeps focus on the activated tab and the scroll
position, instead of jumping to the h1.

## 3. Open items

- **IA follow-up: longest-prefix area mismatches.** The area of a URL is its longest
  matching prefix in `areas.ts`, the same rule as the menu highlight. Some pages sit
  under a prefix of another area than the dropdown item that links to them (for example
  `/suppliers/evaluations` is an item in both Sikkerhet and Kontakter, `/privacy` moves
  between Bedriften and Personvern with the chosen standards, `/assets/calibration` is an
  Årshjul item under the Sikkerhet prefix `/assets`). The breadcrumb then names the area
  of the prefix, not the one the user came through. Left as is on purpose: it is consistent
  with the highlight, and fixing it means deciding each page's single home, which is part
  of the IA validation with users. List of affected items: compare every `item.path` with
  `activeAreaKey(item.path)` (a one-line check in `areas.spec.ts` when the IA is settled).
- **#15 Menu height at 375 px.** Every area is always visible (product rule: no "Mer"),
  so on a phone the menu wraps to four rows. Options to validate with users together with
  the labels: a horizontally scrolling single row with visible scroll affordance, or
  collapsing the menu behind one "Meny" button that opens the full list (not a "Mer": all
  areas, nothing hidden). Not changed here because the menu structure is under research.
- **#16 Vis krav switch** is 20 px tall; meets 2.5.8 through spacing, but a 24 px hit area
  would be kinder.
- **Focus styles in features.** 14 elements use `focus:outline-none` with no ring (for
  example `features/customers/customers-list.ts`, `features/feedback/**`,
  `shared/language-switcher`); about 170 use `outline-none` on inputs that rely on a
  border colour change. The global ring does not reach them (utilities win). Each owner
  should add `focus-visible:ring-2 focus-visible:ring-accent`.
- **Small status links on the risk overview** ("Identifisert", "Vurdert" …) are 19 px
  tall: risk pilot (#148).
- **Pages with their own h1 outside `app-page-header`** still get focus (the first h1 in
  `<main>`); a page with two h1s gets the first.

## 4. How it was checked

- Contrast: computed from the token values (WCAG relative luminance), light and dark.
- Keyboard: Tab from the top of `/risk` (1440 px) and route change by keyboard from the
  top menu; the redirect from Bedriften › Policyer.
- 375 px: `scrollWidth` vs `innerWidth`, targets smaller than 24 px, the back link.
- Unit tests: `shared/ui/task-pattern.spec.ts` (area trail, page header wayfinding,
  task item / meta states, route focus), `layout/area-search-words.spec.ts` (every area
  and item has search words; the plain-word queries find their destination).
