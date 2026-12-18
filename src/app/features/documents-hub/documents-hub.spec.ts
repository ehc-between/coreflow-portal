import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideZonelessChangeDetection, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  ActivatedRouteSnapshot,
  Route,
  Router,
  RouterStateSnapshot,
  UrlTree,
  provideRouter,
} from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { of, throwError } from 'rxjs';
import { APP_CONFIG } from '../../core/config/app-config';
import { DocumentSummary } from '../../core/documents/document.models';
import { DocumentsApi } from '../../core/documents/documents-api';
import { ApiService } from '../../core/http/api.service';
import { LanguageService } from '../../core/i18n/language.service';
import { LocationsApi } from '../../core/locations/locations-api';
import { ModuleService } from '../../core/modules/module.service';
import { SelectedOrgService } from '../../core/org/selected-org.service';
import { OutputsApi } from '../../core/outputs/outputs-api';
import { TasksApi } from '../../core/tasks/tasks-api';
import { WorkItem } from '../../core/tasks/task.models';
import { loc } from '../company/hub-kit/hub.testing';
import { ContextApi } from '../context/data/context-api';
import { HomeApi } from '../dashboard/data/home-api';
import { DocumentControlApi } from '../documents/data/document-control-api';
import documentsRoutes from '../documents/documents.routes';
import { resolveTypeKey, shownChoices } from './add-chooser';
import { DocumentsHub } from './documents-hub';
import { filteredListToAll } from './documents-hub.routes';
import {
  handbookCount,
  isHandbookType,
  isWaitingDocument,
  kindMatches,
  matchesQuery,
  needsAction,
  nonHandbookDocuments,
  requirementLabels,
  reviewCell,
  rowAction,
  sortDocuments,
  sortWaiting,
  waitingKind,
} from './documents-hub-data';
import { kindQuery } from './kind-redirect';

function doc(over: Partial<DocumentSummary>): DocumentSummary {
  return {
    id: over.id ?? 'd',
    type: 'policy',
    title: 'Doc',
    doc_code: 'POL-1',
    status: 'approved',
    owner_user_id: 'u',
    current_rev: 'A',
    updated_at: '2026-11-01T00:00:00',
    ...over,
  };
}

function work(over: Partial<WorkItem>): WorkItem {
  return {
    source: 'document_ack',
    id: 'w',
    title: 'Doc',
    code: null,
    status: null,
    priority: null,
    due_at: null,
    url: '/documents/d1',
    entity_type: 'document',
    entity_id: 'd1',
    module: 'documents',
    overdue: false,
    ...over,
  } as WorkItem;
}

