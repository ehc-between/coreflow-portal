import type { AreaKey } from './areas';

/**
 * Plain-language search words for every top-menu area and dropdown item (wayfinding,
 * docs/ux-guide.md §8): the words people use that the label does not carry, in both
 * languages, never shown. Search ("Finn", Ctrl K) matches them as strongly as synonyms,
 * so "saker", "avvik", "frister" or "bevis" lead to a destination even though the
 * menu labels are prototypes still to be validated with users.
 *
 * Keys: the area key, and `<area>.<item>` for dropdown / overview-only items. Every
 * area and item in `AREAS` must have an entry (layout/area-search-words.spec.ts).
 */
export const AREA_WORDS: Readonly<Record<AreaKey, string>> = {
  home: 'start forside hjem oversikt status dashboard å gjøre neste steg home start overview',
  speakUp:
    'meld fra saker sak avvik hendelser uønsket hendelse klage varsling si fra cases incidents speak up report',
  annual:
    'årshjul frister frist kalender plan årsplan hva skjer når kontroller deadlines calendar annual plan',
  company:
    'bedriften virksomheten risiko krav lover ansvar mål styring company business governance',
  environment: 'miljø miljøstyring klima utslipp iso 14001 miljøfyrtårn environment climate',
  security: 'sikkerhet informasjonssikkerhet it-sikkerhet nis2 iso 27001 security infosec cyber',
  privacy: 'personvern gdpr personopplysninger privacy data protection',
  people: 'folk ansatte medarbeidere personal hr people staff employees',
  contacts: 'kontakter kunder leverandører avtaler partnere contacts customers suppliers',
  handbook:
    'håndbok rutiner prosedyrer instrukser kvalitetshåndbok hms-håndbok prosesser handbook procedures',
  documents: 'dokumenter dokumentasjon bevis filer vedlegg policyer maler documents evidence files',
  reports:
    'rapporter rapport bevis dokumentasjon revisor styret tilsyn eksport utskrift reports evidence audit export',
};

