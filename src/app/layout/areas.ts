/**
 * The information architecture: the areas of the top menu, each with a dropdown of
 * sub-areas. This file is the single source of the menu: the top menu, the area overview
 * pages, active-area highlighting, search and the area smoke test all read it.
 *
 * The menu follows the org's chosen standards (docs/prototype/simple-start-spec.md "Menu",
 * docs/packages-plan.md §2): an area or item with a `when` rule shows only when one of
 * its package flags is on (`GET /orgs/{org}/packages`), or when the org still has data
 * there ("Beholdt": a backing feature in state `kept`, or its module in `kept_modules`),
 * so nothing with data ever becomes unreachable. Module and permission keys mirror the
 * guards of the target route, so an item is never shown that would bounce the user.
 *
 * Clicking an area's label opens its overview page (`path`); the dropdown items go
 * straight to sub-areas. There is no "Mer" menu.
 */
import type { PackageFlags, PackagesState } from '../core/packages/packages.models';

export type AreaKey =
  | 'home'
  | 'speakUp'
  | 'annual'
  | 'company'
  | 'environment'
  | 'security'
  | 'privacy'
  | 'people'
  | 'contacts'
  | 'handbook'
  | 'documents'
  | 'reports';

/** A package flag of the spec: ohs, q, env, sec, nis, gdpr, ai, any and the add-ons. */
export type MenuFlag = keyof PackageFlags;

export interface AreaLink {
  /** Stable id, e.g. 'cases'. */
  readonly key: string;
  /** Router path, may include `?query` (parsed with `Router.parseUrl`). */
  readonly path: string;
  /** Global i18n: `nav.areas.<area>.items.<key>.label`. */
  readonly labelKey: string;
  /** The grey line under the label in the dropdown: `… .hint`. */
  readonly hintKey: string;
  /** Hidden unless the module (any of them, for a list) is enabled. */
  readonly module?: string | readonly string[];
  /** Hidden while this module is enabled (the item is the stand-in for it). */
  readonly unlessModule?: string;
  /** Hidden unless the user holds ANY of these permissions. */
  readonly permission?: string | readonly string[];
  /** Only for superusers. */
  readonly superuser?: boolean;
  /** Package rule: shown when ANY of these flags is on (spec `[q|env]`). None = always. */
  readonly when?: readonly MenuFlag[];
  /** Package rule: hidden when this flag is on (spec `[!gdpr]`). */
  readonly unless?: MenuFlag;
  /** Package features behind the item (`packages.FEATURES`): a `kept` one keeps it visible. */
  readonly features?: readonly string[];
  /** Set by `visibleAreas`: shown only because the org has data here ("Beholdt"). */
  readonly kept?: boolean;
}

export interface AreaDef {
  readonly key: AreaKey;
  /** The overview route. */
  readonly path: string;
  /** `nav.areas.<key>.label`. */
  readonly labelKey: string;
  /** URL prefixes that belong to the area (§2.1); the longest match wins. */
  readonly prefixes: readonly string[];
  /** The dropdown (empty for Oversikt). */
  readonly items: readonly AreaLink[];
  /** Dynamic items inserted after the `map` item (Håndbok: one per process). */
  readonly dynamicItems?: 'processes';
  /** The overview route's own gate (Håndbok, Miljø, Personvern sit on a module root). */
  readonly overview?: { readonly module: string; readonly permission: string };
  /** Package rule of the whole area (Miljø, Sikkerhet, Personvern appear only when chosen). */
  readonly when?: readonly MenuFlag[];
  /** A discreet "Legg til mer →" at the end of the dropdown (needs `org:manage`). */
  readonly addMore?: string;
}

function item(
  area: AreaKey,
  key: string,
  path: string,
  gate: Omit<AreaLink, 'key' | 'path' | 'labelKey' | 'hintKey' | 'kept'> = {},
): AreaLink {
  return {
    key,
    path,
    labelKey: `nav.areas.${area}.items.${key}.label`,
    hintKey: `nav.areas.${area}.items.${key}.hint`,
    ...gate,
  };
}

