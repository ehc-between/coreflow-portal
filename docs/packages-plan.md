# Grunnpakke + standarder: feature inventory, package mapping and build plan

Status: plan, 2026-12-14. Read-only analysis of `coreflow-portal` (main @ `113585e8`) and
`coreflow-core` (main @ `3cb6109`). Not committed.

Target (owner, 2026-12-14): one **Grunnpakke** for everyone, **standards as building blocks**,
**add-ons**, a **menu that follows the chosen standards** (no "Mer"), and **one "Å gjøre"
list** replacing next actions, inbox, Mitt arbeid and the task list. Price by number of
standards (display only).

> **Caveat: the prototype was not available.** The file named in the brief
> (`…\scratchpad\coreflow-simple-start.html`) does not exist on disk, and no file containing
> `buildAreas` was found in the session scratchpads, the orca folders or `D:\Projects\CoreFlow`.
> The new menu locations below are therefore a **proposal** built from the brief's package
> list, the current IA (`docs/ia-v2.md`, `layout/areas.ts`) and the backend manifests. Every
> "new location" cell must be checked against the prototype's `STANDARDS` / `BASE` /
> `buildAreas` data before the portal work packages start (§7, WP-0).

Legend used throughout:

- **G** = Grunnpakke (always on). **Std:** a standard building block: `45001`, `9001`,
  `14001`, `MFT` (Miljøfyrtårn, option on the 14001 block), `27001`, `NIS2`
  (digitalsikkerhetsloven), `GDPR+` (GDPR utvidet), `42001/AIA` (ISO 42001 + EU AI Act).
  **Add-on:** `Rekruttering`, `Kontrakter`. **Platform** = always there, not part of any
  package (account, settings, search, chat, help…).
- `anyISO` = any of 9001 / 14001 / 45001 / 27001 / 42001.
- Permissions are the portal route guards (`permissionGuard`) and, for module routes,
  `moduleRoute()` = module enabled + `<module>:read` (`src/app/app.routes.ts`).

---

## 0. What already exists that this plan builds on (do not rebuild)

| Exists | Where | Use in the new model |
|---|---|---|
| Setup packages (U09): `internal_control`, `quality`, `security_privacy`, `full` → module sets | core `app/platform/modules/packages.py`; `GET /orgs/{org}/modules/packages`, `POST /modules/packages/{key}/apply` | Replace by the package catalogue in §4; keep the endpoints until the portal stops calling them |
| Brønnøysund lookup | core `app/platform/modules/brreg.py`, `GET /orgs/{org}/setup/registry/{orgnr}` (portal `core/modules/modules-api.ts:126`); also `GET /customers/registry/{orgnr}` (`app/modules/customers/brreg_lookup.py`) | Reuse. Extend `to_profile()` with `naeringskode1.kode` (NACE), `organisasjonsform` and the raw employee count for the recommendation |
| Framework recommendations | `POST /orgs/{org}/setup/recommendations` (`service.recommendations()`: every module whose `frameworks` intersect) | Basis of the package → module resolver |
| Profile frameworks ↔ enabled standards sync | core `app/platform/modules/scope_sync.py` (A26) | Choosing a standard block = profile framework + `org_standard.enabled` |
| Setup wizard | portal `features/org-modules/setup/` (steps `profile, frameworks, modules, policies, risks, ropa, done`), core `/setup`, `/setup/step`, `/setup/complete`, `/setup/starters`, starter providers (`/starter-setup/{key}/ai-proposals`, `/accept`) | Rebuilt as the onboarding wizard (WP-P1); starters stay |
| Obligations starter with Norwegian laws (arbeidsmiljøloven, internkontrollforskriften, personopplysningsloven, NIS2/AI Act when relevant) | core `app/modules/obligations/starter.py` (`obligations.laws`) | Grunnpakke "Lover og regler" content |
| Whistleblowing template + public form | core `app/modules/deviations/templates/whistleblowing.json`, `intake.py`; portal `/report/:token`, `/deviations/intake` | Grunnpakke "Varsling" |
| NIS2 incident reporting stages | core `app/models/deviation.py` (authority notifications `gdpr_33`, `nis2_early_warning`, `nis2_notification`, `nis2_final_report`, `arbeidstilsynet`), `app/modules/deviations/notices.py` (outputs `deviations.nis2_*`); portal `core/deviations/deviation.models.ts` | NIS2 "24 h reporting" is **partly built**: see §3.2 |
| AI Act risk classification | core `app/modules/ai_governance/catalog.py` (`RISK_CLASSES`, prohibited practices), portal `/ai-governance/systems/:id/classify` | Exists: not a gap |
| One work list (U08) | core `app/platform/tasks/work.py` (`GET /my-work`, lanes, groups, `HOOK_WORK_ITEMS`) | The core of the Å gjøre feed (§5) |

---

## 1. Full inventory

Counts: **192 inventory rows** (6 public, 30 workspace/platform, 33 settings, 123 module
features), **30 registry modules** (27 toggleable, 3 always-on), **8 framework keys**, **8
standard catalogues + 5 cross-mappings** in the seed, **41 output (document/report) keys**.
All 192 rows are mapped in §2.2; §3.1 lists 20 places where something would be lost without
a new home; §3.2 lists 16 target items, of which 14 are real gaps, 1 is partly built (NIS2
reporting) and 1 already exists (AI Act classification).

### 1.1 Public routes (outside the shell)

| ID | Feature | Route(s) | Backend module | Current menu | Permission |
|---|---|---|---|---|---|
| P1 | Sign in (+ MFA challenge) | `/login` | auth (`/auth/login`, `/auth/mfa/verify`) | none | public |
| P2 | Accept invitation | `/invite/accept` | invitations | none | token |
| P3 | Password reset | `/forgot-password`, `/reset-password` | auth | none | public |
| P4 | Public customer survey | `/survey/:token` | `feedback` | none | token |
| P5 | Certificate check (QR) | `/verify/certificate/:code` | `training` | none | public |
| P6 | Anonymous / whistleblowing report form | `/report/:token` | `deviations` (intake, `public_routes.py`) | none (intake link) | token |

### 1.2 Workspace, shell and platform features

| ID | Feature | Route(s) / place | Backend | Current menu | Permission |
|---|---|---|---|---|---|
| W1 | Oversikt (greeting, quick actions, "Dette bør du gjøre nå", Snart frist, "Hvor står dere?", setup card) | `/home` (`/`, `/dashboard` redirect) | platform/journeys `GET /home` | Oversikt | member |
| W2 | Next actions (dismissable "do this now") | on `/home`; `GET/POST /next-actions` | platform/journeys + `HOOK_NEXT_ACTIONS` | Oversikt | member |
| W3 | Mitt arbeid (tabs overdue / this week / later / review / acknowledge / training; Mine/All; list/board) | `/my-work` | platform/tasks `GET /my-work` | Inbox › "Se alt" | member (`tasks` always on) |
| W4 | Task list, new, detail, edit, checklist | `/tasks`, `/tasks/new`, `/tasks/:id`, `/tasks/:id/edit` | platform/tasks | Inbox › "Alle oppgaver" | `tasks:read` / `tasks:write` |
| W5 | Recurring task series | `/tasks/recurring` | platform/tasks `task-recurrences` | Årshjul › Gjentakende oppgaver | `tasks:read` |
| W6 | AI proposal review ("Needs your review") | `/review` (→ My work), `/review/:id` | `/proposals` | none (My work lane) | `documents:read` (+ `documents:approve` to decide) |
| W7 | Inbox button + badge (Oppgaver / Meldinger / Varsler) | top bar (`layout/inbox/inbox-button.ts`) | `/my-work`, chat unread, `/me/notifications` | top bar | member |
| W8 | Notifications list, mark read, preferences, categories, digest schedule | inbox Varsler tab; `/account/notifications` | `/me/notifications*`, `/me/notification-categories`, `/me/notification-schedule` (platform/events) | inbox / account menu | member |
| W9 | Chat (DMs, groups, team and topic channels, threads, "/" search-and-link) | `/chat`, `/chat/browse`, `/chat/:id` | `chat`, platform/realtime | inbox › Meldinger | `chat` on + `chat:use` |
| W10 | "Diskuter" on every record page | `shared/chat/discuss-button` via `app-record-detail-layout` | `chat` | record pages | `chat:use` |
| W11 | Command palette / global search (Ctrl K) | top bar | platform/search `GET /search` | top bar | member |
| W12 | Spør CoreFlow ask panel (Ctrl J), how-to, action cards | floating button | `/ai/ask`, `/ai/edit`, AI tools | floating | member (AI configured) |
| W13 | Form suggest (AI pre-fill) on ~20 forms | context, objectives, risk, processes, privacy, contracts, ai-governance, audits plan, deviations, documents, suppliers questionnaires | `/orgs/{org}/ai/form-suggest/{key}` | in forms | write perm of the form |
| W14 | AI document drafting dialog (readiness questions, redraft) | `features/documents/shared/ai-draft-panel.ts` | `/ai/...` drafting (`app/ai/drafting`) | Dokumenter forms | `documents:draft` |
| W15 | Vis krav (requirement chips everywhere) | top bar switch | platform/locations, standards | top bar | member |
| W16 | Registrer quick create (11 types) | dialog (`shared/registrer`) | platform/quick_create | "+ Ny …" buttons, palette | type's write perm |
| W17 | Record kit: links/connections, comments + @mentions, Historikk, watchers, attachments, tasks aside | every record page | platform/kit, events (watchers/timeline), attachments | record pages | record read/write |
| W18 | Custom record workflows: pending approvals | `shared/records/workflow-approvals.ts` (**not mounted anywhere**) | platform/records `GET /workflow-approvals`, decision/withdraw | **none (orphan)** | approver |
| W19 | Org switcher | account menu | `/orgs` | account menu | member of >1 org |
| W20 | No access page | `/no-access` | — | none | — |
| W21 | Setup wizard (profile + Brreg, frameworks, modules, starter policies / risks / ROPA, first tasks) | `/setup` | platform/modules `/setup*`, `/modules/packages`, `/setup/registry/{orgnr}`, `/setup/starters`, starter_setup | account menu › Administrasjon; setup card on Oversikt | `org:manage` |
| W22 | Starter setup with AI proposals (context, objectives, obligations laws, processes map, risks, SWOT…) | `shared/starter-setup` on module pages | platform/starter_setup | module empty states | module write |
| W23 | My account: password, security (MFA TOTP / WebAuthn, recovery codes), sessions | `/account/password`, `/account/security`, `/account/sessions` | auth, mfa | account menu › Meg | self |
| W24 | Learning centre + lessons | `/account/learning`, `/account/learning/:scope/:lesson` (`/learning` redirect) | `guidance` (always on) | account menu › Hjelp og læring | `learning:read` |
| W25 | Guidance level, tours, field help, teach-me, theme, language | account menu; `shared/guidance` | `guidance`, `/me/preferences` | account menu | self |
| W26 | Super-admin organisations | `/admin/organizations`, `/admin/organizations/:id` | `/admin` | account menu › Administrasjon | superuser |
| W27 | Standard journey page | `/standards/journey/:framework` | platform/journeys `/journeys*` | linked from Oversikt "Hvor står dere?" | `standards:read` |
| W28 | Home workspace per role | settings card (`dashboard/settings/home-workspace-settings.ts`) | `GET/PUT /home/workspaces` | Innstillinger | `org:manage` |
| W29 | Module placeholder (stub) | `features/module-placeholder` | — | — | — |
| W30 | Shell preferences | — | `/me/orgs/{org}/preferences` | — | self |

