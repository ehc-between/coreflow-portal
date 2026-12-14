import en from '../../../../assets/i18n/onboarding/en.json';
import nb from '../../../../assets/i18n/onboarding/nb.json';
import { STANDARD_KEYS, ADDON_KEYS } from '../../../core/packages/packages.models';
import { packagesState } from '../../../core/packages/packages.testing';
import {
  cleanOrgnr,
  factsFromRegistry,
  initialPick,
  isValidOrgnr,
  ownMenu,
  priceBandForSize,
  SetupOutcome,
  StarterCounts,
  readyLines,
  recommendationMap,
  sharedStandardMenu,
  sizeBandFor,
  splitPick,
  standardGroups,
} from './onboarding';

type Dict = Record<string, unknown>;
function leaves(value: unknown, prefix = ''): string[] {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return Object.entries(value as Dict).flatMap(([k, v]) =>
      leaves(v, prefix ? `${prefix}.${k}` : k),
    );
  }
  return [prefix];
}
const get = (dict: unknown, path: string): unknown =>
  path.split('.').reduce<unknown>((node, key) => (node as Dict | undefined)?.[key], dict);

const REC = {
  recommended: [
    {
      key: 'iso27001' as const,
      name: 'ISO 27001',
      strength: 'recommended' as const,
      reason: 'Kunder',
    },
  ],
  optional: [
    { key: 'gdpr' as const, name: 'GDPR', strength: 'optional' as const, reason: 'Data' },
    { key: 'iso27001' as const, name: 'ISO 27001', strength: 'optional' as const, reason: 'dup' },
  ],
};

describe('onboarding helpers', () => {
  it('cleans and validates organisation numbers', () => {
    expect(cleanOrgnr('923 609 016')).toBe('923609016');
    expect(isValidOrgnr('923 609 016')).toBe(true);
    expect(isValidOrgnr('12345')).toBe(false);
  });

  it('maps register facts, preferring the business address and NACE text', () => {
    const facts = factsFromRegistry({
      orgnr: '923609016',
      name: 'Bygg AS',
      industry: 'Bygg',
      employees: 14,
      size_band: '11-50',
      countries: ['NO'],
      address: 'Postboks 1',
      business_address: 'Storgata 1',
      nace_code: '41.200',
      nace_text: 'Oppføring av bygninger',
      org_form: 'AS',
      org_form_text: 'Aksjeselskap',
      founded: '2010-05-01',
      daglig_leder: 'Kari Nordmann',
    });
    expect(facts.address).toBe('Storgata 1');
    expect(facts.industry).toBe('Oppføring av bygninger');
    expect(facts.orgForm).toBe('Aksjeselskap');
    expect(facts.dagligLeder).toBe('Kari Nordmann');
  });

  it('maps employees to profile and price bands', () => {
    expect(sizeBandFor(null)).toBeNull();
    expect(sizeBandFor(14)).toBe('11-50');
    expect(sizeBandFor(120)).toBe('51-250');
    expect(sizeBandFor(5000)).toBe('1000+');
    expect(priceBandForSize('51-250')).toBe('51+');
    expect(priceBandForSize('1-10')).toBe('1-10');
    expect(priceBandForSize(null)).toBeNull();
  });

  it('keys recommendations, recommended winning over optional', () => {
    const map = recommendationMap(REC);
    expect(map.get('iso27001')?.strength).toBe('recommended');
    expect(map.get('gdpr')?.strength).toBe('optional');
    expect(recommendationMap(null).size).toBe(0);
  });

  it('opens with the current selection, or the recommendation on a fresh org', () => {
    expect([...initialPick(['iso9001'], false, REC)]).toEqual(['iso9001']);
    expect([...initialPick([], true, REC)]).toEqual([]);
    expect([...initialPick([], false, REC)]).toEqual(['iso27001']);
    expect(splitPick(new Set(['iso9001', 'kontrakter']))).toEqual({
      standards: ['iso9001'],
      addons: ['kontrakter'],
    });
  });

  it('groups the standards and splits the shared menu items off', () => {
    const catalogue = packagesState().catalogue;
    const groups = standardGroups(catalogue);
    expect(groups.map((g) => g.group)).toEqual(['hmsk', 'sikkerhet', 'teknologi']);
    expect(groups[0].items.map((i) => i.key)).toEqual(['iso45001', 'iso9001', 'iso14001']);
    const shared = sharedStandardMenu(catalogue);
    expect(shared).toEqual(['Revisjoner', 'Ledelsens gjennomgang']);
    expect(ownMenu(catalogue.find((c) => c.key === 'nis2')!, shared)).toEqual(['nis2 menu']);
  });

  it('lists what was set up, tagged by package', () => {
    const lines = readyLines(
      ['iso27001'],
      ['kontrakter'],
      outcome({ policies: 0, risks: 14, ropa: 6 }, { laws: 12, annual: ['fire_drill'] }),
      new Set(['privacy', 'hse', 'obligations', 'risk']),
    );
    expect(lines.find((l) => l.key.endsWith('lawsCreated'))?.params).toEqual({ count: 12 });
    expect(lines.find((l) => l.key.endsWith('annualCreated'))?.params).toEqual({ count: 1 });
    // Not switched on: no whistleblowing line.
    expect(lines.some((l) => l.key.endsWith('whistleblowing'))).toBe(false);
    expect(lines.filter((l) => l.tag === 'iso27001')).toHaveLength(2);
    expect(lines.find((l) => l.tag === 'kontrakter')?.link).toBe('/contracts');
    expect(lines.find((l) => l.key.endsWith('risksCreated'))?.params).toEqual({ count: 14 });
    expect(lines.find((l) => l.key.endsWith('privacyCreated'))?.params).toEqual({ count: 6 });
    // Without the privacy module the privacy line is left out.
    const noPrivacy = readyLines([], [], outcome(), new Set());
    expect(noPrivacy.some((l) => l.key.includes('privacy'))).toBe(false);
    expect(noPrivacy.every((l) => l.tag === 'base')).toBe(true);
  });
});

