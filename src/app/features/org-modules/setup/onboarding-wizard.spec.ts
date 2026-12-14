import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideZonelessChangeDetection, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { of } from 'rxjs';
import { APP_CONFIG } from '../../../core/config/app-config';
import { LanguageService } from '../../../core/i18n/language.service';
import { emptyProfile } from '../../../core/modules/module.models';
import { ModuleService } from '../../../core/modules/module.service';
import { SelectedOrgService } from '../../../core/org/selected-org.service';
import { PRICE, packagesState } from '../../../core/packages/packages.testing';
import { makeTodoItem, makeTodoList } from '../../../core/todo/todo.testing';
import { StarterSetupApi } from '../../../shared/starter-setup/starter-setup-api';
import { OnboardingWizard } from './onboarding-wizard';

const BASE = 'http://test/api';
const ORG = 'org-1';
const url = (path: string) => `${BASE}/v1/orgs/${ORG}/${path}`;

const REGISTRY = {
  orgnr: '923609016',
  name: 'Bygg AS',
  industry: 'Oppføring av bygninger',
  employees: 14,
  size_band: '11-50',
  countries: ['NO'],
  address: 'Storgata 1, 0155 OSLO',
  business_address: 'Storgata 1, 0155 OSLO',
  nace_code: '41.200',
  nace_text: 'Oppføring av bygninger',
  org_form: 'AS',
  org_form_text: 'Aksjeselskap',
  founded: '2010-05-01',
  daglig_leder: 'Kari Nordmann',
};

const RECOMMEND = {
  basis: {
    nace: '41.200',
    division: 41,
    sector: 'bygg',
    sector_label: 'Bygg',
    employees: 14,
    band: '11-50',
  },
  recommended: [
    { key: 'iso45001', name: 'ISO 45001', strength: 'recommended', reason: 'Bygg har høy risiko.' },
  ],
  optional: [{ key: 'iso14001', name: 'ISO 14001', strength: 'optional', reason: 'Anbud.' }],
  base_reason: 'Grunnpakken dekker loven.',
  price: PRICE,
  registry: REGISTRY,
  registry_error: null,
};

