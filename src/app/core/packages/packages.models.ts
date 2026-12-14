/**
 * SHARED: `src/app/core/packages/packages.models.ts` (+ `packages-api.ts`, `packages.store.ts`).
 * DTOs for the Grunnpakke + standards API (`coreflow-core/docs/packages-api.md`), all under
 * `v1/orgs/{org}/packages`. Reuse these types; do not redeclare them in features.
 */

/** Standards the org can pick (multi-select), in catalogue order. */
export const STANDARD_KEYS = [
  'iso45001',
  'iso9001',
  'iso14001',
  'iso27001',
  'nis2',
  'gdpr',
  'ai',
] as const;
export type StandardKey = (typeof STANDARD_KEYS)[number];

/** Add-ons (fixed price each). */
export const ADDON_KEYS = ['rekruttering', 'kontrakter'] as const;
export type AddonKey = (typeof ADDON_KEYS)[number];

/** Every selectable package plus the implicit, always-on `base` (Grunnpakke). */
export type PackageKey = 'base' | StandardKey | AddonKey;

export type PackageKind = 'base' | 'standard' | 'addon';

/** Card groups for standards. */
export type PackageGroup = 'hmsk' | 'sikkerhet' | 'teknologi';
export const PACKAGE_GROUPS: readonly PackageGroup[] = ['hmsk', 'sikkerhet', 'teknologi'];

export type PackageSource = 'onboarding' | 'settings' | 'migration';

/** Menu flags (spec): ohs=iso45001, q=iso9001, env=iso14001, sec=iso27001, nis=nis2, any = >= 1 standard. */
export interface PackageFlags {
  readonly ohs: boolean;
  readonly q: boolean;
  readonly env: boolean;
  readonly sec: boolean;
  readonly nis: boolean;
  readonly gdpr: boolean;
  readonly ai: boolean;
  readonly any: boolean;
  readonly rekruttering: boolean;
  readonly kontrakter: boolean;
}

/** One catalogue entry (`base`, a standard or an add-on). Texts are Norwegian from the API. */
export interface PackageCatalogueEntry {
  readonly key: PackageKey;
  readonly kind: PackageKind;
  readonly name: string;
  readonly group: PackageGroup | null;
  readonly frameworks: readonly string[];
  /** Catalogue standard keys activated (e.g. `iso27001-2022`). */
  readonly standards: readonly string[];
  readonly modules: readonly string[];
  readonly features: readonly string[];
  readonly includes: readonly string[];
  readonly typical_for: string | null;
  readonly price_units: number;
  /** Add-ons only (kr/mnd); null otherwise. */
  readonly price: number | null;
  readonly selected: boolean;
  /** "I menyen": the menu items this package adds. */
  readonly menu: readonly string[];
}

export type FeatureState = 'on' | 'kept' | 'off';

/** A feature flag (UI-only unless `enforced`). Show it in the menu when `visible`. */
export interface PackageFeature {
  readonly key: string;
  readonly module: string;
  readonly label: string;
  readonly state: FeatureState;
  readonly visible: boolean;
  readonly packages: readonly PackageKey[];
  readonly enforced: boolean;
}

export type PriceBand = '1-10' | '11-50' | '51+';

export interface PriceTable {
  readonly bands: readonly PriceBand[];
  readonly addon_price: number;
  readonly tiers: readonly { readonly standards: number; readonly prices: readonly number[] }[];
}

/** Example price (display only; `estimate` is always true). */
export interface PackagePrice {
  readonly estimate: boolean;
  readonly currency: string;
  readonly period: string;
  readonly band: PriceBand;
  readonly band_source: 'employees' | 'profile' | 'default';
  readonly standards: number;
  readonly addons: number;
  /** 0, 1 or 2 (= 2 or more standards). */
  readonly tier: number;
  readonly base_price: number;
  readonly addon_price: number;
  readonly addons_price: number;
  readonly total: number;
  /** Total with one more standard (equals `total` from 2 standards on). */
  readonly next_standard_total: number;
  readonly table: PriceTable;
}

