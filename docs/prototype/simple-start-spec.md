# Prototype spec: "CoreFlow enkel start" (approved direction 2026-12-14)

Transcribed from the clickable prototype v2 (published 2026-12-04; source file lost from the
scratchpad). This is the intended mapping for onboarding, packages and the menu. The full
feature inventory is in `docs/packages-plan.md`; where they differ on *direction*, this file wins;
where the prototype is silent, the inventory decides (nothing existing may become unreachable).

## Packages

**Grunnpakke** — always on, not selectable ("Det loven krever av alle med ansatte. Alltid med."):
HMS og internkontroll (arbeidsmiljøloven og internkontrollforskriften) · Varsling ·
Personvern grunnleggende (behandlingsprotokoll og personvernerklæring).
Menu core: Å gjøre, Avvik, Årshjul, Håndbok, Dokumenter, Folk, Kontakter, Rapporter.

**Standards** (multi-select building blocks), in three groups:

| Group | id | Name | Includes | Typisk for | Adds to menu |
|---|---|---|---|---|---|
| Helse, miljø og kvalitet | iso45001 | ISO 45001 (Arbeidsmiljø) | Arbeidsmiljøkartlegging; Verneombud og AMU med møteplan; Helseovervåking; Mål for arbeidsmiljø; Revisjon og ledelsens gjennomgang | bygg og anlegg, industri, transport, renhold | Verneombud og AMU, Arbeidsmiljøkartlegging, Helseovervåking |
| Helse, miljø og kvalitet | iso9001 | ISO 9001 (Kvalitet) | Prosesser og prosesskart; Dokumentstyring; Kundetilbakemeldinger og reklamasjoner; Leverandørevaluering; Kalibrering, revisjon og ledelsens gjennomgang | produksjon, leverandører til industri og offentlig sektor | Prosesser, Kundetilbakemeldinger, Leverandørevaluering |
| Helse, miljø og kvalitet | iso14001 | ISO 14001 (Miljø) + Miljøfyrtårn | Miljøaspekter og vurdering; Utslipp, avfall og energi; Miljømål; Miljørapport; Krav for Miljøfyrtårn-sertifisering | bygg, produksjon, transport, offentlige anbud | Miljøaspekter, Utslipp og avfall, Miljørapport |
| Sikkerhet og personvern | iso27001 | ISO 27001 (Informasjonssikkerhet) | Eiendeler; Tilgangsstyring og tilgangsgjennomgang; Leverandørrisiko; Beredskap og kontinuitet; Erklæring om anvendelse (SoA) | IT, SaaS, konsulenter, de som håndterer kundedata | Sikkerhet: Eiendeler, Tilgang, Leverandørrisiko, Beredskap |
| Sikkerhet og personvern | nis2 | NIS2 / digitalsikkerhetsloven | Egenvurdering (gjelder loven dere?); Hendelsesrapportering innen 24 timer; Sikkerhetstiltak og ledelsens ansvar; Beredskapsøvelser | energi, transport, helse, IT-drift og leverandører til disse | Hendelsesrapportering 24 t, Egenvurdering |
| Sikkerhet og personvern | gdpr | GDPR utvidet | Personvernkonsekvenser (DPIA); Innsyn og sletting; Bruddvarsel innen 72 timer; Databehandlere og avtaler | helse, HR, netthandel, mye persondata | Personvern (eget område) |
| Ny teknologi | ai | ISO 42001 + EU AI Act (KI-styring) | Register over KI-systemer; Risikoklassifisering etter EU AI Act; KI-policy og opplæring; Leverandører av KI | de som bruker eller lager KI-løsninger | KI-systemer, Risikoklassifisering |

**Add-ons** (190 kr/mnd each, example): Rekruttering, Kontrakter og frister.

**Price (example, display only)** — follows the NUMBER of standards, not which, by size
(1–10 / 11–50 / 51+ ansatte): Bare grunnpakke 490/690/1190 · Grunnpakke + 1 standard 990/1490/2290 ·
Grunnpakke + 2 eller flere 1990/2990/4490 kr/mnd. "Fra to standarder koster det ikke mer å legge til flere."

**Recommendation examples** (from org number → NACE + employees): Bygg (41.200, 14 ansatte) →
ISO 45001, optional 14001 · IT-konsulent (62.020, 32) → ISO 27001 + NIS2, optional GDPR utvidet ·
Mekanisk produksjon (25.620, 48) → ISO 9001 + ISO 14001, optional 45001. Show "Anbefalt for dere"
and "Kan være aktuelt" badges with a one-line reason.

## Onboarding (3 steps)
1. **Kom i gang**: org number → facts "Hentet fra Brønnøysundregistrene" (navn, org.nr, bransje + NACE,
   ansatte, forretningsadresse, daglig leder, selskapsform · stiftet) → "Stemmer, gå videre" / "Noe er feil".
2. **Hva trenger dere?**: suggestion note; fixed Grunnpakke card ("Alltid med", with its menu items and
   price alone); standards as cards in the three groups (includes, Typisk for, I menyen, Velg/Valgt);
   add-ons; "Slik regnes prisen" explainer table; sticky summary with total ("eksempelpris") and
   "Sett opp CoreFlow".
