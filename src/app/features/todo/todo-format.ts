import { BadgeTone } from '../../shared/ui/badge/badge';
import {
  flattenScopedKey,
  notificationText,
  notificationUrl,
  parseScopedKey,
} from '../../core/notifications/notification-text';
import { UserNotification } from '../../core/notifications/user-notification.models';
import { TodoCommand, TodoItem } from '../../core/todo/todo.models';
import { ActionView, actionView, scopedKey, splitUrl } from '../dashboard/data/home-format';
import { NextAction } from '../dashboard/data/home.models';

/**
 * Pure formatting of Å gjøre rows (no Angular), shared by the page, Oversikt and the specs.
 * Every text is an i18n key the caller translates through `t` (signal-tracked in the app).
 */

export type Translate = (key: string, params?: Record<string, unknown>) => string;

export interface TodoFormatContext {
  readonly t: Translate;
  /** Whether a flattened key has a translation (scope files load on demand). */
  readonly has: (key: string) => boolean;
  /** UI language (`nb`, `en`). */
  readonly lang: string;
  /** The selected org (message links carry `?org=`). */
  readonly orgId: string;
}

export interface TodoLink {
  readonly path: string;
  readonly query: Record<string, string>;
}

export interface TodoRowAction {
  readonly labelKey: string;
  /** Primary when overdue or someone waits on the caller. */
  readonly primary: boolean;
  /** A one-click command, or null for a link. */
  readonly command: TodoCommand | null;
  readonly link: TodoLink | null;
}

export interface TodoDue {
  readonly text: string;
  readonly tone: 'fail' | 'warn' | 'muted';
}

export interface TodoRow {
  readonly id: string;
  readonly item: TodoItem;
  readonly typeKey: string;
  readonly typeTone: BadgeTone;
  readonly title: string;
  readonly code: string | null;
  readonly why: string;
  readonly due: TodoDue | null;
  readonly who: string | null;
  readonly link: TodoLink | null;
  readonly action: TodoRowAction;
  /** A next-action suggestion (collapsed "Forslag" section; can be hidden or snoozed). */
  readonly suggestion: boolean;
  /** The next-action key for `POST /next-actions/{key}/dismiss` (suggestions only). */
  readonly dismissKey: string | null;
}

const TYPE_TONES: Readonly<Record<string, BadgeTone>> = {
  oppgave: 'neutral',
  godkjenning: 'accent',
  lesebekreftelse: 'info',
  oppfolging: 'warn',
  frist: 'warn',
  arshjul: 'info',
  melding: 'neutral',
};

const KNOWN_TYPES = Object.keys(TYPE_TONES);

/** Scopes whose files the Å gjøre views always provide. */
const PROVIDED_SCOPES = new Set(['todo', 'tasks', 'home']);

/** Reasons in `tasks:work.why.*` that only restate the deadline (the due label shows it). */
const DATE_REASONS = new Set(['overdue', 'due_today', 'due_soon']);

const NEXT_ACTION_PREFIX = 'next_action:';

export function isSuggestion(item: TodoItem): boolean {
  return item.lane === 'suggestion' || item.source === 'next_action';
}

/** Sources of learning rows (courses and training due), besides the `training` lane. */
const LEARNING_SOURCES = new Set(['training_due']);

/**
 * A learning row (a course or training that is due): shown in its own secondary
 * "Opplæring" section, not among the things to do now.
 */
export function isLearning(item: TodoItem): boolean {
  return item.lane === 'training' || LEARNING_SOURCES.has(item.source);
}

/**
 * Rows to do vs. the learning rows (kept in their own secondary section). An overdue course
 * is an obligation that is late: it stays with the work, so it is never tucked away.
 */
export function splitLearning(items: readonly TodoItem[]): {
  work: TodoItem[];
  learning: TodoItem[];
} {
  const work: TodoItem[] = [];
  const learning: TodoItem[] = [];
  for (const item of items) {
    (isLearning(item) && !item.overdue ? learning : work).push(item);
  }
  return { work, learning };
}

/** Rows to show in the main list vs. the collapsed "Forslag" section. */
export function splitSuggestions(items: readonly TodoItem[]): {
  main: TodoItem[];
  suggestions: TodoItem[];
} {
  const main: TodoItem[] = [];
  const suggestions: TodoItem[] = [];
  for (const item of items) {
    (isSuggestion(item) ? suggestions : main).push(item);
  }
  return { main, suggestions };
}

