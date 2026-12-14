/** Test fixtures for the packages API (`core/packages`). Not for production code. */
import { PackageCatalogueEntry, PackagePrice, PackagesState } from './packages.models';

const COMMON_MENU = ['Revisjoner', 'Ledelsens gjennomgang'];

export function catalogueEntry(
  key: PackageCatalogueEntry['key'],
  overrides: Partial<PackageCatalogueEntry> = {},
): PackageCatalogueEntry {
  const kind =
    key === 'base' ? 'base' : ['rekruttering', 'kontrakter'].includes(key) ? 'addon' : 'standard';
  const group =
    kind !== 'standard'
      ? null
      : ['iso27001', 'nis2', 'gdpr'].includes(key)
        ? 'sikkerhet'
        : key === 'ai'
          ? 'teknologi'
          : 'hmsk';
  return {
    key,
    kind,
    name: key,
    group,
    frameworks: [],
    standards: [],
    modules: [],
    features: [],
    includes: [`${key} include`],
    typical_for: kind === 'standard' ? `${key} typical` : '',
    price_units: kind === 'standard' ? 1 : 0,
    price: kind === 'addon' ? 190 : null,
    selected: kind === 'base',
    menu: kind === 'standard' ? [...COMMON_MENU, `${key} menu`] : [`${key} menu`],
    ...overrides,
  };
}

export const PRICE: PackagePrice = {
  estimate: true,
  currency: 'NOK',
  period: 'month',
  band: '11-50',
  band_source: 'profile',
  standards: 1,
  addons: 0,
  tier: 1,
  base_price: 1490,
  addon_price: 190,
  addons_price: 0,
  total: 1490,
  next_standard_total: 2990,
  table: {
    bands: ['1-10', '11-50', '51+'],
    addon_price: 190,
    tiers: [
      { standards: 0, prices: [490, 690, 1190] },
      { standards: 1, prices: [990, 1490, 2290] },
      { standards: 2, prices: [1990, 2990, 4490] },
    ],
  },
};

export function packagesState(overrides: Partial<PackagesState> = {}): PackagesState {
  const keys = [
    'base',
    'iso45001',
    'iso9001',
    'iso14001',
    'iso27001',
    'nis2',
    'gdpr',
    'ai',
    'rekruttering',
    'kontrakter',
  ] as const;
  return {
    selected: ['iso27001'],
    standards: ['iso27001'],
    addons: [],
    packages: ['base', 'iso27001'],
    flags: {
      ohs: false,
      q: false,
      env: false,
      sec: true,
      nis: false,
      gdpr: false,
      ai: false,
      any: true,
      rekruttering: false,
      kontrakter: false,
    },
    catalogue: keys.map((k) => catalogueEntry(k)),
    frameworks: ['iso27001'],
    active_standards: ['iso27001-2022'],
    enabled_modules: ['documents', 'risk', 'privacy', 'hse', 'obligations'],
    selected_modules: ['documents', 'risk', 'assets'],
    missing_modules: [],
    kept_modules: ['environment'],
    unselected_modules: ['feedback'],
    features: [
      {
        key: 'security.assets',
        module: 'assets',
        label: 'Eiendeler',
        state: 'on',
        visible: true,
        packages: ['iso27001'],
        enforced: false,
      },
      {
        key: 'privacy.extended',
        module: 'privacy',
        label: 'Personvern utvidet',
        state: 'off',
        visible: false,
        packages: ['gdpr'],
        enforced: false,
      },
    ],
    enabled_features: ['security.assets'],
    kept_features: [],
    price: PRICE,
    ...overrides,
  };
}
