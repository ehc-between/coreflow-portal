# Current-state map: the 5 pilot jobs (pilot #145)

Status: **hypotheses to validate** with real users (research-kit.md). Paths are read from code
(`areas.ts`, page templates, route guards) on `main` @ `524eef0c`, not observed in sessions.
"Steps" = clicks/taps from the landing page after login (`/login` → `/home`), excluding typing.
Personas: **Admin** (`admin`/`quality_manager`, all permissions) and **Ansatt** (`member`:
reads most modules; writes cases, SJA, HMS records, customers, feedback, KPI measurements; **no**
`risk:write`, `documents:approve`, `reports:audit_pack`, `tasks:write`).

Earlier evidence (pre-IA v2, Nov 2026, `cf-test/simplify/*.md`): 84 % of 50 findability tasks
solved, 74 % at first guess, median 2 clicks; failures came from labels hiding contents, one
concept in 2-3 homes, missing outputs, and entry points landing at the start of a structure.
IA v2 and the packages menu changed a lot since; treat those numbers as a prior, not a baseline.

## Summary

| #   | Job                      | Best path today (steps)                                                                                | Alternative paths                                                                                                                                                                            | Main risk (hypothesis)                                                                                                              |
| --- | ------------------------ | ------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Find a deadline          | Admin/Ansatt: Oversikt "Snart i Årshjulet" → row (1) if in the top 3; else Årshjul → month → row (2-3) | Å gjøre → Denne uken / Forfalt (2, mine only, 7 days) · Kontakter ▾ Avtaler og frister → footer "Frister" (3-4) · module lists                                                               | "Årshjul" does not read as "frister"; 3 overlapping date views with different scopes                                                |
| 2a  | Report a case            | Oversikt "Meld avvik" → chip → text → Lag forslag → Meld fra (4)                                       | Avvik (area label) → same wizard (4) · module "Bruk fullt skjema"                                                                                                                            | Works; label says "avvik" but covers injuries, breaches, complaints, ideas                                                          |
| 2b  | Follow up a case         | Avvik ▾ → Alle avvik → Mine → row (4)                                                                  | Avvik label → wizard → "Se alle saker" (3-4) · Å gjøre row (2) if a task exists                                                                                                              | Clicking the area opens a form, not the list; "Alle avvik" opens "Saker"                                                            |
| 3   | Assess a risk            | Admin: Bedriften ▾ Risikovurderinger → Ny risiko → form (3)                                            | Risk quick wizard on `/risk` · Håndbok › process "Hva kan gå galt" (read)                                                                                                                    | Ansatt cannot create a risk; their real path is SJA (Bedriften ▾ SJA → Ny, 3). 8 kinds of assessment in 5 areas                     |
| 4   | Find evidence            | Dokumenter → search/filter → document (2-3)                                                            | Rapporter → Til revisor → audit pack (3, needs `reports:audit_pack`) · Rapporter → "Standarder (ekspertvisning)" → standard → requirement → linked records (4-5) · record page + Vis krav on | "Evidence" is spread over documents, records, attachments, generated files and requirement links; standards view is not in the menu |
| 5   | Produce a readiness view | Oversikt status ring → "what is missing" panel (1-2)                                                   | Rapporter ▾ Internkontroll på ett ark (2) · Rapporter ▾ Til styret → board report "Mangler n" → Last ned (3) · Standarder → Readiness (3-4)                                                  | Several readiness numbers and pages; unclear which one to hand the board                                                            |

## 1. Find a deadline

| Step | Admin                                               | Ansatt                               | Notes                                                                   |
| ---- | --------------------------------------------------- | ------------------------------------ | ----------------------------------------------------------------------- |
| 1    | `/home` side card "Snart i Årshjulet" (3 next)      | same (filtered to what they can see) | Only 3 items; no date range choice                                      |
| 2    | "Se alle" or top menu **Årshjul** → `/annual-cycle` | same                                 | Aggregates ~24 modules' due dates + recurring series + unplanned duties |
| 3    | Pick month in strip → scroll → row action           | "Bare mine" chip                     | One action per row (Send påminnelse, Start, Planlegg …)                 |

