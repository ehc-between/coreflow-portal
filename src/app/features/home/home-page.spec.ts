import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideZonelessChangeDetection, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { of, throwError } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { ModuleService } from '../../core/modules/module.service';
import { InboxService } from '../../core/notifications/inbox.service';
import { NotificationService } from '../../core/notifications/notification.service';
import { SelectedOrgService } from '../../core/org/selected-org.service';
import { PackageFlags, PackagesState } from '../../core/packages/packages.models';
import { PackagesStore } from '../../core/packages/packages.store';
import { TodoApi } from '../../core/todo/todo-api';
import { TodoCountStore } from '../../core/todo/todo-count.store';
import { TodoList } from '../../core/todo/todo.models';
import {
  makeCounts,
  makeSuggestion,
  makeTodoItem,
  makeTodoList,
} from '../../core/todo/todo.testing';
import { HomeApi } from '../dashboard/data/home-api';
import { HomeResponse } from '../dashboard/data/home.models';
import { makeHome } from '../dashboard/data/home.testing';
import { OversiktApi } from './data/oversikt-api';
import { HomePage } from './home-page';

const PERMS = [
  'reports:read',
  'suppliers:write',
  'documents:draft',
  'hse:read',
  'hse:write',
  'assets:write',
];

const FEED = makeTodoList(
  [
    makeTodoItem({ id: 'task:1', title: 'Første', overdue: true, days: -3, due: '2026-12-11' }),
    makeTodoItem({ id: 'task:2', title: 'Andre' }),
    makeSuggestion('gap.x'),
    ...[3, 4, 5, 6].map((n) => makeSuggestion(`s${n}`)),
  ],
  { counts: makeCounts({ all: 9, suggestions: 7 }) },
);

function packages(flags: Partial<PackageFlags>, standards: string[]): Partial<PackagesState> {
  return {
    standards: standards as PackagesState['standards'],
    flags: {
      ohs: false,
      q: false,
      env: false,
      sec: false,
      nis: false,
      gdpr: false,
      ai: false,
      any: true,
      rekruttering: false,
      kontrakter: false,
      ...flags,
    },
    catalogue: standards.map((key) => ({
      key,
      frameworks: [key],
    })) as unknown as PackagesState['catalogue'],
  };
}

function setup(
  opts: {
    home?: HomeResponse | 'error';
    feed?: TodoList | 'error';
    permissions?: string[];
    pkg?: Partial<PackagesState> | null;
    calendar?: 'error' | 'empty';
    roles?: string[];
  } = {},
) {
  const home = opts.home ?? makeHome();
  const homeApi = {
    home: vi.fn(() => (home === 'error' ? throwError(() => new Error('down')) : of(home))),
    dismiss: vi.fn(() => of(undefined)),
  };
  const todoApi = {
    list: vi.fn(() =>
      opts.feed === 'error' ? throwError(() => new Error('down')) : of(opts.feed ?? FEED),
    ),
    act: vi.fn(() => of({ item: makeTodoItem({ done: true }), done: true, undo: null })),
  };
  const oversikt = {
    deadlines: vi.fn(() =>
      opts.calendar === 'error'
        ? throwError(() => new Error('down'))
        : opts.calendar === 'empty'
          ? of({ items: [] })
          : of({
              items: [
                {
                  entity_id: 'c1',
                  title: 'Kontrakt med Fjord Cloud fornyes',
                  code: null,
                  due_at: '2026-12-27T09:00:00',
                  url: '/contracts/c1',
                  overdue: false,
                  state: 'due_soon',
                  label_key: null,
                  owner: { name: 'Erik Larsen' },
                },
              ],
            }),
    ),
    hseOverview: vi.fn(() =>
      of({
        getting_started: {
          steps: [
            { key: 'first_sja', done: true, url: '/hse/sja/new' },
            { key: 'plan_safety_round', done: false, url: '/hse/safety-rounds' },
          ],
        },
      }),
    ),
  };
  const pkg = opts.pkg === undefined ? packages({ sec: true }, ['iso27001']) : opts.pkg;
  const toasts = { success: vi.fn(), info: vi.fn(), error: vi.fn() };
  const countStore = { setFromList: vi.fn(), refresh: vi.fn(), count: signal(null) };
  TestBed.configureTestingModule({
    imports: [HomePage, TranslocoTestingModule.forRoot({ langs: { en: {} } })],
    providers: [
      provideZonelessChangeDetection(),
      provideRouter([]),
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: HomeApi, useValue: homeApi },
      { provide: TodoApi, useValue: todoApi },
      { provide: OversiktApi, useValue: oversikt },
      { provide: TodoCountStore, useValue: countStore },
      { provide: InboxService, useValue: { refresh: vi.fn() } },
      {
        provide: PackagesStore,
        useValue: { state: signal(pkg), flags: signal(pkg?.flags ?? null) },
      },
      {
        provide: AuthService,
        useValue: {
          user: () => ({ id: 'u-1', full_name: 'Kari Nordmann' }),
          isAuthenticated: () => true,
        },
      },
      {
        provide: SelectedOrgService,
        useValue: {
          currentOrgId: signal('org-1'),
          currentOrg: signal({
            id: 'org-1',
            name: 'Acme',
            roles: opts.roles ?? [],
            permissions: opts.permissions ?? PERMS,
          }),
        },
      },
      {
        provide: ModuleService,
        useValue: { isEnabled: () => true, loaded: () => true, ensureLoaded: () => of(true) },
      },
      { provide: NotificationService, useValue: toasts },
    ],
  });
  const fixture = TestBed.createComponent(HomePage);
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  const render = async () => {
    await fixture.whenStable();
    fixture.detectChanges();
  };
  return { fixture, el, homeApi, todoApi, oversikt, toasts, render };
}

