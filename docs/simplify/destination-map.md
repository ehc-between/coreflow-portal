# Destination map: task-oriented prototype (pilot #145)

> **PROTOTYPE TO TEST — NOT TO IMPLEMENT YET.** This map is the input for the card sort and
> first-click tests in `research-kit.md`. The top-menu areas stay as they are (SCOPE.md) until
> the product owner has the results (`decisions.md` D1-D3). What may ship now is listed in
> `engineering-plan.md` §1 (cross-links, breadcrumbs, back links, labels that fix glossary
> errors).

## 0. Design rules for the prototype

1. **Five homes, named after jobs**, each answers one question:

| Home (nb / en)                                   | Question it answers                                                                              | Today's areas it absorbs                                    |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------ | ----------------------------------------------------------- |
| **Start · Å gjøre** / Start · To do              | "What should I do now?"                                                                          | Oversikt, Å gjøre, (Årshjul deadlines as a view, variant B) |
| **Meld fra · Saker** / Report · Cases            | "Something happened — report it, follow it up"                                                   | Avvik                                                       |
| **Bedriften** / Company                          | "What is true about our company?" (risks, roles, laws, people, contacts, assets, standard areas) | Bedriften, Folk, Kontakter, Miljø, Sikkerhet, Personvern    |
| **Dokumenter** / Documents                       | "How do we work, and where is the written proof?"                                                | Dokumenter, Håndbok                                         |
| **Frister og rapporter** / Deadlines and reports | "What is due, and what can I hand over?"                                                         | Årshjul (variant A), Rapporter, Standarder (expert)         |

2. **No URL moves.** Every route keeps its path; only menu targets, overview cards,
   breadcrumbs and back links change. Redirect table (§4) is empty by design.
3. **No "Mer" menu.** Doors that do not fit a dropdown (max 6) appear as cards on the home's
   overview page and in search, as today (`overviewOnly`).
4. **One concept, one home**; other homes link to it (cross-link), never copy it.
5. Package rules (`when` flags) and module/permission gates are unchanged.

## 1. Home pages (prototype anatomy)

| Home                 | Overview URL (existing)                   | Primary action            | Sections on the overview                                                                                                | Dropdown (≤ 6)                                                                           |
| -------------------- | ----------------------------------------- | ------------------------- | ----------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Start · Å gjøre      | `/home` (+ `/todo`)                       | Meld fra                  | Å gjøre top 5 · Snart forfaller (3) · Status per standard (rings) · Snarveier                                           | _(none: Start has no dropdown)_                                                          |
| Meld fra · Saker     | **`/cases`** (label click)                | Meld fra → `/speak-up`    | Åpne · Mine · Lukket · type chips · Tiltak · Varslinger                                                                 | Meld fra · Saker · Mine saker · Tiltak · Varslinger* · Kundetilbakemeldinger*            |
| Bedriften            | `/company`                                | Rediger profil / Legg til | Bedriften på én side · Risiko · Ansvar · Lover · Folk · Kontakter · Fagområder (Miljø, Sikkerhet, Personvern, KI)       | Risikoer · Roller og ansvar · Lover og forskrifter · Folk · Kontakter · SJA\*            |
| Dokumenter           | `/documents`                              | + Nytt dokument           | Håndbok (prosesskart + rutiner) · Policyer · Planer · Maler · Eksterne · Venter på deg                                  | Håndbok · Alle dokumenter · Policyer · Planer · Maler · Venter på deg                    |
| Frister og rapporter | `/annual-cycle` (variant A) or `/reports` | Last ned / Planlegg       | Frister (12 months) · Til styret · Til revisor · Til Datatilsynet · Til kunder og ansatte · Status (one readiness view) | Frister · Til styret · Til revisor · Status · Revisjoner\* · Standarder (ekspertvisning) |

`*` = shown only with its module/permission/package, as today.

Variant to test (card sort + first-click task 1): **A** deadlines under "Frister og rapporter"
(pilot naming) vs **B** deadlines as a "Frister" tab of Start. Recommendation: test both, ship
the one with higher first-click success.

## 2. Every current destination → home, cross-links, breadcrumb

Breadcrumb format: `Home › Section › Record`. "→" = cross-link shown on the page.

### 2.1 Start · Å gjøre

