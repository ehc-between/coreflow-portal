import en from '../../../../../assets/i18n/health-surveillance/en.json';
import nb from '../../../../../assets/i18n/health-surveillance/nb.json';
import { expectKeyParity } from '../../../../../testing/i18n-parity';
import { HS_ERROR_CODES } from './health-surveillance-errors';
import {
  HS_DEFAULT_FILTERS,
  addMonths,
  dueBadge,
  hsQuery,
  outcomeBadge,
  parseHsFilters,
} from './health-surveillance-format';
import { BUILTIN_EXPOSURE_KEYS } from './health-surveillance.models';

describe('health surveillance format', () => {
  it('shows the due chip by state, planned before due soon', () => {
    expect(
      dueBadge({ due_state: 'overdue', planned_on: '2026-01-01', days_until_due: -3 }),
    ).toEqual({ value: 'overdue', labelKey: 'healthSurveillance.due.overdue' });
    expect(
      dueBadge({ due_state: 'due_soon', planned_on: '2027-01-01', days_until_due: 10 }).labelKey,
    ).toBe('healthSurveillance.due.planned');
    expect(dueBadge({ due_state: 'due_soon', planned_on: null, days_until_due: 10 })).toEqual({
      value: 'due',
      labelKey: 'healthSurveillance.due.dueSoon',
      params: { days: 10 },
    });
    expect(dueBadge({ due_state: 'ok', planned_on: null, days_until_due: 200 }).labelKey).toBe(
      'healthSurveillance.due.ok',
    );
    expect(
      dueBadge({ due_state: 'no_date', planned_on: null, days_until_due: null }).labelKey,
    ).toBe('healthSurveillance.due.noDate');
    expect(dueBadge({ due_state: 'ended', planned_on: null, days_until_due: null }).labelKey).toBe(
      'healthSurveillance.due.ended',
    );
  });

  it('labels outcomes as completed / follow-up only', () => {
    expect(outcomeBadge('completed')).toEqual({
      value: 'completed',
      labelKey: 'healthSurveillance.outcome.completed',
    });
    expect(outcomeBadge('follow_up')?.labelKey).toBe('healthSurveillance.outcome.follow_up');
    expect(outcomeBadge(null)).toBeNull();
    expect(en.outcome).toEqual({ completed: 'Completed', follow_up: 'Follow-up needed' });
    expect(nb.outcome).toEqual({ completed: 'Gjennomført', follow_up: 'Oppfølging nødvendig' });
  });

  it('parses filters from the URL and builds the list query', () => {
    const f = parseHsFilters({
      due: 'overdue',
      exposure: 'x-1',
      status: 'bogus',
      sort: 'employee',
    });
    expect(f).toEqual({ ...HS_DEFAULT_FILTERS, due: 'overdue', exposure: 'x-1', sort: 'employee' });
    expect(hsQuery(' ada ', { ...f, employee: 'e-1' }, 50)).toEqual({
      q: 'ada',
      exposure_type_id: 'x-1',
      department_id: undefined,
      employee_id: 'e-1',
      due: 'overdue',
      status: 'active',
      sort: 'employee',
      limit: 50,
      offset: 50,
    });
  });

  it('adds months and clamps to the end of the month', () => {
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonths('2026-03-15', 12)).toBe('2027-03-15');
  });

  it('keeps en and nb at key parity, with every exposure and error translated', () => {
    expectKeyParity(en, nb);
    for (const key of BUILTIN_EXPOSURE_KEYS) {
      expect((en.exposures as Record<string, string>)[key]).toBeTruthy();
    }
    for (const code of HS_ERROR_CODES) {
      expect((en.errors as Record<string, string>)[code]).toBeTruthy();
    }
    expect(nb.exposures.quartz).toBe('Kvarts (krystallinsk silika)');
  });
});