/** `GET /orgs/{org}/packages`. */
export interface PackagesState {
  readonly selected: readonly (StandardKey | AddonKey)[];
  readonly standards: readonly StandardKey[];
  readonly addons: readonly AddonKey[];
  readonly packages: readonly PackageKey[];
  readonly flags: PackageFlags;
  readonly catalogue: readonly PackageCatalogueEntry[];
  readonly frameworks: readonly string[];
  readonly active_standards: readonly string[];
  readonly enabled_modules: readonly string[];
  readonly selected_modules: readonly string[];
  /** In the selection but off (a new org before its first PUT). */
  readonly missing_modules: readonly string[];
  /** On, outside the selection, holds records: keep in the menu, mark "Beholdt". */
  readonly kept_modules: readonly string[];
  /** On, outside the selection, empty: hide. */
  readonly unselected_modules: readonly string[];
  readonly features: readonly PackageFeature[];
  readonly enabled_features: readonly string[];
  readonly kept_features: readonly string[];
  readonly price: PackagePrice;
}

/** `PUT /orgs/{org}/packages`. */
export interface PackagesUpdate {
  readonly standards: readonly StandardKey[];
  readonly addons: readonly AddonKey[];
  readonly source: PackageSource;
}

/** `PATCH /orgs/{org}/packages` ("Legg til" / "Fjern"). */
export interface PackagesPatch {
  readonly add?: readonly (StandardKey | AddonKey)[];
  readonly remove?: readonly (StandardKey | AddonKey)[];
  readonly source: PackageSource;
}

/** PUT / PATCH response: the GET payload plus what changed. */
export interface PackagesChange extends PackagesState {
  readonly added: readonly (StandardKey | AddonKey)[];
  readonly removed: readonly (StandardKey | AddonKey)[];
  readonly newly_enabled_modules: readonly string[];
  readonly disabled_modules: readonly string[];
  readonly newly_enabled_standards: readonly string[];
  readonly disabled_standards: readonly string[];
  readonly unavailable_standards: readonly string[];
}

/** `POST /orgs/{org}/packages/recommend` body (all optional; explicit fields beat the register). */
export interface RecommendRequest {
  readonly orgnr?: string;
  readonly nace?: string;
  readonly employees?: number;
  readonly industry?: string;
  readonly uses_ai?: boolean;
}

export interface PackageRecommendation {
  readonly key: StandardKey | AddonKey;
  readonly name: string;
  readonly strength: 'recommended' | 'optional';
  readonly reason: string;
}

export type RegistryErrorCode = 'invalid_orgnr' | 'orgnr_not_found' | 'registry_unavailable';

/** `GET /orgs/{org}/setup/registry/{orgnr}` (extended, Brønnøysundregistrene). */
export interface RegistryFacts {
  readonly orgnr: string;
  readonly name: string;
  readonly industry: string | null;
  readonly employees: number | null;
  readonly size_band: string | null;
  readonly countries: readonly string[];
  readonly address?: string | null;
  readonly business_address?: string | null;
  readonly nace_code?: string | null;
  readonly nace_text?: string | null;
  readonly org_form?: string | null;
  readonly org_form_text?: string | null;
  readonly founded?: string | null;
  readonly daglig_leder?: string | null;
}

export interface RecommendResponse {
  readonly basis: {
    readonly nace: string | null;
    readonly division: number | null;
    readonly sector: string | null;
    readonly sector_label: string | null;
    readonly employees: number | null;
    readonly band: PriceBand | null;
  };
  readonly recommended: readonly PackageRecommendation[];
  readonly optional: readonly PackageRecommendation[];
  readonly base_reason: string;
  readonly price: PackagePrice;
  readonly registry: RegistryFacts | null;
  readonly registry_error: RegistryErrorCode | null;
}

export function isStandardKey(key: string): key is StandardKey {
  return (STANDARD_KEYS as readonly string[]).includes(key);
}

export function isAddonKey(key: string): key is AddonKey {
  return (ADDON_KEYS as readonly string[]).includes(key);
}

/**
 * Example price for a selection, computed from the API's price table (so the UI can update
 * instantly while toggling; the API stays the source of truth for the numbers).
 */
export function priceFor(
  table: PriceTable,
  band: PriceBand,
  standards: number,
  addons: number,
): number {
  const col = Math.max(0, table.bands.indexOf(band));
  const tier = table.tiers.find((t) => t.standards === Math.min(standards, 2)) ?? table.tiers[0];
  return (tier?.prices[col] ?? 0) + addons * table.addon_price;
}

/** The price band for an employee count. */
export function bandFor(employees: number | null | undefined): PriceBand {
  if (!employees || employees <= 10) {
    return '1-10';
  }
  return employees <= 50 ? '11-50' : '51+';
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
