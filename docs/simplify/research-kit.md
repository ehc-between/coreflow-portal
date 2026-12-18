# Research kit (pilot #145) — for the product owner to run

Agents prepared this; **real people must run it**. Total effort: about 2 days of sessions plus
1 day of analysis. Run sessions **before** the pilot pages ship (baseline) and again **after**
(comparison), with the same tasks and the same org setup.

## 0. Setup

| Item         | Decision / instruction                                                                                                                                                                                                              |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Participants | 5-6 admins (daglig leder, HMS-/kvalitetsansvarlig, IT/personvern) + 5-6 everyday users (Ansatt). 5 per group finds most big problems; 8+ if you want percentages you can trust                                                      |
| Org profile  | One fixed demo org per round, **same package choice** (the menu changes with chosen standards). Recommend: Grunnpakke + ISO 9001 + ISO 27001 + GDPR (covers Miljø off, Sikkerhet and Personvern on). Write it on the baseline sheet |
| Accounts     | Admin role `admin`; everyday user role `member`. Fresh login per session, Vis krav **off**, nb language                                                                                                                             |
| Devices      | Admins on laptop (1440 px); at least 2 everyday users on phone (375 px)                                                                                                                                                             |
| Data         | Seeded: ≥ 3 open cases (one mine), a contract with notice date next month, a fire drill due, a policy pending read-confirm, one risk with overdue treatment                                                                         |
| Recording    | Screen + voice with consent (GDPR: written consent, delete after analysis, no customer data)                                                                                                                                        |
| Roles        | 1 facilitator (does not help), 1 note-taker (fills the baseline sheet)                                                                                                                                                              |
| Rule         | **Accuracy before speed**: a correct answer slowly beats a fast wrong one. Note help requests; give help only after 3 minutes or when the participant gives up                                                                      |

## 1. Interview guide (30 min, before the tasks)

### 1.1 Admins

1. Tell me about your role. What part of HMS / kvalitet / sikkerhet / personvern is yours?
2. Walk me through the last time something went wrong at work. Who reported it, how, and how
   was it followed up?
3. Which deadlines do you worry about missing? Where do you keep track of them today?
4. When did you last have to show someone (revisor, styret, kunde, Datatilsynet, Arbeidstilsynet)
   that you are in control? What did you hand over? How long did it take to collect?
5. How do you decide what is a risk worth writing down? Who does risk assessments with you?
6. Where do your policies, procedures and plans live today? How do people find the current one?
7. In CoreFlow (if used): what do you open first on a Monday? What do you never open? What do
   you search for?
8. Which words in CoreFlow do you not use yourself? What would you call them?
9. If CoreFlow could only do three things for you, what should they be?

### 1.2 Everyday users

1. What does a normal day look like? Where do you sit/stand, which devices?
2. If something happened today (someone hurt, a mistake, a customer complaint), what would you
   do? Who would you tell?
3. Have you ever reported something and not heard back? How did that feel?
4. What do you have to read or sign (rutiner, instrukser)? How do you know there is something new?
5. Which tasks does your leader give you that relate to safety or quality?
6. What would make you stop using a system like this?

Probe, never lead: "What would you expect to happen?", "What would you call that?", "Where would
you look first?". Do not use the menu words in your questions.

## 2. Open card sort (20 min, remote or paper)

Instruction: "Sort the cards into groups that make sense to you, and name each group. There is no
right answer." Tool: any open card-sort tool, or paper cards. 10-15 participants mixed roles.
Analyse with a similarity matrix; compare against `destination-map.md` §1 and today's menu.

Cards (48; plain description in brackets on the card, no menu words):

