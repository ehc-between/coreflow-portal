import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { Matrix, Rating, Risk, TreatmentPlanItem } from '../data/risk.models';
import { RISK_FORM_STEPS, assessmentSummary, emptyRiskForm, saveOutputs } from '../risks/risk-form';
import { ATTENTION_PREVIEW, AttentionItem, RiskAttention, buildAttention } from './risk-attention';

const rating = (score: number): Rating => ({
  likelihood: score,
  consequence: 1,
  score,
  level: 'high',
  label: 'High',
  color: '#f97316',
});

const risk = (id: string, over: Partial<Risk> = {}): Risk =>
  ({
    id,
    code: `RSK-${id}`,
    title: `Risk ${id}`,
    owner: { id: 'u1', name: 'Kari' },
    status: 'assessed',
    inherent: rating(16),
    residual: null,
    treatment_strategy: null,
    appetite_max_score: 6,
    current_score: 16,
    next_review_at: '2026-11-01',
    review_overdue: false,
    can_edit: true,
    treatments: { total: 0, open: 0, done: 0 },
    ...over,
  }) as unknown as Risk;

const treatment = (id: string, over: Partial<TreatmentPlanItem> = {}): TreatmentPlanItem =>
  ({
    id,
    title: `Treatment ${id}`,
    owner: { id: 'u2', name: 'Ola' },
    due_at: '2026-12-01',
    overdue: false,
    completed_at: null,
    risk: { id: 'r9', code: 'RSK-r9', title: 'Risk r9', status: 'in_treatment', url: '' },
    ...over,
  }) as unknown as TreatmentPlanItem;

const none = {
  aboveAppetite: [],
  reviewsDue: [],
  unrated: [],
  openTreatments: [],
  effectivenessChecks: [],
};
const TODAY = new Date(2026, 11, 18);

describe('S3 risk attention list', () => {
  it('is empty when everything is under control', () => {
    expect(buildAttention(none, true, TODAY)).toEqual([]);
  });

  it('flags high risks without treatment with why, owner, date and one action', () => {
    const [item] = buildAttention({ ...none, aboveAppetite: [risk('a')] }, true, TODAY);
    expect(item.kind).toBe('untreated');
    expect(item.owner).toBe('Kari');
    expect(item.date).toBe('2026-11-01');
    expect(item.reasonKey).toBe('risk.attention.reasons.untreated');
    expect(item.reasonParams).toEqual({ score: 16, max: 6 });
    expect(item.actionKey).toBe('risk.attention.actions.planTreatment');
    expect(item.queryParams).toEqual({ action: 'treatment' });
  });

  it('puts the highest rating first within a kind, before the date', () => {
    const items = buildAttention(
      {
        ...none,
        aboveAppetite: [
          risk('m', { inherent: rating(8), next_review_at: '2027-02-01' }),
          risk('k', { inherent: rating(20), next_review_at: '2027-05-02' }),
          risk('h', { inherent: rating(12), next_review_at: '2027-01-01' }),
        ],
      },
      true,
      TODAY,
    );
    expect(items.map((i) => i.code)).toEqual(['RSK-k', 'RSK-h', 'RSK-m']);
  });

  it('skips high risks that already have open treatments, and accepted ones', () => {
    const items = buildAttention(
      {
        ...none,
        aboveAppetite: [
          risk('a', { treatments: { total: 1, open: 1, done: 0 } }),
          risk('b', { status: 'accepted' }),
        ],
      },
      true,
      TODAY,
    );
    expect(items).toEqual([]);
  });

  it('keeps one row per risk (the most serious kind) and ranks the list', () => {
    const items = buildAttention(
      {
        aboveAppetite: [risk('a')],
        reviewsDue: [risk('a', { review_overdue: true }), risk('b', { review_overdue: true })],
        unrated: [risk('c', { inherent: null, current_score: null })],
        openTreatments: [
          treatment('t1', { overdue: true, due_at: '2026-12-01' }),
          treatment('t2', { due_at: '2026-12-24' }),
          treatment('t3', { due_at: '2027-03-01' }),
        ],
        effectivenessChecks: [treatment('t4', { completed_at: '2026-12-10' })],
      },
      true,
      TODAY,
    );
    expect(items.map((i: AttentionItem) => i.key)).toEqual([
      'untreated:a',
      'treatmentOverdue:t1',
      'reviewOverdue:b',
      'unrated:c',
      'effectiveness:t4',
      'treatmentDue:t2',
    ]);
    const review = items.find((i) => i.kind === 'reviewOverdue')!;
    expect(review.actionKey).toBe('risk.attention.actions.reassess');
    expect(review.overdue).toBe(true);
    const unrated = items.find((i) => i.kind === 'unrated')!;
    expect(unrated.link).toEqual(['/risk/risks', 'c', 'edit']);
    expect(unrated.queryParams).toEqual({ step: 'assess' });
    const overdue = items.find((i) => i.kind === 'treatmentOverdue')!;
    expect(overdue.actionKey).toBe('risk.attention.actions.followUp');
    expect(overdue.queryParams).toEqual({ treatment: 't1' });
    expect(overdue.riskTitle).toBe('Risk r9');
  });

  it('offers only "open" to readers who cannot edit', () => {
    const items = buildAttention(
      { ...none, aboveAppetite: [risk('a')], reviewsDue: [risk('b')] },
      false,
      TODAY,
    );
    expect(items.every((i) => i.actionKey === 'risk.attention.actions.open')).toBe(true);
    expect(items.every((i) => i.queryParams === null)).toBe(true);
  });

  it('sends a risk whose strategy is "accept" to its page for sign-off', () => {
    const [item] = buildAttention(
      { ...none, aboveAppetite: [risk('a', { treatment_strategy: 'accept' })] },
      true,
      TODAY,
    );
    expect(item.reasonKey).toBe('risk.attention.reasons.untreatedAccept');
    expect(item.actionKey).toBe('risk.attention.actions.open');
  });

  it('renders the first rows and a "show all" toggle', async () => {
    TestBed.configureTestingModule({
      imports: [RiskAttention, TranslocoTestingModule.forRoot({ langs: { en: {} } })],
      providers: [provideZonelessChangeDetection(), provideRouter([])],
    });
    const fixture = TestBed.createComponent(RiskAttention);
    const many = Array.from({ length: ATTENTION_PREVIEW + 2 }, (_, i) => risk(`r${i}`));
    fixture.componentRef.setInput('items', buildAttention({ ...none, reviewsDue: many }, true));
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelectorAll('li').length).toBe(ATTENTION_PREVIEW);
    (el.querySelector('[data-testid="attention-toggle"]') as HTMLButtonElement).click();
    await fixture.whenStable();
    expect(el.querySelectorAll('li').length).toBe(ATTENTION_PREVIEW + 2);
    expect(el.querySelector('[data-testid="attention-action-reviewOverdue"]')).not.toBeNull();
  });
});

