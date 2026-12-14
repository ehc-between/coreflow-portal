import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideZonelessChangeDetection, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { of } from 'rxjs';
import { APP_CONFIG } from '../../../core/config/app-config';
import { provideFakeGuidance } from '../../../core/guidance/guidance.testing';
import { NotificationService } from '../../../core/notifications/notification.service';
import { SelectedOrgService } from '../../../core/org/selected-org.service';
import { StandardsApi } from '../../../core/standards/standards-api';
import { AskPanelService } from '../../ask/ask-panel.service';
import { PeopleLookups } from '../data/people-lookups';
import { HsExposureStore } from './data/exposure-store';
import { HealthSurveillanceApi } from './data/health-surveillance-api';
import { HealthRecord } from './data/health-surveillance.models';
import { HsDetail } from './hs-detail';
import { HsList } from './hs-list';
import { HsMine } from './hs-mine';

const tick = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

function makeRecord(overrides: Partial<HealthRecord> = {}): HealthRecord {
  return {
    id: 'r-1',
    code: 'HO-0001',
    url: '/people/health-surveillance/r-1',
    employee: {
      id: 'e-1',
      code: 'EMP-0001',
      full_name: 'Ada Lovelace',
      user_id: 'u-1',
      department_id: 'd-1',
      department_name: 'Workshop',
      position_id: 'p-1',
      position_title: 'Welder',
    },
    exposure_type: { id: 'x-1', key: 'noise', name: null, builtin: true },
    interval_months: 12,
    last_examined_on: '2025-11-01',
    next_due_on: '2026-11-01',
    planned_on: null,
    due_on: '2026-11-01',
    due_state: 'overdue',
    days_until_due: -40,
    last_outcome: 'follow_up',
    status: 'active',
    started_on: '2024-01-01',
    ended_on: null,
    provider: { id: 's-1', code: 'SUP-1', title: 'BHT Nord', url: '/suppliers/s-1' },
    responsible: { id: 'u-2', name: 'Grace' },
    note: null,
    note_restricted: true,
    can_edit: false,
    created_at: '2026-01-01T10:00:00',
    updated_at: '2026-01-01T10:00:00',
    ...overrides,
  };
}

const COUNTS = { active: 3, overdue: 1, due_30: 1, follow_up: 1, planned: 0 };

function configure(api: Partial<HealthSurveillanceApi>, permissions: readonly string[]) {
  const toasts = { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() };
  TestBed.configureTestingModule({
    imports: [TranslocoTestingModule.forRoot({ langs: { en: {} } })],
    providers: [
      provideZonelessChangeDetection(),
      provideHttpClient(),
      provideHttpClientTesting(),
      provideRouter([]),
      ...provideFakeGuidance().providers,
      { provide: APP_CONFIG, useValue: { apiBaseUrl: 'http://test/api' } },
      { provide: HealthSurveillanceApi, useValue: api },
      { provide: NotificationService, useValue: toasts },
      { provide: AskPanelService, useValue: { askAbout: vi.fn(), showWith: vi.fn() } },
      { provide: StandardsApi, useValue: { listLinks: vi.fn(() => of([])) } },
      {
        provide: HsExposureStore,
        useValue: {
          all: signal([]),
          active: signal([]),
          state: signal('ready'),
          ensureLoaded: vi.fn(),
          byId: () => null,
        },
      },
      {
        provide: PeopleLookups,
        useValue: { positions: signal([]), departments: signal([]), ensureLoaded: vi.fn() },
      },
      {
        provide: SelectedOrgService,
        useValue: {
          currentOrgId: signal('org-1').asReadonly(),
          currentOrg: signal({ id: 'org-1', name: 'Org', roles: [], permissions }).asReadonly(),
        },
      },
    ],
  });
  return { toasts };
}

async function render(fixture: ComponentFixture<unknown>) {
  fixture.detectChanges();
  await fixture.whenStable();
  await tick(300);
  fixture.detectChanges();
  await fixture.whenStable();
}