/** Module scopes the rows' keys need loaded (`risk:next.x.title` -> `risk`). */
export function todoScopes(items: readonly TodoItem[]): string[] {
  const scopes = new Set<string>();
  for (const item of items) {
    const keys = [item.title_key, item.why_key, item.title_params['entity_label_key']];
    for (const key of keys) {
      if (typeof key !== 'string') continue;
      const scope = parseScopedKey(key)?.scope;
      if (scope && !PROVIDED_SCOPES.has(scope)) scopes.add(scope);
    }
  }
  return [...scopes];
}

/** A next-action row as the home helpers' `NextAction` (titles, why lines, params). */
function asNextAction(item: TodoItem): NextAction {
  const key = item.id.startsWith(NEXT_ACTION_PREFIX)
    ? item.id.slice(NEXT_ACTION_PREFIX.length)
    : item.id;
  const name = /next\.([a-z_]+)\.title$/.exec(item.title_key ?? '')?.[1] ?? 'suggestion';
  return {
    key,
    kind: name,
    title_key: item.title_key ?? '',
    why_key: item.why_key ?? '',
    params: { ...item.why_params, ...item.title_params },
    url: item.link ?? item.action.href ?? '/todo',
    priority: 9,
    module: item.module,
  };
}

/** A message row as a `UserNotification` (title texts and links). */
function asNotification(item: TodoItem, orgId: string): UserNotification {
  return {
    id: item.id.slice(item.id.indexOf(':') + 1),
    org_id: orgId,
    kind: String(item.why_params['kind'] ?? ''),
    entity_type: item.entity?.type ?? '',
    entity_id: item.entity?.id ?? '',
    title_key: item.title_key ?? '',
    params: item.title_params,
  } as unknown as UserNotification;
}

function translated(key: string, ctx: TodoFormatContext, params?: Record<string, unknown>): string {
  return ctx.t(flattenScopedKey(key), params);
}

/** A `{en, nb}` text from the API in the UI language. */
function localized(value: unknown, lang: string): string {
  if (typeof value === 'string') return value;
  if (value && typeof value === 'object') {
    const map = value as Record<string, unknown>;
    const text = map[lang] ?? map['nb'] ?? map['en'] ?? Object.values(map)[0];
    return typeof text === 'string' ? text : '';
  }
  return '';
}

export function todoTitle(item: TodoItem, ctx: TodoFormatContext, view?: ActionView): string {
  if (view) return view.title;
  if (item.source === 'notification' && item.title_key) {
    const text = notificationText(asNotification(item, ctx.orgId), ctx.lang, {
      has: ctx.has,
      translate: (key) => ctx.t(key),
    });
    return ctx.t(text.key, { ...text.params });
  }
  if (item.title_key) {
    return translated(item.title_key, ctx, { ...item.title_params });
  }
  return item.title ?? '';
}

function fallbackReason(item: TodoItem): string {
  if (item.lane === 'review') return 'approve';
  if (item.lane === 'acknowledge') return 'acknowledge';
  return item.source === 'task' ? 'assigned' : 'owner';
}

export function todoWhy(item: TodoItem, ctx: TodoFormatContext, view?: ActionView): string {
  if (view) return view.why;
  const key = item.why_key ?? '';
  const params = item.why_params;
  if (key.startsWith('tasks:work.why.')) {
    let reason = key.slice('tasks:work.why.'.length);
    if (DATE_REASONS.has(reason) && item.days !== null) {
      reason = fallbackReason(item);
    }
    return ctx.t(`tasks.work.why.${reason}`, { days: Math.abs(Number(params['days'] ?? 0)) });
  }
  switch (key) {
    case 'todo:why.workflow_approval': {
      const transition = localized(params['transition'], ctx.lang);
      return transition
        ? ctx.t('todo.why.workflow_approval', { transition })
        : ctx.t('todo.why.workflow_approvalPlain');
    }
    case 'todo:why.deadline': {
      const type = String(params['entity_type'] ?? '');
      const labelKey = `modules.entities.${type}`;
      return type && ctx.has(labelKey)
        ? ctx.t('todo.why.deadline', { entity: ctx.t(labelKey) })
        : ctx.t('todo.why.deadlinePlain');
    }
    case '':
    case 'todo:why.notification':
      // A message's title says it all; "Nytt varsel" would only repeat the type chip.
      return '';
    default:
      return translated(key, ctx, { ...params });
  }
}

/** Calendar day `YYYY-MM-DD` as a UTC date (never shifts a day). */
function day(iso: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return m ? new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))) : null;
}

function locale(lang: string): string {
  return lang === 'nb' ? 'nb-NO' : 'en-GB';
}

