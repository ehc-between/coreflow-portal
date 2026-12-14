import type { PackageFeature, PackageFlags } from '../core/packages/packages.models';
import {
  AREAS,
  AreaContext,
  MenuPackages,
  activeAreaKey,
  dropdownItems,
  visibleAreas,
} from './areas';

/**
 * The menu follows the chosen standards (docs/prototype/simple-start-spec.md "Menu"):
 * the three example companies of the spec, the demo org with every standard, kept data,
 * and the permission gates that still apply.
 */

const BASE_MODULES = [
  'tasks',
  'records',
  'guidance',
  'chat',
  'documents',
  'standards',
  'deviations',
  'processes',
  'people',
  'training',
  'customers',
  'suppliers',
  'reports',
  'hse',
  'inspections',
  'risk',
  'obligations',
  'objectives',
  'context',
  'privacy',
  'management_review',
];

/** Modules each package switches on (coreflow-core `packages.CATALOGUE`). */
const PACKAGE_MODULES: Record<string, string[]> = {
  iso45001: ['audits', 'management_review', 'continuity'],
  iso9001: ['audits', 'management_review', 'feedback', 'projects', 'assets'],
  iso14001: ['audits', 'management_review', 'environment', 'continuity'],
  iso27001: ['audits', 'management_review', 'assets', 'continuity', 'projects'],
  nis2: ['audits', 'management_review', 'continuity'],
  gdpr: ['audits', 'management_review', 'privacy'],
  ai: ['audits', 'management_review', 'ai_governance'],
  rekruttering: ['recruitment'],
  kontrakter: ['contracts'],
};

const FLAG_OF: Record<string, keyof PackageFlags> = {
  iso45001: 'ohs',
  iso9001: 'q',
  iso14001: 'env',
  iso27001: 'sec',
  nis2: 'nis',
  gdpr: 'gdpr',
  ai: 'ai',
  rekruttering: 'rekruttering',
  kontrakter: 'kontrakter',
};

const ALL_PACKAGES = Object.keys(PACKAGE_MODULES);

function flagsFor(selected: readonly string[]): PackageFlags {
  const flags: Record<string, boolean> = {
    ohs: false,
    q: false,
    env: false,
    sec: false,
    nis: false,
    gdpr: false,
    ai: false,
    any: false,
    rekruttering: false,
    kontrakter: false,
  };
  for (const key of selected) flags[FLAG_OF[key]] = true;
  flags['any'] = selected.some((k) => !k.startsWith('rek') && !k.startsWith('kon'));
  return flags as unknown as PackageFlags;
}

function feature(key: string, module: string, state: PackageFeature['state']): PackageFeature {
  return {
    key,
    module,
    label: key,
    state,
    visible: state !== 'off',
    packages: [],
    enforced: false,
  };
}

/** An org with these packages: its enabled modules and the packages payload. */
function org(
  selected: readonly string[],
  opts: {
    kept_modules?: string[];
    features?: PackageFeature[];
    permissions?: readonly string[];
    extraModules?: string[];
  } = {},
): AreaContext {
  const modules = new Set([
    ...BASE_MODULES,
    ...selected.flatMap((k) => PACKAGE_MODULES[k]),
    ...(opts.kept_modules ?? []),
    ...(opts.extraModules ?? []),
  ]);
  const packages: MenuPackages = {
    flags: flagsFor(selected),
    features: opts.features ?? [],
    kept_modules: opts.kept_modules ?? [],
    unselected_modules: opts.extraModules ?? [],
  };
  return {
    isEnabled: (m) => modules.has(m),
    permissions: opts.permissions ?? ALL_PERMISSIONS,
    superuser: false,
    packages,
  };
}

/** Every permission a gate in AREAS asks for. */
const ALL_PERMISSIONS: readonly string[] = [
  ...new Set(
    AREAS.flatMap((a) => [
      ...(a.overview ? [a.overview.permission] : []),
      ...a.items.flatMap((i) =>
        i.permission === undefined
          ? []
          : typeof i.permission === 'string'
            ? [i.permission]
            : i.permission,
      ),
    ]),
  ),
];