Findings (hypotheses)

| ID  | Finding                                                                                                                                                                       | Why it matters                                                                        | Evidence                                                         |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| D1  | **"Årshjul" is the only all-deadlines view, but its name is an HMS planning term**, not "frister"                                                                             | Users looking for "when is X due" may not try it; pilot prototype name is "Frister"   | `areas.ts` annual; `annual_cycle/service.py` (all due-providers) |
| D2  | **Three date views with different scopes**: Oversikt (3 items), Å gjøre `week`/`overdue` (mine, 7 days), Årshjul (all, 12 months)                                             | Users may conclude "nothing is due" from the narrow view                              | `home/data/oversikt.ts`, `core/todo/todo.models.ts`              |
| D3  | **Module deadline pages hide behind other pages**: `/contracts/deadlines` only from a Kontakter footer link; `/assets/calibration`, `/continuity/exercises` are overview-only | Expert users lose a fast door; beginners never see them (fine if Årshjul covers them) | `contacts-page.ts`, `areas.ts` overviewOnly                      |
| D4  | Calendar subscription (`.ics`) exists only on Årshjul                                                                                                                         | Good output; low discoverability                                                      | `annual-cycle-page.ts`                                           |

## 2. Report and follow up a case

| Step | Report (both personas)                                                                                                            | Follow up (both)                                                                        |
| ---- | --------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| 1    | Oversikt primary "Meld avvik" or area **Avvik**                                                                                   | Area **Avvik** ▾ (or label)                                                             |
| 2    | Choose chip (Noe gikk galt · Skadet/nestenulykke · Personopplysninger på avveie · Sikkerhetshendelse · Kunde klaget · Idé) + text | "Alle avvik" → `/cases` (or in-wizard link "Se alle saker (n åpne) →")                  |
| 3    | "Lag forslag" → check suggestion (manual fallback if unavailable)                                                                 | Tab **Mine**                                                                            |
| 4    | "Meld fra" → done page: code, owner notified, next steps, "Følg sakene dine →"                                                    | Row → record page (`/deviations/:id`, `/privacy/breaches/:id`, `/feedback/items/:id` …) |

| ID  | Finding                                                                                                                                                     | Why it matters                                                            | Evidence                                     |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- | -------------------------------------------- |
| C1  | **The area label "Avvik" opens the report wizard, not the case list**; the list is reached from inside the wizard or via ▾                                  | Following up (the frequent job for owners) needs an extra hop and a guess | `areas.ts` speakUp `path: '/speak-up'`       |
| C2  | **Three names for one list**: area "Avvik", item "Alle avvik", page h1 "Saker"; the list also holds injuries, breaches, complaints, ideas, feedback, intake | Label does not predict content; "avvik" carries blame for some users      | `nav.areas.speakUp.*`, `speakup.cases.title` |
| C3  | **Actions live in a separate list** (`/deviations/actions`), next to risk treatments (`/risk/treatments`) and audit findings                                | "Who must do what by when" for a case is on the record page, not on Saker | `cases-page.ts` links                        |
| C4  | **Saker has no export**; CSV exists only on the expert list `/deviations/all`                                                                               | Admins asked for exports per module (memory: UX direction)                | `cases-page.ts` vs `deviations-list.ts`      |
| C5  | Record URLs differ by type (`/deviations`, `/privacy/breaches`, `/feedback/items`), so breadcrumbs/back links depend on the type                            | Back from a record may not return to Saker                                | `deviationsLanding`, `areas.ts` prefixes     |
| C6  | Report flow is strong: one form for 6 types, legal deadline pill (GDPR 72 h), follow-up link                                                                | Keep; measure as control task                                             | `speak-up-page.ts`                           |

