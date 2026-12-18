import { NO_ERRORS_SCHEMA, provideZonelessChangeDetection, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { of } from 'rxjs';
import { AiAssistApi } from '../../core/ai/ai-assist-api';
import { AiAvailability } from '../../core/ai/ai-availability';
import { PageContextService } from '../../core/ai/page-context';
import { AuthService } from '../../core/auth/auth.service';
import { GuidanceService } from '../../core/guidance/guidance.service';
import { LanguageService } from '../../core/i18n/language.service';
import { CreateFlowService } from '../../core/kit/create-flow.service';
import { NotificationService } from '../../core/notifications/notification.service';
import { SelectedOrgService } from '../../core/org/selected-org.service';
import { AskPanelService } from '../ask/ask-panel.service';
import { AssigneeOptionsService } from '../../shared/tasks/assignee-options';
import { RiskApi } from './data/risk-api';
import { Matrix, Risk, RiskOverview } from './data/risk.models';
import { RiskOverviewPage } from './overview/risk-overview';
import { RiskDetailPage } from './risks/risk-detail';
import { RiskFormPage } from './risks/risk-form';

const MATRIX = {
  id: 'm1',
  likelihood_levels: [1, 2, 3, 4, 5].map((value) => ({ value, label: `${value}` })),
  consequence_levels: [1, 2, 3, 4, 5].map((value) => ({ value, label: `${value}` })),
  bands: [{ key: 'high', label: 'High', min_score: 1, color: '#f00' }],
  cells: {},
  acceptable_max_score: 4,
  is_default: true,
} as unknown as Matrix;

const risk = (over: Partial<Risk> = {}): Risk =>
  ({
    id: 'r1',
    code: 'RSK-0001',
    title: 'Fall fra høyde',
    owner: { id: 'u1', name: 'Kari' },
    status: 'assessed',
    inherent: { likelihood: 4, consequence: 4, score: 16, level: 'high', label: null, color: null },
    residual: null,
    treatment_strategy: null,
    appetite_max_score: 4,
    current_score: 16,
    next_review_at: '2026-11-01',
    review_overdue: true,
    can_edit: true,
    control_refs: [],
    affected_properties: [],
    register: { id: 'reg1', name: 'Virksomhet', category: 'enterprise' },
    treatments: { total: 0, open: 0, done: 0 },
    ...over,
  }) as unknown as Risk;

const OVERVIEW = {
  risks: {
    total: 1,
    open: 1,
    by_status: { assessed: 1 },
    by_level: {},
    reviews_overdue: 1,
    unowned: 0,
    above_appetite: 1,
  },
  treatments: { open: 0, overdue: 0 },
  opportunities: { total: 0, by_status: {} },
  soa: [],
} as unknown as RiskOverview;

const list = <T>(items: T[], total = items.length) => of({ items, total });

function common(permissions: string[], api: Partial<Record<keyof RiskApi, unknown>>) {
  return [
    provideZonelessChangeDetection(),
    provideRouter([]),
    { provide: RiskApi, useValue: api },
    {
      provide: SelectedOrgService,
      useValue: { currentOrgId: signal('org1'), currentOrg: signal({ id: 'org1', permissions }) },
    },
    {
      provide: AuthService,
      useValue: { orgs: signal({}), user: signal({ id: 'u1' }), isAuthenticated: signal(true) },
    },
    {
      provide: LanguageService,
      useValue: { active: signal('nb'), locale: signal('nb'), translate: (k: string) => k },
    },
    { provide: NotificationService, useValue: { success: vi.fn(), error: vi.fn() } },
    { provide: PageContextService, useValue: { set: () => undefined, clear: () => undefined } },
  ];
}

function overviewApi() {
  return {
    overview: vi.fn(() => of(OVERVIEW)),
    listRegisters: vi.fn(() => list([])),
    heatmap: vi.fn(() => of({ matrix: MATRIX, basis: 'current', cells: [], total: 1, unrated: 0 })),
    listRisks: vi.fn((_org: string, q: { above_appetite?: boolean }) =>
      q.above_appetite ? list([risk()], 60) : list([]),
    ),
    listAllTreatments: vi.fn(() => list([])),
  };
}

async function overview(permissions: string[]) {
  const api = overviewApi();
  TestBed.configureTestingModule({
    imports: [RiskOverviewPage, TranslocoTestingModule.forRoot({ langs: { en: {} } })],
    providers: [
      ...common(permissions, api),
      { provide: GuidanceService, useValue: { isBeginner: signal(false) } },
    ],
  });
  // Keep the page's own logic and the attention list; stub the heavy shared children.
  TestBed.overrideComponent(RiskOverviewPage, {
    set: { schemas: [NO_ERRORS_SCHEMA] },
  });
  const fixture = TestBed.createComponent(RiskOverviewPage);
  await fixture.whenStable();
  return { fixture, root: fixture.nativeElement as HTMLElement, api };
}

describe('S3 risk overview page', () => {
  it('gives readers "Meld fra om en fare" instead of "Ny risiko", and only "open" actions', async () => {
    const { root } = await overview(['risk:read', 'deviations:write']);
    expect(root.querySelector('[data-testid="risk-report-hazard"]')).not.toBeNull();
    expect(root.textContent).not.toContain('risk.risks.new');
    const action = root.querySelector('[data-testid="attention-action-untreated"]');
    expect(action?.textContent).toContain('risk.attention.actions.open');
  });

  it('hides the hazard report without deviations:write', async () => {
    const { root } = await overview(['risk:read']);
    expect(root.querySelector('[data-testid="risk-report-hazard"]')).toBeNull();
  });

  it('offers writers "Ny risiko" and a direct action, and shows "N+" past the cap', async () => {
    const { root, api, fixture } = await overview(['risk:read', 'risk:write']);
    expect(root.querySelector('[data-testid="risk-report-hazard"]')).toBeNull();
    expect(root.textContent).toContain('risk.risks.new');
    expect(root.querySelector('[data-testid="attention-action-untreated"]')?.textContent).toContain(
      'risk.attention.actions.planTreatment',
    );
    expect(root.querySelector('[data-testid="risk-attention-count"]')?.textContent?.trim()).toBe(
      '1+',
    );
    // Changing the heat-map basis reloads the heat map, not the attention list.
    const calls = api.listRisks.mock.calls.length;
    fixture.componentInstance['setBasis']('inherent');
    await fixture.whenStable();
    expect(api.heatmap).toHaveBeenCalledTimes(2);
    expect(api.listRisks.mock.calls.length).toBe(calls);
  });
});

async function detail(r: Risk, action: string) {
  const api = { getRisk: vi.fn(() => of(r)) };
  TestBed.configureTestingModule({
    imports: [RiskDetailPage],
    providers: [
      ...common(['risk:read', 'risk:write'], api),
      { provide: AskPanelService, useValue: {} },
      { provide: AiAssistApi, useValue: {} },
      { provide: AiAvailability, useValue: { available: signal(false) } },
    ],
  });
  // Only the class logic matters here.
  TestBed.overrideComponent(RiskDetailPage, { set: { template: '', imports: [] } });
  const router = TestBed.inject(Router);
  const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
  const fixture = TestBed.createComponent(RiskDetailPage);
  fixture.componentRef.setInput('id', r.id);
  fixture.componentRef.setInput('action', action);
  await fixture.whenStable();
  return { page: fixture.componentInstance as unknown as Record<string, () => unknown>, navigate };
}

describe('S3 risk detail ?action=', () => {
  it('opens the review dialog and drops the parameter from the URL', async () => {
    const { page, navigate } = await detail(risk(), 'review');
    expect(page['reviewOpen']()).toBe(true);
    expect(navigate).toHaveBeenCalledWith(
      [],
      expect.objectContaining({ queryParams: { action: null }, replaceUrl: true }),
    );
  });

  it('opens the new-treatment panel', async () => {
    const add = vi
      .spyOn(RiskDetailPage.prototype as unknown as { addTreatment: () => void }, 'addTreatment')
      .mockImplementation(() => undefined);
    try {
      await detail(risk(), 'treatment');
      await new Promise((resolve) => setTimeout(resolve));
      expect(add).toHaveBeenCalled();
    } finally {
      add.mockRestore();
    }
  });

  it('does nothing for a risk the caller cannot edit', async () => {
    const { page } = await detail(risk({ can_edit: false }), 'review');
    expect(page['reviewOpen']()).toBe(false);
  });
});

describe('S3 risk form review step', () => {
  it('summarises the inputs, flags an incomplete assessment and says what saving does', async () => {
    const api = {
      listRegisters: vi.fn(() =>
        list([
          {
            id: 'reg1',
            matrix_id: 'm1',
            is_default: true,
            status: 'active',
            owner: null,
            category: 'enterprise',
          },
        ]),
      ),
      listMatrices: vi.fn(() => list([MATRIX])),
    };
    TestBed.configureTestingModule({
      imports: [RiskFormPage, TranslocoTestingModule.forRoot({ langs: { en: {} } })],
      providers: [
        ...common(['risk:read', 'risk:write'], api),
        { provide: GuidanceService, useValue: { isBeginner: signal(false) } },
        {
          provide: CreateFlowService,
          useValue: { consume: () => signal(null), cancel: () => undefined },
        },
        {
          provide: AssigneeOptionsService,
          useValue: {
            options: signal({ users: [{ value: 'user:u1', label: 'Kari' }], departments: [] }),
            ensureLoaded: () => undefined,
          },
        },
      ],
    });
    TestBed.overrideComponent(RiskFormPage, { set: { schemas: [NO_ERRORS_SCHEMA] } });
    const fixture = TestBed.createComponent(RiskFormPage);
    fixture.componentRef.setInput('step', 'review');
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    const summary = root.querySelector('[data-testid="risk-review-summary"]');
    expect(summary?.textContent).toContain('Kari');
    expect(root.querySelector('[data-testid="risk-review-incomplete"]')).not.toBeNull();
    const output = root.querySelector('[data-testid="risk-review-output"]')?.textContent ?? '';
    expect(output).toContain('risk.form.output.created');
    expect(output).toContain('risk.form.output.unrated');
    expect(root.querySelector('[data-testid="risk-step-review"]')).not.toBeNull();
  });
});