/** `{ area: [item keys] }` of what the context sees. */
function menu(ctx: AreaContext): Record<string, string[]> {
  return Object.fromEntries(
    visibleAreas(AREAS, ctx).map((a) => [a.key, a.items.map((i) => i.key)]),
  );
}

describe('Menu by package (simple-start spec)', () => {
  it('has the spec areas in the spec order', () => {
    expect(AREAS.map((a) => a.key)).toEqual([
      'home',
      'speakUp',
      'annual',
      'company',
      'environment',
      'security',
      'privacy',
      'people',
      'contacts',
      'handbook',
      'documents',
      'reports',
    ]);
  });

  it('shows the Grunnpakke menu to an HMS-only org (bygg, no standards)', () => {
    expect(menu(org([]))).toEqual({
      home: [],
      speakUp: ['report', 'cases', 'actions', 'intake'],
      annual: ['cycle', 'safetyRounds', 'inspections', 'recurring'],
      company: ['risk', 'responsibilities', 'obligations', 'sja', 'chemicals', 'privacy'],
      people: ['employees', 'training', 'consultations', 'ppe', 'competences'],
      contacts: ['customers', 'suppliers'],
      handbook: ['hseHandbook', 'procedures', 'emergencyPlanDocs'],
      documents: ['all', 'templates', 'readConfirm'],
      reports: ['internalControl', 'board'],
    });
  });

  it('shows Helseovervåking only with ISO 45001, Kjemikalier always', () => {
    expect(menu(org([]))['people']).not.toContain('healthSurveillance');
    expect(menu(org(['iso45001']))['people']).toContain('healthSurveillance');
    expect(
      menu(org([], { features: [feature('hse.health_surveillance', 'hse', 'kept')] }))['people'],
    ).toContain('healthSurveillance');
    for (const selected of [[], ['iso27001']]) {
      expect(menu(org(selected))['company']).toContain('chemicals');
    }
  });

  it('keeps Verneombud og AMU under Folk for everyone (Grunnpakke)', () => {
    for (const selected of [[], ['iso9001'], ['iso27001', 'nis2'], ALL_PACKAGES]) {
      expect(menu(org(selected))['people'], selected.join('+')).toContain('consultations');
    }
  });

  it('adds Sikkerhet and the security items for ISO 27001 + NIS2 (IT-konsulent)', () => {
    expect(menu(org(['iso27001', 'nis2']))).toEqual({
      home: [],
      speakUp: ['report', 'cases', 'actions', 'intake'],
      annual: [
        'cycle',
        'safetyRounds',
        'inspections',
        'audits',
        'managementReview',
        'exercises',
        'recurring',
      ],
      company: [
        'risk',
        'responsibilities',
        'obligations',
        'sja',
        'chemicals',
        'objectives',
        'privacy',
        'policies',
        'scope',
        'projects',
      ],
      security: [
        'assets',
        'access',
        'supplierRisk',
        'continuity',
        'changes',
        'soa',
        'selfAssessment',
      ],
      people: ['employees', 'training', 'consultations', 'ppe', 'competences'],
      contacts: ['customers', 'suppliers'],
      handbook: ['hseHandbook', 'procedures', 'emergencyPlan'],
      documents: ['all', 'templates', 'readConfirm', 'control'],
      reports: ['internalControl', 'board', 'auditor'],
    });
  });

  it('shows only the NIS2 rows of Sikkerhet for NIS2 alone', () => {
    expect(menu(org(['nis2']))['security']).toEqual(['selfAssessment']);
  });

  it('adds Miljø and the quality items for ISO 9001 + ISO 14001 (mekanisk produksjon)', () => {
    expect(menu(org(['iso9001', 'iso14001']))).toEqual({
      home: [],
      speakUp: ['report', 'cases', 'actions', 'intake', 'feedback'],
      annual: [
        'cycle',
        'safetyRounds',
        'inspections',
        'audits',
        'managementReview',
        'calibration',
        'recurring',
      ],
      company: [
        'risk',
        'responsibilities',
        'obligations',
        'sja',
        'chemicals',
        'objectives',
        'privacy',
        'policies',
        'interestedParties',
        'projects',
      ],
      environment: ['aspects', 'emissions', 'report', 'goals'],
      people: ['employees', 'training', 'consultations', 'ppe', 'competences'],
      contacts: ['customers', 'suppliers', 'supplierEvaluation'],
      handbook: ['hseHandbook', 'procedures', 'emergencyPlan', 'map'],
      documents: ['all', 'templates', 'readConfirm', 'control'],
      reports: ['internalControl', 'board', 'auditor'],
    });
  });

  it('shows every area and item to the demo org with all standards and add-ons', () => {
    const areas = visibleAreas(AREAS, org(ALL_PACKAGES));
    expect(areas.map((a) => a.key)).toEqual(AREAS.map((a) => a.key));
    for (const area of areas) {
      const all = AREAS.find((a) => a.key === area.key)!.items.map((i) => i.key);
      // Bedriften › Personvern gives way to the Personvern area; the plan documents to the
      // continuity plans.
      const expected = all.filter((k) => k !== 'privacy' && k !== 'emergencyPlanDocs');
      expect(
        area.items.map((i) => i.key),
        area.key,
      ).toEqual(area.key === 'company' || area.key === 'handbook' ? expected : all);
      expect(area.items.some((i) => i.kept)).toBe(false);
    }
  });

  it('puts Miljø, Sikkerhet and Personvern in the menu only when chosen', () => {
    const keys = (selected: string[]) => visibleAreas(AREAS, org(selected)).map((a) => a.key);
    expect(keys([])).not.toContain('environment');
    expect(keys([])).not.toContain('security');
    expect(keys([])).not.toContain('privacy');
    expect(keys(['iso14001'])).toContain('environment');
    expect(keys(['nis2'])).toContain('security');
    expect(keys(['gdpr'])).toContain('privacy');
    // GDPR utvidet replaces the Bedriften › Personvern row with the area.
    expect(menu(org(['gdpr']))['company']).not.toContain('privacy');
  });

  it('keeps every dropdown at 6 doors or fewer, the rest on the area overview', () => {
    const dropdown = (selected: string[]) =>
      Object.fromEntries(
        visibleAreas(AREAS, org(selected)).map((a) => [a.key, dropdownItems(a).map((i) => i.key)]),
      );
    for (const selected of [[], ['iso27001', 'nis2'], ['iso9001', 'iso14001'], ALL_PACKAGES]) {
      for (const [area, keys] of Object.entries(dropdown(selected))) {
        expect(keys.length, `${selected.join('+')} ${area}`).toBeLessThanOrEqual(6);
      }
    }
    expect(dropdown(ALL_PACKAGES)).toMatchObject({
      annual: ['cycle', 'safetyRounds', 'inspections', 'audits', 'managementReview', 'recurring'],
      company: ['risk', 'responsibilities', 'obligations', 'sja', 'chemicals', 'objectives'],
      security: ['assets', 'access', 'continuity', 'changes', 'soa', 'selfAssessment'],
      people: ['employees', 'training', 'consultations', 'ppe', 'recruitment'],
      contacts: ['customers', 'suppliers', 'processors', 'agreements'],
      reports: ['internalControl', 'board', 'auditor'],
    });
  });

  it('never shows a menu with a "Mer" area', () => {
    expect(AREAS.map((a) => a.key)).not.toContain('more');
  });
});