| #   | Card                                        | #   | Card                                               |
| --- | ------------------------------------------- | --- | -------------------------------------------------- |
| 1   | Melde fra om noe som har skjedd             | 25  | Kunder                                             |
| 2   | Saker som er meldt fra                      | 26  | Leverandører                                       |
| 3   | Mine saker                                  | 27  | Vurdere leverandører                               |
| 4   | Tiltak (det som er bestemt for å rette opp) | 28  | Avtaler og oppsigelsesfrister                      |
| 5   | Anonyme varslinger                          | 29  | Databehandlere                                     |
| 6   | Kundeklager og ros                          | 30  | Behandlingsprotokoll (personopplysninger)          |
| 7   | Det jeg må gjøre nå                         | 31  | Henvendelser om innsyn og sletting                 |
| 8   | Frister de neste 12 månedene                | 32  | Personvernerklæring                                |
| 9   | Vernerunder                                 | 33  | IT-utstyr og informasjon (eiendeler)               |
| 10  | Inspeksjoner med sjekkliste                 | 34  | Hvem har tilgang til hva                           |
| 11  | Revisjoner                                  | 35  | Beredskapsplan                                     |
| 12  | Ledelsens gjennomgang                       | 36  | Miljøpåvirkning og utslipp                         |
| 13  | Gjentakende oppgaver                        | 37  | KI-systemer dere bruker                            |
| 14  | Risikoer (hva kan gå galt)                  | 38  | Prosesskart (hvordan bedriften jobber)             |
| 15  | Sikker jobbanalyse før risikofylt arbeid    | 39  | Rutiner og instrukser                              |
| 16  | Kjemikalier og sikkerhetsdatablad           | 40  | Policyer                                           |
| 17  | Roller og ansvar                            | 41  | Maler for dokumenter                               |
| 18  | Lover og forskrifter dere må følge          | 42  | Hvem har lest og bekreftet                         |
| 19  | Mål og nøkkeltall                           | 43  | Ferdige rapporter som er lastet ned                |
| 20  | Ansatte                                     | 44  | Rapport til styret                                 |
| 21  | Opplæring og kurs                           | 45  | Pakke til revisor                                  |
| 22  | Kompetanse hver rolle krever                | 46  | Status: hvor langt har vi kommet med kravene       |
| 23  | Verneombud og AMU                           | 47  | Hvilke krav i standarden som mangler dokumentasjon |
| 24  | Verneutstyr                                 | 48  | Eksportere en liste til Excel                      |

Watch for: where cards 8, 14/15, 35, 39/40 and 43-47 land (the overlaps in
current-state-map.md), and the group names people invent (label candidates).

## 3. First-click tests (5 tasks)

Show the **home page after login** (screenshot or live). Ask: "Where would you click first to …?"
Record the first click, then let them continue to completion (task-based test). Randomise order.

| #                | Task (read aloud)                                                                                                                                          | Correct first click(s) today                                                     | Success =                                                                                              |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| T1 Frist         | "Find out when the next fire drill (or: the notice date of the cleaning contract) is due."                                                                 | Årshjul · "Snart i Årshjulet" card · (contract: Kontakter)                       | States the correct date **and** the owner, unaided                                                     |
| T2 Sak           | "You saw a colleague slip on a wet floor. Report it. Then: next week, check what has happened with your report."                                           | Report: "Meld avvik" / Avvik. Follow-up: Avvik ▾ → Alle avvik → Mine             | Report saved with correct type; on follow-up finds own case and can say **status, owner, next step**   |
| T3 Risiko        | Admin: "Record the risk that the only forklift driver quits." Ansatt: "You are about to work at height. Do the safety check you are supposed to do first." | Admin: Bedriften → Risikovurderinger. Ansatt: Bedriften → SJA (or home shortcut) | Record saved in the right register with owner and level; Ansatt does not dead-end in the risk register |
| T4 Dokumentasjon | "The auditor asks for proof that employees have read the fire safety procedure. Find it."                                                                  | Dokumenter → Lesebekreftelser / the document · (Håndbok → Rutiner)               | Opens the read-confirmation list for that document, or correctly says they lack access and who has it  |
| T5 Status        | "The board meets tomorrow. Get an overview of how far you have come with ISO 9001 and what is missing."                                                    | Rapporter → Til styret / Internkontroll på ett ark · home status ring            | Produces (downloads or shows) one view and can name **2 things missing and who owns them**             |

Per task record: first click (correct/incorrect), path, time to first click, time to completion,
wrong turns (back-navigations / wrong pages), help asked, success (yes / partial / no), confidence
(1-5, asked after), and a quote.

## 4. Baseline sheet (copy per participant)

