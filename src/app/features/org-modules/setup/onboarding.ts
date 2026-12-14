import { SizeBand } from '../../../core/modules/module.models';
import {
  AddonKey,
  PackageCatalogueEntry,
  PackageGroup,
  PackageKey,
  PackageRecommendation,
  PriceBand,
  RecommendResponse,
  RegistryFacts,
  StandardKey,
  isAddonKey,
  isStandardKey,
} from '../../../core/packages/packages.models';

/** The three onboarding steps (spec "CoreFlow enkel start"). */
export const ONBOARDING_STEPS = ['start', 'needs', 'ready'] as const;
export type OnboardingStep = (typeof ONBOARDING_STEPS)[number];

/** Steps of the old module-picking wizard (still in saved `setup_step` values and old links). */
export const LEGACY_SETUP_STEPS: readonly string[] = [
  'profile',
  'frameworks',
  'modules',
  'policies',
  'risks',
  'ropa',
  'done',
];

/** Facts the user confirms (or corrects) in step 1. */
export interface OrgFacts {
  readonly orgnr: string | null;
  readonly name: string | null;
  readonly naceCode: string | null;
  readonly naceText: string | null;
  readonly industry: string | null;
  readonly employees: number | null;
  readonly address: string | null;
  readonly dagligLeder: string | null;
  readonly orgForm: string | null;
  readonly founded: string | null;
}

export const EMPTY_FACTS: OrgFacts = {
  orgnr: null,
  name: null,
  naceCode: null,
  naceText: null,
  industry: null,
  employees: null,
  address: null,
  dagligLeder: null,
  orgForm: null,
  founded: null,
};

export function factsFromRegistry(r: RegistryFacts): OrgFacts {
  return {
    orgnr: r.orgnr,
    name: r.name,
    naceCode: r.nace_code ?? null,
    naceText: r.nace_text ?? r.industry,
    industry: r.nace_text ?? r.industry,
    employees: r.employees,
    address: r.business_address ?? r.address ?? null,
    dagligLeder: r.daglig_leder ?? null,
    orgForm: r.org_form_text ?? r.org_form ?? null,
    founded: r.founded ?? null,
  };
}

/** Digits only; a Norwegian organisation number has 9. */
export function cleanOrgnr(value: string): string {
  return value.replace(/\D/g, '');
}

export function isValidOrgnr(value: string): boolean {
  return cleanOrgnr(value).length === 9;
}

/** The profile's size band for an employee count (profile bands are finer than price bands). */
export function sizeBandFor(employees: number | null): SizeBand | null {
  if (employees === null || employees < 0) {
    return null;
  }
  if (employees <= 10) return '1-10';
  if (employees <= 50) return '11-50';
  if (employees <= 250) return '51-250';
  if (employees <= 1000) return '251-1000';
  return '1000+';
}

/** The price band for a profile size band (null when unknown). */
export function priceBandForSize(band: string | null | undefined): PriceBand | null {
  if (band === '1-10' || band === '11-50') {
    return band;
  }
  return band ? '51+' : null;
}

export interface Recommendation {
  readonly strength: 'recommended' | 'optional';
  readonly reason: string;
}

/** Recommendation per package key (recommended wins over optional). */
export function recommendationMap(
  res: Pick<RecommendResponse, 'recommended' | 'optional'> | null,
): ReadonlyMap<string, Recommendation> {
  const map = new Map<string, Recommendation>();
  const add = (items: readonly PackageRecommendation[]) =>
    items.forEach((r) => {
      if (!map.has(r.key)) {
        map.set(r.key, { strength: r.strength, reason: r.reason });
      }
    });
  add(res?.recommended ?? []);
  add(res?.optional ?? []);
  return map;
}

/**
 * The selection the wizard opens with: the org's current selection when it has one or the
 * setup was finished before (a re-run never surprises), otherwise the recommended standards.
 */
export function initialPick(
  current: readonly string[],
  setupDone: boolean,
  recommendation: Pick<RecommendResponse, 'recommended'> | null,
): ReadonlySet<string> {
  if (current.length || setupDone || !recommendation) {
    return new Set(current);
  }
  return new Set(recommendation.recommended.map((r) => r.key));
}

export function splitPick(pick: ReadonlySet<string>): {
  standards: StandardKey[];
  addons: AddonKey[];
} {
  const keys = [...pick];
  return { standards: keys.filter(isStandardKey), addons: keys.filter(isAddonKey) };
}

export interface StandardGroup {
  readonly group: PackageGroup;
  readonly items: readonly PackageCatalogueEntry[];
}