### 1.3 Settings (`/settings/**`, gate `settingsGuard` = any of `org:manage`, `users:invite`, `records:admin`, `audit:read`)

| ID | Feature | Route | Backend | Current menu | Permission |
|---|---|---|---|---|---|
| S1 | Settings index | `/settings` | — | account menu › Innstillinger | settingsGuard |
| S2 | Organisation profile | `/settings/profile` | `/profile` | Innstillinger; Bedriften header | `org:manage` |
| S3 | Members | `/settings/members` | org_members | Innstillinger; Folk link | `org:manage` |
| S4 | Invitations | `/settings/invitations` | invitations | Innstillinger | `users:invite` |
| S5 | Departments (+ detail) | `/settings/departments`, `/:deptId` | orgs | Innstillinger | `org:manage` |
| S6 | Roles and permissions | `/settings/roles` | orgs/roles | Innstillinger | `users:invite` / `org:manage` / `audit:read` |
| S7 | Audit log (+ facets, export) | `/settings/audit-log` | `/audit-events*` | Innstillinger | `audit:read` |
| S8 | Chat admin | `/settings/chat` | `/chat/admin/...` | Innstillinger | `chat:admin` |
| S9 | Security policy (MFA required…) | `/settings/security` | orgs | Innstillinger | `org:manage` |
| S10 | Deleted documents | `/settings/deleted-documents` | documents | Innstillinger; Dokumenter › Arkiv | `org:manage` |
| S11 | Attachment deletions | `/settings/attachment-deletions` | attachments | Innstillinger | `audit:read` |
| S12 | Branding of outputs | `/settings/branding` | outputs `/settings/branding*` | Innstillinger; Rapporter footer | `org:manage` |
| S13 | Guidance settings (+ per member) | `/settings/guidance`, `/members/:userId` | guidance | Innstillinger | settingsGuard |
| S14 | Org notification settings | `/settings/notifications` | events | Innstillinger | `org:manage` |
| S15 | Custom record types + workflows (designer, AI draft) | `/settings/record-types`, `/new`, `/:id`, `/workflows/new`, `/workflows/:id` | `records` (always on) | Innstillinger | `records:read` / `records:admin` |
| S16 | Terminology | `/settings/terminology` | `/terminology` | Innstillinger | `org:manage` |
| S17 | Module toggles | `/settings/modules` | `/modules`, `/modules/{key}` | account menu › Moduler | `org:manage` |
| S18 | Documents config: types, templates, retention | `/settings/modules/documents/{types,templates,retention}/**` | `documents` | gear on Dokumenter | `documents:manage` |
| S19 | Deviations config: types, templates, intake (whistleblowing channel) | `/settings/modules/deviations/{types,templates,intake}` | `deviations` | gear | `deviations:admin` |
| S20 | Inspections checklist templates + library | `/settings/modules/inspections/templates/**`, `/templates/library` | `inspections` | gear | `inspections:templates` |
| S21 | Risk matrices + risk registers | `/settings/modules/risk/{matrices,registers}/**` | `risk` | gear | `risk:manage` |
| S22 | Management review settings | `/settings/modules/management-review` | `management_review` | gear | module read (+ manage) |
| S23 | Contracts settings | `/settings/modules/contracts` | `contracts` | gear | module read (+ manage) |
| S24 | Environment scoring | `/settings/modules/environment` | `environment` | gear | `environment:manage` |
| S25 | Supplier questionnaires | `/settings/modules/suppliers/questionnaires/**` | `suppliers` | gear | `suppliers:manage` |
| S26 | People settings | `/settings/modules/people` | `people` | gear | module read (+ manage) |
| S27 | Recruitment settings (retention…) | `/settings/modules/recruitment` | `recruitment` | gear | `recruitment:manage` |
| S28 | Feedback settings | `/settings/modules/feedback` | `feedback` | gear | module read (+ manage) |
| S29 | AI governance settings | `/settings/modules/ai-governance` | `ai_governance` | gear | module read (+ manage) |
| S30 | Privacy settings | `/settings/modules/privacy` | `privacy` | gear | module read (+ manage) |
| S31 | Setup packages (apply) | inside `/settings/modules` and `/setup` | `/modules/packages*` | Moduler | `org:manage` |
| S32 | Standards on/off (Standards page) | `/standards` | `PUT /standards/{key}` | Rapporter › Standarder | `standards:manage` |
| S33 | Chat preferences per user | chat page | chat | chat | `chat:use` |

### 1.4 Module features

Format of the module key column: registry key from `manifest.py` (`builtin.py` for
`documents`, `standards`).

#### Avvik (current area "Avvik", key `speakUp`)

| ID | Feature | Route(s) | Module | Current menu | Permission |
|---|---|---|---|---|---|
| D1 | Meld fra (3-step report, AI type proposal) | `/speak-up` | platform/speak_up (+ deviations, privacy, feedback) | Avvik › Meld fra | member; type needs its module write |
| D2 | Saker (all reported cases, mine) | `/cases`, `/cases?tab=mine` | platform/speak_up `GET /cases` | Avvik › Alle saker / Mine saker | member (per source) |
| D3 | Deviation list, form, record, print | `/deviations/all`, `/new`, `/:id`, `/:id/edit`, `/:id/print` | `deviations` | via Saker | `deviations:read` / `:write` |
| D4 | Corrective actions (CAPA, own codes AVV-1.1) | `/deviations/actions` | `deviations` | Avvik › Tiltak | `deviations:read` |
| D5 | Deviation statistics | `/deviations/stats` | `deviations` | Saker link | `deviations:read` |
| D6 | Whistleblowing / anonymous intake triage | `/deviations/intake`, `/intake/:id` | `deviations` | Avvik › Varslinger | `deviations:intake` |
| D7 | Authority notices on a deviation (Arbeidstilsynet, GDPR art. 33, NIS2 early warning / notification / final report) | deviation record | `deviations` (`notices.py`), `privacy` (`notices.py`) | record page | `deviations:write` |

#### Årshjul (key `annual`)

| ID | Feature | Route(s) | Module | Current menu | Permission |
|---|---|---|---|---|---|
| A1 | Year view, duty proposal, accept duties as series, remind | `/annual-cycle` | platform/annual_cycle | Årshjul › Årshjulet | member (per source) |
| A2 | Compliance calendar + ICS feed | `/reports/calendar` → `/annual-cycle`; `GET /reports/calendar(.ics)` | `reports` | Årshjul ("Abonner") | `reports:read` |
| AU1 | Audits overview | `/audits` | `audits` | Årshjul › Revisjoner | `audits:read` |
| AU2 | Audit plans (+ report, findings/new) | `/audits/plans/**` | `audits` | Revisjoner | `audits:read` / `:write` |
| AU3 | Audit programmes | `/audits/programmes/**` | `audits` | Revisjoner | `audits:read` / `:write` |
| AU4 | Audit findings | `/audits/findings/**` | `audits` | Revisjoner | `audits:read` / `:write` |
| AU5 | Certifications (external cert. register) | `/audits/certifications/**` | `audits` | Revisjoner | `audits:read` / `:manage` |
| AU6 | Auditor register | `/audits/auditors` | `audits` | Revisjoner | `audits:read` |
| MR1 | Management reviews (+ report) | `/management-review/reviews/**` | `management_review` | Årshjul › Ledelsens gjennomgang | `management_review:read` / `:write` / `:sign` |
| MR2 | Meetings (+ meeting workspace, AI) | `/management-review/meetings/**` | `management_review` | Ledelsens gjennomgang | same |
| IN1 | Inspections: list, new, run (mobile checklist), edit | `/inspections`, `/new`, `/:id`, `/:id/run`, `/:id/edit` | `inspections` | Årshjul › Inspeksjoner og vernerunder | `inspections:read` / `:write` |
| IN2 | Inspection findings | `/inspections/findings`, `/:id/findings/:finding` | `inspections` | same | `inspections:read` |
| IN3 | Inspection schedules | `/inspections/schedules` | `inspections` | same | `inspections:read` |

#### Bedriften (key `company`)

| ID | Feature | Route(s) | Module | Current menu | Permission |
|---|---|---|---|---|---|
| C0 | Bedriften overview + Fagområder | `/company`, `/company/topics` | portal hub (locations counts) | Bedriften; Bedriften › Fagområder | member |
| C1 | Interested parties | `/context/interested-parties/**` | `context` | Bedriften › Interessenter | `context:read` / `:write` |
| C2 | Policy statements (→ documents type=policy when documents on) | `/context/policies/**` | `context` (+ `documents`) | Bedriften › Policyer | `context:read` |
| C3 | Roles and responsibilities + RACI matrix | `/context/responsibilities/**`, `/responsibilities/matrix` | `context` | Bedriften › Roller og ansvar | `context:read` |
| C4 | Scope statements | `/context/scopes/**` | `context` | Bedriften › Omfang og kontekst | `context:read` |
| C5 | Context analyses (SWOT / PESTEL) | `/context/analyses/**` | `context` | Omfang og kontekst (link) | `context:read` |
| C6 | Context starter interview | `/context/interview` | `context` | Bedriften header | `context:write` |
| O1 | Objectives | `/objectives`, `/new`, `/:id`, `/:id/edit` | `objectives` | Bedriften › Mål og KPI-er | `objectives:read` / `:write` |
| O2 | KPIs and measurements | `/objectives/kpis/**` | `objectives` | Mål og KPI-er | `objectives:read` / `:measure` |
| R1 | Risk overview + risk register | `/risk`, `/risk/risks/**` | `risk` | Bedriften › Risikoer og muligheter | `risk:read` / `:write` |
| R2 | Risk treatments | `/risk/treatments` | `risk` | same | `risk:read` |
| R3 | Opportunities | `/risk/opportunities/**` | `risk` | same | `risk:read` / `:write` |
| R4 | Statement of Applicability | `/standards/soa`, `/standards/:key/soa` (`/risk/soa*` redirect) | `risk` | Rapporter › Til revisor | `risk:read` |
| OB1 | Legal and other requirements (+ laws starter, evaluations) | `/obligations/**` | `obligations` | Bedriften › Lover og regler | `obligations:read` / `:evaluate` |
| PJ1 | Projects, milestones, design reviews | `/projects/**` | `projects` | Bedriften › Prosjekter | `projects:read` / `:write` |

#### Fagområder (today under Bedriften › Fagområder)