/** A module page gated like `moduleRoute()` in app.routes: module on + `<module>:read`. */
function mod(module: string): Pick<AreaLink, 'module' | 'permission'> {
  return { module, permission: `${module}:read` };
}

/** The settings page "Standarder og tillegg" (built by the settings work package). */
export const STANDARDS_SETTINGS_PATH = '/settings/standards';

export const AREAS: readonly AreaDef[] = [
  {
    key: 'home',
    path: '/home',
    labelKey: 'nav.areas.home.label',
    prefixes: [
      '/home',
      '/dashboard',
      '/my-work',
      '/todo',
      '/tasks',
      '/review',
      '/chat',
      '/setup',
      '/onboarding',
    ],
    items: [],
  },
  {
    key: 'speakUp',
    path: '/speak-up',
    labelKey: 'nav.areas.speakUp.label',
    prefixes: ['/speak-up', '/cases', '/deviations', '/privacy/breaches', '/feedback'],
    items: [
      item('speakUp', 'report', '/speak-up'),
      item('speakUp', 'cases', '/cases'),
      item('speakUp', 'actions', '/deviations/actions', mod('deviations')),
      item('speakUp', 'intake', '/deviations/intake', {
        module: 'deviations',
        permission: 'deviations:intake',
        features: ['deviations.whistleblowing'],
      }),
      item('speakUp', 'feedback', '/feedback', {
        ...mod('feedback'),
        when: ['q'],
        features: ['feedback.customer'],
      }),
      item('speakUp', 'securityIncidents', '/cases?type=security_incident', {
        when: ['sec', 'nis'],
      }),
      item('speakUp', 'breaches', '/cases?type=data_breach', { when: ['gdpr'] }),
    ],
  },
  {
    key: 'annual',
    path: '/annual-cycle',
    labelKey: 'nav.areas.annual.label',
    prefixes: [
      '/annual-cycle',
      '/audits',
      '/inspections',
      '/management-review',
      '/tasks/recurring',
      '/hse/safety-rounds',
      '/assets/calibration',
      '/continuity/exercises',
    ],
    items: [
      item('annual', 'cycle', '/annual-cycle'),
      item('annual', 'safetyRounds', '/hse/safety-rounds', {
        ...mod('hse'),
        features: ['hse.safety_rounds'],
      }),
      // The fire drill is an Årshjul duty (`fire_drill`, module hse, Årshjul area `people`).
      item('annual', 'fireDrills', '/annual-cycle?area=people', mod('hse')),
      item('annual', 'inspections', '/inspections', mod('inspections')),
      item('annual', 'audits', '/audits', {
        ...mod('audits'),
        when: ['any'],
        features: ['audits.audits', 'audits.certifications'],
      }),
      item('annual', 'managementReview', '/management-review', {
        ...mod('management_review'),
        when: ['any'],
        features: ['management_review.full'],
      }),
      item('annual', 'calibration', '/assets/calibration', {
        ...mod('assets'),
        when: ['q'],
        features: ['assets.calibration'],
      }),
      item('annual', 'accessReviews', '/assets/access-reviews', {
        ...mod('assets'),
        when: ['sec'],
        features: ['security.access'],
      }),
      item('annual', 'exercises', '/continuity/exercises', {
        ...mod('continuity'),
        when: ['nis', 'sec'],
        features: ['continuity.full'],
      }),
      item('annual', 'recurring', '/tasks/recurring', { permission: 'tasks:read' }),
    ],
  },
  {
    key: 'company',
    path: '/company',
    labelKey: 'nav.areas.company.label',
    prefixes: [
      '/company',
      '/context',
      '/objectives',
      '/risk',
      '/obligations',
      '/projects',
      '/privacy',
      '/ai-governance',
      '/hse/sja',
      '/hse/chemicals',
      '/standards/soa',
    ],
    addMore: STANDARDS_SETTINGS_PATH,
    items: [
      item('company', 'responsibilities', '/context/responsibilities', {
        ...mod('context'),
        features: ['context.responsibilities'],
      }),
      item('company', 'obligations', '/obligations', mod('obligations')),
      item('company', 'risk', '/risk', mod('risk')),
      item('company', 'sja', '/hse/sja', { ...mod('hse'), features: ['hse.sja'] }),
      // Stoffkartotek: a legal duty for everyone (Grunnpakke).
      item('company', 'chemicals', '/hse/chemicals', mod('hse')),
      item('company', 'privacy', '/privacy', { ...mod('privacy'), unless: 'gdpr' }),
      item('company', 'opportunities', '/risk/opportunities', {
        ...mod('risk'),
        when: ['any'],
        features: ['risk.opportunities'],
      }),
      item('company', 'objectives', '/objectives', {
        ...mod('objectives'),
        when: ['any'],
        features: ['objectives.kpis'],
      }),
      item('company', 'policies', '/context/policies', {
        ...mod('context'),
        when: ['any'],
        features: ['context.policies'],
      }),
      item('company', 'interestedParties', '/context/interested-parties', {
        ...mod('context'),
        when: ['q', 'env'],
        features: ['context.interested_parties'],
      }),
      item('company', 'scope', '/context/scopes', {
        ...mod('context'),
        when: ['sec'],
        features: ['context.scope'],
      }),
      item('company', 'projects', '/projects', {
        ...mod('projects'),
        when: ['q', 'sec'],
        features: ['projects.projects'],
      }),
      item('company', 'aiSystems', '/ai-governance', {
        ...mod('ai_governance'),
        when: ['ai'],
        features: ['ai.systems', 'ai.assessments', 'ai.literacy'],
      }),
      item('company', 'aiClassification', '/ai-governance/systems', {
        ...mod('ai_governance'),
        when: ['ai'],
        features: ['ai.classification'],
      }),
    ],
  },
  {
    key: 'environment',
    path: '/environment',
    labelKey: 'nav.areas.environment.label',
    prefixes: ['/environment'],
    when: ['env'],
    overview: { module: 'environment', permission: 'environment:read' },
    items: [
      item('environment', 'aspects', '/environment/aspects', {
        ...mod('environment'),
        features: ['environment.aspects'],
      }),
      item('environment', 'emissions', '/environment/emissions', {
        ...mod('environment'),
        features: ['environment.emissions'],
      }),
      item('environment', 'report', '/reports?to=authority&output=environment.annual_report', {
        ...mod('environment'),
        features: ['environment.report'],
      }),
      item('environment', 'goals', '/objectives?system=iso14001', {
        module: ['environment'],
        permission: 'objectives:read',
        features: ['environment.goals'],
      }),
    ],
  },
  {
    key: 'security',
    path: '/security',
    labelKey: 'nav.areas.security.label',
    prefixes: ['/security', '/assets', '/continuity', '/standards/soa'],
    when: ['sec', 'nis'],
    items: [
      item('security', 'assets', '/assets', {
        ...mod('assets'),
        when: ['sec'],
        features: ['security.assets'],
      }),
      item('security', 'access', '/assets/access-reviews', {
        ...mod('assets'),
        when: ['sec'],
        features: ['security.access'],
      }),
      item('security', 'supplierRisk', '/suppliers/evaluations', {
        ...mod('suppliers'),
        when: ['sec'],
        features: ['suppliers.evaluation'],
      }),
      item('security', 'continuity', '/continuity', {
        ...mod('continuity'),
        when: ['sec'],
        features: ['continuity.full'],
      }),
      item('security', 'changes', '/assets/changes', {
        ...mod('assets'),
        when: ['sec'],
        features: ['security.changes'],
      }),
      item('security', 'soa', '/standards/soa', {
        ...mod('standards'),
        when: ['sec'],
        features: ['risk.soa'],
      }),
      item('security', 'incidentReporting', '/cases?type=security_incident', {
        when: ['nis'],
        features: ['deviations.nis2_reporting'],
      }),
      item('security', 'selfAssessment', '/standards/journey/nis2', {
        ...mod('standards'),
        when: ['nis'],
        features: ['nis2.self_assessment'],
      }),
    ],
  },
  {
    key: 'privacy',
    path: '/privacy',
    labelKey: 'nav.areas.privacy.label',
    prefixes: ['/privacy'],
    when: ['gdpr'],
    overview: { module: 'privacy', permission: 'privacy:read' },
    items: [
      item('privacy', 'ropa', '/privacy/ropa', mod('privacy')),
      item('privacy', 'dpias', '/privacy/dpias', {
        ...mod('privacy'),
        features: ['privacy.extended'],
      }),
      item('privacy', 'requests', '/privacy/data-subject-requests', {
        module: 'privacy',
        permission: 'privacy:requests',
      }),
      item('privacy', 'processors', '/privacy/processors', {
        ...mod('privacy'),
        features: ['privacy.extended'],
      }),
      item('privacy', 'notice', '/privacy/documents', mod('privacy')),
    ],
  },
  {
    key: 'people',
    path: '/people',
    labelKey: 'nav.areas.people.label',
    prefixes: ['/people', '/training', '/recruitment', '/hse/ppe', '/hse/consultations'],
    items: [
      item('people', 'employees', '/people/employees', mod('people')),
      item('people', 'training', '/training', mod('training')),
      item('people', 'competences', '/people/competences', mod('people')),
      item('people', 'ppe', '/hse/ppe', { ...mod('hse'), features: ['hse.ppe'] }),
      // Verneombud og AMU is a legal duty (arbeidsmiljøloven): Grunnpakke, always shown.
      item('people', 'consultations', '/hse/consultations', {
        ...mod('hse'),
        features: ['hse.consultations'],
      }),
      item('people', 'healthSurveillance', '/people/health-surveillance', {
        ...mod('people'),
        when: ['ohs'],
        features: ['hse.health_surveillance'],
      }),
      item('people', 'workEnvironment', '/people/work-environment', {
        ...mod('hse'),
        when: ['ohs'],
        features: ['hse.work_environment_survey'],
      }),
      item('people', 'securityTraining', '/training/courses', {
        ...mod('training'),
        when: ['sec'],
        features: ['training.security_awareness'],
      }),
      item('people', 'recruitment', '/recruitment', {
        ...mod('recruitment'),
        when: ['rekruttering'],
        features: ['recruitment.recruitment'],
      }),
    ],
  },
  {
    key: 'contacts',
    path: '/contacts',
    labelKey: 'nav.areas.contacts.label',
    prefixes: ['/contacts', '/customers', '/suppliers', '/contracts', '/privacy/processors'],
    items: [
      item('contacts', 'customers', '/contacts?tab=customers', mod('customers')),
      item('contacts', 'suppliers', '/contacts?tab=suppliers', mod('suppliers')),
      item('contacts', 'supplierEvaluation', '/suppliers/evaluations', {
        ...mod('suppliers'),
        when: ['q'],
        features: ['suppliers.evaluation'],
      }),
      item('contacts', 'processors', '/contacts?tab=processors', {
        ...mod('privacy'),
        when: ['gdpr'],
        features: ['privacy.extended'],
      }),
      item('contacts', 'agreements', '/contacts?tab=agreements', {
        ...mod('contracts'),
        when: ['kontrakter'],
        features: ['contracts.contracts'],
      }),
    ],
  },
  {
    key: 'handbook',
    path: '/handbook',
    labelKey: 'nav.areas.handbook.label',
    prefixes: ['/handbook', '/processes', '/hse', '/continuity/plans'],
    overview: { module: 'processes', permission: 'processes:read' },
    items: [
      item('handbook', 'hseHandbook', '/hse', {
        ...mod('hse'),
        features: ['hse.internal_control'],
      }),
      item('handbook', 'procedures', '/handbook?tab=procedures', {
        ...mod('processes'),
        features: ['processes.routines'],
      }),
      // Beredskapsplan: the continuity plans when a standard brought the module, else
      // the plan documents (Grunnpakke).
      item('handbook', 'emergencyPlan', '/continuity/plans', mod('continuity')),
      item('handbook', 'emergencyPlanDocs', '/documents/all?kind=plan', {
        ...mod('documents'),
        unlessModule: 'continuity',
      }),
      item('handbook', 'map', '/handbook', {
        ...mod('processes'),
        when: ['q'],
        features: ['processes.map'],
      }),
      item('handbook', 'processes', '/processes/all', {
        ...mod('processes'),
        when: ['q'],
        features: ['processes.map'],
      }),
    ],
    dynamicItems: 'processes',
  },
  {
    key: 'documents',
    path: '/documents',
    labelKey: 'nav.areas.documents.label',
    prefixes: ['/documents'],
    items: [
      item('documents', 'all', '/documents/all', mod('documents')),
      item('documents', 'templates', '/documents/templates', mod('documents')),
      item('documents', 'readConfirm', '/documents/read-confirm', {
        module: 'documents',
        permission: 'documents:approve',
      }),
      item('documents', 'control', '/documents/register', {
        ...mod('documents'),
        when: ['q', 'sec'],
        features: ['documents.control'],
      }),
    ],
  },
  {
    key: 'reports',
    path: '/reports',
    labelKey: 'nav.areas.reports.label',
    prefixes: ['/reports', '/library', '/registers', '/standards'],
    items: [
      item('reports', 'internalControl', '/reports/status', mod('reports')),
      item('reports', 'board', '/reports?to=board'),
      item('reports', 'auditor', '/reports?to=auditor', {
        when: ['any'],
        features: ['reports.audit_pack'],
      }),
      // NIS2 reporting stages and drafts live on each incident: the NIS2 deviations.
      item('reports', 'nis2', '/deviations/all?standard=nis2', {
        ...mod('deviations'),
        when: ['nis'],
        features: ['deviations.nis2_reporting'],
      }),
      item('reports', 'authority', '/reports?to=authority&output=privacy.breach_log', {
        when: ['gdpr'],
      }),
      item('reports', 'aiAct', '/reports?to=authority&output=ai_governance.technical_file', {
        when: ['ai'],
      }),
    ],
  },
];

