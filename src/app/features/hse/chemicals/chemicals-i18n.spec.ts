import en from '../../../../assets/i18n/chemicals/en.json';
import nb from '../../../../assets/i18n/chemicals/nb.json';
import rootEn from '../../../../assets/i18n/en.json';
import rootNb from '../../../../assets/i18n/nb.json';
import { expectKeyParity } from '../../../../testing/i18n-parity';
import { CHEMICAL_SORTS } from './data/chemicals.models';
import { chemicalSortKey } from './chemicals-format';
import {
  CHEMICAL_ERROR_CODES,
  CHEMICAL_STATUSES,
  EXPOSURE_LEVELS,
  QUANTITY_CLASSES,
  SDS_STATUSES,
  SIGNAL_WORDS,
} from './data/chemicals.models';

type Dict = Record<string, Record<string, string>>;

describe('chemicals i18n', () => {
  it('keeps en/nb at parity', () => expectKeyParity(en, nb));

  it('has a label for every vocabulary value', () => {
    const d = en as unknown as Dict;
    const need: [string, readonly string[]][] = [
      ['status', CHEMICAL_STATUSES],
      ['sdsStatus', SDS_STATUSES],
      ['sdsChip', SDS_STATUSES],
      ['exposureLevel', EXPOSURE_LEVELS],
      ['quantityClass', QUANTITY_CLASSES],
      ['signalWord', SIGNAL_WORDS],
      ['errors', CHEMICAL_ERROR_CODES],
      ['sort', CHEMICAL_SORTS.map(chemicalSortKey)],
    ];
    for (const [group, values] of need) {
      for (const v of values) {
        expect(d[group]?.[v], `${group}.${v}`).toBeTruthy();
      }
    }
    for (const name of ['created', 'updated', 'phasedOut', 'reinstated', 'deleted']) {
      expect(d['notifications'][name]).toBeTruthy();
      expect(d['timeline'][name]).toBeTruthy();
    }
  });

  it('labels the entity type in both languages', () => {
    const label = (dict: unknown) =>
      (dict as { modules: { entities: Record<string, string> } }).modules.entities['chemical'];
    expect(label(rootEn)).toBe('Chemical');
    expect(label(rootNb)).toBe('Kjemikalie');
  });

  it('uses no vendor or model names', () => {
    expect(JSON.stringify([en, nb])).not.toMatch(/claude|anthropic|gpt|openai/i);
  });
});