| ID | Feature | Route(s) | Module | Current menu | Permission |
|---|---|---|---|---|---|
| PV1 | Privacy overview | `/privacy` | `privacy` | Fagområder › Personvern | `privacy:read` |
| PV2 | Records of processing (ROPA, controller + processor) | `/privacy/ropa/**` | `privacy` | Personvern | `privacy:read` / `:write` |
| PV3 | DPIAs | `/privacy/dpias/**` | `privacy` | Personvern | `privacy:read` |
| PV4 | Data subject requests | `/privacy/data-subject-requests/**` | `privacy` | Personvern | `privacy:requests` |
| PV5 | Personal data breaches | `/privacy/breaches/**` | `privacy` | Saker (Avvik) | `privacy:read` |
| PV6 | Processors (DPA status) | `/privacy/processors/**` | `privacy` | Kontakter › Databehandlere | `privacy:read` |
| PV7 | Transfers (TIA) | `/privacy/transfers/**` | `privacy` | Personvern | `privacy:read` |
| PV8 | Retention schedules | `/privacy/retention-schedules/**` | `privacy` | Personvern | `privacy:read` |
| PV9 | Consents | `/privacy/consents/**` | `privacy` | Personvern | `privacy:requests` |
| PV10 | Legal basis / LIA | `/privacy/legal-basis-assessments/**` | `privacy` | Personvern | `privacy:read` |
| PV11 | Privacy documents (notice, protocols, logs) | `/privacy/documents` | `privacy` | Personvern; Rapporter › Til Datatilsynet | `privacy:read` |
| AS1 | Asset register | `/assets`, `/new`, `/:id`, `/:id/edit` | `assets` | Fagområder › IT og utstyr | `assets:read` / `:write` |
| AS2 | Calibration | `/assets/calibration` | `assets` | IT og utstyr | `assets:read` |
| AS3 | Access reviews | `/assets/access-reviews/**` | `assets` | Folk › Tilgang | `assets:read` / `:manage` |
| AS4 | Change requests (change management) | `/assets/changes/**` | `assets` | IT og utstyr | `assets:read` / `:write` |
| AI1 | AI governance overview | `/ai-governance` | `ai_governance` | Fagområder › KI-systemer | `ai_governance:read` |
| AI2 | AI systems (+ AI Act classification, technical documentation) | `/ai-governance/systems/**`, `/:id/classify`, `/:id/documentation` | `ai_governance` | KI-systemer | `ai_governance:read` / `:write` |
| AI3 | AI impact assessments | `/ai-governance/assessments/**` | `ai_governance` | KI-systemer | `ai_governance:read` / `:write` |
| AI4 | AI literacy | `/ai-governance/literacy` | `ai_governance` | KI-systemer; Opplæring link | `ai_governance:read` |
| EN1 | Environment overview | `/environment` | `environment` | Fagområder › Miljø | `environment:read` |
| EN2 | Environmental aspects | `/environment/aspects/**` | `environment` | Miljø | `environment:read` / `:write` |
| EN3 | Environmental emergency plans (+ drills) | `/environment/emergency-plans/**` | `environment` | Miljø | same |
| EN4 | Environmental metrics + measurements | `/environment/metrics/**` | `environment` | Miljø | `environment:read` / `:record` |
| EN5 | Emissions (climate accounting) | `/environment/emissions` | `environment` | Miljø | `environment:read` |
| CO1 | Continuity overview | `/continuity` | `continuity` | Fagområder › Beredskap og kontinuitet | `continuity:read` |
| CO2 | Business impact analyses | `/continuity/bias/**` | `continuity` | Beredskap | `continuity:read` / `:write` |
| CO3 | Continuity / emergency plans | `/continuity/plans/**` | `continuity` | Beredskap; Dokumenter › Planer | same |
| CO4 | Exercises | `/continuity/exercises/**` | `continuity` | Beredskap; Årshjul | same |
| CO5 | ICT systems | `/continuity/ict-systems/**` | `continuity` | Beredskap | same |
| CO6 | Emergency contacts | `/continuity/contacts` | `continuity` | Beredskap | `continuity:read` |

#### Folk (key `people`)

| ID | Feature | Route(s) | Module | Current menu | Permission |
|---|---|---|---|---|---|
| PE0 | Folk overview | `/people` | hub | Folk | member |
| PE1 | Employees (+ competence record, awareness, disciplinary) | `/people/employees/**`, `/:id/competence-record` | `people` | Folk › Personer | `people:read` / `:write`; `people:disciplinary` |
| PE2 | Positions / role descriptions | `/people/positions/**` | `people` | Kompetanse (link) | `people:read` / `:manage` |
| PE3 | Competences | `/people/competences/**` | `people` | Folk › Kompetanse | `people:read` / `:manage` |
| PE4 | Competence matrix | `/people/matrix` | `people` | Kompetanse (link) | `people:read` |
| PE5 | On/offboarding checklists | `/people/checklists/**` | `people` | Personer (link) | `people:read` |
| TR1 | My courses | `/training/mine` | `training` | Folk › Opplæring | `training:read` |
| TR2 | Courses (+ learn player) | `/training/courses/**`, `/:id/learn` | `training` | Opplæring | `training:read` / `:write` |
| TR3 | Assignments | `/training/assignments/**` | `training` | Opplæring | `training:read` / `:assign` |
| TR4 | Training records + certificates | `/training/records/**`, `/:id/certificate` | `training` | Opplæring | `training:read` |
| TR5 | Training matrix | `/training/matrix` | `training` | Opplæring | `training:report` / `:assign` / `:manage` |
| TR6 | Training plan | `/training/plan` | `training` | Opplæring | same as TR5 |
| TR7 | Person's training | `/training/people/:userId` | `training` | Opplæring | same as TR5 |
| RC1 | Job requisitions (+ approval, pipeline) | `/recruitment/requisitions/**`, `/:id/pipeline` | `recruitment` | Folk › Rekruttering | `recruitment:read` / `:write` / `:approve` |
| RC2 | Candidates | `/recruitment/candidates/**` | `recruitment` | Rekruttering | same |
| RC3 | Applications (+ screening) | `/recruitment/applications/**` | `recruitment` | Rekruttering | same |
| HS0 | HSE overview | `/hse` | `hse` | Folk › HMS | `hse:read` |
| HS1 | SJA (safe job analysis) | `/hse/sja/**` | `hse` | HMS | `hse:read` / `:write` |
| HS2 | PPE (verneutstyr) | `/hse/ppe/**` | `hse` | HMS | same |
| HS3 | Worker consultations (medvirkning, AMU, verneombud) | `/hse/consultations/**` | `hse` | HMS | same |
| HS4 | Safety rounds (vernerunder; uses inspections) | `/hse/safety-rounds` | `hse` (+ `inspections`) | HMS | `hse:read`; `inspections:write` to run |

#### Kontakter (key `contacts`)

| ID | Feature | Route(s) | Module | Current menu | Permission |
|---|---|---|---|---|---|
| K0 | Contacts list (tabs) + company card | `/contacts?tab=…`, `/contacts/:key` | platform/contacts | Kontakter | member (per tab) |
| CU1 | Customer register (+ Brreg lookup) | `/customers/**` | `customers` | Kontakter › Kunder | `customers:read` / `:write` |
| CU2 | Customer duplicate matching | `/customers/matches` | `customers` | Kontakter header | `customers:write` |
| SU1 | Supplier register | `/suppliers/**` | `suppliers` | Kontakter › Leverandører | `suppliers:read` / `:write` |
| SU2 | Supplier evaluations (+ questionnaires answers) | `/suppliers/evaluations`, `/:id/evaluations/:eid` | `suppliers` | Leverandører (link) | `suppliers:read` |
| CT1 | Contracts | `/contracts/**` | `contracts` | Kontakter › Avtaler | `contracts:read` / `:write` |
| CT2 | Contract deadlines (notice / renewal) | `/contracts/deadlines` | `contracts` | Avtaler link; Årshjul | `contracts:read` |
| FB1 | Feedback overview + insights | `/feedback`, `/feedback/insights` (redirect) | `feedback` | Kontakter › Kundeundersøkelser | `feedback:read` |
| FB2 | Survey answers | `/feedback/answers` | `feedback` | same | `feedback:read` |
| FB3 | Surveys | `/feedback/surveys/**` | `feedback` | same | `feedback:read` / `:manage` |
| FB4 | Complaints, praise, ideas | `/feedback/items/**` | `feedback` | Saker | `feedback:read` / `:write` |

#### Håndbok (key `handbook`)

| ID | Feature | Route(s) | Module | Current menu | Permission |
|---|---|---|---|---|---|
| H1 | Process map, procedures tab, waiting tab, process page | `/handbook`, `/handbook?tab=procedures`, `/handbook/:id` | `processes` (+ `documents`) | Håndbok (+ one row per process) | `processes:read` |
| H2 | Process register, new, edit, map editor (turtle, reviews) | `/processes/all`, `/new`, `/:id`, `/:id/edit`, `/:id/map` | `processes` | Håndbok links | `processes:read` / `:write` |
| H3 | Process interaction map | `/processes/interaction-map` | `processes` | Håndbok link | `processes:read` |

#### Dokumenter (key `documents`)

| ID | Feature | Route(s) | Module | Current menu | Permission |
|---|---|---|---|---|---|
| DO0 | Documents overview | `/documents` | hub | Dokumenter | member |
| DO1 | Document list (policies, plans filters) | `/documents/all`, `?kind=policy`, `?kind=plan` | `documents` | Dokumenter › Policyer / Planer | `documents:read` |
| DO2 | Document record: new, edit, history, approval, read acknowledgement | `/documents/new`, `/:id`, `/:id/edit`, `/:id/history` | `documents` | via list | `documents:read` / `:draft` / `:approve` |
| DO3 | Templates (read view, "Bruk mal") | `/documents/templates` | `documents` | Dokumenter › Maler | `documents:read` |
| DO4 | External documents | `/documents/external/**` | `documents` | Dokumenter › Eksterne dokumenter | `documents:read` / `:draft` |
| DO5 | Archive (generated outputs) | `/documents/archive` | platform/outputs | Dokumenter › Arkiv | `documents:read` |
| DO6 | Waiting for approval | `/documents/waiting` | `documents` | Dokumenter hub | `documents:read` |
| DO7 | Read confirmations | `/documents/read-confirm` | `documents` | Dokumenter › Venter på deg | `documents:approve` (route guard) |
| DO8 | Document register (controlled docs view) | `/documents/register` | `documents` | Dokumenter hub link | `documents:read` |
| DO9 | Read campaigns (distribution) | `/documents/campaigns/**` | `documents` | Dokumenter hub link | `documents:distribute` |

#### Rapporter (key `reports`)