/** The part of `GET /orgs/{org}/packages` the menu reads. */
export type MenuPackages = Pick<
  PackagesState,
  'flags' | 'features' | 'kept_modules' | 'unselected_modules'
>;

/** What decides visibility: enabled modules, granted permissions, superuser, packages. */
export interface AreaContext {
  readonly isEnabled: (module: string) => boolean;
  readonly permissions: readonly string[];
  readonly superuser: boolean;
  /**
   * The org's packages. `undefined` = not answered yet: package-ruled areas and items stay
   * hidden (no flash of the full menu). `null` = unavailable (older backend, error): the
   * package rules are ignored and only module and permission gates apply.
   */
  readonly packages?: MenuPackages | null;
}

function list<T>(value: T | readonly T[] | undefined): readonly T[] {
  if (value === undefined) return [];
  return Array.isArray(value) ? (value as readonly T[]) : [value as T];
}

/** Module and permission gates of one item (the route guards). */
function gatesOpen(link: AreaLink, ctx: AreaContext): boolean {
  if (link.superuser && !ctx.superuser) {
    return false;
  }
  if (link.module && !list(link.module).some(ctx.isEnabled)) {
    return false;
  }
  if (link.unlessModule && ctx.isEnabled(link.unlessModule)) {
    return false;
  }
  if (link.permission && !list(link.permission).some((p) => ctx.permissions.includes(p))) {
    return false;
  }
  return true;
}