describe('OnboardingWizard', () => {
  let fixture: ComponentFixture<OnboardingWizard>;
  let http: HttpTestingController;
  const reload = vi.fn();
  // The law list starter (SSE in the app): one template law, accepted.
  const starterSetup = {
    propose: vi.fn(
      (
        _o: string,
        _p: string,
        _b: unknown,
        onEvent: (e: { type: string; data?: unknown }) => void,
      ) => {
        onEvent({
          type: 'result',
          data: { source: 'template', header: null, items: [{ fields: { title: 'AML' } }] },
        });
        onEvent({ type: 'done' });
        return { cancel: () => undefined };
      },
    ),
    accept: vi.fn(() => of({ created: [{ id: 'l1' }, { id: 'l2' }], skipped: [] })),
  };

  const el = () => fixture.nativeElement as HTMLElement;
  const q = (id: string) => el().querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
  const clickTestId = (id: string) => (q(id)?.querySelector('button') ?? q(id))!.click();

  async function settle(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
  }

  async function open(opts: { completed?: boolean; selected?: string[]; orgnr?: string } = {}) {
    fixture = TestBed.createComponent(OnboardingWizard);
    await settle();
    http
      .expectOne(url('profile'))
      .flush({ ...emptyProfile(ORG), org_number: opts.orgnr ?? null, size_band: '11-50' });
    http
      .expectOne(url('setup'))
      .flush({ completed_at: opts.completed ? '2026-12-01T00:00:00' : null, step: null });
    const selected = opts.selected ?? [];
    http
      .expectOne(url('packages'))
      .flush(packagesState({ selected: selected as never, standards: selected as never }));
    await settle();
  }

  async function lookup(): Promise<void> {
    const input = el().querySelector<HTMLInputElement>('#onb-orgnr')!;
    input.value = '923 609 016';
    input.dispatchEvent(new Event('input'));
    await settle();
    clickTestId('onb-lookup');
    const req = http.expectOne(url('packages/recommend'));
    expect(req.request.body).toEqual({ orgnr: '923609016' });
    req.flush(RECOMMEND);
    await settle();
  }

  beforeEach(() => {
    reload.mockReset();
    TestBed.configureTestingModule({
      imports: [OnboardingWizard, TranslocoTestingModule.forRoot({ langs: { en: {} } })],
      providers: [
        provideZonelessChangeDetection(),
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: APP_CONFIG, useValue: { apiBaseUrl: BASE } },
        {
          provide: SelectedOrgService,
          useValue: { currentOrgId: signal(ORG), currentOrg: signal(null) },
        },
        { provide: ModuleService, useValue: { reload } },
        {
          provide: LanguageService,
          useValue: { active: signal('nb'), locale: signal('nb'), translate: (k: string) => k },
        },
        { provide: StarterSetupApi, useValue: starterSetup },
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
  });

  it('looks the org number up and shows the register facts', async () => {
    await open();
    await lookup();
    const facts = q('onb-facts')!;
    expect(facts.textContent).toContain('Bygg AS');
    expect(facts.textContent).toContain('Oppføring av bygninger (41.200)');
    expect(facts.textContent).toContain('Kari Nordmann');
    expect(facts.textContent).toContain('Storgata 1, 0155 OSLO');
  });

  it('rejects an org number without nine digits before calling the API', async () => {
    await open();
    const input = el().querySelector<HTMLInputElement>('#onb-orgnr')!;
    input.value = '1234';
    input.dispatchEvent(new Event('input'));
    await settle();
    clickTestId('onb-lookup');
    await settle();
    http.expectNone(url('packages/recommend'));
    expect(el().textContent).toContain('onboarding.start.errors.invalid');
  });

  it('falls back to manual entry when the register is unavailable', async () => {
    await open();
    const input = el().querySelector<HTMLInputElement>('#onb-orgnr')!;
    input.value = '923609016';
    input.dispatchEvent(new Event('input'));
    await settle();
    clickTestId('onb-lookup');
    http
      .expectOne(url('packages/recommend'))
      .flush({ ...RECOMMEND, registry: null, registry_error: 'registry_unavailable' });
    await settle();
    expect(q('onb-lookup-error')?.textContent).toContain('onboarding.start.errors.unavailable');
    expect(q('onb-correct')).not.toBeNull();
    expect(q('onb-facts')).toBeNull();
  });

  it('confirms the facts, saves the profile and preselects the recommendation on a new org', async () => {
    await open();
    await lookup();
    clickTestId('onb-confirm');
    const profile = http.expectOne(url('profile'));
    expect(profile.request.method).toBe('PUT');
    expect(profile.request.body).toMatchObject({ org_number: '923609016', size_band: '11-50' });
    profile.flush({ ...emptyProfile(ORG), org_number: '923609016' });
    await settle();
    expect(q('onb-base')).not.toBeNull();
    const card = q('package-card-iso45001')!;
    expect(card.getAttribute('aria-pressed')).toBe('true');
    expect(q('package-card-iso14001')!.getAttribute('aria-pressed')).toBe('false');
    expect(q('package-rec-iso14001')?.textContent).toContain('onboarding.packages.badge.optional');
    // 1 standard, 11-50 employees: 1 490 from the price table.
    expect(q('onb-summary')?.dataset['total']).toBe('1490');
  });

  it('lets the user correct employees and industry, and recommends again', async () => {
    await open();
    await lookup();
    clickTestId('onb-wrong');
    await settle();
    const employees = el().querySelector<HTMLInputElement>('#onb-employees')!;
    expect(employees.value).toBe('14');
    employees.value = '60';
    employees.dispatchEvent(new Event('input'));
    await settle();
    clickTestId('onb-confirm');
    const rec = http.expectOne(url('packages/recommend'));
    // The register NACE code stays (industry unchanged); employees are the corrected count.
    expect(rec.request.body).toEqual({
      orgnr: '923609016',
      nace: '41.200',
      employees: 60,
      industry: 'Oppføring av bygninger',
    });
    rec.flush(RECOMMEND);
    http.expectOne(url('profile')).flush(emptyProfile(ORG));
    await settle();
    expect(q('onb-summary')?.dataset['band']).toBe('51+');
  });

  it('re-run: opens with the current selection, toggles and PUTs it (no starters)', async () => {
    await open({ completed: true, selected: ['iso27001', 'kontrakter'] });
    clickTestId('onb-manual');
    await settle();
    clickTestId('onb-confirm');
    http.expectOne(url('packages/recommend')).flush({ ...RECOMMEND, registry: null });
    await settle();
    expect(q('package-card-iso27001')!.getAttribute('aria-pressed')).toBe('true');
    expect(q('package-card-kontrakter')!.getAttribute('aria-pressed')).toBe('true');
    expect(q('package-card-iso45001')!.getAttribute('aria-pressed')).toBe('false');
    q('package-card-gdpr')!.click();
    await settle();
    clickTestId('onb-setup');
    const put = http.expectOne((r) => r.method === 'PUT' && r.url === url('packages'));
    expect(put.request.body).toEqual({
      standards: ['iso27001', 'gdpr'],
      addons: ['kontrakter'],
      source: 'onboarding',
    });
    put.flush({
      ...packagesState({ standards: ['iso27001', 'gdpr'], addons: ['kontrakter'] }),
      added: ['gdpr'],
      removed: [],
      newly_enabled_modules: [],
      disabled_modules: [],
      newly_enabled_standards: [],
      disabled_standards: [],
      unavailable_standards: [],
    });
    await settle();
    const done = http.expectOne(url('setup/complete'));
    expect(done.request.body).toEqual({ modules: [], step: 'done' });
    done.flush({ enabled: [], completed_at: '2026-12-14T10:00:00' });
    await settle();
    http.expectNone((r) => r.url.startsWith(url('setup/starters')));
    http.expectNone(url('annual-cycle/propose'));
    expect(starterSetup.propose).not.toHaveBeenCalled();
    // "3 ting å gjøre først" from the feed after setup.
    http
      .expectOne((r) => r.url === url('todo'))
      .flush(makeTodoList([makeTodoItem({ id: 'task:a', title: 'Gå gjennom prosedyren' })]));
    await settle();
    expect(q('onb-first-things')?.textContent).toContain('Gå gjennom prosedyren');
    expect(reload).toHaveBeenCalled();
    const lines = q('onb-ready-lines')!.textContent!;
    expect(lines).toContain('onboarding.ready.lines.iso27001.l1');
    expect(lines).toContain('onboarding.ready.lines.gdpr.l2');
    expect(lines).toContain('onboarding.ready.lines.kontrakter');
    expect(lines).toContain('onboarding.packages.base.short');
  });

  it('first run: PUTs even with no standards and creates the starter proposals', async () => {
    await open();
    await lookup();
    clickTestId('onb-confirm');
    http.expectOne(url('profile')).flush(emptyProfile(ORG));
    await settle();
    q('package-card-iso45001')!.click(); // deselect the recommendation: Grunnpakke only
    await settle();
    clickTestId('onb-setup');
    const put = http.expectOne((r) => r.method === 'PUT' && r.url === url('packages'));
    expect(put.request.body).toEqual({ standards: [], addons: [], source: 'onboarding' });
    put.flush({ ...packagesState({ standards: [], addons: [] }), added: [], removed: [] });
    await settle();
    http
      .expectOne(url('setup/complete'))
      .flush({ enabled: [], completed_at: '2026-12-14T10:00:00' });
    await settle();
    const starters = http.expectOne((r) => r.url === url('setup/starters'));
    expect(starters.request.params.get('lang')).toBe('nb');
    const item = (key: string, exists = false) => ({
      key,
      title: key,
      summary: '',
      payload: { title: key },
      exists,
    });
    starters.flush({
      policies: { module: 'context', module_enabled: false, items: [item('p1')] },
      risks: { module: 'risk', module_enabled: true, items: [item('r1'), item('r2', true)] },
      ropa: { module: 'privacy', module_enabled: true, items: [item('o1')] },
    });
    await settle();
    const risk = http.expectOne(url('risk/risks'));
    expect(risk.request.body).toEqual({ title: 'r1' });
    risk.flush({});
    await settle();
    http.expectOne(url('privacy/ropa')).flush({});
    await settle();
    http.expectOne(url('annual-cycle/propose')).flush({
      year: 2027,
      items: [
        {
          key: 'fire_drill',
          month: '2027-12',
          recurrence: 'yearly',
          owner_user_id: null,
          selected: true,
          planned: false,
        },
        {
          key: 'internal_control_review',
          month: '2027-01',
          recurrence: 'yearly',
          owner_user_id: null,
          selected: true,
          planned: true,
        },
      ],
    });
    await settle();
    const accept = http.expectOne(url('annual-cycle/accept'));
    expect(accept.request.body.items.map((i: { key: string }) => i.key)).toEqual(['fire_drill']);
    accept.flush({
      created: [{ key: 'fire_drill', entity_type: 'task', id: 't', url: '/' }],
      skipped: [],
    });
    await settle();
    // No `deviations:admin`: the whistleblowing channel is left alone.
    http.expectNone(url('deviation-intake'));
    http.expectOne((r) => r.url === url('todo')).flush(makeTodoList([]));
    await settle();
    expect(q('onb-first-things')).toBeNull();
    const lines = q('onb-ready-lines')!.textContent!;
    expect(lines).toContain('onboarding.ready.lines.base.annualCreated');
    expect(lines).toContain('onboarding.ready.lines.base.lawsCreated');
    expect(lines).not.toContain('onboarding.ready.lines.base.whistleblowing');
    expect(lines).toContain('onboarding.ready.lines.base.risksCreated');
    expect(lines).toContain('onboarding.ready.lines.base.privacyCreated');
    expect(lines).not.toContain('iso45001');
  });

  it('shows an error and stays on the step when the PUT fails', async () => {
    await open({ completed: true, selected: ['iso9001'] });
    clickTestId('onb-manual');
    await settle();
    clickTestId('onb-confirm');
    http.expectOne(url('packages/recommend')).flush(RECOMMEND);
    await settle();
    clickTestId('onb-setup');
    http
      .expectOne((r) => r.method === 'PUT' && r.url === url('packages'))
      .flush(
        { detail: { code: 'unknown_standard' } },
        { status: 422, statusText: 'Unprocessable' },
      );
    await settle();
    expect(el().textContent).toContain('onboarding.needs.errors.save');
    expect(q('onb-ready-lines')).toBeNull();
    expect(q('onb-base')).not.toBeNull();
  });
});
