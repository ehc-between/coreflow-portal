import nb from '../../assets/i18n/nb.json';
import { buildPlaces, searchPlaces } from '../features/command-palette/place-index';
import { AREA_WORDS, ITEM_WORDS } from './area-search-words';
import { AREAS } from './areas';

function translate(key: string): string {
  const value = key
    .split('.')
    .reduce<unknown>((node, part) => (node as Record<string, unknown> | undefined)?.[part], nb);
  return typeof value === 'string' ? value : key;
}

const PLACES = buildPlaces({
  lang: 'nb',
  translate,
  allowed: () => true,
  vocabulary: [],
  outputs: [],
});

const top = (query: string, limit = 6) => searchPlaces(PLACES, query, limit).map((p) => p.url);

describe('area search words (wayfinding)', () => {
  it('has words for every area and every item of the menu, and no stale keys', () => {
    const itemKeys = AREAS.flatMap((a) => a.items.map((i) => `${a.key}.${i.key}`));
    for (const area of AREAS) {
      expect(AREA_WORDS[area.key]?.trim(), area.key).toBeTruthy();
    }
    for (const key of itemKeys) {
      expect(ITEM_WORDS[key]?.trim(), key).toBeTruthy();
    }
    const known = new Set(itemKeys);
    // workEnvironment is parked in areas.ts until its API ships; its words wait with it.
    const stale = Object.keys(ITEM_WORDS).filter(
      (k) => !known.has(k) && k !== 'people.workEnvironment',
    );
    expect(stale).toEqual([]);
  });

  it('finds every destination by the plain words people use', () => {
    expect(top('saker')).toContain('/cases');
    expect(top('avvik')).toContain('/cases');
    expect(top('frister')).toContain('/annual-cycle');
    expect(top('bevis')).toContain('/reports');
    expect(top('bevis')).toContain('/documents/all');
    expect(top('revisor')).toContain('/reports?to=auditor');
    expect(top('meld fra')).toContain('/speak-up');
    expect(top('rutiner')).toContain('/handbook?tab=procedures');
    expect(top('risikovurdering')).toContain('/risk');
    expect(top('kurs')).toContain('/training');
  });

  it('finds every area overview by its own name', () => {
    for (const area of AREAS) {
      expect(top(translate(area.labelKey), 10), area.key).toContain(area.path);
    }
  });
});
