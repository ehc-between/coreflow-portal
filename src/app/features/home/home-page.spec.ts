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
      of({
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
            roles: [],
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
    expect(todoApi.list).toHaveBeenCalledWith('org-1', 'all', 'en', { limit: 10 });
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
});