## 3. Assess a risk

| Step | Admin                                                                    | Ansatt                                                                               |
| ---- | ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------ |
| 1    | **Bedriften** ▾                                                          | **Bedriften** ▾                                                                      |
| 2    | "Risikovurderinger" → `/risk` (overview: matrix, top risks)              | "Risikovurderinger" → `/risk` read-only (no "Ny risiko") — **dead end for creating** |
| 3    | "Ny risiko" (or quick wizard / suggestions) → form → save                | Back → "SJA" → `/hse/sja/new` (also a home shortcut when HMS is chosen)              |
| 4    | Treatment on the risk record → appears in `/risk/treatments` and Å gjøre | –                                                                                    |

| ID  | Finding                                                                                                                                                                                                                                | Why it matters                                                                    | Evidence                                             |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- | ---------------------------------------------------- |
| R1  | **Ansatt can read risks but not create them**; the menu item says "Risikovurderinger" (assessments) which invites them to try                                                                                                          | Everyday user dead end; the right door is SJA or Meld fra                         | core `risk/manifest.py` ROLE_GRANTS member `_READER` |
| R2  | **Eight assessment types in five areas**: risk (Bedriften), SJA + chemicals (Bedriften), DPIA (Personvern), AI assessments (Bedriften/KI), BIA (Sikkerhet), supplier evaluation (Sikkerhet + Kontakter), environmental aspects (Miljø) | "Where do I assess X?" has no single answer; fine for experts, hard for beginners | `areas.ts`                                           |
| R3  | **Menu label ≠ page title**: "Risikovurderinger" vs h1 "Risiko og muligheter"                                                                                                                                                          | Users check that they landed right by the title                                   | `nav.areas.company.items.risk`, `modules.names.risk` |
| R4  | Risk data shows in context (process page, company card), which is good for retrieval                                                                                                                                                   | Keep the cross-links                                                              | `handbook/:id`, `contacts/:key`                      |

## 4. Find evidence

| Step | Admin                                                                                                                                             | Ansatt                                              |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| 1    | **Dokumenter** → hub tiles or search (Ctrl K)                                                                                                     | same                                                |
| 2    | Alle dokumenter / Policyer / Planer → document → versions + history                                                                               | same (read)                                         |
| 3a   | For an auditor: **Rapporter** → Til revisor → audit pack                                                                                          | No `reports:audit_pack`: group shows, pack is gated |
| 3b   | For a requirement: Rapporter → "Standarder (ekspertvisning)" → standard → requirement → linked records; or switch **Vis krav** on any record page | same (`standards:read`)                             |

| ID  | Finding                                                                                                                                                                                                                             | Why it matters                                                         | Evidence                                                |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- | ------------------------------------------------------- |
| E1  | **Policies have two doors in two areas**: Bedriften card "Policyer" (`/context/policies`) silently redirects to Dokumenter; the active area jumps                                                                                   | Users lose their place; they cannot tell which is the "real" home      | `policiesToDocuments` in `context.routes.ts`            |
| E2  | **Plans have four homes**: Håndbok ▾ Beredskapsplan (`/continuity/plans` or documents), Dokumenter › Planer, Miljø emergency plans, Kontinuitet plans                                                                               | "Where is the emergency plan" depends on modules chosen                | `areas.ts` handbook, `documents-hub.ts`                 |
| E3  | **Håndbok vs Dokumenter**: procedures are documents shown in Håndbok (`?tab=procedures`); Dokumenter lists the non-handbook types; both have "+ Ny …" and "Venter på deg"                                                           | Two places to write, approve and read-confirm the same document kind   | `handbook-page.ts`, `documents-hub` (`handbook=false`)  |
| E4  | **Generated files in three places**: Dokumenter › Arkiv, Rapporter › Lagrede, `/library/saved` (same component); plus `/library` = `/reports/all` (same component); the account-menu term "Dokumenter og rapporter" is a third name | "Where did my downloaded report go?"                                   | `reports.routes.ts`, `library.routes.ts`, `nav.library` |
| E5  | **"Arkiv" means generated reports**, not retired document versions                                                                                                                                                                  | Users expect old/withdrawn documents there                             | `hubs.documents.tiles.archive.hint`                     |
| E6  | **Evidence links are hidden by default** (Vis krav off) and the standards view has no menu door (only a button on Rapporter and Sikkerhet items)                                                                                    | Good for beginners, but admins preparing an audit must know the switch | ux-guide §8 Vis krav                                    |
| E7  | Glossary: evidence = "dokumentasjon", which collides with the area "Dokumenter"                                                                                                                                                     | Users may only look in Dokumenter                                      | ux-guide §7                                             |