3. **Klar!**: list of what was set up, each line tagged with Grunnpakke or the standard (e.g. HMS-håndbok
   generert fra bedriftsdata; N risikoer foreslått; Varslingskanal klar; Behandlingsprotokoll og
   personvernerklæring påbegynt; Årshjul med vernerunder og brannøvelser; per standard 2 lines, e.g.
   ISO 27001: 93 kontroller klare + SoA påbegynt; NIS2: egenvurdering lagt i Å gjøre; GDPR: DPIA-mal +
   72 t-rutine; ISO 14001: miljøaspekter foreslått + Miljøfyrtårn-krav; ISO 9001: prosesskart foreslått +
   kalibreringsregister/leverandørevaluering; ISO 45001: arbeidsmiljøkartlegging + verneombud/AMU;
   KI: KI-register + risikoklassifisering) and "3 ting å gjøre først er lagt i Å gjøre".
   Buttons: Gå til Oversikt · Inviter de ansatte · Endre standarder.

## Menu (top areas; no "Mer" menu; an area/item exists only if its condition holds)
Flags: ohs=iso45001, q=iso9001, env=iso14001, sec=iso27001, nis=nis2, gdpr, ai; any = at least one standard.

- **Oversikt** (no dropdown)
- **Avvik**: Meld fra · Alle avvik · Tiltak · Varsling · [q] Kundetilbakemeldinger · [sec|nis] Sikkerhetshendelser · [gdpr] Bruddvarsel 72 t
- **Årshjul**: Årshjulet · Vernerunder · Brannøvelser · [any] Revisjoner · [any] Ledelsens gjennomgang · [q] Kalibrering · [sec] Tilgangsgjennomgang · [nis|sec] Beredskapsøvelser
- **Bedriften**: Roller og ansvar · Lover og regler · Risikovurderinger · SJA · [!gdpr] Personvern (protokoll + erklæring) · [any] Risikoer og muligheter · [any] Mål og KPI-er · [any] Policyer · [q|env] Interessenter · [sec] Omfang og SoA · [ai] KI-systemer · [ai] Risikoklassifisering · "Legg til mer →" (settings)
- **Miljø** [env]: Miljøaspekter · Utslipp og avfall · Miljørapport · Miljømål
- **Sikkerhet** [sec|nis]: [sec] Eiendeler · [sec] Tilgang · [sec] Leverandørrisiko · [sec] Beredskap og kontinuitet · [nis] Hendelsesrapportering 24 t · [nis] Egenvurdering
- **Personvern** [gdpr]: Behandlingsprotokoll · Personvernkonsekvenser (DPIA) · Innsyn og sletting · Databehandlere · Personvernerklæring
- **Folk**: Ansatte · Opplæring · Verneutstyr · [ohs] Verneombud og AMU · [ohs] Arbeidsmiljøkartlegging · [ohs] Helseovervåking · [sec] Opplæring i sikkerhet · [rekruttering add-on] Rekruttering
- **Kontakter**: Kunder · Leverandører · [q] Leverandørevaluering · [gdpr] Databehandlere · [kontrakter add-on] Avtaler og frister
- **Håndbok**: HMS-håndbok · Rutiner · Beredskapsplan · [q] Prosesskart · [q] Prosesser
- **Dokumenter**: Alle dokumenter · Maler · Lesebekreftelser · [q|sec] Dokumentstyring
- **Rapporter**: Internkontroll på ett ark · Til styret · [any] Til revisor (revisjonspakke) · [nis] NIS2-rapportering · [gdpr] Til Datatilsynet · [ai] EU AI Act-dokumentasjon

Header: CoreFlow · menu · **Å gjøre (badge N)** · avatar (→ Standarder og tillegg).

## Oversikt
"God morgen, {navn}" + "Du har N ting å gjøre. Det viktigste: …" + primary "Meld avvik" (IT: "Meld hendelse").
Status strip: one ring per Grunnpakke + chosen standard ("ISO 27001 64 % · 11 mangler"), click → list of what's missing.
Main: **Å gjøre** card (top 5, "Se alle N i Å gjøre →") · side: Snart i Årshjulet (3 deadlines, "Fristene havner automatisk i Å gjøre en uke før") · Snarveier (4 per industry).

## Å gjøre (one list; replaces next actions, inbox, Mitt arbeid, task list)
Item = type chip (Oppgave · Godkjenning · Lesebekreftelse · Oppfølging · Frist · Årshjul · Melding) + title + why line
+ due label (Forfalt N dager siden in red / Frist i dag / i morgen / weekday) + who + ONE action button
(Følg opp, Godkjenn, Les og bekreft, Fullfør, Planlegg, Send påminnelse, Forbered; primary when overdue or waiting on me).
Filters: Alle · Mine · Venter på meg · Forfalt · Denne uken · Meldinger (comments/mentions; also a small
"Meldinger" section under the list on Alle). Sort: overdue first, then waiting-on-me within ±3 days, then by due.
Done → "Ferdig i dag ✓" (collapsed, with Angre). Full page at its own route; header badge = my open count.

## Settings: "Standarder og tillegg"
Grunnpakke (Alltid med) + every standard with "I menyen: …" and Legg til / Fjern (live; menu updates, toast names
new menu items) + add-ons + current price and "Neste standard: X kr/mnd totalt" / "Flere standarder koster ikke mer".