| ID | Feature | Route(s) | Module | Current menu | Permission |
|---|---|---|---|---|---|
| RP0 | Reports by recipient | `/reports`, `?to=auditor|authority|board|people` | `reports` + platform/outputs | Rapporter › Til revisor / Datatilsynet / styret / kunder og ansatte | member (per output) |
| RP1 | Status og nøkkeltall (compliance overview) | `/reports/status` | `reports` | Rapporter link | `reports:read` |
| RP2 | Custom dashboards | `/reports/dashboards` | `reports` | Status link | `reports:manage` |
| RP3 | All outputs | `/reports/all` | platform/outputs | Rapporter link | `reports:read` |
| RP4 | Saved / generated outputs | `/reports/saved`, `/reports/generated/:id` | platform/outputs | Rapporter link | `reports:read` |
| RP5 | Register exports | `/reports/exports` | `reports` | Rapporter link | `reports:read` |
| RP6 | Custom reports (definitions, schedules, runs) | `/reports/custom/**` | `reports` | Rapporter link | `reports:read` / `:write` |
| RP7 | Audit packs | `/reports/audit-packs/**` | `reports` | Til revisor | `reports:audit_pack` |
| RP8 | Registers hub (A–Å, custom record registers) | `/registers` | locations + `records` | Rapporter footer | member |
| ST1 | Standards overview (expert view) | `/standards` | `standards` | Rapporter › Standarder | `standards:read` |
| ST2 | Readiness | `/standards/readiness` | `standards` | Standarder | `standards:read` |
| ST3 | Gaps per standard | `/standards/gaps/:key` | `standards` | Standarder | `standards:read` |
| ST4 | Standard workspace (clauses, requirement links, AI help / draft, licensed text extract, export, audit prep, mappings) | `/standards/:key` | `standards`, services/frameworks | Standarder | `standards:read` / `:manage` |

**Outputs (documents and reports generated from data)**, all reached from Rapporter
(by recipient) and the module pages: `reports.audit_pack`, `standards.coverage_report`,
`reports.board_report`, `audits.audit_report`, `management_review.minutes`, `risk.soa`,
`risk.treatment_plan`, `risk.assessment_report`, `hse.sja_report`,
`hse.consultation_minutes`, `hse.annual_report`, `hse.ik_hms_folder`,
`environment.aspects_register`, `environment.compliance_evaluation`,
`environment.annual_report` (Miljøfyrtårn-usable), `people.role_description`,
`people.onboarding_pack`, `training.certificate`, `training.matrix`,
`privacy.ropa_controller`, `privacy.ropa_processor`, `privacy.processor_list`,
`privacy.breach_log`, `privacy.request_log`, `privacy.dpia_report`, `privacy.lia_report`,
`privacy.tia_report`, `privacy.notice_*`, `privacy.request_reply`,
`privacy.request_refusal`, `privacy.breach_notice_authority`,
`privacy.breach_notice_subjects`, `deviations.nis2_early_warning`,
`deviations.nis2_notification`, `deviations.nis2_final_report`,
`ai_governance.inventory`, `ai_governance.classification`,
`ai_governance.impact_assessment`, `ai_governance.technical_file`,
`ai_governance.transparency_notice`, `ai_governance.literacy`, plus register exports for
every register (`RP5`).

### 1.5 Backend modules and org-module toggles

From `app/modules/*/manifest.py`, `app/platform/*/manifest.py`, `app/platform/modules/builtin.py`.
No module declares `depends_on` today. A missing `org_module` row means `default_enabled`.

| Module key | Toggle | Default | Frameworks (manifest) | Permissions | Feeds |
|---|---|---|---|---|---|
| `tasks` | always on | on | — | `tasks:read/write/manage` | My Work, due |
| `records` | always on | on | anyISO | `records:read/admin` | due (workflow instances) |
| `guidance` | always on | on | anyISO, eu_ai_act | `learning:read` | — |
| `chat` | toggle | **on** | — | `chat:use/admin` | inbox |
| `documents` | toggle | **on** | anyISO, gdpr | `documents:read/draft/approve/manage/distribute` | work, due |
| `standards` | toggle | **on** | all 8 | `standards:read/manage` | journeys |
| `deviations` | toggle | **on** | all 8 | `deviations:read/write/manage/admin/intake` | next actions |
| `context` | toggle | off | all 8 | `context:read/write/approve/manage` | due, next |
| `objectives` | toggle | off | anyISO | `objectives:read/write/measure/manage` | due, next |
| `obligations` | toggle | off | 9001, 14001, 45001, 27001, gdpr, eu_ai_act | `obligations:read/write/evaluate/manage` | due, next |
| `risk` | toggle | off | anyISO, nis2 | `risk:read/write/accept/manage` | due, next |
| `processes` | toggle | off | anyISO | `processes:read/write/manage` | next |
| `people` | toggle | off | all 8 | `people:read/write/manage/disciplinary` | due, next |
| `training` | toggle | off | all 8 | `training:read/write/assign/report/manage` | due, work, next |
| `hse` | toggle | off | 45001 | `hse:read/write/approve/manage` | due, next |
| `inspections` | toggle | off | 9001, 14001, 45001, 27001 | `inspections:read/write/templates/manage` | due, work, next |
| `audits` | toggle | off | anyISO | `audits:read/write/approve/manage` | due, work, next |
| `management_review` | toggle | off | anyISO | `management_review:read/write/sign/manage` | due, work, next |
| `customers` | toggle | off | 9001, gdpr | `customers:read/write/manage` | next |
| `suppliers` | toggle | off | 9001, 27001, gdpr, 42001, nis2 | `suppliers:read/write/approve/manage` | due, next |
| `contracts` | toggle | off | all 8 | `contracts:read/write/approve/manage` | due, next |
| `feedback` | toggle | off | 9001 | `feedback:read/write/manage` | due, work, next |
| `projects` | toggle | off | 9001, 27001 | `projects:read/write/manage` | due, work |
| `privacy` | toggle | off | gdpr, 27001 | `privacy:read/write/approve/manage/requests` | due, next |
| `assets` | toggle | off | 27001, 9001, nis2 | `assets:read/write/approve/manage` | due, next |
| `continuity` | toggle | off | 27001, 45001, 14001, 9001, nis2 | `continuity:read/write/approve/manage` | due, next |
| `environment` | toggle | off | 14001 | `environment:read/write/record/manage` | due, next |
| `ai_governance` | toggle | off | 42001, eu_ai_act | `ai_governance:read/write/approve/manage` | due, next |
| `recruitment` | toggle | off | 27001, 9001, gdpr | `recruitment:read/write/approve/manage` | due, next |
| `reports` | toggle | off | all 8 | `reports:read/write/manage/audit_pack` | calendar |

Platform packages without a toggle (always available): `annual_cycle`, `contacts`,
`events` (notifications, watchers, timeline), `frameworks`, `journeys` (home, next actions),
`kit` (links, comments, revisions, connections, create flows), `locations` (Vis krav, counts),
`modules` (profile, setup, packages, Brreg), `outputs`, `quick_create`, `realtime`,
`search`, `speak_up` (Meld fra, Saker), `starter_setup`, `ux_metrics`.

Non-module org settings that affect features: `org_module.settings` JSON per module (e.g.
deviations intake channel, privacy settings), `org_profile` (industry, size band,
countries, sites, frameworks, certification targets, AI Act role, org number, terminology,
setup step), home workspaces per role (W28), security policy (S9), chat admin (S8).

### 1.6 Standards in the seed

`FRAMEWORK_KEYS` (`app/platform/registry.py`): `iso9001`, `iso27001`, `iso14001`,
`iso42001`, `iso45001`, `gdpr`, `eu_ai_act`, `nis2`. Framework → catalogue key
(`app/services/clause_refs.py` `FRAMEWORK_STANDARDS`):

| Framework | Seed catalogue (`app/standards/catalog/`) | Locations file | Cross-mappings |
|---|---|---|---|
| `iso9001` | `iso9001-2026.json` | `locations/iso9001-2026.yaml` | `iso-hse-environment.json`, `risk-and-incidents.json` |
| `iso27001` | `iso27001-2022.json` (incl. Annex A) | `iso27001-2022.yaml` | `iso27001-gdpr.json`, `iso27001-nis2.json` |
| `iso14001` | `iso14001-2015.json` | `iso14001-2015.yaml` | `iso-hse-environment.json` |
| `iso45001` | `iso45001-2018.json` | `iso45001-2018.yaml` | `iso-hse-environment.json` |
| `iso42001` | `iso42001-2023.json` (38 Annex A controls) | **none** | `iso42001-eu-ai-act.json` |
| `gdpr` | `gdpr-2016.json` | `gdpr-2016.yaml` | `iso27001-gdpr.json` |
| `eu_ai_act` | `eu-ai-act-2024.json` | `eu-ai-act-2024.yaml` | `iso42001-eu-ai-act.json` |
| `nis2` | `nis2-2022.json` (art. 20, 21, 23) | `nis2-2022.yaml` | `iso27001-nis2.json` |

Plus `titles.nb.json` (Norwegian clause titles). The `hs:` clause prefix used in manifests
is the harmonised structure shared by the ISO management system standards. **Not in the
seed:** arbeidsmiljøloven, internkontrollforskriften, varsling (aml. kap. 2A), Miljøfyrtårn,
digitalsikkerhetsloven (the Norwegian NIS2 act; the NIS2 directive catalogue is used).

---

## 2. Mapping to Grunnpakke / standards / add-ons / platform

### 2.1 Proposed menu (verify against the prototype)

Always (Grunnpakke): **Oversikt** `/home` · **Å gjøre** `/todo` (new) · **Avvik**
`/speak-up` · **HMS og internkontroll** `/hse` (area overview at the hse module root, like
Folk) · **Årshjul** `/annual-cycle` · **Håndbok** `/handbook` · **Dokumenter** `/documents` ·
**Folk** `/people` · **Kontakter** `/contacts` · **Rapporter** `/reports`.

Appear only when chosen: **Styring** `/company` (anyISO; replaces "Bedriften") ·
**Sikkerhet** `/security` (new hub; 27001 or NIS2) · **Miljø** `/environment` (14001 or MFT) ·
**Personvern** `/privacy` (GDPR+) · **KI** `/ai-governance` (42001/AIA).

There is no "Fagområder" page and no "Mer". Rule for each item: **one home** (the smallest
package that needs it); other areas may carry *filtered shortcuts* to the same route (e.g.
Sikkerhet › Informasjonssikkerhetsrisikoer → `/risk/risks?register=infosec`). Data-presence
safety net: an item whose rule is false **stays visible while the org has live records in
it** (counts from `GET /locations/counts`), labelled "Beholdt" in the dropdown, so migration
never hides data (§4.3).

Oversikt and Å gjøre may be header elements (logo, badge) rather than menu items in the
prototype; that changes placement only, not the mapping.

### 2.2 Mapping table

`Rule` is the visibility rule for the menu item (and the module/feature gate behind it).