export const ITEM_WORDS: Readonly<Record<string, string>> = {
  'speakUp.report': 'meld fra ny sak rapporter avvik si fra noe har skjedd report new case',
  'speakUp.cases':
    'saker sak alle saker avvik hendelser nestenulykke klager brudd cases incidents near miss',
  'speakUp.actions': 'tiltak korrigerende tiltak oppfølging capa actions corrective',
  'speakUp.intake': 'varsling varsler anonym melding whistleblowing anonymous',
  'speakUp.feedback':
    'kundetilbakemelding reklamasjon klage ros kundeundersøkelse feedback complaint',
  'annual.cycle': 'årshjulet frister frist kalender årsplan neste frist deadlines calendar',
  'annual.safetyRounds': 'vernerunde vernerunder sjekkliste hms-runde safety round walk',
  'annual.inspections': 'inspeksjon inspeksjoner kontroll sjekkliste inspection checklist',
  'annual.audits': 'revisjon internrevisjon ekstern revisjon audit internal audit',
  'annual.managementReview': 'ledelsens gjennomgang ledermøte management review',
  'annual.calibration': 'kalibrering måleutstyr instrumenter calibration measuring',
  'annual.exercises': 'beredskapsøvelse øvelse øve drill exercise',
  'annual.recurring': 'gjentakende oppgaver faste oppgaver rutineoppgaver frister recurring tasks',
  'company.responsibilities':
    'roller ansvar hvem gjør hva organisasjonskart roles responsibilities',
  'company.obligations':
    'lover regler lovkrav forskrifter krav juridiske krav laws regulations legal',
  'company.risk': 'risiko risikovurdering risikoanalyse trusler hva kan gå galt risk assessment',
  'company.sja': 'sja sikker jobbanalyse risikofylt arbeid job safety analysis',
  'company.chemicals':
    'kjemikalier stoffkartotek sikkerhetsdatablad sdb chemicals safety data sheet',
  'company.privacy': 'personvern gdpr behandlingsprotokoll privacy',
  'company.objectives': 'mål målsetting kpi nøkkeltall objectives goals',
  'company.policies': 'policy policyer retningslinjer ledelsens forpliktelse policies',
  'company.interestedParties': 'interessenter interessentanalyse krav fra andre stakeholders',
  'company.scope': 'omfang soa anvendelse erklæring om anvendelse scope',
  'company.projects': 'prosjekter prosjekt projects',
  'company.aiSystems': 'ki kunstig intelligens ki-systemer ai act ai systems',
  'environment.aspects': 'miljøaspekter miljøpåvirkning environmental aspects',
  'environment.emissions': 'utslipp avfall energi klimaregnskap emissions waste energy',
  'environment.report': 'miljørapport årsrapport miljøfyrtårn environment report',
  'environment.goals': 'miljømål forbedring environmental goals',
  'security.assets': 'eiendeler utstyr it informasjon pc server assets inventory',
  'security.access': 'tilgang tilganger tilgangsgjennomgang brukertilgang access review',
  'security.supplierRisk': 'leverandørrisiko leverandørevaluering supplier risk',
  'security.continuity': 'beredskap kontinuitet bia ikt-systemer continuity business impact',
  'security.changes': 'endringer endringshåndtering change management changes',
  'security.soa': 'soa erklæring om anvendelse tiltak statement of applicability',
  'security.selfAssessment': 'egenvurdering nis2 gjelder loven oss self assessment',
  'privacy.ropa': 'behandlingsprotokoll protokoll artikkel 30 ropa processing activities',
  'privacy.dpias': 'dpia personvernkonsekvensvurdering konsekvensvurdering impact assessment',
  'privacy.requests': 'innsyn sletting henvendelser den registrerte dsar data subject requests',
  'privacy.processors': 'databehandlere databehandleravtale dpa processors',
  'privacy.notice': 'personvernerklæring personverndokumenter privacy notice policy',
  'people.employees': 'ansatte medarbeidere innleide personer employees staff',
  'people.training': 'opplæring kurs kursbevis sertifikater training courses certificates',
  'people.competences': 'kompetanse ferdigheter kompetansekrav competence skills',
  'people.ppe': 'verneutstyr personlig verneutstyr ppe protective equipment',
  'people.consultations': 'verneombud amu arbeidsmiljøutvalg medvirkning safety representative',
  'people.healthSurveillance': 'helseovervåking helsekontroll eksponering health surveillance',
  'people.workEnvironment':
    'arbeidsmiljøkartlegging arbeidsmiljø kartlegging work environment survey',
  'people.recruitment': 'rekruttering ansettelse stillinger recruitment hiring',
  'contacts.customers': 'kunder kunde reklamasjoner customers clients',
  'contacts.suppliers': 'leverandører leverandør underleverandør innkjøp suppliers vendors',
  'contacts.supplierEvaluation': 'leverandørevaluering evaluering vurdering supplier evaluation',
  'contacts.processors': 'databehandlere databehandleravtale dpa processors',
  'contacts.agreements':
    'avtaler kontrakter frister oppsigelse fornyelse contracts agreements renewal',
  'handbook.hseHandbook': 'hms-håndbok internkontroll hms handbook internal control',
  'handbook.procedures': 'rutiner prosedyrer instrukser sjekklister procedures instructions',
  'handbook.emergencyPlan': 'beredskapsplan kriseplan nødplan emergency plan',
  'handbook.emergencyPlanDocs': 'beredskapsplan kriseplan nødplan emergency plan',
  'handbook.map': 'prosesskart prosesser flyt process map',
  'documents.all': 'alle dokumenter dokumentasjon bevis filer policyer planer documents evidence',
  'documents.templates': 'maler mal utkast templates',
  'documents.readConfirm': 'lesebekreftelse lest og forstått read confirmation acknowledgement',
  'documents.control': 'dokumentstyring versjoner godkjenning document control versions',
  'reports.internalControl': 'internkontroll status ett ark nøkkeltall internal control status',
  'reports.board': 'styret styrerapport ledelsen board report',
  'reports.auditor':
    'revisor revisjonspakke bevis dokumentasjon tilsyn sertifisering auditor evidence pack',
};

/** The search words of an area or one of its items ('' when there are none). */
export function areaWords(area: AreaKey, item?: string): string {
  return item ? (ITEM_WORDS[`${area}.${item}`] ?? '') : AREA_WORDS[area];
}