describe('HsList', () => {
  function setup(items: HealthRecord[], permissions = ['hse:health_read']) {
    const law = {
      reference: 'FOR-2011-12-06-1357',
      title: 'Forskrift om utførelse av arbeid',
      obligation: { id: 'o-1', title: 'Utførelsesforskriften', url: '/obligations/o-1' },
    };
    const api = { list: vi.fn(() => of({ items, total: items.length, counts: COUNTS, law })) };
    configure(api, permissions);
    const fixture = TestBed.createComponent(HsList);
    return { fixture, api, el: fixture.nativeElement as HTMLElement };
  }

  it('loads active records by next due date and renders the schedule, never the note', async () => {
    const { fixture, api, el } = setup([
      makeRecord({ note: 'should never show', note_restricted: false }),
    ]);
    await render(fixture);
    expect(api.list).toHaveBeenCalledWith(
      'org-1',
      expect.objectContaining({ status: 'active', sort: 'due_on', limit: 50, offset: 0 }),
    );
    const rows = el.querySelector('[data-testid="hs-rows"]')!;
    expect(rows.textContent).toContain('Ada Lovelace');
    expect(rows.textContent).toContain('HO-0001');
    expect(rows.textContent).toContain('healthSurveillance.exposures.noise');
    expect(rows.textContent).toContain('healthSurveillance.due.overdue');
    expect(rows.textContent).toContain('BHT Nord');
    expect(el.querySelector('[data-testid="hs-outcome-r-1"]')?.textContent).toContain(
      'healthSurveillance.outcome.follow_up',
    );
    expect(el.textContent).not.toContain('should never show');
    expect(el.querySelector('[data-testid="hs-privacy-note"]')).toBeTruthy();
    const lawLine = el.querySelector('[data-testid="hs-law"]');
    expect(lawLine?.textContent).toContain('FOR-2011-12-06-1357');
    expect(lawLine?.querySelector('a')?.getAttribute('href')).toBe('/obligations/o-1');
  });

  it('turns a due chip into the `due` query param and back', async () => {
    const { fixture, api, el } = setup([makeRecord()]);
    await render(fixture);
    expect(el.querySelector('[data-testid="hs-chip-overdue"]')?.textContent).toContain('1');
    (el.querySelector('[data-testid="hs-chip-overdue"]') as HTMLButtonElement).click();
    await render(fixture);
    expect(api.list).toHaveBeenLastCalledWith('org-1', expect.objectContaining({ due: 'overdue' }));
    (el.querySelector('[data-testid="hs-chip-overdue"]') as HTMLButtonElement).click();
    await render(fixture);
    expect(api.list).toHaveBeenLastCalledWith('org-1', expect.objectContaining({ due: undefined }));
  });

  it('hides write actions without hse:health_write', async () => {
    const { fixture, el } = setup([makeRecord()]);
    await render(fixture);
    expect(el.querySelector('[data-testid="hs-new"]')).toBeNull();
    expect(el.querySelector('[data-testid="hs-plan"]')).toBeNull();
    expect(el.querySelector('[data-testid="hs-provider-list"]')).toBeTruthy();
  });

  it('shows write actions with hse:health_write', async () => {
    const { fixture, el } = setup([makeRecord()], ['hse:health_read', 'hse:health_write']);
    await render(fixture);
    expect(el.querySelector('[data-testid="hs-new"]')).toBeTruthy();
    expect(el.querySelector('[data-testid="hs-plan"]')).toBeTruthy();
  });

  it('teaches chapter 14 on an empty register', async () => {
    const { fixture, el } = setup([]);
    await render(fixture);
    expect(el.querySelector('[data-testid="hs-empty"]')?.textContent).toContain(
      'healthSurveillance.empty.body',
    );
  });
});

describe('HsDetail', () => {
  function setup(record: HealthRecord, permissions = ['hse:health_read']) {
    const api = {
      get: vi.fn(() => of(record)),
      examinations: vi.fn(() =>
        of({
          items: [
            {
              id: 'x-1',
              examined_on: '2025-11-01',
              outcome: 'completed' as const,
              provider: null,
              note: null,
              recorded_by: { id: 'u-2', name: 'Grace' },
              created_at: '2025-11-01T10:00:00',
            },
          ],
        }),
      ),
    };
    configure(api, permissions);
    const fixture = TestBed.createComponent(HsDetail);
    fixture.componentRef.setInput('id', record.id);
    return { fixture, api, el: fixture.nativeElement as HTMLElement };
  }

  it('shows the key facts and history, a restricted-note marker but no text, no chat', async () => {
    const { fixture, el } = setup(makeRecord());
    await render(fixture);
    expect(el.textContent).toContain('Ada Lovelace');
    expect(el.textContent).toContain('HO-0001');
    expect(el.querySelector('[data-testid="hs-due-chip"]')?.textContent).toContain(
      'healthSurveillance.due.overdue',
    );
    expect(el.querySelector('[data-testid="hs-last-outcome"]')?.textContent).toContain(
      'healthSurveillance.outcome.follow_up',
    );
    expect(el.querySelector('[data-testid="hs-examinations"]')?.textContent).toContain(
      'healthSurveillance.outcome.completed',
    );
    expect(el.querySelector('[data-testid="hs-note-hidden"]')).toBeTruthy();
    expect(el.querySelector('[data-testid="hs-note-text"]')).toBeNull();
    expect(el.querySelector('app-discuss-button')).toBeNull();
    expect(el.querySelector('[data-testid="hs-record-exam"]')).toBeNull();
    expect(el.querySelector('[data-testid="hs-employee-link"]')?.getAttribute('href')).toBe(
      '/people/employees/e-1',
    );
  });

  it('shows the note in the restricted box for health_write users', async () => {
    const { fixture, el } = setup(
      makeRecord({ note: 'Book via the portal', note_restricted: false, can_edit: true }),
      ['hse:health_read', 'hse:health_write'],
    );
    await render(fixture);
    expect(el.querySelector('[data-testid="hs-note-text"]')?.textContent).toContain(
      'Book via the portal',
    );
    expect(el.querySelector('[data-testid="hs-record-exam"]')).toBeTruthy();
  });
});

describe('HsMine', () => {
  it('lists my own schedule without notes', async () => {
    const api = { mine: vi.fn(() => of({ items: [makeRecord({ note: 'secret' })] })) };
    configure(api, []);
    const fixture = TestBed.createComponent(HsMine);
    await render(fixture);
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[data-testid="hs-mine-rows"]')?.textContent).toContain(
      'healthSurveillance.exposures.noise',
    );
    expect(el.textContent).not.toContain('secret');
  });
});