| ID | Feature | Package | New location (area › item) | Rule |
|---|---|---|---|---|
| P1–P3 | Login, invitation, password reset | Platform | outside shell | always |
| P4 | Public survey | Std 9001 | outside shell | `feedback` on |
| P5 | Certificate check | G | outside shell | `training` on |
| P6 | Public whistleblowing form | G (Varsling) | outside shell | always (intake channel configured) |
| W1 | Oversikt | Platform | Oversikt | always |
| W2 | Next actions | Platform → **Å gjøre** | Å gjøre (top of list); Oversikt shows the first 5 | always |
| W3 | Mitt arbeid | **Å gjøre** | Å gjøre (replaces it) | always |
| W4 | Task list / detail | G | Å gjøre (filter "Oppgaver"); detail `/tasks/:id` unchanged | `tasks:read` |
| W5 | Recurring series | G | Årshjul › Gjentakende oppgaver | `tasks:read` |
| W6 | AI proposal review | Platform | Å gjøre (lane "Til godkjenning"); `/review/:id` unchanged | `documents:read` |
| W7 | Inbox button | **Å gjøre** | header badge → Å gjøre (dropdown preview optional) | always |
| W8 | Notifications | Platform | Å gjøre filter "Varsler"; preferences in account menu | always |
| W9 | Chat | Platform | header chat icon or Å gjøre filter "Meldinger" → `/chat` | `chat` on + `chat:use` |
| W10 | Diskuter | Platform | record pages | `chat:use` |
| W11–W17 | Search, ask panel, form suggest, AI drafting, Vis krav, quick create, record kit | Platform | unchanged | as today |
| W18 | Workflow approvals | Platform | **Å gjøre** lane "Til godkjenning" (currently orphaned) | approver |
| W19–W20, W23, W25, W26, W30 | Org switch, no-access, account, guidance, admin, prefs | Platform | account menu | as today |
| W21 | Setup wizard | Platform | **Onboarding** `/onboarding` (new wizard, WP-P1); `/setup` redirects | `org:manage` |
| W22 | Starter setup | Platform | module empty states + onboarding step "Kom i gang" | module write |
| W24 | Learning centre | Platform | account menu › Hjelp og læring | `learning:read` |
| W27 | Journey page | Platform | Oversikt "Hvor står dere?" → journey; Innstillinger › Standarder | ≥1 standard chosen |
| W28 | Home workspace per role | Platform | Innstillinger | `org:manage` |
| W29 | Placeholder | Platform | — | — |
| S1–S16, S33 | Settings pages | Platform | account menu › Innstillinger | as today |
| S17, S31, S32 | Module toggles, packages, standards on/off | Platform | **Innstillinger › Standarder og tillegg** `/settings/standards` (new, WP-P4); raw module list as "Avansert" tab | `org:manage` |
| S18–S30 | Per-module config | follows the module | Innstillinger › Moduler (gear unchanged) | module visible |
| D1 | Meld fra | G | Avvik › Meld fra | always |
| D2 | Saker | G | Avvik › Alle saker / Mine saker | always |
| D3 | Deviations | G | Avvik (via Saker) | `deviations` |
| D4 | Corrective actions | G | Avvik › Tiltak; also Å gjøre | `deviations` |
| D5 | Deviation stats | G | Avvik › Statistikk (link) ; Rapporter › Status | `deviations` |
| D6 | Whistleblowing intake | G (Varsling) | Avvik › Varslinger; triage items in Å gjøre | `deviations:intake` |
| D7 | Authority notices | G (Arbeidstilsynet) / G (GDPR art. 33) / **NIS2** (nis2 stages) | deviation record | NIS2 stages only when NIS2 chosen |
| A1, A2 | Årshjul + ICS | G | Årshjul › Årshjulet | always |
| AU1–AU4, AU6 | Audits | **Multi**: anyISO, NIS2 | Årshjul › Revisjoner | any of 9001/14001/45001/27001/42001/NIS2 |
| AU5 | Certifications register | **Multi**: anyISO | Styring › Sertifisering | anyISO |
| MR1, MR2 | Management review | **Multi**: anyISO (+ G light, see note 1) | Årshjul › Ledelsens gjennomgang | anyISO; G: "Årlig gjennomgang" item (note 1) |
| IN1–IN3 | Inspections | **G** + all ISO | Årshjul › Inspeksjoner og vernerunder | always |
| C0 | Bedriften hub + Fagområder | retired | Styring overview `/company`; `/company/topics` redirects | anyISO |
| C1 | Interested parties | **Multi**: anyISO | Styring › Interessenter | anyISO |
| C2 | Policies | G (as documents) / anyISO (policy statements) | Dokumenter › Policyer | always (documents) |
| C3 | Roles and responsibilities, RACI | G (IK §5 nr. 5) | Folk › Roller og ansvar | always |
| C4, C5 | Scope, context analyses | **Multi**: anyISO, NIS2 (scope) | Styring › Omfang og kontekst | anyISO or NIS2 |
| C6 | Context interview | anyISO | Styring header | anyISO |
| O1 | Objectives | G (HMS-mål, IK §5 nr. 4) | HMS og internkontroll › Mål; Styring › Mål og KPI-er (same route) | always |
| O2 | KPIs | **Multi**: anyISO | Styring › Mål og KPI-er (KPI tab) | anyISO |
| R1, R2 | Risk register + treatments | G (IK §5 nr. 6) + all | HMS og internkontroll › Risikovurdering; filtered shortcuts in Sikkerhet / Miljø / KI | always |
| R3 | Opportunities | **Multi**: 9001, 14001, 45001, 42001 | Styring › Risikoer og muligheter (tab) | anyISO |
| R4 | SoA | **Multi**: 27001, 42001 | Sikkerhet › Erklæring om anvendelighet; KI › SoA; Rapporter › Til revisor | 27001 or 42001 |
| OB1 | Legal requirements | G (IK §5 nr. 1) | HMS og internkontroll › Lover og regler | always |
| PJ1 | Projects | **Multi**: 9001 (8.3), 27001 (A.5.8) | Styring › Prosjekter | 9001 or 27001 |
| PV1 | Privacy overview | GDPR+ | Personvern (area overview) | GDPR+ |
| PV2 | ROPA | **G** (Personvern grunnleggende) | Dokumenter › Behandlingsprotokoll (G only); Personvern › Behandlingsprotokoll (with GDPR+) | always |
| PV3 | DPIA | GDPR+ (also 42001/AIA: fundamental-rights link) | Personvern › Konsekvensvurderinger | GDPR+ |
| PV4 | Data subject requests | **G** (note 2) | Personvern (GDPR+) else Avvik › Innsynskrav | always (deadlines in Å gjøre) |
| PV5 | Breaches | **G** | Avvik (Saker, Meld fra type) | always |
| PV6 | Processors | **G** | Kontakter › Databehandlere | always |
| PV7 | Transfers / TIA | GDPR+ | Personvern › Overføringer | GDPR+ |
| PV8 | Retention schedules | GDPR+ | Personvern › Lagringstider | GDPR+ |
| PV9 | Consents | GDPR+ | Personvern › Samtykker | GDPR+ |
| PV10 | LIA | GDPR+ | Personvern › Berettiget interesse | GDPR+ |
| PV11 | Privacy documents (notice, protocols) | **G** | Dokumenter › Personvernerklæring (G); Personvern › Dokumenter (GDPR+) | always |
| AS1 | Asset register | **Multi**: 27001, NIS2 | Sikkerhet › Eiendeler | 27001 or NIS2 |
| AS2 | Calibration | **Multi**: 9001 (7.1.5), 14001 (9.1.1), 45001 (9.1.1) | Styring › Utstyr og kalibrering | 9001, 14001 or 45001 |
| AS3 | Access reviews | **Multi**: 27001, NIS2 | Sikkerhet › Tilgangskontroll | 27001 or NIS2 |
| AS4 | Change management | **Multi**: 27001, NIS2 (9001 8.5.6 optional) | Sikkerhet › Endringer | 27001 or NIS2 |
| AI1–AI3 | AI governance, classification, assessments | 42001/AIA | KI › KI-systemer / Klassifisering / Konsekvensvurderinger | 42001/AIA |
| AI4 | AI literacy | 42001/AIA | KI › KI-kompetanse; Folk › Opplæring shortcut | 42001/AIA |
| EN1–EN5 | Environment | 14001 or MFT | Miljø › Miljøaspekter, Beredskapsplaner, Miljøindikatorer, Klimaregnskap | 14001 or MFT (aspects + emergency plans: 14001 only) |
| CO1, CO2, CO5 | Continuity overview, BIA, ICT systems | **Multi**: 27001, NIS2 | Sikkerhet › Kontinuitet | 27001 or NIS2 |
| CO3, CO4, CO6 | Emergency plans, exercises, emergency contacts | **Multi**: 27001, NIS2, 45001 (8.2), 14001 (8.2) | Sikkerhet › Kontinuitet, or HMS og internkontroll › Beredskap when only 45001/14001; exercises in Årshjul | any of 27001/NIS2/45001/14001 |
| PE0, PE1, PE5 | Folk overview, employees, checklists | G | Folk › Personer | always |
| PE2–PE4 | Positions, competences, matrix | G (IK §5 nr. 2: knowledge) | Folk › Kompetanse | always |
| TR1–TR4 | My courses, courses, assignments, records | G | Folk › Opplæring | always |
| TR5–TR7 | Training matrix, plan, person | **Multi**: anyISO (competence 7.2) | Folk › Opplæring (tabs) | anyISO, else hidden tab |
| RC1–RC3 | Recruitment | **Add-on Rekruttering** | Folk › Rekruttering | add-on |
| HS0 | HSE overview | G | HMS og internkontroll (area overview) | always |
| HS1 | SJA | G (also 45001 8.1.2) | HMS og internkontroll › Sikker jobbanalyse | always |
| HS2 | PPE | G (forskrift om utførelse av arbeid kap. 15; 45001 8.1.2) | HMS og internkontroll › Verneutstyr | always |
| HS3 | Consultations | G (aml. medvirkning; 45001 5.4) | HMS og internkontroll › Medvirkning (AMU, verneombud) | always |
| HS4 | Safety rounds | G | HMS og internkontroll › Vernerunder | always |
| K0 | Contacts | G | Kontakter | always |
| CU1, CU2 | Customers | G (register) | Kontakter › Kunder | always |
| SU1 | Suppliers register | G | Kontakter › Leverandører | always |
| SU2, S25 | Supplier evaluations, questionnaires | **Multi**: 9001 (8.4), 27001 (A.5.19–22), NIS2 (art. 21 d), 42001 (A.10), GDPR+ | Kontakter › Leverandører (tab "Evalueringer") | any of 9001/27001/NIS2/42001/GDPR+ |
| CT1, CT2 | Contracts, deadlines | **Add-on Kontrakter** | Kontakter › Avtaler; deadlines in Årshjul / Å gjøre | add-on |
| FB1–FB3 | Feedback, surveys, answers | **Multi**: 9001 (9.1.2) | Kontakter › Kundetilbakemeldinger | 9001 |
| FB4 | Complaints / praise / ideas | G (complaint as a case) + 9001 | Avvik (Saker) | always for complaints filed via Meld fra; feedback items module only with 9001 (note 3) |
| H1–H3 | Håndbok, processes | G | Håndbok | always |
| DO0–DO9 | Documents | G | Dokumenter | always |
| RP0–RP6, RP8 | Reports, status, exports, custom, registers | G | Rapporter | always |
| RP7 | Audit packs | **Multi**: anyISO, NIS2 | Rapporter › Til revisor | anyISO or NIS2 |
| ST1–ST4 | Standards expert view | Platform (needs ≥1 standard) | Innstillinger › Standarder og tillegg › "Åpne kravene"; Rapporter › Til revisor link | ≥1 standard chosen |

Notes:
1. Internkontrollforskriften §5 nr. 8 requires a periodic review of the internal control.
   Proposal: Grunnpakke gets an "Årlig gjennomgang" duty in the Årshjul duty catalogue that
   opens `/management-review/reviews/new` with a light template; the full Ledelsens
   gjennomgang menu item only with anyISO. Requires `management_review` on for everyone.
   **Owner decision.**