describe('Dokumenter data', () => {
  it('keeps work procedures out, by the type flag or the default keys', () => {
    expect(isHandbookType('procedure', [])).toBe(true);
    expect(isHandbookType('process', [])).toBe(true);
    expect(isHandbookType('policy', [])).toBe(false);
    expect(isHandbookType('procedure', [{ key: 'procedure', handbook: false }])).toBe(false);
    expect(isHandbookType('plan', [{ key: 'plan', handbook: true }])).toBe(true);
    const docs = [
      doc({ id: '1', type: 'policy' }),
      doc({ id: '2', type: 'procedure' }),
      doc({ id: '3', type: 'form' }),
    ];
    expect(nonHandbookDocuments(docs, []).map((d) => d.id)).toEqual(['1']);
  });

  it('matches kinds, plans by prefix', () => {
    expect(kindMatches('policy', 'policy')).toBe(true);
    expect(kindMatches('plan_bcp', 'plan')).toBe(true);
    expect(kindMatches('planning', 'policy')).toBe(false);
  });

  it('puts documents waiting for approval first, then the soonest review', () => {
    const sorted = sortDocuments([
      doc({ id: 'a', status: 'approved', next_review_at: '2028-01-01' }),
      doc({ id: 'b', status: 'approved', next_review_at: '2027-01-01' }),
      doc({ id: 'c', status: 'in_review' }),
      doc({ id: 'd', status: 'draft' }),
    ]);
    expect(sorted.map((d) => d.id)).toEqual(['c', 'd', 'b', 'a']);
  });

  it('shows the next review as a pill when close, else the month', () => {
    const now = new Date(2026, 10, 22);
    expect(reviewCell(null, now)).toEqual({ kind: 'none' });
    expect(reviewCell('2026-11-01T12:00:00', now)).toMatchObject({ kind: 'pill', tone: 'fail' });
    expect(reviewCell('2026-11-27T12:00:00', now)).toMatchObject({
      key: 'hubs.documents.review.inDays',
      count: 5,
    });
    expect(reviewCell('2026-12-13T12:00:00', now)).toMatchObject({
      key: 'hubs.documents.review.inWeeks',
      count: 3,
    });
    expect(reviewCell('2027-03-01T12:00:00', now)).toEqual({
      kind: 'month',
      iso: '2027-03-01T12:00:00',
    });
  });

  it('dedupes requirement labels', () => {
    expect(requirementLabels(['a:1.r1', 'a:1.r2', 'b:2'], (r) => r.replace(/\.r\d$/, ''))).toEqual([
      'a:1',
      'b:2',
    ]);
    expect(requirementLabels(null, (r) => r)).toEqual([]);
  });

  it('finds document approvals and read confirmations, approvals first', () => {
    const items = [
      work({ id: '1', source: 'document_ack', lane: 'acknowledge' }),
      work({ id: '2', source: 'document_review', lane: 'review', group: 'awaiting_review' }),
      work({ id: '3', source: 'task', module: 'documents', lane: 'work', group: 'overdue' }),
      work({ id: '4', source: 'requirement_suggestions', module: 'standards', lane: 'review' }),
    ];
    const waiting = items.filter(isWaitingDocument);
    expect(waiting.map((w) => w.id)).toEqual(['1', '2']);
    expect(waitingKind(waiting[0])).toBe('acknowledge');
    expect(sortWaiting(waiting).map((w) => w.id)).toEqual(['2', '1']);
  });

  it('turns ?kind= into the list type filter, keeping the rest', () => {
    expect(kindQuery({ kind: 'plan', status: 'approved' })).toEqual({
      status: 'approved',
      type: 'plan',
    });
    expect(kindQuery({ type: 'policy' })).toBeNull();
  });
});

describe('documents routes (IA v2)', () => {
  const group = documentsRoutes[0] as Route;
  const paths = (group.children ?? []).map((r) => r.path);

  it('moves the list to all and adds the hub sub-pages', () => {
    expect(paths).toContain('all');
    expect(paths).toContain('templates');
    expect(paths).toContain('archive');
    expect(paths).toContain('waiting');
    expect(paths).not.toContain('');
    expect((group.children ?? []).find((r) => r.path === 'all')?.canActivate?.length).toBe(1);
  });

  it('still redirects a template URL to its settings page', () => {
    const tpl = documentsRoutes.find((r) => r.path === 'templates/:id');
    expect(tpl?.data?.['moduleConfigTarget']).toBe('/settings/modules/documents/templates/:id');
  });
});

