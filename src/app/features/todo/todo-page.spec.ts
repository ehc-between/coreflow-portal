import { provideZonelessChangeDetection, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { BehaviorSubject, NEVER, Observable, of, throwError } from 'rxjs';
import { InboxService } from '../../core/notifications/inbox.service';
import {
  NotificationAction,
  NotificationService,
} from '../../core/notifications/notification.service';
import { SelectedOrgService } from '../../core/org/selected-org.service';
import { TodoApi } from '../../core/todo/todo-api';
import { TodoCountStore } from '../../core/todo/todo-count.store';
import { TodoFilter, TodoList } from '../../core/todo/todo.models';
import {
  makeCounts,
  makeSuggestion,
  makeTodoItem,
  makeTodoList,
} from '../../core/todo/todo.testing';
import { HomeApi } from '../dashboard/data/home-api';
import { TodoPage } from './todo-page';

const ACK = makeTodoItem({
  id: 'document_ack:d-1',
  source: 'document_ack',
  type: 'lesebekreftelse',
  title: 'Håndbok',
  waiting_on_me: true,
  lane: 'acknowledge',
  action: {
    key: 'acknowledge',
    label_key: 'todo:actions.acknowledge',
    kind: 'command',
    command: 'acknowledge',
    method: 'POST',
    href: '/documents/d-1',
  },
  link: '/documents/d-1',
});
const MESSAGE = (n: number) =>
  makeTodoItem({
    id: `notification:n-${n}`,
    source: 'notification',
    type: 'melding',
    title: null,
    title_key: 'notifications.fallback',
    lane: 'messages',
    link: null,
    action: {
      key: 'mark_read',
      label_key: 'todo:actions.mark_read',
      kind: 'command',
      command: 'mark_read',
      method: 'POST',
      href: null,
    },
  });

function setup(
  opts: {
    filter?: string;
    lists?: Partial<Record<TodoFilter, TodoList | 'error' | 'pending'>>;
  } = {},
) {
  const lists: Partial<Record<TodoFilter, TodoList | 'error' | 'pending'>> = {
    all: makeTodoList([
      makeTodoItem({ overdue: true, days: -2, due: '2026-12-12' }),
      ACK,
      makeSuggestion('gap.a'),
    ]),
    messages: makeTodoList([MESSAGE(1), MESSAGE(2), MESSAGE(3), MESSAGE(4)], {
      filter: 'messages',
    }),
    done_today: makeTodoList([], { filter: 'done_today' }),
    ...opts.lists,
  };
  const api = {
    list: vi.fn((_org: string, f: TodoFilter): Observable<TodoList> => {
      const l = lists[f] ?? makeTodoList([], { filter: f });
      if (l === 'error') return throwError(() => new Error('down'));
      if (l === 'pending') return NEVER;
      return of(l);
    }),
    act: vi.fn((_org: string, id: string, command: string) =>
      of({
        item: makeTodoItem({ id, done: command !== 'reopen' }),
        done: command !== 'reopen',
        undo: command === 'complete' ? { command: 'reopen', label_key: 'todo:actions.undo' } : null,
      }),
    ),
  };
  const homeApi = { dismiss: vi.fn(() => of(undefined)) };
  const toasts = { success: vi.fn(), info: vi.fn(), error: vi.fn() };
  const inbox = { refresh: vi.fn(), markAllRead: vi.fn(() => of({ updated: 4 })) };
  const countStore = { setFromList: vi.fn(), refresh: vi.fn(), count: signal(null) };
  const query = new BehaviorSubject(convertToParamMap(opts.filter ? { filter: opts.filter } : {}));
  TestBed.configureTestingModule({
    imports: [TodoPage, TranslocoTestingModule.forRoot({ langs: { en: {} } })],
    providers: [
      provideZonelessChangeDetection(),
      provideRouter([]),
      { provide: ActivatedRoute, useValue: { queryParamMap: query.asObservable(), snapshot: {} } },
      { provide: TodoApi, useValue: api },
      { provide: HomeApi, useValue: homeApi },
      { provide: NotificationService, useValue: toasts },
      { provide: InboxService, useValue: inbox },
      { provide: TodoCountStore, useValue: countStore },
      {
        provide: SelectedOrgService,
        useValue: {
          currentOrgId: signal('org-1'),
          currentOrg: signal({ id: 'org-1', name: 'Acme', roles: [], permissions: [] }),
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(TodoPage);
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  const render = async () => {
    await fixture.whenStable();
    fixture.detectChanges();
  };
  return { fixture, el, api, homeApi, toasts, inbox, countStore, query, render };
}

const q = (el: HTMLElement, id: string) => el.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const qa = (el: HTMLElement, id: string) =>
  el.querySelectorAll<HTMLElement>(`[data-testid="${id}"]`);

describe('TodoPage (Å gjøre)', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('shows an overdue course in the list on the overdue filter and on Alle', async () => {
    const course = makeTodoItem({
      id: 'training_due:c-2',
      source: 'training_due',
      lane: 'training',
      title: 'Førstehjelp',
      overdue: true,
      days: -4,
      due: '2026-12-14',
    });
    const only = makeTodoList([course], { filter: 'overdue' });
    const overdue = setup({ filter: 'overdue', lists: { overdue: only } });
    await overdue.render();
    expect(q(overdue.el, 'todo-list')!.textContent).toContain('Førstehjelp');
    expect(q(overdue.el, 'todo-learning')).toBeNull();
    expect(q(overdue.el, 'empty-state')).toBeNull();
    TestBed.resetTestingModule();
    const all = setup({ lists: { all: makeTodoList([course]) } });
    await all.render();
    expect(q(all.el, 'todo-list')!.textContent).toContain('Førstehjelp');
    expect(q(all.el, 'todo-learning')).toBeNull();
  });

  it('keeps courses and training out of the list, in a collapsed Opplæring section', async () => {
    const course = makeTodoItem({
      id: 'training_due:c-1',
      source: 'training_due',
      lane: 'training',
      title: 'Brannvern',
    });
    const { el, render } = setup({
      lists: { all: makeTodoList([makeTodoItem({ title: 'Jobb' }), course]) },
    });
    await render();
    expect(q(el, 'todo-list')!.textContent).not.toContain('Brannvern');
    const toggle = q(el, 'todo-learning-toggle')!;
    expect(toggle.textContent).toContain('todo.learning.title');
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    toggle.click();
    await render();
    expect(q(el, 'todo-learning')!.textContent).toContain('Brannvern');
  });

  it('shows a skeleton while the first read is under way, never a blank list', () => {
    const { el } = setup({ lists: { all: 'pending' } });
    expect(q(el, 'loading-state')).not.toBeNull();
    expect(q(el, 'todo-loading-note')).not.toBeNull();
    expect(q(el, 'todo-list')).toBeNull();
  });

  it('reads Alle, the message preview and done today, and shows the chips with counts', async () => {
    const { el, api, countStore, render } = setup();
    await render();
    const filters = api.list.mock.calls.map((c) => c[1]);
    expect(filters).toEqual(expect.arrayContaining(['all', 'messages', 'done_today']));
    expect(api.list).toHaveBeenCalledWith('org-1', 'messages', 'en', { limit: 3 });
    const chips = [...qa(el, 'todo-filters')[0].querySelectorAll('a')];
    expect(chips.map((a) => a.textContent?.replace(/\s+/g, ' ').replace('en.', '').trim())).toEqual(
      [
        // Alle leaves the suggestions out (they have their own "Forslag (N)").
        'todo.filters.all 2',
        'todo.filters.mine 2',
        'todo.filters.waiting 1',
        'todo.filters.overdue 1',
        'todo.filters.week 0',
        'todo.filters.messages 4',
      ],
    );
    expect(q(el, 'todo-filter-all')?.getAttribute('aria-current')).toBe('page');
    expect(countStore.setFromList).toHaveBeenCalled();
  });

  it('lists work rows with a type chip, due label and one button; suggestions collapsed', async () => {
    const { el, render } = setup();
    await render();
    const rows = q(el, 'todo-list')!.querySelectorAll('[data-testid="todo-row"]');
    expect(rows).toHaveLength(2);
    expect(rows[0].querySelector('[data-testid="todo-type"]')?.textContent).toContain(
      'todo.types.oppgave',
    );
    expect(rows[0].querySelector('[data-testid="todo-due"]')?.textContent).toContain(
      'todo.due.overdue',
    );
    const button = rows[0].querySelector<HTMLElement>('[data-testid="todo-action"]')!;
    expect(button.tagName).toBe('BUTTON');
    expect(button.className).toContain('bg-accent');
    // Les og bekreft opens the document.
    const ack = rows[1].querySelector<HTMLElement>('[data-testid="todo-action"]')!;
    expect(ack.tagName).toBe('A');
    expect(ack.getAttribute('href')).toBe('/documents/d-1');

    const toggle = q(el, 'todo-suggestions-toggle')!;
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(toggle.textContent).toContain('todo.suggestions.title');
    expect(q(el, 'todo-suggestions')!.querySelectorAll('[data-testid="todo-row"]')).toHaveLength(0);
    toggle.click();
    await render();
    expect(q(el, 'todo-suggestions')!.querySelectorAll('[data-testid="todo-row"]')).toHaveLength(1);
  });

  it('shows three messages under Alle with a link to the Meldinger filter', async () => {
    const { el, render } = setup();
    await render();
    expect(q(el, 'todo-messages')!.querySelectorAll('[data-testid="todo-row"]')).toHaveLength(3);
    expect(q(el, 'todo-messages-all')?.textContent).toContain('todo.messages.seeAll');
  });

  it('completes a task in one click, hides it and offers Angre', async () => {
    const { el, api, toasts, countStore, render } = setup();
    await render();
    q(el, 'todo-list')!.querySelector<HTMLElement>('[data-testid="todo-action"]')!.click();
    await render();
    expect(api.act).toHaveBeenCalledWith('org-1', 'task:t-1', 'complete');
    expect(countStore.refresh).toHaveBeenCalled();
    const [message, , action] = toasts.success.mock.calls[0] as [
      string,
      unknown,
      NotificationAction,
    ];
    expect(message).toBe('todo.toasts.complete');
    expect(action.label).toBe('todo.actions.undo');
    action.run!();
    expect(api.act).toHaveBeenLastCalledWith('org-1', 'task:t-1', 'reopen');
  });

  it('hides a suggestion for a week', async () => {
    const { el, homeApi, toasts, render } = setup();
    await render();
    q(el, 'todo-suggestions-toggle')!.click();
    await render();
    const row = q(el, 'todo-suggestions')!.querySelector('[data-testid="todo-row"]')!;
    (row.querySelector('app-overflow-menu button') as HTMLElement).click();
    await render();
    const items = [...document.querySelectorAll<HTMLElement>('[appmenuitem], [role="menuitem"]')];
    items[0].click();
    await render();
    expect(homeApi.dismiss).toHaveBeenCalledWith('org-1', 'gap.a', 7);
    expect(toasts.info).toHaveBeenCalledWith('todo.toasts.snoozed', { days: 7 });
  });

  it('reads the chosen filter and shows its empty state', async () => {
    const { el, api, render } = setup({ filter: 'overdue' });
    await render();
    expect(api.list).toHaveBeenCalledWith('org-1', 'overdue', 'en', {});
    expect(q(el, 'todo-filter-overdue')?.getAttribute('aria-current')).toBe('page');
    expect(q(el, 'empty-state')?.textContent).toContain('todo.empty.overdue.title');
    expect(q(el, 'todo-messages')).toBeNull();
  });

  it('marks every message read on Meldinger', async () => {
    const { el, inbox, toasts, render } = setup({
      filter: 'messages',
      lists: { messages: makeTodoList([MESSAGE(1)], { filter: 'messages', counts: makeCounts() }) },
    });
    await render();
    q(el, 'todo-mark-all')!.click();
    await render();
    expect(inbox.markAllRead).toHaveBeenCalled();
    expect(toasts.success).toHaveBeenCalledWith('todo.toasts.allRead');
  });

  it('shows done today collapsed, with Angre', async () => {
    const done = makeTodoItem({
      done: true,
      done_at: '2026-12-14T10:15:00',
      action: {
        key: 'reopen',
        label_key: 'todo:actions.reopen',
        kind: 'command',
        command: 'reopen',
        method: 'POST',
        href: '/tasks/t-1',
      },
    });
    const { el, api, render } = setup({
      lists: { done_today: makeTodoList([done], { filter: 'done_today' }) },
    });
    await render();
    const toggle = q(el, 'todo-done-toggle')!;
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    toggle.click();
    await render();
    const undo = q(el, 'todo-done')!.querySelector<HTMLElement>('[data-testid="todo-action"]')!;
    expect(undo.textContent).toContain('todo.actions.undo');
    undo.click();
    expect(api.act).toHaveBeenCalledWith('org-1', 'task:t-1', 'reopen');
  });

  it('shows an error state with retry when the first read fails', async () => {
    const { el, render } = setup({ lists: { all: 'error' } });
    await render();
    expect(el.querySelector('app-error-state')).not.toBeNull();
  });
});
