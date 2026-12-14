import { factorBody } from '../we-factor-matrix';
import { EMPTY_WE_DRAFT, weBody } from '../we-form';
import { surveyMissing } from '../we-detail';
import {
  WE_DEFAULT_FILTERS,
  assessmentTone,
  factorLabel,
  factorsBody,
  groupByCategory,
  isFinding,
  parseWeFilters,
  pickKey,
  riskPreview,
  surveyStatusLine,
  weQuery,
  weSortKey,
} from './work-environment-format';
import { survey } from './work-environment.testing';

describe('work environment format', () => {
  it('colours assessments and finds findings', () => {
    expect(assessmentTone('ok')).toBe('pass');
    expect(assessmentTone('improve')).toBe('warn');
    expect(assessmentTone('must_fix')).toBe('fail');
    expect(assessmentTone('not_assessed')).toBe('neutral');
    expect(isFinding({ assessment: 'improve' })).toBe(true);
    expect(isFinding({ assessment: 'ok' })).toBe(false);
  });

  it('scores likelihood × consequence on the 5×5 bands', () => {
    expect(riskPreview(null, 3)).toBeNull();
    expect(riskPreview(2, 2)).toEqual({ score: 4, level: 'low' });
    expect(riskPreview(3, 3)).toEqual({ score: 9, level: 'medium' });
    expect(riskPreview(3, 5)).toEqual({ score: 15, level: 'high' });
    expect(riskPreview(4, 4)).toEqual({ score: 16, level: 'critical' });
  });

  it('labels built-in and own factors', () => {
    const t = (k: string) => `T(${k})`;
    expect(factorLabel({ key: 'noise', name: null, builtin: true }, t)).toBe(
      'T(workEnvironment.factors.noise)',
    );
    expect(factorLabel({ key: null, name: 'Telefon', builtin: false }, t)).toBe('Telefon');
  });

  it('groups by category in catalogue order and drops empty ones', () => {
    const groups = groupByCategory([
      { category: 'psychosocial' as const, sort: 2 },
      { category: 'physical' as const, sort: 1 },
      { category: 'psychosocial' as const, sort: 1 },
    ]);
    expect(groups.map((g) => g.category)).toEqual(['physical', 'psychosocial']);
    expect(groups[1].items.map((i) => i.sort)).toEqual([1, 2]);
  });

  it('round-trips the factor selection keys', () => {
    const keys = [
      pickKey({ key: 'noise', name: null, category: 'physical' }),
      pickKey({ key: null, name: 'Kunde: telefon', category: 'psychosocial' }),
    ];
    expect(factorsBody(keys)).toEqual([
      { key: 'noise' },
      { name: 'Kunde: telefon', category: 'psychosocial' },
    ]);
  });

  it('parses filters and builds the list query', () => {
    expect(parseWeFilters({ status: 'bogus', sort: 'x' })).toEqual(WE_DEFAULT_FILTERS);
    const f = parseWeFilters({ status: 'completed', department_id: 'd-1', sort: 'code' });
    expect(weQuery('støy', f, 25, 25)).toEqual({
      q: 'støy',
      status: ['completed'],
      department_id: 'd-1',
      sort: 'code',
      limit: 25,
      offset: 25,
    });
    expect(weSortKey('-period_start')).toBe('periodStartDesc');
    expect(weSortKey('next_due_on')).toBe('nextDueOn');
  });

  it('says how the round is doing', () => {
    expect(surveyStatusLine(survey({ status: 'planned' })).key).toContain('planned');
    expect(surveyStatusLine(survey({ status: 'completed' })).tone).toBe('pass');
    expect(surveyStatusLine(survey({ status: 'completed', findings_without_action: 2 })).tone).toBe(
      'warn',
    );
    expect(surveyStatusLine(survey({ status: 'completed', next_due_overdue: true })).key).toContain(
      'dueAgain',
    );
  });

  it('lists what the round is missing (safety representative first)', () => {
    const s = survey({ safety_rep_involved: null, findings_without_action: 1 });
    const keys = surveyMissing(s, { canWrite: true, editLink: ['x'] }).map((m) => m.key);
    expect(keys[0]).toBe('safety_rep');
    expect(keys).toContain('without_action');
    expect(surveyMissing(s, { canWrite: false, editLink: [] })).toEqual([]);
  });

  it('builds the create body with factors and scope-specific fields only', () => {
    const body = weBody(
      {
        ...EMPTY_WE_DRAFT,
        title: ' Kartlegging ',
        scope: 'location',
        location: ' Lager ',
        department_id: 'd-1',
        participants: 'Ola\n\n Kari ',
        safety_rep_involved: false,
        safety_rep_user_id: 'u-9',
        factors: ['k:noise'],
      },
      true,
    );
    expect(body.title).toBe('Kartlegging');
    expect(body.location).toBe('Lager');
    expect(body.department_id).toBeNull();
    expect(body.participants).toEqual(['Ola', 'Kari']);
    expect(body.safety_rep_user_id).toBeNull();
    expect(body.factors).toEqual([{ key: 'noise' }]);
    expect('factors' in weBody({ ...EMPTY_WE_DRAFT, title: 'x' }, false)).toBe(false);
  });

  it('builds the factor PATCH body', () => {
    expect(
      factorBody({
        assessment: 'must_fix',
        finding: '  ',
        likelihood: 3,
        consequence: 4,
        risk: { id: 'r-1', code: 'R-1', title: 'x', url: null },
        chemicals: [{ id: 'c-1', code: null, title: null, url: null }],
      }),
    ).toEqual({
      assessment: 'must_fix',
      finding: null,
      likelihood: 3,
      consequence: 4,
      risk_id: 'r-1',
      chemical_ids: ['c-1'],
    });
  });
});