| Current destination        | Home › section                               | Cross-links                                             | Breadcrumb                     |
| -------------------------- | -------------------------------------------- | ------------------------------------------------------- | ------------------------------ |
| `/home`                    | Start                                        | → Å gjøre, Frister, Meld fra, status rings → Status     | Start                          |
| `/todo`                    | Start › Å gjøre                              | → each row's record; → Frister ("se alt som forfaller") | Start › Å gjøre                |
| `/tasks/:id`, `/tasks/new` | Start › Å gjøre › Oppgave                    | → source record                                         | Start › Å gjøre › {title}      |
| `/tasks/recurring`         | Frister og rapporter › Frister › Gjentakende | → Å gjøre                                               | Frister › Gjentakende oppgaver |
| `/review/:id`              | Start › Å gjøre › Gjennomgang                | → document                                              | Start › Å gjøre › {doc}        |
| `/chat`                    | Start (top bar icon)                         | → record ("Diskuter")                                   | Meldinger                      |
| `/setup`                   | Account menu                                 | → Standarder og tillegg                                 | –                              |

### 2.2 Meld fra · Saker

| Current destination                          | Home › section                                                             | Cross-links                                               | Breadcrumb                    |
| -------------------------------------------- | -------------------------------------------------------------------------- | --------------------------------------------------------- | ----------------------------- |
| `/cases`                                     | Meld fra · Saker (label target, **was `/speak-up`**)                       | → Meld fra, Tiltak, Statistikk, Avansert liste, Eksporter | Saker                         |
| `/speak-up`                                  | Meld fra · Saker › Meld fra                                                | → Saker (Mine) after submit                               | Saker › Meld fra              |
| `/deviations/:id`, `/print`, `/edit`, `/new` | Saker › Avvik                                                              | → Saker (back), Tiltak, linked risk/process               | Saker › {code}                |
| `/deviations/all`, `/stats`                  | Saker › Avansert liste / Statistikk (expert)                               | → Saker                                                   | Saker › Avansert liste        |
| `/deviations/actions`                        | Saker › Tiltak                                                             | → case, Å gjøre                                           | Saker › Tiltak                |
| `/deviations/intake/*`                       | Saker › Varslinger                                                         | –                                                         | Saker › Varslinger            |
| `/privacy/breaches/*`                        | Saker › Personvernbrudd (record) · register also in Bedriften › Personvern | → Personvern                                              | Saker › {code}                |
| `/feedback/*`                                | Saker › Kundetilbakemeldinger                                              | → Kontakter card                                          | Saker › Kundetilbakemeldinger |
| `/report/:token` (public)                    | –                                                                          | –                                                         | –                             |

### 2.3 Bedriften

| Current destination                                                              | Section                                                                | Cross-links                                            | Breadcrumb                                  |
| -------------------------------------------------------------------------------- | ---------------------------------------------------------------------- | ------------------------------------------------------ | ------------------------------------------- | ---------------------------- | --------------------- |
| `/company`, `/company/topics`                                                    | Bedriften                                                              | → every section                                        | Bedriften                                   |
| `/risk`, `/risk/risks/*`, `/treatments`, `/opportunities/*`                      | Risikoer                                                               | → SJA (for Ansatt), process, Til revisor (risk report) | Bedriften › Risikoer › {code}               |
| `/hse/sja/*`, `/hse/chemicals/*`                                                 | Risikoer › SJA · Kjemikalier                                           | → Risikoer                                             | Bedriften › SJA                             |
| `/context/responsibilities/*`, `/matrix`                                         | Roller og ansvar                                                       | → Folk                                                 | Bedriften › Roller og ansvar                |
| `/obligations/*`                                                                 | Lover og forskrifter                                                   | → Krav (Vis krav)                                      | Bedriften › Lover og forskrifter            |
| `/objectives/*`, `/kpis/*`                                                       | Mål og KPI-er                                                          | → Status                                               | Bedriften › Mål og KPI-er                   |
| `/context/interested-parties                                                     | scopes                                                                 | analyses/\*`, `/interview`                             | Kontekst (overview cards)                   | → Standarder                 | Bedriften › {section} |
| `/context/policies`                                                              | → **Dokumenter › Policyer** (already redirects)                        | card in Bedriften links there, labelled "i Dokumenter" | Dokumenter › Policyer                       |
| `/projects/*`                                                                    | Prosjekter                                                             | –                                                      | Bedriften › Prosjekter                      |
| `/people`, `/people/**`, `/training/**`, `/recruitment/**`, `/hse/consultations  | ppe/_`, `/people/health-surveillance/_`, `/people/work-environment/\*` | Folk (sub-hub, keeps `/people`)                        | → Roller og ansvar, Opplæring in Å gjøre    | Bedriften › Folk › {section} |
| `/contacts`, `/contacts/:key`, `/customers/**`, `/suppliers/**`, `/contracts/**` | Kontakter (sub-hub, keeps `/contacts`)                                 | → Frister (contract deadlines), Saker (complaints)     | Bedriften › Kontakter › {name}              |
| `/environment/**`                                                                | Fagområder › Miljø (keeps `/environment`)                              | → Miljørapport in Rapporter                            | Bedriften › Miljø › …                       |
| `/security`, `/assets/**`, `/continuity/**`, `/standards/soa`                    | Fagområder › Sikkerhet                                                 | → SoA in Rapporter (expert)                            | Bedriften › Sikkerhet › …                   |
| `/privacy/**` (not breaches)                                                     | Fagområder › Personvern                                                | → Personvernerklæring in Dokumenter                    | Bedriften › Personvern › …                  |
| `/ai-governance/**`                                                              | Fagområder › KI-systemer                                               | –                                                      | Bedriften › KI-systemer › …                 |
| `/suppliers/evaluations`                                                         | Kontakter › Leverandørvurdering (one label; Sikkerhet links to it)     | → Sikkerhet                                            | Bedriften › Kontakter › Leverandørvurdering |