## 5. Produce a readiness view

| Step | Admin                                                                                        | Ansatt                |
| ---- | -------------------------------------------------------------------------------------------- | --------------------- |
| 1    | Oversikt status ring per standard → panel "what is missing" / journey                        | same                  |
| 2    | Rapporter ▾ "Internkontroll på ett ark" → `/reports/status`                                  | same (`reports:read`) |
| 3    | Rapporter ▾ "Til styret" → board report row "Mangler n" → "Se hva som mangler" or "Last ned" | read                  |
| 4    | Expert: Standarder → Readiness / Gaps / journey                                              | read                  |

| ID  | Finding                                                                                                                      | Why it matters                                                                          | Evidence                                                                       |
| --- | ---------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| Y1  | **Four readiness surfaces** (home rings, `/reports/status`, board report readiness, `/standards/readiness` + journeys)       | Prior research found disagreeing percentages; users must choose which to show the board | `home-page.ts`, `reports.routes.ts`, `standards.routes.ts`; simplify-plan §1.1 |
| Y2  | **"Til styret" hint says "Ledelsens gjennomgang"** while Årshjul also has "Ledelsens gjennomgang"                            | Two doors with one name, different jobs (report vs meeting)                             | `nav.areas.reports.items.board.hint`                                           |
| Y3  | Rapporter dropdown omits "Til Datatilsynet" and "Til kunder og ansatte" (hub only) although Miljø links into `?to=authority` | Inconsistent doors to outputs                                                           | `areas.ts` reports                                                             |
| Y4  | The board/auditor outputs show "Mangler n" with links to fix: strong pattern                                                 | Keep and reuse for the pilot readiness view                                             | `reports/hub/report-groups.ts`                                                 |

## Cross-cutting findings

| ID  | Finding                                                                                                                                             | Why                                                                      | Evidence                                     |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ | -------------------------------------------- |
| X1  | **Docs drift**: ux-guide §8 / ia-v2 describe nine areas, "Meld fra" and "Innboks"; code has 12 areas, "Avvik", an "Å gjøre N" badge and a chat icon | New engineers and the research kit could test the wrong IA               | `ux-guide.md` §8 vs `areas.ts`, `top-bar.ts` |
| X2  | **Glossary violation**: menu "Lover og regler" vs binding "Lover og forskrifter" (h1 uses the binding term)                                         | §7 is binding                                                            | `nav.areas.company.items.obligations`        |
| X3  | **Menu changes with chosen standards** (packages), so two orgs see different menus                                                                  | Card sort and first-click tests must fix one package profile per session | `areas.ts` `when`                            |
| X4  | Supplier evaluation has 2 menu homes (Sikkerhet "Leverandørrisiko", Kontakter "Leverandørevaluering") with different labels                         | One concept, two names                                                   | `areas.ts`                                   |
| X5  | Handbook fallback link goes to legacy `/my-work` (redirects to `/todo`)                                                                             | Harmless, but a stale route in a pilot page                              | `handbook-page.ts`                           |