/** Whether a package rule holds for these flags. */
export function ruleHolds(
  rule: { readonly when?: readonly MenuFlag[]; readonly unless?: MenuFlag },
  flags: PackageFlags,
): boolean {
  if (rule.unless && flags[rule.unless]) {
    return false;
  }
  return !rule.when?.length || rule.when.some((f) => !!flags[f]);
}

/**
 * Whether the org keeps data behind an item outside its chosen standards: a backing
 * feature in state `kept`, or the item's module in `kept_modules`.
 */
function keptData(link: AreaLink, packages: MenuPackages): boolean {
  const features = link.features ?? [];
  if (packages.features.some((f) => f.state === 'kept' && features.includes(f.key))) {
    return true;
  }
  return list(link.module).some((m) => packages.kept_modules.includes(m));
}

/**
 * The menu state of one dropdown item: `'on'` (shown), `'kept'` (shown with "Beholdt":
 * its rule is off but the org has data there) or `null` (hidden). An item without a
 * `when` of its own follows its area's (`area`). Module and permission gates always apply.
 */
export function itemState(
  link: AreaLink,
  ctx: AreaContext,
  area?: Pick<AreaDef, 'when'>,
): 'on' | 'kept' | null {
  if (!gatesOpen(link, ctx)) {
    return null;
  }
  const rule = { when: link.when?.length ? link.when : area?.when, unless: link.unless };
  const ruled = !!rule.when?.length || !!rule.unless;
  if (ctx.packages === null || (!ruled && ctx.packages === undefined)) {
    return 'on';
  }
  if (ctx.packages === undefined) {
    return null;
  }
  const packages = ctx.packages;
  // Modules that are on but outside the selection and empty are never shown.
  const modules = list(link.module);
  if (modules.length && modules.every((m) => packages.unselected_modules.includes(m))) {
    return null;
  }
  if (ruleHolds(rule, packages.flags)) {
    return 'on';
  }
  return keptData(link, packages) ? 'kept' : null;
}