2. DSR and breach handling are legal duties for every org under GDPR; keeping them in G
   avoids losing them for orgs without GDPR+. **Owner decision** (the brief lists only
   protocol + notice for G).
3. Complaints are captured as deviations of type "customer complaint" in G; the `feedback`
   module (surveys, praise, ideas) is a 9001 feature.

### 2.3 Features that fit several standards (rule proposals)

| Feature | Standards | Proposed rule | Home |
|---|---|---|---|
| Revisjoner (audits) | 9001, 14001, 45001, 27001, 42001 (9.2); NIS2 art. 21 (f) effectiveness | visible if any of 9001/14001/45001/27001/42001/NIS2 | Årshjul › Revisjoner |
| Ledelsens gjennomgang | anyISO (9.3); G light (IK §5 nr. 8) | full item if anyISO; G gets the yearly duty only | Årshjul |
| Risiko | G (IK §5 nr. 6), anyISO (6.1), NIS2 art. 21, AIA art. 9 | always; registers per standard (`risk_register` settings) shown as filtered shortcuts in Sikkerhet / Miljø / KI | HMS og internkontroll › Risikovurdering |
| Muligheter | 9001, 14001, 45001, 42001 | anyISO | Styring › Risikoer og muligheter |
| SoA | 27001, 42001 | 27001 or 42001 | Sikkerhet / KI |
| Leverandører (evaluering) | 9001, 27001, NIS2, 42001, GDPR+ | register always (G), evaluation tab if any listed | Kontakter › Leverandører |
| Opplæring | G, all ISO, AIA art. 4 (literacy) | courses/assignments always; matrix/plan anyISO; literacy 42001/AIA | Folk › Opplæring |
| Beredskap / kontinuitet | 27001, NIS2 (BIA, BCP, ICT); 45001, 14001 (8.2 emergency) | BIA/ICT: 27001 or NIS2; plans/exercises/contacts: any of 27001/NIS2/45001/14001 | Sikkerhet › Kontinuitet, else HMS og internkontroll › Beredskap |
| Eiendeler | 27001, NIS2 (inventory), 9001 (calibration) | register: 27001 or NIS2; calibration tab: 9001/14001/45001 | Sikkerhet › Eiendeler; Styring › Utstyr og kalibrering |
| KPI / mål | G (HMS-mål), anyISO (6.2, 9.1) | objectives always; KPIs anyISO | HMS og internkontroll › Mål; Styring › Mål og KPI-er |
| Kundetilbakemeldinger | 9001 | 9001 | Kontakter › Kundetilbakemeldinger |
| Prosjekter | 9001 (8.3), 27001 (A.5.8) | 9001 or 27001 | Styring › Prosjekter |
| Inspeksjoner | G (vernerunder), 9001, 14001, 45001, 27001 | always | Årshjul › Inspeksjoner og vernerunder |
| Kjemikalier (stoffkartotek) | G (legal), 45001, 14001 | always (G) | HMS og internkontroll › Kjemikalier (**gap**) |
| Verneutstyr | G, 45001 | always | HMS og internkontroll › Verneutstyr |
| SJA | G, 45001 | always | HMS og internkontroll › Sikker jobbanalyse |
| Kalibrering | 9001, 14001, 45001 | any of the three | Styring › Utstyr og kalibrering |
| Interessenter / kontekst / omfang | anyISO; NIS2 (scope) | anyISO (scope also NIS2) | Styring |
| Endringsstyring | 27001, NIS2 (9001 8.5.6) | 27001 or NIS2 | Sikkerhet › Endringer |
| Personvern-registre | G (ROPA, notice, processors, breaches, DSR); GDPR+ (rest) | per row in §2.2 | Dokumenter / Kontakter / Avvik / Personvern |
| Hendelsesrapportering | G (Arbeidstilsynet, GDPR 33); NIS2 (24 h / 72 h / 1 month) | NIS2 stages only with NIS2 | Avvik |

---

## 3. Coverage check

### 3.1 Would become unreachable or orphaned

| What | Why it would be lost | Proposed home |
|---|---|---|
| Bedriften overview + Fagområder (`/company`, `/company/topics`) | No "Bedriften" in the Grunnpakke list; Fagområder replaced by standard areas | `/company` = Styring overview (anyISO); for G-only orgs `/company` redirects to `/hse`; `/company/topics` redirects to the first visible standard area |
| Roles and responsibilities, objectives, risk, obligations (today only under Bedriften) | Bedriften hidden for G-only orgs | Folk › Roller og ansvar; HMS og internkontroll › Mål / Risikovurdering / Lover og regler |
| Projects, interested parties, scope, analyses, interview | Bedriften removed | Styring |
| Inbox panel (tasks top 6, chat unread, notifications) | Replaced by Å gjøre | header badge → `/todo`; chat icon; Varsler/Meldinger filters |
| `/my-work`, `/tasks` list, `/review` list | Replaced by Å gjøre | redirects (§6); task detail and proposal detail URLs unchanged |
| Home next actions + dismiss | Merged into Å gjøre | Å gjøre (dismiss/snooze kept); Oversikt shows top 5 |
| **Workflow approvals** (`GET /workflow-approvals`, decision, withdraw) | **Already orphaned**: `shared/records/workflow-approvals.ts` is not mounted and the source is not in My Work | Å gjøre source `workflow_approval` (lane review) |
| **Whistleblowing intake triage** | Not a My Work source; only `/deviations/intake` | Å gjøre source `intake_report` for `deviations:intake` holders (content-free title: "Ny varsling", no reporter data) |
| Due dates of modules without a work-item provider (DSR deadlines, contract notice deadlines, supplier re-evaluations, risk reviews, obligation evaluations, BIA/plan reviews, AI assessments, environment measurements, people items, recruitment checks, external document reviews, context reviews, objectives) | Visible only in Årshjul, reminders and some next actions; not in My Work | Å gjøre source `due` from `HOOK_DUE_PROVIDERS` for items the caller owns / is assigned (§5) |
| Documents "Venter på deg" (`/documents/read-confirm`, `/documents/waiting`) | Duplicates Å gjøre lanes | keep pages (they show doc-specific columns); menu item points to `/todo?lane=acknowledge` and `?lane=review&module=documents` |
| Training "Mine kurs" (`/training/mine`) | Same | keep page; Å gjøre lane "Opplæring" |
| Standards expert view (`/standards/**`), readiness, gaps, journeys | Lived under Rapporter › Standarder | Innstillinger › Standarder og tillegg › "Åpne kravene" + Oversikt "Hvor står dere?"; keep Rapporter › Til revisor link |
| Settings › Moduler (`/settings/modules`) | Replaced by standards page | `/settings/standards`; module list stays as "Avansert" tab (support, power users); per-module config `/settings/modules/<slug>` unchanged |
| U09 packages (`internal_control`, `quality`, `security_privacy`, `full`) | Superseded | Map to Grunnpakke + 45001 / 9001 / 27001+GDPR+ / all; keep endpoints until portal migrates |
| Folk › HMS, Folk › Tilgang | Moved | HMS og internkontroll area; Sikkerhet › Tilgangskontroll |
| Rapporter › Standarder | Moved | see above |
| Data in modules whose rule is false after migration (e.g. an org with `environment` on but no 14001) | Would vanish from the menu | `retained_modules` (§4.3) + data-presence safety net |
| Custom record type registers (F4) | Only via `/registers` and search | unchanged (Rapporter › Alle registre); also listed in Å gjøre when they have workflow approvals |
| Customer duplicate matching, contract deadlines, deviation stats, process interaction map, document register, read campaigns | Secondary links | keep as page links (no menu item), unchanged |

### 3.2 Shown in the target but missing or partial today ("new/gap")

| Gap | State today | Size |
|---|---|---|
| Package model (catalogue, selection per org, migration) | U09 packages only enable modules; nothing stored | M (backend) |
| Onboarding recommendation from Brreg (NACE, size, org form → recommended standards) | Brreg lookup exists (`brreg.py`) without NACE code; `/setup/recommendations` takes frameworks, not answers | S–M |
| Requirement catalogue for Grunnpakke laws (arbeidsmiljøloven, internkontrollforskriften §5, aml. kap. 2A varsling, GDPR basics) | Laws exist only as obligation starter records; no catalogue, so no readiness % for G | M (content + seed + locations yaml) |
| Miljøfyrtårn requirements (industry criteria, annual climate and environment report) | Only mentioned in `environment.annual_report`; no catalogue / framework key | M–L (content per industry; licensing check) |
| Digitalsikkerhetsloven (Norwegian NIS2 implementation) | NIS2 directive catalogue only | S (relabel + national deltas) – M |
| NIS2 24 h / 72 h / 1 month reporting flow | **Partial**: authority notification stages + outputs exist on deviations; missing: deadline clock from `aware_at`, Å gjøre / escalation items per stage, Meld fra "significant incident" triage question | S–M |
| Helseovervåking (health surveillance, forskrift om utførelse av arbeid kap. 14) | Missing | M (register per employee + exposure, due provider) |
| Kjemikalier / stoffkartotek (safety data sheets, risk per substance) | Missing (only checklist lines in hse/inspections library) | M |
| KI risk classification | **Exists** (`/ai-governance/systems/:id/classify`, `RISK_CLASSES`) | none (map only) |
| ISO 42001 locations file | `app/standards/locations/` has no `iso42001-2023.yaml` | S |
| Å gjøre feed (one aggregated list + count) | My Work covers ~70%; next actions, notifications, chat, workflow approvals, intake, due items separate | M–L (§5) |
| Sikkerhet hub `/security` and Styring overview | New area overview pages | S each (portal) |
| Privacy "basic vs extended" gate | `privacy` is one module; registers can only be hidden in the UI | S (UI) / M (backend feature gate, if wanted) |
| Price display by number of standards | Missing | S (static table in catalogue payload) |
| "Årlig gjennomgang" light review for G | Missing template/duty | S |
| Personvernerklæring as a first-class G item | Exists as output `privacy.notice_*` inside `/privacy/documents` | S (menu + entry page) |

---

## 4. Module mapping and migration

### 4.1 Package catalogue

`G` modules are switched on for every org. A block adds its modules and activates its
standards. `features` are UI sub-gates inside a module (hidden routes/tabs, not separate
module keys; see risk 2).