function outcome(
  counts: StarterCounts = { policies: 0, risks: 0, ropa: 0 },
  extra: Partial<SetupOutcome> = {},
): SetupOutcome {
  return { counts, laws: 0, annual: [], whistleblowing: false, failed: false, ...extra };
}

describe('onboarding i18n', () => {
  it('has full key parity between en and nb', () => {
    expect(leaves(en).sort()).toEqual(leaves(nb).sort());
  });

  it('has every key the wizard builds dynamically', () => {
    const lines = readyLines(
      [...STANDARD_KEYS],
      [...ADDON_KEYS],
      outcome({ policies: 1, risks: 1, ropa: 1 }, { laws: 3, annual: ['a'], whistleblowing: true }),
      new Set(['privacy', 'hse', 'obligations', 'risk']),
    );
    const plain = readyLines([], [], outcome(), new Set(['privacy', 'risk']));
    const keys = [
      ...[...lines, ...plain].map((l) => l.key.replace(/^onboarding\./, '')),
      ...['base', ...STANDARD_KEYS, ...ADDON_KEYS].flatMap((k) => [
        `packages.${k}.name`,
        `packages.${k}.short`,
      ]),
      ...['start', 'needs', 'ready'].flatMap((s) => [`steps.${s}`, `${s}.title`, `${s}.body`]),
      ...['hmsk', 'sikkerhet', 'teknologi', 'addons'].map((g) => `groups.${g}`),
      'price.tiers.t0',
      'price.tiers.t1',
      'price.tiers.t2',
      'packages.badge.recommended',
      'packages.badge.optional',
    ];
    for (const dict of [en, nb]) {
      for (const key of keys) {
        expect(typeof get(dict, key), key).toBe('string');
      }
    }
  });
});