describe('Dokumenter: Trenger handling and row actions (S4)', () => {
  const now = new Date(2026, 11, 18);
  const all = { draft: true, approve: true, writePolicies: true };

  it('lists overdue reviews, missing policies, approvals and reviews due soon, in that order', () => {
    const items = needsAction(
      [
        doc({ id: 'soon', title: 'Snart', next_review_at: '2027-01-05', owner_name: 'Kari' }),
        doc({ id: 'late', title: 'Sent', next_review_at: '2026-11-01', owner_name: 'Ola' }),
        doc({ id: 'far', next_review_at: '2028-01-01' }),
        doc({ id: 'wait', status: 'in_review', title: 'Venter' }),
        doc({ id: 'draft', status: 'draft' }),
        doc({ id: 'old', status: 'obsolete', next_review_at: '2020-01-01' }),
      ],
      ['information_security'],
      all,
      now,
    );
    expect(items.map((i) => i.kind)).toEqual([
      'reviewOverdue',
      'missingPolicy',
      'awaitingApproval',
      'reviewSoon',
    ]);
    expect(items[0]).toMatchObject({
      owner: 'Ola',
      due: '2026-11-01',
      overdue: true,
      tone: 'fail',
      action: 'review',
      link: ['/documents', 'late'],
    });
    expect(items[1]).toMatchObject({
      titleKey: 'context.policyKinds.information_security',
      action: 'draft',
      link: '/context/policies/new',
      query: { kind: 'information_security' },
    });
    expect(items[2].action).toBe('approve');
  });

  it('adds only the reviews of procedures, once, marked as Håndbok', () => {
    const shared = doc({ id: 'same', next_review_at: '2026-11-01' });
    const items = needsAction([shared], [], all, now, [
      shared,
      doc({ id: 'p-late', type: 'procedure', next_review_at: '2026-11-15' }),
      doc({ id: 'p-wait', type: 'procedure', status: 'in_review' }),
      doc({ id: 'p-draft', type: 'procedure', status: 'draft', next_review_at: '2020-01-01' }),
    ]);
    expect(items.map((i) => i.id)).toEqual(['review-same', 'review-p-late']);
    expect(items[0].handbook).toBeUndefined();
    expect(items[1].handbook).toBe(true);
  });

  it('offers a read-only action without the permissions', () => {
    const items = needsAction(
      [doc({ id: 'w', status: 'in_review' }), doc({ id: 'l', next_review_at: '2026-01-01' })],
      ['quality'],
      { draft: false, approve: false, writePolicies: false },
      now,
    );
    expect(items.map((i) => i.action)).toEqual(['open', 'seePolicies', 'open']);
    expect(items.find((i) => i.kind === 'missingPolicy')).toMatchObject({
      link: '/documents/all',
      query: { kind: 'policy' },
    });
  });

  it('gives each row one action by status, review date and permission', () => {
    const can = { draft: true, approve: true };
    expect(rowAction(doc({ status: 'in_review' }), can, now)).toBe('approve');
    expect(rowAction(doc({ status: 'draft' }), can, now)).toBe('continue');
    expect(rowAction(doc({ next_review_at: '2026-12-01' }), can, now)).toBe('review');
    expect(rowAction(doc({ next_review_at: '2028-01-01' }), can, now)).toBe('open');
    expect(rowAction(doc({ status: 'draft' }), { draft: false, approve: false }, now)).toBe('open');
  });

  it('matches the search on title, number, type and owner', () => {
    const d = doc({ title: 'Kvalitetspolicy', doc_code: 'POL-7', owner_name: 'Kari Nordmann' });
    expect(matchesQuery(d, 'kvalitet')).toBe(true);
    expect(matchesQuery(d, 'pol-7')).toBe(true);
    expect(matchesQuery(d, 'nordmann')).toBe(true);
    expect(matchesQuery(d, 'miljø')).toBe(false);
    expect(matchesQuery(d, '  ')).toBe(true);
  });

  it('resolves the add presets to an active org type, exact key first, then by prefix', () => {
    const types = [{ key: 'plan_bcp' }, { key: 'procedure_old', active: false }, { key: 'policy' }];
    expect(resolveTypeKey('plan', types)).toBe('plan_bcp');
    expect(resolveTypeKey('policy', [...types, { key: 'policy_x' }])).toBe('policy');
    expect(resolveTypeKey('procedure', types)).toBeNull();
    const shown = shownChoices(types);
    expect(shown.find((c) => c.key === 'plan')).toMatchObject({
      query: { type: 'plan_bcp' },
      pickType: false,
    });
    expect(shown.find((c) => c.key === 'procedure')).toMatchObject({
      query: null,
      pickType: true,
      inHandbook: false,
    });
    expect(shown.find((c) => c.key === 'external')).toMatchObject({ query: null, pickType: false });
  });

  it('counts the Håndbok documents from the types', () => {
    expect(handbookCount([])).toBeNull();
    expect(
      handbookCount([
        { key: 'procedure', document_count: 4 },
        { key: 'form', document_count: 2 },
        { key: 'policy', document_count: 9 },
      ]),
    ).toBe(6);
  });
});

