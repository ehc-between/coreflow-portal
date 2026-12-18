import { provideZonelessChangeDetection, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { of, throwError } from 'rxjs';
import { LanguageService } from '../../../core/i18n/language.service';
import { ModuleService } from '../../../core/modules/module.service';
import { SelectedOrgService } from '../../../core/org/selected-org.service';
import { Output } from '../../../core/outputs/outputs.models';
import { StandardsApi } from '../../../core/standards/standards-api';
import { ReportRow, StandardOutputs, standardRows } from './report-groups';
import { StandardReadiness } from './standard-readiness';
import { auditOverdue, stepStates } from './standard-readiness.logic';

const KEY = 'iso27001-2022';

function output(overrides: Partial<Output> = {}): Output {
  return {
    key: 'standards.soa',
    module: 'standards',
    kind: 'compiled_controlled',
    title: { en: 'SoA', nb: 'Anvendelseserklæring' },
    description: { en: '', nb: '' },
    audience: ['auditor'],
    clauses: [],
    permission: 'standards:read',
    formats: ['pdf'],
    default_format: 'pdf',
    subject: 'standard',
    entity_type: null,
    frameworks: ['iso27001'],
    evidence: false,
    route: null,
    register_key: null,
    has_preflight: true,
    generates: true,
    readiness: { ready: false, missing: 2, recommended: 0 },
    last: null,
    ...overrides,
  } as Output;
}

const STD: StandardOutputs = {
  standardKey: KEY,
  labelKey: 'reports.frameworks.iso27001',
  items: [output(), output({ key: 'x.register', kind: 'register_export' })],
};

describe('standard readiness logic', () => {
  it('keeps only per-standard outputs that make a file', () => {
    const rows = standardRows(STD);
    expect(rows.map((r) => r.id)).toEqual([`standards.soa:${KEY}`]);
    expect(rows[0].standardKey).toBe(KEY);
    expect(rows[0].status.key).toBe('missing');
  });

  it('marks the first unfinished step as current', () => {
    const none: ReportRow[] = [];
    expect(stepStates(3, none)).toEqual({ fill: 'current', make: 'todo', share: 'todo' });
    expect(stepStates(0, none)).toEqual({ fill: 'done', make: 'current', share: 'todo' });
    const made = standardRows({
      ...STD,
      items: [output({ last: { generated_at: '2026-12-01' } as Output['last'] })],
    });
    expect(stepStates(0, made)).toEqual({ fill: 'done', make: 'done', share: 'done' });
  });

  it('flags an audit whose date has passed', () => {
    const today = new Date(2026, 11, 18);
    const audit = { id: '1', code: 'A-1', title: 'Audit', status: 'planned', url: '/audits/1' };
    expect(auditOverdue({ ...audit, date: '2026-12-01' }, today)).toBe(true);
    expect(auditOverdue({ ...audit, date: '2026-12-18' }, today)).toBe(false);
    expect(auditOverdue({ ...audit, date: null }, today)).toBe(false);
    expect(auditOverdue(null, today)).toBe(false);
  });
});

describe('StandardReadiness', () => {
  function setup(
    api: Partial<Record<keyof StandardsApi, unknown>>,
    standards = [{ key: KEY, name: 'ISO 27001' }],
  ) {
    TestBed.configureTestingModule({
      imports: [StandardReadiness, TranslocoTestingModule.forRoot({ langs: { en: {} } })],
      providers: [
        provideZonelessChangeDetection(),
        provideRouter([]),
        { provide: StandardsApi, useValue: api },
        {
          provide: SelectedOrgService,
          useValue: {
            currentOrgId: signal('org-1'),
            currentOrg: signal({ id: 'org-1', permissions: ['reports:read'] }),
          },
        },
        { provide: ModuleService, useValue: { isEnabled: () => true } },
        {
          provide: LanguageService,
          useValue: { active: signal('en'), locale: () => 'en', translate: (k: string) => k },
        },
      ],
    });
    const fixture = TestBed.createComponent(StandardReadiness);
    fixture.componentRef.setInput('standards', standards);
    fixture.componentRef.setInput('outputs', [STD]);
    fixture.detectChanges();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }

  const readiness = [
    {
      standard_key: KEY,
      framework: 'iso27001',
      applicable: 10,
      covered: 6,
      partial: 1,
      fresh: 4,
      score: 60,
    },
  ];

  it('shows coverage, gaps with fill-in links, the steps and the reports', async () => {
    const make = vi.fn();
    const { fixture, el } = setup({
      readiness: vi.fn(() => of(readiness)),
      gaps: vi.fn(() =>
        of({
          total: 7,
          items: [
            {
              ref: 'iso27001:5.1',
              number: '5.1',
              title: 'Policies',
              text: '',
              chapter: '5',
              status: 'not_started',
              label: null,
              fix_in: [],
              fill_in: [
                {
                  key: 'documents.policy',
                  module: 'documents',
                  module_enabled: true,
                  label: 'Documents: policies',
                  route: '/documents',
                  query: {},
                  url: '/documents?type=policy',
                  outcome: 'missing',
                  text: 'No policy yet',
                },
              ],
            },
          ],
        }),
      ),
      auditPrep: vi.fn(() =>
        of({
          next_audit: {
            id: '1',
            code: 'A',
            title: 'A',
            status: 'planned',
            date: '2020-01-01',
            url: '/a',
          },
        }),
      ),
    });
    fixture.componentInstance.make.subscribe(make);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="readiness-score"]')?.textContent).toContain(
      'reports.readiness.coverage',
    );
    expect(el.querySelectorAll('[data-testid="readiness-gap"]')).toHaveLength(1);
    expect(el.querySelector('[data-testid="gap-fill-in"] a')?.getAttribute('href')).toContain(
      '/documents',
    );
    expect(el.querySelector('[data-testid="readiness-all-gaps"]')?.getAttribute('href')).toBe(
      `/standards/gaps/${KEY}`,
    );
    expect(el.querySelector('[data-testid="readiness-evidence"]')?.getAttribute('href')).toBe(
      `/standards/${KEY}`,
    );
    expect(el.querySelector('[data-testid="readiness-audit-overdue"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="readiness-stale"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="reports-status-link"] a')?.getAttribute('href')).toBe(
      '/reports/status',
    );
    el.querySelector<HTMLElement>('[data-testid="readiness-make"] button')!.click();
    expect(make).toHaveBeenCalledWith(expect.objectContaining({ standardKey: KEY }));
  });

  it('says all is documented when nothing is missing', async () => {
    const { fixture, el } = setup({
      readiness: vi.fn(() => of([{ ...readiness[0], covered: 10, fresh: 10, score: 100 }])),
      gaps: vi.fn(() => of({ total: 0, items: [] })),
      auditPrep: vi.fn(() => throwError(() => new Error('no'))),
    });
    await fixture.whenStable();
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="readiness-complete"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="readiness-gap"]')).toBeNull();
  });

  it('shows the error state with retry when the status cannot be read', async () => {
    const readinessCall = vi.fn(() => throwError(() => new Error('down')));
    const { fixture, el } = setup({
      readiness: readinessCall,
      gaps: vi.fn(() => of({ total: 0, items: [] })),
      auditPrep: vi.fn(() => of(null)),
    });
    await fixture.whenStable();
    fixture.detectChanges();
    const retry = el.querySelector<HTMLButtonElement>('app-error-state button');
    expect(retry).not.toBeNull();
    retry!.click();
    await fixture.whenStable();
    expect(readinessCall).toHaveBeenCalledTimes(2);
  });

  it('asks to choose standards when none are enabled', async () => {
    const { fixture, el } = setup({ readiness: vi.fn(), gaps: vi.fn(), auditPrep: vi.fn() }, []);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="standard-readiness-empty"]')).not.toBeNull();
  });

  it('shows an error with retry, not "none chosen", when the standards could not be read', async () => {
    const { fixture, el } = setup({ readiness: vi.fn(), gaps: vi.fn(), auditPrep: vi.fn() }, []);
    const retry = vi.fn();
    fixture.componentInstance.retry.subscribe(retry);
    fixture.componentRef.setInput('failed', true);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="standard-readiness-failed"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="standard-readiness-empty"]')).toBeNull();
    el.querySelector<HTMLButtonElement>(
      '[data-testid="standard-readiness-failed"] button',
    )!.click();
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it('reads readiness once and only the gaps when another standard is picked', async () => {
    const readinessCall = vi.fn(() => of(readiness));
    const gaps = vi.fn(() => of({ total: 0, items: [] }));
    const { fixture, el } = setup(
      { readiness: readinessCall, gaps, auditPrep: vi.fn(() => of(null)) },
      [
        { key: KEY, name: 'ISO 27001' },
        { key: 'iso9001-2015', name: 'ISO 9001' },
      ],
    );
    await fixture.whenStable();
    fixture.detectChanges();
    el.querySelector<HTMLButtonElement>('[data-testid="readiness-pick-iso9001-2015"]')!.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(gaps).toHaveBeenCalledTimes(2);
    expect(readinessCall).toHaveBeenCalledTimes(1);
  });
});