### 2.4 Dokumenter

| Current destination                                                                             | Section                                                                                        | Cross-links                                            | Breadcrumb                                 |
| ----------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- | ------------------------------------------------------ | ------------------------------------------ |
| `/documents`                                                                                    | Dokumenter                                                                                     | → Håndbok, Policyer, Planer                            | Dokumenter                                 |
| `/handbook`, `/handbook/:id`, `?tab=procedures`                                                 | Håndbok (keeps `/handbook`)                                                                    | → process risks (Bedriften), cases per process (Saker) | Dokumenter › Håndbok › {process}           |
| `/processes/**`                                                                                 | Håndbok › Prosesser (edit)                                                                     | → `/handbook/:id`                                      | Dokumenter › Håndbok › {process} › Rediger |
| `/hse`                                                                                          | Håndbok › HMS-håndbok                                                                          | → SJA, AMU, vernerunder                                | Dokumenter › HMS-håndbok                   |
| `/documents/all?type=policy`                                                                    | Policyer                                                                                       | → Bedriften                                            | Dokumenter › Policyer                      |
| `/documents/all?kind=plan`, `/continuity/plans/*`, `/environment/emergency-plans/*`             | Planer (one list; module records linked from it)                                               | → Sikkerhet, Miljø                                     | Dokumenter › Planer › {plan}               |
| `/documents/all`, `/new`, `/:id`, `/edit`, `/history`                                           | Alle dokumenter                                                                                | → Krav dette dokumenterer (Vis krav)                   | Dokumenter › {title}                       |
| `/documents/templates`, `/external/*`, `/campaigns/*`, `/waiting`, `/read-confirm`, `/register` | Maler · Eksterne · Lesekampanjer · Venter på deg · Lesebekreftelser · Dokumentstyring (expert) | –                                                      | Dokumenter › {section}                     |
| `/documents/archive`                                                                            | **Rename label to "Ferdige rapporter"**, links to Frister og rapporter › Lagrede (same list)   | → Rapporter                                            | Dokumenter › Ferdige rapporter             |
| `/privacy/documents`                                                                            | Personvern section, also listed under Dokumenter › Policyer                                    | → Personvern                                           | Bedriften › Personvern › Dokumenter        |

### 2.5 Frister og rapporter

| Current destination                                                                                                                                       | Section                                            | Cross-links                          | Breadcrumb                       |
| --------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- | ------------------------------------ | -------------------------------- |
| `/annual-cycle`                                                                                                                                           | Frister (12 months, all dated duties)              | → Å gjøre (mine), calendar subscribe | Frister og rapporter › Frister   |
| `/hse/safety-rounds`, `/inspections/**`, `/audits/**`, `/management-review/**`, `/assets/calibration`, `/continuity/exercises/**`, `/contracts/deadlines` | Frister › {kind} (planned activities)              | → Frister, records                   | Frister › {kind} › {record}      |
| `/reports`                                                                                                                                                | Rapporter (audience groups)                        | → Status, Lagrede                    | Frister og rapporter › Rapporter |
| `/reports/status`                                                                                                                                         | **Status** (the one readiness view, decision D5)   | → Standarder, Mangler-lists          | Frister og rapporter › Status    |
| `/reports/saved`, `/generated/:id`, `/library/saved`, `/library/generated/:id`                                                                            | Lagrede rapporter (one label; all URLs kept)       | → Dokumenter › Ferdige rapporter     | … › Lagrede                      |
| `/reports/all`, `/library`                                                                                                                                | Alle utdata (expert; same component)               | –                                    | … › Alle utdata                  |
| `/reports/exports`, `/registers`                                                                                                                          | Eksport av registre · Alle registre (A–Å) (expert) | –                                    | … › Eksport                      |
| `/reports/custom/**`, `/dashboards`                                                                                                                       | Egne rapporter (expert)                            | –                                    | … › Egne rapporter               |
| `/reports/audit-packs/**`                                                                                                                                 | Til revisor › Revisjonspakke                       | → Standarder                         | … › Til revisor › {pack}         |
| `/standards/**`                                                                                                                                           | Standarder (ekspertvisning)                        | → gaps → record to fix               | … › Standarder › {standard}      |