| Package key (proposed) | Kind | Modules to enable | Standards (seed key) to enable | Features unlocked | Price units |
|---|---|---|---|---|---|
| `base` (Grunnpakke) | base | always-on `tasks`, `records`, `guidance` + `chat`, `documents`, `standards`, `deviations`, `processes`, `people`, `training`, `customers`, `suppliers`, `reports`, `hse`, `inspections`, `risk`, `obligations`, `objectives`, `context` (roles only), `privacy` (basic), `management_review` (light, note 1) | none today; new `no-ik` catalogue when written (gap) | `privacy.basic` (ropa, processors, breaches, dsr, documents), `context.responsibilities`, `deviations.intake` | 0 (base price) |
| `iso45001` | standard | `audits`, `management_review`, `continuity` (emergency subset) | `iso45001-2018` | `risk.opportunities`, `context.full`, `objectives.kpis`, `training.matrix`, `assets.calibration` (needs `assets`), `continuity.emergency` | 1 |
| `iso9001` | standard | `audits`, `management_review`, `feedback`, `projects`, `assets` (calibration subset) | `iso9001-2026` | `risk.opportunities`, `context.full`, `objectives.kpis`, `training.matrix`, `suppliers.evaluation`, `assets.calibration` | 1 |
| `iso14001` | standard | `environment`, `audits`, `management_review`, `continuity` (emergency subset), `assets` (calibration) | `iso14001-2015` | `environment.aspects`, `environment.emergency`, `context.full`, `objectives.kpis`, `continuity.emergency` | 1 |
| `miljofyrtarn` | option on 14001 (or standalone) | `environment` | none (new catalogue, gap) | `environment.metrics`, `environment.emissions`, `environment.annual_report` | 1 (0 when 14001 is chosen: **owner decision**) |
| `iso27001` | standard | `assets`, `continuity`, `audits`, `management_review`, `projects`, `privacy` | `iso27001-2022` | `risk.soa`, `assets.access`, `assets.changes`, `continuity.full`, `suppliers.evaluation`, `context.full`, `objectives.kpis` | 1 |
| `nis2` | standard | `assets`, `continuity`, `audits` | `nis2-2022` | `deviations.nis2_reporting`, `assets.access`, `assets.changes`, `continuity.full`, `suppliers.evaluation`, `context.scope` | 1 |
| `gdpr_plus` | standard | `privacy` | `gdpr-2016` | `privacy.extended` (dpias, transfers, retention, consents, lia) | 1 |
| `iso42001_ai_act` | standard | `ai_governance`, `audits`, `management_review` | `iso42001-2023`, `eu-ai-act-2024` | `risk.soa`, `training.ai_literacy`, `context.full`, `objectives.kpis` | 1 (or 2: **owner decision**) |
| `recruitment` | add-on | `recruitment` | — | — | add-on price |
| `contracts` | add-on | `contracts` | — | — | add-on price |