describe('Kept data ("Beholdt")', () => {
  it('keeps a whole area visible, every row marked, while its module holds records', () => {
    const areas = visibleAreas(AREAS, org([], { kept_modules: ['environment'] }));
    const env = areas.find((a) => a.key === 'environment')!;
    expect(env.items.map((i) => i.key)).toEqual(['aspects', 'emissions', 'report', 'goals']);
    expect(env.items.every((i) => i.kept)).toBe(true);
  });

  it('keeps one row visible for a kept feature, the rest of the rule stays off', () => {
    const areas = visibleAreas(
      AREAS,
      org([], { features: [feature('assets.calibration', 'assets', 'kept')], extraModules: [] }),
    );
    // The assets module is off here, so the module gate still hides the row.
    expect(areas.find((a) => a.key === 'annual')!.items.map((i) => i.key)).not.toContain(
      'calibration',
    );
    const withModule = visibleAreas(
      AREAS,
      org([], {
        kept_modules: [],
        features: [feature('privacy.extended', 'privacy', 'kept')],
      }),
    );
    // privacy.extended kept: the Personvern area appears with its extended rows marked.
    const privacy = withModule.find((a) => a.key === 'privacy')!;
    expect(privacy.items.filter((i) => i.kept).map((i) => i.key)).toEqual(['dpias', 'processors']);
    expect(
      withModule.find((a) => a.key === 'contacts')!.items.find((i) => i.key === 'processors'),
    ).toMatchObject({ kept: true });
  });

  it('keeps the KI rows for an org that has AI systems but no longer the AI standard', () => {
    const company = visibleAreas(AREAS, org(['iso9001'], { kept_modules: ['ai_governance'] })).find(
      (a) => a.key === 'company',
    )!;
    expect(company.items.filter((i) => i.kept).map((i) => i.key)).toEqual(['aiSystems']);
  });

  it('hides an empty module outside the selection (unselected_modules)', () => {
    // feedback on but empty and no ISO 9001: no Kundetilbakemeldinger row.
    const speakUp = menu(org(['iso27001'], { extraModules: ['feedback'] }))['speakUp'];
    expect(speakUp).not.toContain('feedback');
  });
});