/**
 * "Forfalt 3 dager siden" (red) / "Frist i dag" / "Frist i morgen" (amber) / "Frist fredag" /
 * "Frist 2. jan." (muted). Null for undated rows.
 */
export function todoDue(item: TodoItem, ctx: TodoFormatContext): TodoDue | null {
  const days = item.days;
  if (days === null || days === undefined) {
    // Say so for work without a date (a message has no deadline to speak of).
    return item.type === 'melding' ? null : { text: ctx.t('todo.due.none'), tone: 'muted' };
  }
  if (days < 0) {
    return days === -1
      ? { text: ctx.t('todo.due.overdueOne'), tone: 'fail' }
      : { text: ctx.t('todo.due.overdue', { days: -days }), tone: 'fail' };
  }
  if (days === 0) return { text: ctx.t('todo.due.today'), tone: 'warn' };
  if (days === 1) return { text: ctx.t('todo.due.tomorrow'), tone: 'warn' };
  const date = item.due ? day(item.due) : null;
  if (!date) return null;
  if (days < 7) {
    const weekday = new Intl.DateTimeFormat(locale(ctx.lang), {
      weekday: 'long',
      timeZone: 'UTC',
    }).format(date);
    return { text: ctx.t('todo.due.weekday', { day: weekday }), tone: 'muted' };
  }
  const text = new Intl.DateTimeFormat(locale(ctx.lang), {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).format(date);
  return { text: ctx.t('todo.due.date', { date: text }), tone: 'muted' };
}

/**
 * Who owns the row: who asked ("Fra Kari"), how it reached the caller ("Via Kvalitet"),
 * the caller ("Ansvarlig: deg") or, for a suggestion, nobody yet. Null for messages.
 */
export function todoWho(item: TodoItem, ctx: TodoFormatContext): string | null {
  const who = item.who;
  if (!who) {
    if (item.type === 'melding') return null;
    if (isSuggestion(item)) return ctx.t('todo.who.none');
    return item.mine ? ctx.t('todo.who.you') : null;
  }
  let name = who.name ?? '';
  if (who.type === 'role') {
    const key = `roles.${who.id}`;
    name = ctx.has(key) ? ctx.t(key) : (who.name ?? '');
  }
  if (!name) return null;
  if (who.relation === 'requester') return ctx.t('todo.who.from', { name });
  if (who.relation === 'assignee') return ctx.t('todo.who.via', { name });
  return name;
}

function linkOf(url: string | null | undefined): TodoLink | null {
  return url && url.startsWith('/') ? splitUrl(url) : null;
}

/**
 * The one button. "Les og bekreft" opens the document (read first, confirm there); the other
 * commands (Fullfør, Godkjenn, Merk som lest) run in one click.
 */
export function todoAction(item: TodoItem, ctx: TodoFormatContext): TodoRowAction {
  const a = item.action;
  const href = a.href ?? item.link;
  if (a.kind === 'command' && a.command === 'reopen') {
    // Done today: the undo of a completed task.
    return { labelKey: 'todo.actions.undo', primary: false, command: 'reopen', link: linkOf(href) };
  }
  const labelKey = a.label_key?.startsWith('todo:')
    ? scopedKey(a.label_key)
    : `todo.actions.${a.key}`;
  const primary = !item.done && (item.overdue || item.waiting_on_me);
  if (a.kind === 'command' && a.command && a.command !== 'acknowledge') {
    return { labelKey, primary, command: a.command, link: linkOf(href) };
  }
  const target =
    item.source === 'notification' ? notificationUrl(asNotification(item, ctx.orgId)) : href;
  return { labelKey, primary, command: null, link: linkOf(target) };
}

export function todoRow(item: TodoItem, ctx: TodoFormatContext): TodoRow {
  const suggestion = isSuggestion(item);
  const next = suggestion ? asNextAction(item) : null;
  const view = next ? actionView(next, (key, params) => ctx.t(key, params)) : undefined;
  const type = KNOWN_TYPES.includes(item.type) ? item.type : 'oppgave';
  const link =
    item.source === 'notification'
      ? linkOf(notificationUrl(asNotification(item, ctx.orgId)))
      : linkOf(item.link ?? item.action.href);
  return {
    id: item.id,
    item,
    typeKey: `todo.types.${type}`,
    typeTone: TYPE_TONES[type] ?? 'neutral',
    title: todoTitle(item, ctx, view),
    code: suggestion ? null : item.code,
    why: todoWhy(item, ctx, view),
    due: item.done ? null : todoDue(item, ctx),
    who: todoWho(item, ctx),
    link,
    action: todoAction(item, ctx),
    suggestion,
    dismissKey: next?.key ?? null,
  };
}