Framework mapping for `org_profile.frameworks` / `scope_sync`: `iso45001→iso45001`,
`iso9001→iso9001`, `iso14001→iso14001`, `iso27001→iso27001`, `nis2→nis2`,
`gdpr_plus→gdpr`, `iso42001_ai_act→iso42001 + eu_ai_act`, `miljofyrtarn→miljofyrtarn`
(new `FRAMEWORK_KEYS` entry, no catalogue until written; reported `available: false` like
today's unseeded frameworks).

### 4.2 Storage

New table `org_package` (`org_id`, `package_key`, `enabled`, `source` =
`onboarding|settings|migration`, `updated_by`, `updated_at`), or JSONB on `org_profile`
(`packages: list[str]`, `retained_modules: list[str]`). Prefer the table (audit-logged
like `org_module`). `base` is implicit, never stored. Resolver (pure, deterministic,
unit-tested): `resolve(packages) -> {modules, standards, frameworks, features}`.

Choosing a package only **enables** (as today's `apply_package` / `complete_setup`).
Removing a package from Settings disables its standards (scope_sync already keeps links)
and hides its features, but **does not disable modules** that hold live records; those go to
`retained_modules` and the UI says so.

### 4.3 Migration of existing orgs (Alembic data migration + CLI dry run)

For every org, in one transaction, idempotent:

1. `base` implicit. Enable the `base` modules that are off (they have no data yet, so
   nothing changes for users except new menu items). **Owner decision:** whether to enable
   G modules silently or only offer them ("Grunnpakken har fått nye funksjoner").
2. Standards: package chosen if any of its frameworks is in `org_profile.frameworks` or has
   an enabled `org_standard` (these are kept in sync by A26, take the union).
   `iso42001_ai_act` if `iso42001` or `eu_ai_act`; `gdpr_plus` if `gdpr`, **or** any live
   record in `dpia`, `transfer`, `retention_schedule`, `consent`, `lba`.
3. Add-ons: `recruitment` if module `recruitment` enabled; `contracts` if `contracts`
   enabled.
4. `retained_modules` = enabled modules − `resolve(chosen).modules` (e.g. `environment`
   without 14001, `ai_governance` without 42001, `feedback` without 9001, `continuity`
   without 27001/NIS2/45001/14001, `assets`, `projects`, `audits`, `management_review`
   without anyISO). Their menu items stay visible with the "Beholdt" marker; Settings
   offers "Legg til <standard>" or "Skjul".
5. Never disable a module, never disable an `org_standard`, never delete data.
6. Features: for each feature sub-gate, mark it retained when the org has live records in
   it (counts via `platform/locations` counts), so hidden registers never hide data.
7. CLI `python -m app.cli packages-migrate --dry-run` prints per org: chosen packages,
   retained modules, newly enabled modules; run on sandbox first, review, then apply.
8. Old U09 package keys: not stored anywhere, nothing to migrate.

---

## 5. Å gjøre sources (basis for one feed)

| # | Source | What | Produced by today | Shown today in | Feed lane |
|---|---|---|---|---|---|
| 1 | `task` | Open tasks assigned to me (user, role, department) + unassigned ones I created; kinds incl. `approval`, `document_ack`, `policy_acknowledgement`, recurring occurrences, checklist | `app/platform/tasks/work.py` `_task_items` (`GET /my-work`); `GET /tasks` | My Work, inbox, task list | do / review / acknowledge |
| 2 | `deviation_action` | My open CAPA actions | `work.py` `_deviation_action_items` | My Work, Avvik › Tiltak | do |
| 3 | `deviation` | Deviations I own | `work.py` `_deviation_items` | My Work, Saker (mine) | do |
| 4 | `document_review` | Documents in review I may approve (SoD respected) | `work.py` `_document_review_items` | My Work, `/documents/waiting` | review |
| 5 | `document_ack` | Read and confirm (merged with campaign tasks) | `work.py` `_document_ack_items`, `_merge_document_acks` | My Work, `/documents/read-confirm` | acknowledge |
| 6 | `proposal` | AI-drafted proposals to review | `work.py` `_proposal_items`; `GET /proposals` | My Work, `/review` | review |
| 7 | `audit_plan`, `audit_finding`, `audit_report_review` | Audit work | `app/modules/audits/work.py` (`HOOK_WORK_ITEMS`) | My Work | do / review |
| 8 | `document_periodic_review` | Periodic document reviews | `app/modules/documents/work.py` | My Work | do |
| 9 | `customer_feedback` | Feedback items to handle | `app/modules/feedback/work.py` | My Work | do |
| 10 | `inspection`, `inspection_finding` | Inspections to run, findings to close | `app/modules/inspections/due.py` `work_items` | My Work | do |
| 11 | `management_review_signoff` | Reviews to sign | `app/modules/management_review/work.py` | My Work | review |
| 12 | `project_milestone`, `project_design_review` | Milestones, design reviews | `app/modules/projects/work.py` | My Work | do / review |
| 13 | `training_due` | My courses due | `app/modules/training/assignments.py` `work_items` | My Work, `/training/mine` | training |
| 14 | requirement suggestions | One item: confirm suggested requirement links | `app/platform/journeys/next_actions.py` `requirement_suggestion_work_items` | My Work (review) | review |
| 15 | next actions: `overdue`, `due_soon`, `review` | Derived from My Work | `next_actions.work_actions` | Oversikt | (dedupe with 1–14) |
| 16 | next actions: `setup` | Finish setup, switch a standard on | `next_actions.setup_actions` | Oversikt | do (admin) |
| 17 | next actions: `confirm_suggestions` | Requirement + connection suggestions (P1/P4) | `next_actions.system_suggestion_actions` | Oversikt | review |
| 18 | next actions: `journey_step` | Next step of each active journey | `next_actions.journey_actions` | Oversikt | do |
| 19 | next actions: `gap` | First open gap per standard | `next_actions.gap_actions` | Oversikt | do (suggestion) |
| 20 | module next actions | ai_governance, assets, audits, context, continuity, contracts (`query:PROVIDERS`), customers, deviations (`reporting:PROVIDERS`), environment, feedback, hse, inspections, management_review (`planning`), objectives, obligations (`connections`), people, privacy (`home`), processes (`connections`), recruitment (`overview`), risk, suppliers, training | `HOOK_NEXT_ACTIONS` refs in each `manifest.py`; collected by `next_actions.collect` (`GET /next-actions`, `/home`) | Oversikt | do (suggestion) |
| 21 | due items (owner / assignee) | Every dated duty: ai_governance, assets, audits, context reviews, continuity, contracts notice/renewal, external documents, environment, hse, inspections, management_review, objectives, obligations, people, privacy (DSR deadlines, breach 72 h, reviews), projects, recruitment checks, risk reviews, supplier re-evaluations, training, workflow instances (`records.due`), tasks | `HOOK_DUE_PROVIDERS` (sync, Celery path) → reminders/escalations (`reminder.overdue`, `reminder.escalated`, `tasks.overdue`); `reports.sources.calendar_items` → `GET /reports/calendar`, `GET /annual-cycle` | Årshjul, calendar, e-mail reminders | follow_up (only items I own or am assigned; dedupe with 1–13) |
| 22 | Årshjul `not_planned` duties | Expected duty with nothing planned in 12 months | `app/platform/annual_cycle/service.py` (duty catalogue `catalog.DUTIES`) | Årshjul | do (admin / owner) |
| 23 | `workflow_approval` | Pending approvals of custom record workflows | `app/platform/records` `GET /workflow-approvals`, `POST …/decision`, `…/withdraw` | **nowhere (component orphaned)** | review |
| 24 | intake triage | New anonymous / whistleblowing reports | `app/modules/deviations/intake.py`; `/deviations/intake`; part of `GET /cases` | Avvik › Varslinger, Saker | do (`deviations:intake` only, no content in title) |
| 25 | cases I own | Reported cases I own (deviation, breach, complaint) | `app/platform/speak_up/cases.py` `GET /cases?mine` | Saker › Mine saker | (dedupe with 3) |
| 26 | notifications | `task.assigned`, `comment.mentioned`, `chat_message.mentioned`, `audit_finding.assigned`, `inspection.assigned`, `inspection_finding.assigned/escalated`, `supplier_evaluation.assigned/submitted`, `training_assignment.assigned`, `document.submitted`, `sja.submitted`, `job_requisition.submitted`, `management_review.submitted`, `reminder.overdue/escalated`, `tasks.overdue` … | `app/services/notification_service.py`, platform/events; `GET /me/notifications`, `unread-count(s)` | inbox Varsler | messages filter "Varsler" (not a to-do unless it points at an open item: then link to that item) |
| 27 | mentions | @mentions in comments and chat | `app/platform/kit/comments.py` (`comment.mentioned`), chat `chat_mention` table | inbox, chat | messages filter "Nevnt" |
| 28 | chat unread | Unread conversations | chat REST + realtime (`ChatStore`) | inbox Meldinger | messages filter "Meldinger" |
| 29 | home summary | Counts for the greeting | `app/platform/journeys/home.py` `my_work_summary` | Oversikt | replaced by feed counts |
| 30 | first tasks after setup | Tasks created by the wizard (`FIRST_TASKS`) | portal `setup-steps.ts` → `POST /tasks` | My Work (as tasks) | do (already source 1) |

---

## 6. Redirects (old → new)

Use `moved()` (`layout/legacy-redirects.ts`, keeps the query string). Record URLs never change.

| Old | New | Notes |
|---|---|---|
| `/my-work` | `/todo` | |
| `/my-work?tab=overdue|this_week|later` | `/todo?when=overdue|week|later` | |
| `/my-work?tab=review|acknowledge|training` | `/todo?lane=review|acknowledge|training` | |
| `/my-work?scope=all` | `/todo?scope=all` | |
| `/tasks` (exact) | `/todo?source=task` | `/tasks/new`, `/tasks/:id`, `/tasks/:id/edit`, `/tasks/recurring` unchanged; backend emits `/tasks/new` 19× |
| `/review` (exact) | `/todo?lane=review` | `/review/:id` unchanged |
| `/documents/read-confirm` | keep page; menu → `/todo?lane=acknowledge` | |
| `/documents/waiting` | keep page; menu → `/todo?lane=review&module=documents` | |
| `/company` | Styring overview if anyISO, else `/hse` | guard-based redirect |
| `/company/topics` | first visible of `/security`, `/privacy`, `/environment`, `/ai-governance`, else `/company` | |
| `/setup` | `/onboarding` | backend emits `/setup` 3× (next action, setup card) |
| `/settings/modules` (exact) | `/settings/standards` | `/settings/modules/<slug>/**` unchanged; "Avansert" tab keeps the list |
| `/people` dropdown "HMS" → `/hse` | `/hse` (area overview) | route unchanged |
| "Folk › Tilgang" `/assets/access-reviews` | Sikkerhet › Tilgangskontroll | route unchanged |
| "Rapporter › Standarder" `/standards` | Innstillinger › Standarder og tillegg | route unchanged |
| inbox panel links ("Se alt arbeid", "Alle oppgaver") | `/todo` | |
| `/home` next-action "Se alle" | `/todo` | |
| Existing IA v2 redirects (`/dashboard`, `/procedures`, `/iso`, `/learning`, `/library/**`, `/reports/definitions/**`, `/reports/registers`, `/reports/calendar`, `/context`, `/processes`, `/deviations`, `/risk/soa*`) | unchanged | keep all |

Area prefixes (`AREAS[].prefixes` in `layout/areas.ts`) move with the features: `/hse` and
`/inspections` (vernerunder) → HMS og internkontroll / Årshjul; `/assets` (except
calibration), `/continuity` → Sikkerhet; `/assets/calibration`, `/context`, `/projects` →
Styring; `/risk` → HMS og internkontroll; `/obligations`, `/objectives` → HMS og
internkontroll; `/context/responsibilities` → Folk; `/my-work`, `/tasks`, `/review`, `/todo` →
Å gjøre; `/standards` → none (settings).

---

## 7. Build plan

### Work packages

| WP | Repo | Scope | Depends on |
|---|---|---|---|
| **WP-0** | both | Reconcile §2 with the prototype `STANDARDS` / `BASE` / `buildAreas`; owner decisions (notes 1–3, MFT price, 42001+AIA price, G modules silent or offered). Freeze `packages.py` catalogue + `areas.ts` rules | — |
| **WP-B1** | core | Package model: catalogue + resolver (replace U09 `PACKAGES`), `org_package` table + Alembic migration, data migration (§4.3) + CLI dry run, `miljofyrtarn` framework key, recommendation endpoint, Brreg `to_profile` + NACE/org form, price units in payload | WP-0 |
| **WP-B2** | core | Å gjøre feed: `app/platform/todo/` aggregating My Work + next actions + workflow approvals + intake triage + own due items + notifications/mentions; dedupe, cache (`summary_cache`), count endpoint | none (uses `features` from B1 when present; can start now) |
| **WP-B3** | core (optional) | Backend feature sub-gates (privacy extended registers, nis2 stages) returning `404 feature_disabled` | WP-B1 |
| **WP-B4** | core | Gap content: Grunnpakke law catalogue, 42001 locations yaml, NIS2 deadline clock, Årlig gjennomgang template | WP-0; independent of the rest |
| **WP-P1** | portal | Onboarding wizard `/onboarding`: org number → Brreg → questions → recommended standards with price → confirm → starters → first Å gjøre items | B1 contract (mock until merged) |
| **WP-P2** | portal | Menu by package: `areas.ts` gets `when` rules + `retained` marker; new areas Styring/Sikkerhet/HMS og internkontroll; hubs `/security`, Styring overview; prefixes; redirects (§6) | B1 contract |
| **WP-P3** | portal | Å gjøre page `/todo` (filters: når, type, modul, mine/alle, meldinger/nevnt), header badge (replaces inbox button), Oversikt uses the feed | B2 contract |
| **WP-P4** | portal | Settings › Standarder og tillegg `/settings/standards` (choose/remove blocks, price display, retained modules, "Avansert" module list, link to `/standards`) | B1 contract |
| **WP-QA** | both | backend-qa / frontend-qa per WP; final coverage run: every row of §1 reachable for (a) G-only org, (b) all-standards org, (c) migrated legacy org | all |

Order: WP-0 → (B1, B2, B4 in parallel) → (P1, P2, P4 on B1 contract; P3 on B2 contract;
portal can start on mocked contracts the same day) → QA.

### API contracts

**B1: packages**

```
GET /api/v1/orgs/{org}/packages                         (member)
→ {
    "catalogue": [{
      "key": "iso27001", "kind": "base|standard|option|addon",
      "frameworks": ["iso27001"], "standards": ["iso27001-2022"],
      "modules": ["assets","continuity",...], "features": ["risk.soa",...],
      "price_units": 1, "available": true, "parent": null      // "iso14001" for miljofyrtarn
    }],
    "selected": ["iso27001","gdpr_plus"],                  // base implicit
    "retained_modules": ["environment"],
    "retained_features": ["privacy.extended"],
    "enabled_modules": [...], "features": [...],           // resolved, for areas.ts
    "price": {"standards": 2, "addons": 0}
  }

PUT /api/v1/orgs/{org}/packages                          (org:manage)
  {"selected": ["iso27001","gdpr_plus","contracts"], "source": "onboarding|settings"}
→ same payload + {"newly_enabled_modules": [...], "newly_enabled_standards": [...]}
  Only enables modules; removed packages disable their standards and move modules with
  data to retained_modules. Audit-logged; emits org_package.enabled|disabled.

POST /api/v1/orgs/{org}/packages/recommend               (org:manage)
  {"orgnr": "123456789"?, "nace": "62.010"?, "employees": 12?, "answers": {
     "personal_data_scale": "low|high", "uses_ai": bool, "essential_service": bool,
     "certification_goal": ["iso9001"], "environment_permit": bool, "public_tenders": bool}}
→ {"recommended": [{"key": "nis2", "strength": "required|recommended|optional",
                    "reason_key": "packages.reasons.nis2.essential_service"}]}

GET /api/v1/orgs/{org}/setup/registry/{orgnr}            (exists; add fields)
→ {..., "nace": "62.010", "org_form": "AS", "employees": 12}
```

**B2: Å gjøre**

```
GET /api/v1/orgs/{org}/todo?scope=mine|all&when=overdue|today|week|later|none
      &lane=do|review|acknowledge|training|follow_up|messages&module=&source=&cursor=&limit=50
→ {
    "items": [{
      "key": "task:<uuid>",                 // stable, unique; dedupe key
      "source": "task|deviation_action|...|workflow_approval|intake_report|due|next_action|notification|mention",
      "lane": "do", "group": "overdue|today|this_week|later|no_date",
      "title": "...", "title_key": null, "params": {},  // literal title or i18n key
      "why_key": "tasks:work.why.assigned", "why_params": {},
      "url": "/tasks/<id>", "module": "deviations", "entity_type": "task", "entity_id": "...",
      "due_at": "2026-12-20T00:00:00", "priority": 0, "mine": true,
      "actions": ["open","complete","approve","reject","acknowledge","dismiss","snooze"],
      "requirement_refs": []
    }],
    "counts": {"total": 0, "overdue": 0, "today": 0, "this_week": 0, "review": 0,
               "acknowledge": 0, "training": 0, "messages": 0, "mentions": 0},
    "next_cursor": null
  }

GET  /api/v1/orgs/{org}/todo/count   → {"badge": 7, "overdue": 2, "this_week": 5,
                                         "messages": 3, "mentions": 1}   (cheap, cached 60 s)
POST /api/v1/orgs/{org}/todo/{key}/dismiss  {"days": 7?}     (suggestions only)
POST /api/v1/orgs/{org}/todo/{key}/snooze   {"until": "..."} (all except overdue legal deadlines)
```

Actions reuse the existing endpoints (`/tasks/{id}/complete`, `/workflow-approvals/{id}/decision`,
document approve/acknowledge, proposal accept); the feed only lists. Dedupe precedence:
work item (1–14, 23, 24) > due item (21) > next action (15–20) > notification (26). Chat
counts stay client-side from `ChatStore`; the count endpoint returns `messages` only when
the realtime store is not loaded.

**P2: area rule shape (`layout/areas.ts`)**

```ts
readonly when?: 'base' | { any: readonly PackageKey[] };   // package rule
readonly feature?: string;                                 // e.g. 'privacy.extended'
// itemVisible(): module + permission as today AND (rule matches OR retained/has data)
```

---

## 8. Top risks

1. **Prototype missing**: the menu locations in §2 are a proposal; WP-0 must reconcile them
   with `buildAreas` before portal work starts.
2. **Sub-module splits are UI-only today** (privacy basic vs extended, NIS2 stages, training
   matrix, calibration vs asset register): the API stays reachable; decide whether a
   backend feature gate (WP-B3) is needed or UI hiding is enough.
3. **Disabling modules loses data visibility** (`module_disabled` 404s, due providers and
   reminders stop, links break). The migration and Settings must never auto-disable a module
   with live records (retained modules + data-presence rule).
4. **Activating standards has side effects**: readiness %, journeys, gap next actions,
   requirement chips (Vis krav) and suggestion queues change. Migration must only keep
   what is already on, never add standards.
5. **Å gjøre performance**: My Work is already cached and fanned out; adding due providers
   (sync, Celery-path) and next-action providers to one request risks a slow page and badge.
   Needs a separate cheap count endpoint and per-source caps (`MAX_PER_SOURCE`).
6. **Hidden today, lost tomorrow**: workflow approvals are already orphaned and intake triage
   and most due dates are not in My Work. Dropping inbox/My Work without adding them as
   sources would lose them for good.
7. **Grunnpakke has no requirement catalogue**: "Hvor står dere?" and price-by-standards have
   nothing to show for G-only orgs until the law catalogue (WP-B4) exists.
8. **Permission keys are tied to module keys**: do not rename or split module keys (roles,
   seeded grants, `<module>:read` guards). Packages are a layer above modules.
9. **Deep links**: backend `url` fields and e-mails point to `/my-work`, `/tasks`, `/setup`,
   `/settings/modules`, `/home`; all need redirects (§6) before the pages go.
10. **Grunnpakke turns on ~20 modules** for every org: more due providers, reminders and
    next actions for small orgs. Check e-mail reminder volume and next-action noise before
    enabling them silently.