| Field                                           | T1  | T2a | T2b | T3  | T4  | T5  |
| ----------------------------------------------- | --- | --- | --- | --- | --- | --- |
| Participant id / role / device                  |     |     |     |     |     |     |
| Org profile + build (commit)                    |     |     |     |     |     |     |
| First click (where)                             |     |     |     |     |     |     |
| First click correct? (Y/N)                      |     |     |     |     |     |     |
| Path taken (pages in order)                     |     |     |     |     |     |     |
| Time to first click (s)                         |     |     |     |     |     |     |
| Time on task (s)                                |     |     |     |     |     |     |
| Wrong turns (#)                                 |     |     |     |     |     |     |
| Errors (wrong data/register) (#)                |     |     |     |     |     |     |
| Help needed (none / hint / told)                |     |     |     |     |     |     |
| Success (Y / partial / N)                       |     |     |     |     |     |     |
| Can explain next action, owner, due date? (Y/N) |     |     |     |     |     |     |
| Confidence 1-5                                  |     |     |     |     |     |     |
| Quote / observation                             |     |     |     |     |     |     |

After the session: SEQ ("How easy was this task?" 1-7) per task, and one overall question: "Would
you know where to go next time?".

## 5. Success criteria (from SCOPE.md)

| Measure                | Target after pilot                                                                          | How measured                          |
| ---------------------- | ------------------------------------------------------------------------------------------- | ------------------------------------- |
| Independent completion | **≥ 80 %** of participants per task, without help ("told")                                  | Success = Y and Help ≠ told           |
| Wrong turns            | **Fewer** than baseline per task (aim −50 %)                                                | Median wrong turns, baseline vs after |
| Understanding          | ≥ 80 % can state **next action, owner and due date** for T1, T2b, T5                        | Baseline sheet row                    |
| Accuracy before speed  | 0 tasks where speed improved but errors rose; time is reported only for successful attempts | Errors row first, then time           |
| First click            | ≥ 70 % correct first click per task (leading indicator)                                     | First-click row                       |
| Accessibility          | 0 open WCAG 2.1 AA failures on the 5 pilot pages (checklist §6)                             | Checklist                             |

Analysis: report per task and per persona; don't average them together. Use the same task wording
both rounds.

## 6. Accessibility checklist — WCAG 2.1 AA (recommended target)

**Recommendation: WCAG 2.1 level AA** as the product standard. EN 301 549 (the European ICT
accessibility standard) incorporates WCAG 2.1 AA for web content, and the Norwegian regulation on
universal design of ICT (forskrift om universell utforming av IKT-løsninger, under
likestillings- og diskrimineringsloven) points to WCAG 2.1 AA. Customers in the public sector
and their suppliers are expected to meet it, and the European Accessibility Act points the same
way. Legal scope for a B2B tool used internally should be confirmed by counsel; the target is
sound either way.

Check every pilot page (Start, Saker + Meld fra, Risikoer, Dokumenter, Frister/Rapporter, one
record page) at 1440 px and 375 px, keyboard only, with a screen reader (NVDA + Firefox or
VoiceOver + Safari), and with an automated scan (axe).

| SC             | Check                                                                                                                         | Pass? |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------- | ----- |
| 1.1.1          | Icons with meaning have text alternatives; decorative icons hidden                                                            |       |
| 1.3.1          | Headings in order (one h1), tables have headers, form fields have labels, lists are lists                                     |       |
| 1.3.2 / 2.4.3  | Reading and focus order follow the layout (primary action, then list)                                                         |       |
| 1.3.4 / 1.4.10 | Works in portrait and at 320 CSS px / 375 px without horizontal scroll                                                        |       |
| 1.3.5          | Personal-data inputs have `autocomplete` (login, profile)                                                                     |       |
| 1.4.1          | Status is not only colour (status pills have text; matrix cells have labels)                                                  |       |
| 1.4.3 / 1.4.11 | Text contrast ≥ 4.5:1 (3:1 large); UI component and focus ring contrast ≥ 3:1, light and dark theme                           |       |
| 1.4.4 / 1.4.12 | 200 % zoom and text spacing do not clip or overlap                                                                            |       |
| 1.4.13         | Dropdowns/tooltips on hover can be dismissed (Esc) and hovered                                                                |       |
| 2.1.1 / 2.1.2  | Everything works by keyboard (menu ▾, chips, tabs, dialogs, wizard steps); no traps                                           |       |
| 2.4.1          | "Hopp til innholdet" skip link works                                                                                          |       |
| 2.4.2          | Page title is unique and names the page                                                                                       |       |
| 2.4.4          | Link text makes sense ("Se alle saker", not "Se mer")                                                                         |       |
| 2.4.6          | Headings and labels describe the content (menu label = page h1)                                                               |       |
| 2.4.7          | Focus is always visible                                                                                                       |       |
| 2.5.3          | Visible label is part of the accessible name                                                                                  |       |
| 3.1.1 / 3.1.2  | `lang` = nb/en follows the UI; English terms marked when mixed                                                                |       |
| 3.2.3 / 3.2.4  | Navigation and names consistent across pages (same action = same word)                                                        |       |
| 3.3.1 / 3.3.3  | Errors are named in text with how to fix them (Meld fra, risk form)                                                           |       |
| 3.3.2          | Inputs have instructions where needed (date formats, required)                                                                |       |
| 4.1.2          | Custom widgets (dropdown menu, switch, tabs, chips) expose role, name, state                                                  |       |
| 4.1.3          | Status messages (saved, "Takk, det er meldt fra", loading, errors) are announced (`aria-live`)                                |       |
| Extra          | Tap targets ≥ 24 px (2.5.8 in 2.2; good practice); every state present: empty, loading, error, overdue, incomplete, completed |       |
