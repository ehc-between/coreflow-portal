import { TodoCounts, TodoItem, TodoList } from './todo.models';

/** Test data for the Å gjøre feed (specs only). */
export function makeTodoItem(overrides: Partial<TodoItem> = {}): TodoItem {
  return {
    id: 'task:t-1',
    source: 'task',
    type: 'oppgave',
    title: 'Gå gjennom prosedyren',
    title_key: null,
    title_params: {},
    code: null,
    why_key: 'tasks:work.why.assigned',
    why_params: {},
    due: null,
    due_at: null,
    days: null,
    overdue: false,
    who: null,
    mine: true,
    waiting_on_me: false,
    action: {
      key: 'complete',
      label_key: 'todo:actions.complete',
      kind: 'command',
      command: 'complete',
      method: 'POST',
      href: '/tasks/t-1',
    },
    link: '/tasks/t-1',
    entity: null,
    module: null,
    status: 'open',
    priority: 'normal',
    lane: 'work',
    created_at: '2026-12-01T08:00:00',
    done: false,
    done_at: null,
    ...overrides,
  };
}

export function makeSuggestion(key: string, overrides: Partial<TodoItem> = {}): TodoItem {
  return makeTodoItem({
    id: `next_action:${key}`,
    source: 'next_action',
    type: 'oppfolging',
    title: null,
    title_key: 'home:next.gap.title',
    title_params: { framework: 'iso27001', number: '5.9' },
    why_key: 'home:next.gap.why',
    why_params: { missing: 2 },
    mine: false,
    action: {
      key: 'open',
      label_key: 'todo:actions.open',
      kind: 'link',
      command: null,
      method: null,
      href: '/standards',
    },
    link: '/standards',
    lane: 'suggestion',
    created_at: null,
    ...overrides,
  });
}

export function makeCounts(overrides: Partial<TodoCounts> = {}): TodoCounts {
  return {
    all: 3,
    mine: 2,
    waiting: 1,
    overdue: 1,
    week: 0,
    messages: 4,
    suggestions: 1,
    done_today: null,
    ...overrides,
  };
}

export function makeTodoList(
  items: readonly TodoItem[],
  overrides: Partial<TodoList> = {},
): TodoList {
  return {
    filter: 'all',
    items,
    total: items.length,
    next_cursor: null,
    counts: makeCounts(),
    generated_at: '2026-12-14T09:00:00',
    ...overrides,
  };
}