/** Whether one dropdown item is available to the user. */
export function itemVisible(
  link: AreaLink,
  ctx: AreaContext,
  area?: Pick<AreaDef, 'when'>,
): boolean {
  return itemState(link, ctx, area) !== null;
}

/**
 * The areas and items the user can see. Items need their gates and their package rule
 * (or kept data). An area with a package rule (Miljø, Sikkerhet, Personvern) appears only
 * when chosen or while one of its items is kept. An area stays visible while its overview
 * route is open to the user or while any of its items is visible, so an area never
 * vanishes while there is something to open in it.
 */
export function visibleAreas(areas: readonly AreaDef[], ctx: AreaContext): AreaDef[] {
  const out: AreaDef[] = [];
  for (const area of areas) {
    const items: AreaLink[] = [];
    for (const link of area.items) {
      const state = itemState(link, ctx, area);
      if (state) items.push(state === 'kept' ? { ...link, kept: true } : link);
    }
    if (area.when?.length) {
      if (ctx.packages === undefined) continue;
      if (ctx.packages && !ruleHolds(area, ctx.packages.flags) && !items.some((i) => i.kept)) {
        continue;
      }
    }
    const overviewOpen =
      !area.overview ||
      (ctx.isEnabled(area.overview.module) && ctx.permissions.includes(area.overview.permission));
    if (overviewOpen || items.length > 0) {
      out.push({ ...area, items });
    }
  }
  return out;
}

/** The URL's path without query or fragment, with a leading slash. */
export function cleanPath(url: string): string {
  const path = url.split(/[?#]/)[0];
  return path.startsWith('/') ? path : `/${path}`;
}

/** Whether `path` is `prefix` or below it (segment-wise: `/people` ≠ `/peoplex`). */
function under(path: string, prefix: string): boolean {
  return path === prefix || path.startsWith(`${prefix}/`);
}

/**
 * The area a URL belongs to (§2.1): the one with the longest matching prefix, or null
 * for pages outside the areas (settings, account, admin, no-access). On a tie the later
 * area wins, so a chosen standard area (Personvern) takes `/privacy` from Bedriften; pass
 * the visible areas so a hidden area never claims a URL.
 */
export function activeAreaKey(url: string, areas: readonly AreaDef[] = AREAS): AreaKey | null {
  const path = cleanPath(url);
  let best: AreaKey | null = null;
  let bestLength = -1;
  for (const area of areas) {
    for (const prefix of area.prefixes) {
      if (under(path, prefix) && prefix.length >= bestLength) {
        best = area.key;
        bestLength = prefix.length;
      }
    }
  }
  return best;
}