describe('Permission and module gates still apply', () => {
  it('hides rows whose permission the user lacks, also with every standard', () => {
    const perms = ALL_PERMISSIONS.filter((p) => p !== 'deviations:intake' && p !== 'assets:read');
    const m = menu(org(ALL_PACKAGES, { permissions: perms }));
    expect(m['speakUp']).not.toContain('intake');
    expect(m['security']).toEqual(['supplierRisk', 'continuity', 'soa', 'selfAssessment']);
    expect(m['annual']).not.toContain('calibration');
  });

  it('hides Miljø without its read permission (a module-root overview)', () => {
    const perms = ALL_PERMISSIONS.filter(
      (p) => !p.startsWith('environment:') && p !== 'objectives:read',
    );
    expect(menu(org(['iso14001'], { permissions: perms }))['environment']).toBeUndefined();
  });

  it('waits for the packages: no package-ruled area or row before they answer', () => {
    const ctx = { ...org(ALL_PACKAGES), packages: undefined };
    const m = menu(ctx);
    expect(m['security']).toBeUndefined();
    expect(m['environment']).toBeUndefined();
    expect(m['annual']).toEqual(['cycle', 'safetyRounds', 'inspections', 'recurring']);
  });

  it('falls back to the module gates when the packages are unavailable', () => {
    const ctx = { ...org(ALL_PACKAGES), packages: null };
    const areas = visibleAreas(AREAS, ctx);
    expect(areas.map((a) => a.key)).toEqual(AREAS.map((a) => a.key));
  });
});

describe('Active area with the package areas', () => {
  it('gives /privacy to Personvern when it is visible, else to Bedriften', () => {
    expect(activeAreaKey('/privacy/ropa', visibleAreas(AREAS, org(['gdpr'])))).toBe('privacy');
    expect(activeAreaKey('/privacy/ropa', visibleAreas(AREAS, org([])))).toBe('company');
  });

  it('puts the security registers under Sikkerhet', () => {
    const areas = visibleAreas(AREAS, org(['iso27001']));
    expect(activeAreaKey('/assets/123', areas)).toBe('security');
    expect(activeAreaKey('/continuity/bias', areas)).toBe('security');
    expect(activeAreaKey('/security', areas)).toBe('security');
    expect(activeAreaKey('/assets/calibration', areas)).toBe('annual');
  });
});