### 2.6 Outside the homes (unchanged)

`/settings/**`, `/settings/standards`, `/settings/modules/**`, `/account/**`, `/admin/**`,
`/no-access`, public routes: account menu / public, no breadcrumb change.

## 3. Plain-language labels (nb / en)

| Concept                  | nb (proposed)               | en                            | Replaces / note                                                                       |
| ------------------------ | --------------------------- | ----------------------------- | ------------------------------------------------------------------------------------- |
| Landing                  | Start                       | Start                         | "Oversikt" (glossary: dashboard = oversikt; keep "Oversikt" as page h1 if PO prefers) |
| To-do list               | Å gjøre                     | To do                         | –                                                                                     |
| Report                   | Meld fra                    | Report something              | –                                                                                     |
| Case list                | Saker                       | Cases                         | "Alle avvik", area "Avvik"                                                            |
| My cases                 | Mine saker                  | My cases                      | –                                                                                     |
| Corrective actions       | Tiltak                      | Actions                       | –                                                                                     |
| Whistleblowing           | Varslinger                  | Whistleblowing reports        | "Varsling"                                                                            |
| Company                  | Bedriften                   | Company                       | –                                                                                     |
| Risks                    | Risikoer                    | Risks                         | "Risikovurderinger" (menu) vs "Risiko og muligheter" (h1): use one                    |
| Safe job analysis        | Sikker jobbanalyse (SJA)    | Safe job analysis             | glossary §7                                                                           |
| Laws                     | Lover og forskrifter        | Laws and regulations          | "Lover og regler" (glossary violation)                                                |
| Supplier evaluation      | Leverandørvurdering         | Supplier evaluation           | "Leverandørrisiko", "Leverandørevaluering" (glossary §7)                              |
| Documents                | Dokumenter                  | Documents                     | –                                                                                     |
| Handbook                 | Håndbok                     | Handbook                      | –                                                                                     |
| Plans                    | Planer                      | Plans                         | one list for emergency/continuity/environment plans                                   |
| Generated files          | Ferdige rapporter           | Finished reports              | "Arkiv" (expect retired documents)                                                    |
| Waiting for you          | Venter på deg               | Waiting for you               | –                                                                                     |
| Deadlines                | Frister                     | Deadlines                     | "Årshjul" kept as page subtitle ("årshjulet")                                         |
| Deadlines + reports home | Frister og rapporter        | Deadlines and reports         | prototype name                                                                        |
| Readiness                | Status (kravdekning)        | Status (requirement coverage) | glossary: readiness = kravdekning                                                     |
| Evidence                 | Dokumentasjon               | Evidence                      | glossary §7; explain in help that it is not only "Dokumenter"                         |
| Standards (expert)       | Standarder (ekspertvisning) | Standards (expert view)       | –                                                                                     |

## 4. Redirect table

| Old URL  | New URL | Why                                                                                                                         |
| -------- | ------- | --------------------------------------------------------------------------------------------------------------------------- |
| _(none)_ | –       | All paths stay. Only the **menu target** of the Saker area label changes (`/speak-up` → `/cases`), which is not a redirect. |

If D1 later chooses to move a URL, add it to `layout/legacy-redirects.ts` with `moved()` (query
string kept) and a spec, as done for `/reports/definitions/**`.

## 5. What stays prominent for expert users

| Capability                                                | Where it stays (one click from its home)                                                |
| --------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| Advanced deviation list + CSV, statistics                 | Saker header links "Avansert liste", "Statistikk"                                       |
| Risk matrix, treatment plans, opportunities               | Risikoer overview tabs                                                                  |
| SoA, gaps, journeys, readiness by standard                | Standarder (ekspertvisning) in the Frister og rapporter dropdown; SoA also in Sikkerhet |
| Vis krav switch (requirement links everywhere)            | Top bar, unchanged                                                                      |
| Audit programmes, findings, certifications                | Frister › Revisjoner                                                                    |
| Document control register, read-confirm matrix, campaigns | Dokumenter dropdown / overview                                                          |
| Register exports, custom reports, dashboards, audit packs | Frister og rapporter overview links                                                     |
| Process editing, interaction map                          | Håndbok links                                                                           |
| Module configuration                                      | `/settings/modules/:key` (gear on module pages)                                         |
| Search (Ctrl K) and Spør CoreFlow (Ctrl J)                | Top bar, unchanged                                                                      |
| Direct record URLs (emails, digests, calendar feeds)      | Unchanged                                                                               |
