import en from '../../../../assets/i18n/work-environment/en.json';
import nb from '../../../../assets/i18n/work-environment/nb.json';
import rootEn from '../../../../assets/i18n/en.json';
import rootNb from '../../../../assets/i18n/nb.json';
import { expectKeyParity } from '../../../../testing/i18n-parity';
import { weSortKey } from './data/work-environment-format';
import {
  ASSESSMENTS,
  BUILTIN_FACTORS,
  FACTOR_CATEGORIES,
  METHODS,
  RISK_LEVELS,
  SURVEY_SCOPES,
  SURVEY_SORTS,
  SURVEY_STATUSES,
  WE_ERROR_CODES,
} from './data/work-environment.models';

type Dict = Record<string, Record<string, string>>;

describe('work environment i18n', () => {
  it('keeps en/nb at parity', () => expectKeyParity(en, nb));

  it('has a label for every vocabulary value', () => {
    for (const d of [en, nb] as unknown as Dict[]) {
      const need: [string, readonly string[]][] = [
        ['status', SURVEY_STATUSES],
        ['scope', SURVEY_SCOPES],
        ['categories', FACTOR_CATEGORIES],
        ['assessment', ASSESSMENTS],
        ['methods', METHODS],
        ['riskLevel', RISK_LEVELS],
        ['factors', BUILTIN_FACTORS],
        ['errors', WE_ERROR_CODES],
        ['sort', SURVEY_SORTS.map(weSortKey)],
      ];
      for (const [group, values] of need) {
        for (const v of values) {
          expect(d[group]?.[v], `${group}.${v}`).toBeTruthy();
        }
      }
      for (const name of [
        'created',
        'updated',
        'started',
        'completed',
        'deleted',
        'factorUpdated',
      ]) {
        expect(d['timeline'][name]).toBeTruthy();
      }
      expect((d as unknown as Record<string, string>)['entity']).toBeTruthy();
    }
    expect(BUILTIN_FACTORS.length).toBe(32);
  });

  it('labels the menu item in both languages', () => {
    const item = (dict: unknown) =>
      (dict as { nav: { areas: { people: { items: Record<string, { label: string }> } } } }).nav
        .areas.people.items['workEnvironment'];
    expect(item(rootEn).label).toBe('Work environment survey');
    expect(item(rootNb).label).toBe('Arbeidsmiljøkartlegging');
  });

  it('uses no vendor or model names', () => {
    expect(JSON.stringify([en, nb])).not.toMatch(/claude|anthropic|gpt|openai/i);
  });
});