describe('S3 risk assessment review step', () => {
  const matrix = {
    likelihood_levels: [1, 2, 3, 4, 5].map((value) => ({ value, label: `${value}` })),
    consequence_levels: [1, 2, 3, 4, 5].map((value) => ({ value, label: `${value}` })),
    bands: [
      { key: 'low', label: 'Low', min_score: 1, color: '#0f0' },
      { key: 'high', label: 'High', min_score: 10, color: '#f00' },
    ],
    cells: {},
    acceptable_max_score: 6,
  } as unknown as Matrix;

  it('ends with a review step after the three input steps', () => {
    expect(RISK_FORM_STEPS).toEqual(['describe', 'assess', 'treat', 'review']);
  });

  it('marks an unrated risk as incomplete and says what saving does', () => {
    const v = emptyRiskForm('reg', 'u1');
    const sum = assessmentSummary(v, matrix);
    expect(sum.incomplete).toBe(true);
    expect(sum.current).toBeNull();
    const keys = saveOutputs(v, sum, false, (d) => d).map((o) => o.key);
    expect(keys).toEqual([
      'risk.form.output.created',
      'risk.form.output.unrated',
      'risk.form.output.nextReviewDefault',
      'risk.form.output.history',
    ]);
  });

  it('uses the residual rating as current and flags the appetite', () => {
    const v = {
      ...emptyRiskForm(),
      inherent: { likelihood: 4, consequence: 4 },
      treatment_strategy: 'mitigate' as const,
      control_refs: ['iso27001:A.8.13'],
      next_review_at: '2027-06-01',
    };
    const before = assessmentSummary(v, matrix);
    expect(before.current?.score).toBe(16);
    expect(before.aboveAppetite).toBe(true);
    expect(before.residualMissing).toBe(true);
    const outputs = saveOutputs(v, before, true, (d) => `day:${d}`);
    expect(outputs.map((o) => o.key)).toContain('risk.form.output.aboveAppetite');
    expect(outputs.find((o) => o.key === 'risk.form.output.controls')?.params).toEqual({
      count: 1,
    });
    expect(outputs.find((o) => o.key === 'risk.form.output.nextReview')?.params).toEqual({
      date: 'day:2027-06-01',
    });

    const after = assessmentSummary({ ...v, residual: { likelihood: 2, consequence: 2 } }, matrix);
    expect(after.current?.score).toBe(4);
    expect(after.current?.level).toBe('low');
    expect(after.aboveAppetite).toBe(false);
    expect(after.residualMissing).toBe(false);
  });
});