interface HubSetup {
  readonly docs?: DocumentSummary[];
  readonly permissions?: string[];
  readonly missing?: string[];
  readonly search?: ReturnType<typeof vi.fn>;
  readonly fail?: boolean;
  /** The `handbook=true` answer (procedures). */
  readonly procedures?: DocumentSummary[];
  readonly proceduresFail?: boolean;
}

async function renderHub(setup: HubSetup = {}) {
  const get = vi.fn((_url: string, options?: { params?: Record<string, string> }) => {
    if (options?.params?.['handbook'] === 'true') {
      return setup.proceduresFail
        ? throwError(() => new Error('boom'))
        : of(setup.procedures ?? []);
    }
    return setup.fail ? throwError(() => new Error('boom')) : of(setup.docs ?? []);
  });
  const search = setup.search ?? vi.fn(() => of([]));
  const overview = vi.fn(() => of({ policy_kinds_missing: setup.missing ?? [] }));
  TestBed.configureTestingModule({
    imports: [TranslocoTestingModule.forRoot({ langs: { en: {} } })],
    providers: [
      provideZonelessChangeDetection(),
      provideRouter([]),
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: APP_CONFIG, useValue: { apiBaseUrl: '/api' } },
      { provide: ApiService, useValue: { get } },
      { provide: DocumentsApi, useValue: { search } },
      { provide: ContextApi, useValue: { overview } },
      {
        provide: LocationsApi,
        useValue: {
          counts: vi.fn(() =>
            of({
              items: [
                loc('documents.templates', 4),
                loc('documents.external', 6),
                loc('continuity.plans', 2),
              ],
              generated_at: '',
            }),
          ),
        },
      },
      { provide: HomeApi, useValue: { nextActions: vi.fn(() => of({ items: [] })) } },
      {
        provide: DocumentControlApi,
        useValue: {
          listTypes: vi.fn(() =>
            of([
              { key: 'policy', name: 'Policy', document_count: 2 },
              { key: 'procedure', name: 'Prosedyre', document_count: 5 },
            ]),
          ),
        },
      },
      { provide: OutputsApi, useValue: { generated: vi.fn(() => of({ items: [], total: 27 })) } },
      {
        provide: TasksApi,
        useValue: {
          myWork: vi.fn(() =>
            of({
              items: [
                work({ id: '1', lane: 'acknowledge' }),
                work({ id: '2', source: 'task', lane: 'work' }),
              ],
            }),
          ),
        },
      },
      { provide: ModuleService, useValue: { isEnabled: () => true } },
      {
        provide: SelectedOrgService,
        useValue: {
          currentOrgId: signal('org-1'),
          currentOrg: signal({
            id: 'org-1',
            name: 'Acme',
            roles: [],
            permissions: setup.permissions ?? [
              'documents:read',
              'documents:draft',
              'documents:approve',
              'context:read',
              'context:write',
            ],
          }),
        },
      },
      {
        provide: LanguageService,
        useValue: { active: signal('nb'), locale: signal('nb'), translate: (k: string) => k },
      },
    ],
  });
  const fixture = TestBed.createComponent(DocumentsHub);
  fixture.detectChanges();
  await fixture.whenStable();
  return { fixture, el: fixture.nativeElement as HTMLElement, get, search, overview };
}