/** Standards grouped for the cards, in catalogue order. */
export function standardGroups(catalogue: readonly PackageCatalogueEntry[]): StandardGroup[] {
  const groups: PackageGroup[] = ['hmsk', 'sikkerhet', 'teknologi'];
  return groups
    .map((group) => ({
      group,
      items: catalogue.filter((c) => c.kind === 'standard' && c.group === group),
    }))
    .filter((g) => g.items.length > 0);
}

/** Menu items every standard adds (Revisjoner, Ledelsens gjennomgang, ...): shown once. */
export function sharedStandardMenu(catalogue: readonly PackageCatalogueEntry[]): string[] {
  const standards = catalogue.filter((c) => c.kind === 'standard');
  if (standards.length < 2) {
    return [];
  }
  const [first, ...rest] = standards;
  return first.menu.filter((item) => rest.every((s) => s.menu.includes(item)));
}

/** A standard's own menu items (without the ones every standard adds). */
export function ownMenu(entry: PackageCatalogueEntry, shared: readonly string[]): string[] {
  return entry.menu.filter((item) => !shared.includes(item));
}

/** One line of the "Klar!" list: i18n key + params, the package it came from and a link. */
export interface ReadyLine {
  readonly key: string;
  readonly params?: Record<string, unknown>;
  readonly tag: PackageKey;
  readonly link: string | null;
}

/** Created starter records per kind (the U09 starter templates). */
export interface StarterCounts {
  readonly policies: number;
  readonly risks: number;
  readonly ropa: number;
}

/** What the first setup really created (`OnboardingStarters.run`). */
export interface SetupOutcome {
  readonly counts: StarterCounts;
  /** Laws and regulations added to the law list (`obligations.laws` starter). */
  readonly laws: number;
  /** Årshjul duties planned (their keys: `safety_round`, `fire_drill`, ...). */
  readonly annual: readonly string[];
  /** The whistleblowing channel is on. */
  readonly whistleblowing: boolean;
  /** Some part failed (the user can add it later from the module). */
  readonly failed: boolean;
}

/** Where each standard's two "Klar!" lines link to. */
export const STANDARD_LINKS: Readonly<Record<StandardKey, string>> = {
  iso45001: '/hse',
  iso9001: '/processes',
  iso14001: '/environment',
  iso27001: '/standards',
  nis2: '/standards',
  gdpr: '/privacy',
  ai: '/ai-governance',
};

/**
 * The "Klar!" list, only what really happened or is really there: the HMS handbook (an
 * output of the HMS module), the whistleblowing channel when it is on, the processing
 * activities (created or ready), the planned Årshjul duties, the laws added, risks and
 * policies (created or ready); then two lines per chosen standard and one per add-on.
 */
export function readyLines(
  standards: readonly StandardKey[],
  addons: readonly AddonKey[],
  outcome: SetupOutcome,
  enabledModules: ReadonlySet<string>,
): ReadyLine[] {
  const lines: ReadyLine[] = [];
  const base = (id: string, link: string | null, params?: Record<string, unknown>) =>
    lines.push({ key: `onboarding.ready.lines.base.${id}`, tag: 'base', link, params });
  const created = outcome.counts;
  if (enabledModules.has('hse')) {
    base('handbook', '/reports?output=hse.ik_hms_folder');
  }
  if (outcome.whistleblowing) {
    base('whistleblowing', '/settings/modules/deviations/intake');
  }
  if (created.ropa > 0) {
    base('privacyCreated', '/privacy', { count: created.ropa });
  } else if (enabledModules.has('privacy')) {
    base('privacy', '/privacy');
  }
  if (outcome.annual.length) {
    base('annualCreated', '/annual-cycle', { count: outcome.annual.length });
  }
  if (outcome.laws > 0) {
    base('lawsCreated', '/obligations', { count: outcome.laws });
  }
  if (created.risks > 0) {
    base('risksCreated', '/risk', { count: created.risks });
  } else if (enabledModules.has('risk')) {
    base('risks', '/risk');
  }
  if (created.policies > 0) {
    base('policiesCreated', '/context', { count: created.policies });
  }
  for (const key of standards) {
    for (const n of [1, 2]) {
      lines.push({
        key: `onboarding.ready.lines.${key}.l${n}`,
        tag: key,
        link: STANDARD_LINKS[key],
      });
    }
  }
  for (const key of addons) {
    lines.push({
      key: `onboarding.ready.lines.${key}`,
      tag: key,
      link: key === 'rekruttering' ? '/recruitment' : '/contracts',
    });
  }
  return lines;
}
