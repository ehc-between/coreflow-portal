/**
 * DTOs of the Å gjøre feed (`coreflow-core/docs/todo-api.md`, `app/platform/todo/schemas.py`):
 * `GET /orgs/{org}/todo`, `GET /orgs/{org}/todo/count`, `POST /orgs/{org}/todo/{id}/act`.
 * Datetimes are naive UTC; `due` is an ISO calendar day.
 */

export const TODO_FILTERS = ['all', 'mine', 'waiting', 'overdue', 'week', 'messages'] as const;
/** The chips of the page (plus `done_today`, the collapsed "Ferdig i dag" list). */
export type TodoChip = (typeof TODO_FILTERS)[number];
export type TodoFilter = TodoChip | 'done_today';

export type TodoType =
  | 'oppgave'
  | 'godkjenning'
  | 'lesebekreftelse'
  | 'oppfolging'
  | 'frist'
  | 'arshjul'
  | 'melding';

export type TodoLane = 'work' | 'review' | 'acknowledge' | 'training' | 'suggestion' | 'messages';

export type TodoCommand = 'complete' | 'reopen' | 'acknowledge' | 'approve' | 'mark_read';

export interface TodoWho {
  readonly type: 'user' | 'role' | 'department';
  readonly id: string;
  /** `requester`: who asked the caller; `assignee`: how it reaches the caller. */
  readonly relation: 'requester' | 'assignee' | string;
  /** Null for roles (translate `roles.<id>`). */
  readonly name: string | null;
}

export interface TodoAction {
  readonly key: string;
  readonly label_key: string;
  readonly kind: 'command' | 'link';
  readonly command: TodoCommand | null;
  readonly method: string | null;
  /** Where the record is (also for commands). */
  readonly href: string | null;
}

export interface TodoItem {
  /** `<source>:<id>`, stable; the act path id. */
  readonly id: string;
  readonly source: string;
  readonly type: TodoType | string;
  readonly title: string | null;
  readonly title_key: string | null;
  readonly title_params: Readonly<Record<string, unknown>>;
  readonly code: string | null;
  readonly why_key: string | null;
  readonly why_params: Readonly<Record<string, unknown>>;
  readonly due: string | null;
  readonly due_at: string | null;
  /** Due date minus today in days (negative = past); null when undated. */
  readonly days: number | null;
  readonly overdue: boolean;
  readonly who: TodoWho | null;
  readonly mine: boolean;
  readonly waiting_on_me: boolean;
  readonly action: TodoAction;
  readonly link: string | null;
  readonly entity: { readonly type: string; readonly id: string } | null;
  readonly module: string | null;
  readonly status: string | null;
  readonly priority: string | null;
  readonly lane: TodoLane | string;
  readonly created_at: string | null;
  readonly done: boolean;
  readonly done_at: string | null;
}

export interface TodoCounts {
  readonly all: number;
  readonly mine: number;
  readonly waiting: number;
  readonly overdue: number;
  readonly week: number;
  readonly messages: number;
  readonly suggestions: number;
  /** A number only with `filter=done_today`. */
  readonly done_today: number | null;
}

export interface TodoList {
  readonly filter: TodoFilter;
  readonly items: readonly TodoItem[];
  readonly total: number;
  readonly next_cursor: string | null;
  readonly counts: TodoCounts;
  readonly generated_at: string;
}

/** `GET /todo/count` (the header badge). */
export interface TodoCount {
  readonly mine_open: number;
  readonly overdue: number;
  readonly waiting: number;
  readonly messages: number;
  readonly total: number;
  /**
   * Portal-side: open rows without the suggestions (`all - suggestions`), the one number
   * the badge, the greeting, the "Alle" chip and "Se alle N" show. Set from a list read.
   */
  readonly open?: number;
}

/** Open rows without the next-action suggestions (they have their own "Forslag (N)"). */
export function openTodoCount(
  counts: { readonly all: number; readonly suggestions: number } | null | undefined,
): number {
  return counts ? Math.max(0, counts.all - counts.suggestions) : 0;
}

export interface TodoActResult {
  readonly item: TodoItem;
  readonly done: boolean;
  readonly undo: { readonly command: TodoCommand; readonly label_key: string } | null;
}

export function isTodoChip(value: string | null | undefined): value is TodoChip {
  return !!value && (TODO_FILTERS as readonly string[]).includes(value);
}