const POLICY_DOCS = [
  doc({
    id: 'p1',
    type: 'policy',
    title: 'Kvalitetspolicy',
    status: 'in_review',
    type_name: 'Policy',
  }),
  doc({
    id: 'p2',
    type: 'policy',
    title: 'Personvern',
    type_name: 'Policy',
    owner_name: 'Kari',
    requirement_links: { confirmed: 1, suggested: 0, refs: ['gdpr-2016:30.r1'] },
  }),
  doc({ id: 'pl', type: 'plan', title: 'Plan', type_name: 'Plan' }),
  doc({ id: 'pr', type: 'procedure', title: 'Prosedyre', type_name: 'Prosedyre' }),
];

describe('DocumentsHub', () => {
  it('shows the purpose doors and the non-procedure documents with one action each', async () => {
    const { el, get } = await renderHub({ docs: POLICY_DOCS });

    expect(get).toHaveBeenCalledWith('v1/orgs/org-1/documents', { params: { handbook: 'false' } });
    const count = (key: string) =>
      el.querySelector(`[data-key="${key}"] [data-testid="hub-tile-count"]`)?.textContent?.trim();
    expect(count('policies')).toBe('2');
    expect(count('procedures')).toBe('5');
    expect(count('plans')).toBe('1');
    expect(count('templates')).toBe('4');
    expect(count('external')).toBe('6');
    expect(count('archive')).toBe('27');
    expect(el.querySelector('[data-key="policies"]')?.getAttribute('href')).toBe(
      '/documents/all?kind=policy',
    );
    expect(el.querySelector('[data-key="procedures"]')?.getAttribute('href')).toBe('/handbook');
    expect(el.querySelector('[data-testid="documents-waiting-link"]')?.textContent).toContain(
      'hubs.documents.needs.waiting',
    );

    const rows = [...el.querySelectorAll('[data-testid="documents-row"]')];
    expect(rows.map((r) => r.querySelector('a')?.textContent?.trim())).toEqual([
      'Kvalitetspolicy',
      'Personvern',
      'Plan',
    ]);
    expect(rows[0].querySelector('[data-testid="documents-row-action"]')?.textContent).toContain(
      'hubs.documents.rowAction.approve',
    );
    expect(rows[1].textContent).toContain('Kari');
    expect(el.querySelector('[data-testid="documents-other-plans"]')?.textContent).toContain(
      'hubs.documents.continuityPlans',
    );
    // Policies live here; Bedriften is linked back.
    expect(el.querySelector('[data-testid="documents-policy-home"] a')?.getAttribute('href')).toBe(
      '/company',
    );
    // Retired documents are kept apart from the finished-reports archive.
    expect(el.querySelector('[data-testid="documents-retired"]')?.getAttribute('href')).toBe(
      '/documents/all?status=obsolete',
    );
    // Vis krav is off by default: no requirement chips on the hub.
    expect(el.querySelector('[data-testid="req-pills"]')).toBeNull();
  });

  it('opens "Hva vil du legge til?" with plain choices that route to the right type', async () => {
    const { fixture, el } = await renderHub({ docs: POLICY_DOCS });
    const add = el.querySelector<HTMLButtonElement>('[data-testid="documents-new"]')!;
    expect(add.getAttribute('aria-expanded')).toBe('false');
    // aria-controls only points at the panel while it exists.
    expect(add.hasAttribute('aria-controls')).toBe(false);
    add.click();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(add.getAttribute('aria-expanded')).toBe('true');
    expect(el.querySelector(`#${add.getAttribute('aria-controls')}`)).not.toBeNull();
    const choice = (key: string) =>
      el.querySelector(`[data-testid="documents-add-choice"][data-key="${key}"]`);
    expect(el.querySelectorAll('[data-testid="documents-add-choice"]').length).toBe(6);
    // The org has policy and procedure types (mock), but no plan type.
    expect(choice('policy')?.getAttribute('href')).toBe('/documents/new?type=policy');
    expect(choice('procedure')?.getAttribute('href')).toBe('/documents/new?type=procedure');
    expect(
      choice('procedure')?.querySelector('[data-testid="documents-add-handbook"]'),
    ).not.toBeNull();
    expect(choice('policy')?.querySelector('[data-testid="documents-add-handbook"]')).toBeNull();
    expect(choice('plan')?.getAttribute('href')).toBe('/documents/new');
    expect(choice('plan')?.querySelector('[data-testid="documents-add-pick-type"]')).not.toBeNull();
    expect(choice('external')?.getAttribute('href')).toBe('/documents/external/new');
    expect(choice('template')?.getAttribute('href')).toBe('/documents/templates');

    el.querySelector<HTMLButtonElement>('[data-testid="documents-add-close"]')!.click();
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="documents-add-chooser"]')).toBeNull();
  });

  it('lists what needs action with why, owner, due date and one action', async () => {
    const { el, overview } = await renderHub({
      docs: [
        doc({ id: 'late', title: 'Sent', next_review_at: '2020-01-01', owner_name: 'Ola' }),
        doc({ id: 'w', title: 'Venter', status: 'in_review' }),
      ],
      missing: ['quality'],
    });
    expect(overview).toHaveBeenCalledWith('org-1');
    const needs = [...el.querySelectorAll('[data-testid="documents-need"]')];
    expect(needs.map((n) => n.getAttribute('data-kind'))).toEqual([
      'reviewOverdue',
      'missingPolicy',
      'awaitingApproval',
    ]);
    expect(needs[0].textContent).toContain('Sent');
    expect(needs[0].textContent).toContain('hubs.documents.needs.why.reviewOverdue');
    expect(needs[0].textContent).toContain('hubs.documents.needs.owner');
    expect(needs[0].textContent).toContain('hubs.documents.needs.due');
    expect(needs[1].querySelector('a')?.getAttribute('href')).toBe(
      '/context/policies/new?kind=quality',
    );
    // A missing policy has no owner or due date yet: no meta line.
    expect(needs[1].querySelector('[data-testid="documents-need-meta"]')).toBeNull();
    expect(needs[0].querySelector('[data-testid="documents-need-meta"]')).not.toBeNull();
    // Procedures are followed up in Håndbok; the section says so.
    expect(
      el.querySelector('[data-testid="documents-needs-handbook"] a')?.getAttribute('href'),
    ).toBe('/handbook');
    expect(el.querySelector('[data-testid="documents-all-current"]')).toBeNull();
  });

  it('includes overdue and due-soon procedure reviews from Håndbok, marked as such', async () => {
    const soon = new Date();
    soon.setDate(soon.getDate() + 10);
    const { el, get } = await renderHub({
      docs: [doc({ id: 'pol', title: 'Policy', next_review_at: '2099-01-01' })],
      procedures: [
        doc({ id: 'pr1', type: 'procedure', title: 'Innkjøp', next_review_at: '2020-01-01' }),
        doc({
          id: 'pr2',
          type: 'procedure',
          title: 'Mottak',
          next_review_at: soon.toISOString().slice(0, 10),
        }),
        doc({ id: 'pr3', type: 'procedure', title: 'Langt fram', next_review_at: '2099-01-01' }),
        // An old backend ignoring handbook=true: a non-procedure is not listed from here.
        doc({ id: 'pol2', type: 'policy', title: 'Annen policy', next_review_at: '2020-01-01' }),
      ],
    });
    expect(get).toHaveBeenCalledWith('v1/orgs/org-1/documents', { params: { handbook: 'true' } });
    const needs = [...el.querySelectorAll('[data-testid="documents-need"]')];
    expect(needs.map((n) => n.querySelector('p')?.textContent?.trim())).toEqual([
      'Innkjøp',
      'Mottak',
    ]);
    expect(needs.map((n) => n.getAttribute('data-kind'))).toEqual(['reviewOverdue', 'reviewSoon']);
    expect(needs[0].querySelector('[data-testid="documents-need-handbook"]')).not.toBeNull();
    expect(needs[0].querySelector('a')?.getAttribute('href')).toBe('/documents/pr1');
    expect(el.querySelector('[data-testid="documents-all-current"]')).toBeNull();
    // Procedures never enter the documents table (Håndbok owns them).
    const rows = [...el.querySelectorAll('[data-testid="documents-row"]')];
    expect(rows.map((r) => r.querySelector('a')?.textContent?.trim())).toEqual(['Policy']);
  });

  it('keeps the rest of the section and notes it when the procedures do not load', async () => {
    const { el } = await renderHub({
      docs: [
        doc({ id: 'late', title: 'Sent', next_review_at: '2020-01-01' }),
        doc({ id: 'ok', title: 'OK', next_review_at: '2099-01-01' }),
      ],
      proceduresFail: true,
    });
    expect(el.querySelector('app-error-state')).toBeNull();
    expect(el.querySelectorAll('[data-testid="documents-need"]').length).toBe(1);
    expect(el.querySelector('[data-testid="documents-needs-procedures-failed"]')).not.toBeNull();
    expect(
      el.querySelector('[data-testid="documents-needs-handbook"] a')?.getAttribute('href'),
    ).toBe('/handbook');
  });

  it('does not claim everything is current when the procedures could not be checked', async () => {
    const { el } = await renderHub({
      docs: [doc({ id: 'ok', next_review_at: '2099-01-01' })],
      proceduresFail: true,
    });
    expect(el.querySelector('[data-testid="documents-all-current"]')).toBeNull();
    expect(el.querySelector('[data-testid="documents-needs-procedures-failed"]')).not.toBeNull();
  });

  it('says everything is current when nothing needs action', async () => {
    const { el } = await renderHub({ docs: [doc({ id: 'ok', next_review_at: '2099-01-01' })] });
    expect(el.querySelector('[data-testid="documents-need"]')).toBeNull();
    expect(el.querySelector('[data-testid="documents-all-current"]')).not.toBeNull();
  });

  it('shows missing policies even before the first document (incomplete, not empty)', async () => {
    const { el } = await renderHub({ docs: [], missing: ['quality'] });
    expect(el.querySelectorAll('[data-testid="documents-need"]').length).toBe(1);
    expect(el.querySelector('app-empty-state')).not.toBeNull();
    expect(el.querySelector('[data-testid="documents-all-current"]')).toBeNull();
  });

  it('shows an error state with retry when the documents do not load', async () => {
    const { el } = await renderHub({ fail: true });
    expect(el.querySelector('app-error-state')).not.toBeNull();
    expect(el.querySelector('[data-testid="documents-table"]')).toBeNull();
  });

  it('searches titles at once and adds the content hits not already shown', async () => {
    vi.useFakeTimers();
    try {
      const search = vi.fn(() =>
        of([
          {
            id: 'p2',
            title: 'Personvern',
            doc_code: 'POL-1',
            status: 'approved',
            type: 'policy',
            snippet: '',
          },
          {
            id: 'pr',
            title: 'Prosedyre for innkjøp',
            doc_code: 'PRO-1',
            status: 'approved',
            type: 'procedure',
            snippet: 'leverandør',
          },
        ]),
      );
      const { fixture, el } = await renderHub({ docs: POLICY_DOCS, search });
      const input = el.querySelector<HTMLInputElement>('[data-testid="documents-search"]')!;
      input.value = 'person';
      input.dispatchEvent(new Event('input'));
      fixture.detectChanges();

      const hits = () =>
        [...el.querySelectorAll('[data-testid="documents-search-hit"]')].map((h) =>
          h.querySelector('b')?.textContent?.trim(),
        );
      expect(hits()).toEqual(['Personvern']);
      expect(el.querySelector('[data-testid="documents-needs"]')).toBeNull();

      vi.advanceTimersByTime(300);
      fixture.detectChanges();
      expect(search).toHaveBeenCalledWith('org-1', 'person');
      // Local matches stay first; the server adds what they lack, without duplicates.
      expect(hits()).toEqual(['Personvern', 'Prosedyre for innkjøp']);
      expect(el.querySelector('[data-testid="documents-search-count"]')?.textContent).toContain(
        'hubs.documents.search.count',
      );

      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      fixture.detectChanges();
      expect(el.querySelector('[data-testid="documents-search-results"]')).toBeNull();
      // The live region stays in the DOM, empty, when no search is active.
      expect(el.querySelector('[data-testid="documents-search-count"]')?.textContent?.trim()).toBe(
        '',
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps local word-part matches when the whole-word content search finds nothing', async () => {
    vi.useFakeTimers();
    try {
      const { fixture, el } = await renderHub({ docs: POLICY_DOCS });
      const input = el.querySelector<HTMLInputElement>('[data-testid="documents-search"]')!;
      input.value = 'Kval';
      input.dispatchEvent(new Event('input'));
      vi.advanceTimersByTime(300);
      fixture.detectChanges();
      expect(el.querySelectorAll('[data-testid="documents-search-hit"]').length).toBe(1);
      expect(
        el.querySelector('[data-testid="documents-search-results"] app-empty-state'),
      ).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('never stays busy when a query returns to the previous one within the debounce', async () => {
    vi.useFakeTimers();
    try {
      const search = vi.fn(() => of([]));
      const { fixture, el } = await renderHub({ docs: POLICY_DOCS, search });
      const input = el.querySelector<HTMLInputElement>('[data-testid="documents-search"]')!;
      const type = (value: string) => {
        input.value = value;
        input.dispatchEvent(new Event('input'));
      };
      const results = () => el.querySelector('[data-testid="documents-search-results"]')!;

      type('zz');
      vi.advanceTimersByTime(300);
      type('zzq');
      vi.advanceTimersByTime(100);
      type('zz');
      vi.advanceTimersByTime(300);
      fixture.detectChanges();

      expect(search).toHaveBeenCalledTimes(2);
      expect(results().querySelector('app-loading-state')).toBeNull();
      expect(results().querySelector('app-empty-state')).not.toBeNull();

      // A trailing space is the same query: no reset, no new request.
      type('zz ');
      vi.advanceTimersByTime(300);
      fixture.detectChanges();
      expect(search).toHaveBeenCalledTimes(2);
      expect(results().querySelector('app-loading-state')).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('neither asks for nor shows documents without read access', async () => {
    const { el, get } = await renderHub({
      docs: [doc({ id: 'p1', type: 'policy', title: 'Kvalitetspolicy' })],
      permissions: [],
    });
    expect(get).not.toHaveBeenCalled();
    expect(el.querySelector('app-error-state')).toBeNull();
    expect(el.querySelector('[data-key="policies"]')).toBeNull();
    expect(el.querySelector('[data-testid="documents-new"]')).toBeNull();
    expect(el.querySelector('[data-testid="documents-search"]')).toBeNull();
  });
});

describe('the hub route', () => {
  const run = (queryParams: Record<string, string>) => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    return TestBed.runInInjectionContext(() =>
      filteredListToAll(
        { queryParams, fragment: null } as unknown as ActivatedRouteSnapshot,
        {} as RouterStateSnapshot,
      ),
    );
  };

  it('opens the hub without a query', () => {
    expect(run({})).toBe(true);
  });

  it('sends a filtered old list link to the list, filters kept', () => {
    const result = run({ customer_id: 'c-1', status: 'approved' });
    expect(TestBed.inject(Router).serializeUrl(result as UrlTree)).toBe(
      '/documents/all?customer_id=c-1&status=approved',
    );
  });
});