const q = (el: HTMLElement, id: string) => el.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const qa = (el: HTMLElement, id: string) =>
  el.querySelectorAll<HTMLElement>(`[data-testid="${id}"]`);

describe('HomePage (Oversikt)', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('greets the user and names the count and the most important thing', async () => {
    const { el, todoApi, render } = setup();
    await render();
    expect(todoApi.list).toHaveBeenCalledWith('org-1', 'all', 'en', { limit: 20 });
    expect(q(el, 'home-greeting')?.textContent).toContain('home.oversikt.greeting.');
    const summary = q(el, 'home-summary')!.textContent!;
    expect(summary).toContain('home.oversikt.summaryTodo.many');
    expect(summary).toContain('home.oversikt.summaryTodo.top');
  });

  it('says so when there is nothing to do', async () => {
    const { el, render } = setup({
      feed: makeTodoList([], { counts: makeCounts({ all: 0, suggestions: 0 }) }),
    });
    await render();
    expect(q(el, 'home-summary')?.textContent).toContain('home.oversikt.summaryTodo.none');
    expect(q(el, 'home-todo-empty')).not.toBeNull();
    expect(q(el, 'home-all-work')).toBeNull();
  });

  it('has Meld avvik as the primary action, Meld hendelse for security orgs', async () => {
    const it = setup({ pkg: packages({ sec: true }, ['iso27001']) });
    await it.render();
    expect(q(it.el, 'home-primary')?.textContent).toContain('home.oversikt.primary.incident');
    expect(q(it.el, 'home-primary')?.getAttribute('href')).toBe('/speak-up');
    TestBed.resetTestingModule();
    const ohs = setup({ pkg: packages({ ohs: true, sec: true }, ['iso45001', 'iso27001']) });
    await ohs.render();
    expect(q(ohs.el, 'home-primary')?.textContent).toContain('home.oversikt.primary.deviation');
  });

  it('shows the top five of Å gjøre, work first, and links to the full list', async () => {
    const { el, render } = setup();
    await render();
    const rows = qa(el, 'todo-row');
    expect(rows).toHaveLength(5);
    expect(rows[0].textContent).toContain('Første');
    expect(rows[1].textContent).toContain('Andre');
    const all = q(el, 'home-all-work')!;
    expect(all.getAttribute('href')).toBe('/todo');
    expect(all.textContent).toContain('home.oversikt.todoCard.seeAll');
  });

  it('runs a row command from the card', async () => {
    const { el, todoApi, toasts, render } = setup();
    await render();
    q(el, 'home-todo-list')!
      .querySelector<HTMLElement>('button[data-testid="todo-action"]')!
      .click();
    await render();
    expect(todoApi.act).toHaveBeenCalledWith('org-1', 'task:1', 'complete');
    expect(toasts.success).toHaveBeenCalledWith('todo.toasts.complete', undefined, undefined);
  });

  it('shows one ring per Grunnpakke and chosen standard, and what is missing on click', async () => {
    const { el, render } = setup();
    await render();
    expect(q(el, 'home-ring-base')).not.toBeNull();
    const ring = q(el, 'home-ring-iso27001')!;
    expect(ring.textContent).toContain('home.oversikt.status.names.iso27001');
    expect(ring.getAttribute('aria-expanded')).toBe('false');
    ring.click();
    await render();
    expect(ring.getAttribute('aria-expanded')).toBe('true');
    const missing = qa(el, 'home-ring-missing');
    expect(missing).toHaveLength(1);
    expect(missing[0].getAttribute('href')).toBe('/standards/iso27001-2022/clauses/6.2');
    q(el, 'home-ring-base')!.click();
    await render();
    expect(q(el, 'home-ring-panel')?.textContent).toContain(
      'home.oversikt.status.baseSteps.plan_safety_round',
    );
  });

  it('falls back to the target standards without packages, and hides the strip for employees', async () => {
    const fallback = setup({ pkg: null, permissions: ['reports:read'] });
    await fallback.render();
    expect(q(fallback.el, 'home-ring-iso27001')).not.toBeNull();
    expect(q(fallback.el, 'home-ring-base')).toBeNull();
    TestBed.resetTestingModule();
    const employee = setup({
      home: makeHome({ workspace: { key: 'employee', source: 'role', roles: [] } }),
    });
    await employee.render();
    expect(q(employee.el, 'home-status')).toBeNull();
  });

  it('lists the next deadlines of the annual cycle', async () => {
    const { el, oversikt, render } = setup();
    await render();
    expect(oversikt.deadlines).toHaveBeenCalled();
    expect(qa(el, 'home-deadline')).toHaveLength(1);
    expect(q(el, 'home-deadlines')?.textContent).toContain('home.oversikt.annual.hint');
  });

  it('shows four shortcuts that follow the standards', async () => {
    const { el, render } = setup({
      pkg: packages({ ohs: true, sec: true }, ['iso45001', 'iso27001']),
    });
    await render();
    const tiles = [...q(el, 'home-quick')!.querySelectorAll('a')];
    expect(tiles).toHaveLength(4);
    expect(tiles[0].getAttribute('href')).toBe('/hse/sja/new');
    expect(tiles[1].getAttribute('href')).toBe('/assets/new');
  });

  it('shows an error state with retry when the feed fails', async () => {
    const { el, render } = setup({ feed: 'error' });
    await render();
    expect(q(el, 'home-todo')!.querySelector('app-error-state')).not.toBeNull();
  });

  it('keeps learning out of Gjør nå and later deadlines in Kommende frister', async () => {
    const feed = makeTodoList(
      [
        makeTodoItem({ id: 'task:now', title: 'Nå', days: 0, due: '2026-12-18' }),
        makeTodoItem({
          id: 'task:later',
          title: 'Senere',
          days: 9,
          due: '2026-12-27',
          entity: { type: 'task', id: 'later' },
        }),
        makeTodoItem({
          id: 'training_due:c1',
          source: 'training_due',
          lane: 'training',
          title: 'Brannvern',
        }),
      ],
      { counts: makeCounts({ all: 3, suggestions: 0, overdue: 0 }) },
    );
    const { el, render } = setup({ feed });
    await render();
    const now = q(el, 'home-todo-list')!.textContent!;
    expect(now).toContain('Nå');
    expect(now).not.toContain('Senere');
    expect(now).not.toContain('Brannvern');
    // Every Gjør nå row names its owner and its due date.
    expect(q(el, 'todo-who')?.textContent).toContain('todo.who.you');
    expect(q(el, 'todo-due')?.textContent).toContain('todo.due.today');
    const deadlines = qa(el, 'home-deadline');
    expect(deadlines).toHaveLength(2);
    expect(deadlines[0].textContent).toContain('Senere');
    expect(deadlines[1].textContent).toContain('Kontrakt med Fjord Cloud');
    expect(deadlines[1].textContent).toContain('home.oversikt.deadlines.owner');
    expect(q(el, 'home-learning')?.textContent).toContain('Brannvern');
    expect(q(el, 'home-learning')?.textContent).toContain('home.start.learning.title');
  });

  it('flags overdue work and links to the overdue filter', async () => {
    const { el, render } = setup({
      feed: makeTodoList([makeTodoItem({ overdue: true, days: -3 })], {
        counts: makeCounts({ all: 1, suggestions: 0, overdue: 1 }),
      }),
    });
    await render();
    const banner = q(el, 'home-overdue')!;
    expect(banner.textContent).toContain('home.start.now.overdueOne');
    expect(banner.getAttribute('href')).toBe('/todo?filter=overdue');
  });

  it('says all is done when nothing is open or coming up', async () => {
    const { el, render } = setup({
      feed: makeTodoList([], { counts: makeCounts({ all: 0, suggestions: 0, overdue: 0 }) }),
      calendar: 'empty',
    });
    await render();
    expect(q(el, 'home-todo-done')?.textContent).toContain('home.start.now.allDone');
    expect(q(el, 'home-deadlines-empty')).not.toBeNull();
  });

  it('keeps the feed when the calendar fails, with a retry', async () => {
    const { el, oversikt, render } = setup({ calendar: 'error' });
    await render();
    expect(q(el, 'home-deadlines-error')).not.toBeNull();
    expect(q(el, 'home-todo-list')).not.toBeNull();
    q(el, 'home-deadlines-error')!.querySelector('button')!.click();
    expect(oversikt.deadlines).toHaveBeenCalledTimes(2);
  });

  it('links each missing count to the list of missing requirements', async () => {
    const { el, render } = setup();
    await render();
    const count = q(el, 'home-ring-count-iso27001')!;
    expect(count.getAttribute('href')).toBe('/standards/gaps/iso27001-2022');
    expect(count.textContent).toContain('home.oversikt.status.missing');
    // The one full status view is Rapporter › Status.
    expect(q(el, 'home-status-all')?.getAttribute('href')).toBe('/reports/status');
  });

  it('says so when the coverage cannot be loaded, and retries', async () => {
    const { el, homeApi, render } = setup({ home: 'error', roles: ['admin'] });
    await render();
    const error = q(el, 'home-status-error')!;
    expect(error).not.toBeNull();
    error.querySelector('button')!.click();
    expect(homeApi.home).toHaveBeenCalledTimes(2);
  });

  it('shows no coverage placeholder or error to an employee', async () => {
    const { el, render } = setup({ home: 'error', roles: ['member'] });
    await render();
    expect(q(el, 'home-status')).toBeNull();
  });

  it('keeps an overdue course in Gjør nå and counts it in the overdue banner', async () => {
    const course = (id: string, over: boolean) =>
      makeTodoItem({
        id: `training_due:${id}`,
        source: 'training_due',
        lane: 'training',
        title: `Kurs ${id}`,
        overdue: over,
        days: over ? -2 : null,
      });
    const { el, render } = setup({
      feed: makeTodoList([course('a', true), course('b', true), course('c', false)], {
        counts: makeCounts({ all: 3, suggestions: 0, overdue: 2 }),
      }),
    });
    await render();
    const now = q(el, 'home-todo-list')!.textContent!;
    expect(now).toContain('Kurs a');
    expect(now).toContain('Kurs b');
    expect(q(el, 'home-overdue')?.textContent).toContain('home.start.now.overdue');
    expect(q(el, 'home-learning')?.textContent).toContain('Kurs c');
    expect(q(el, 'home-learning-all')?.getAttribute('href')).toBe('/todo');
  });

  it('shows the journey next step with why and the evidence it still needs', async () => {
    const base = makeHome();
    const home = makeHome({
      journeys: [
        {
          ...base.journeys[0],
          next_step: {
            ...base.journeys[0].next_step!,
            needs_link: false,
            body: 'Objectives show the system works.',
            requirement_refs: ['iso27001:6.2'],
            evidence: 'No objectives registered yet',
            action_label: 'Add an objective',
            url: '/objectives/new',
          },
        },
      ],
    });
    const { el, render } = setup({ home });
    await render();
    const card = q(el, 'home-journey')!;
    expect(card.textContent).toContain('Set security objectives');
    expect(q(el, 'home-journey-why')?.textContent).toContain('Objectives show the system works.');
    expect(q(el, 'home-journey-evidence')?.textContent).toContain('No objectives registered yet');
    const action = q(el, 'home-journey-action')!;
    expect(action.textContent).toContain('Add an objective');
    expect(action.getAttribute('href')).toBe('/objectives/new');
    // Requirement chips only with "Vis krav".
    expect(q(el, 'home-journey-refs')).toBeNull();
  });
});
