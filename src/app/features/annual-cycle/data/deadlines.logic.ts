import { YearItem } from './annual-cycle.models';

/**
 * "Neste frister" (simplification pilot S5, #150): the dated items of the year view
 * sorted into what needs attention now. Pure, so the bucketing is unit tested.
 */

/** The deadline groups, in page order. */
export const DEADLINE_BUCKETS = ['overdue', 'week', 'month'] as const;
export type DeadlineBucket = (typeof DEADLINE_BUCKETS)[number];

export interface DeadlineGroup {
  readonly bucket: DeadlineBucket;
  readonly items: readonly YearItem[];
}

export interface NextDeadlines {
  /** Only the groups that have items, in `DEADLINE_BUCKETS` order. */
  readonly groups: readonly DeadlineGroup[];
  readonly overdue: number;
  /** Dated items after this month (the year view lists them). */
  readonly later: number;
  /** Duties the organisation should have but has not planned (`source: gap`). */
  readonly unplanned: number;
}

/** Rows shown per group before "Vis alle". */
export const DEADLINE_PREVIEW = 8;

/**
 * The local calendar day of a due date, as local midnight; null when unparseable.
 * A date or naive date-time (`2026-12-20`, `2026-12-20T00:00:00`, how the API sends it)
 * is that calendar day, with no timezone shift. A date-time with `Z` or an offset is an
 * instant: it becomes the day it falls on in the user's timezone.
 */
export function dueDay(value: string): Date | null {
  if (/T.*(Z|[+-]\d{2}:?\d{2})$/i.test(value)) {
    const at = new Date(value);
    return Number.isNaN(at.getTime())
      ? null
      : new Date(at.getFullYear(), at.getMonth(), at.getDate());
  }
  const m = value.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
}

/** Local midnight of the Monday after `today` (weeks start on Monday, as in Norway). */
export function endOfWeek(today: Date): Date {
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const weekday = (start.getDay() + 6) % 7; // Monday = 0
  return new Date(start.getFullYear(), start.getMonth(), start.getDate() + 7 - weekday);
}

/** Local midnight of the first day of next month. */
export function endOfMonth(today: Date): Date {
  return new Date(today.getFullYear(), today.getMonth() + 1, 1);
}

function byDue(a: YearItem, b: YearItem): number {
  return a.due_at.localeCompare(b.due_at) || a.title.localeCompare(b.title);
}

/**
 * Overdue (the backend's `overdue` status), due before next Monday, and due later this
 * month. A week that runs into next month keeps its days in "Denne uken". Unplanned
 * duties are counted, not listed: they have no date yet.
 */
export function nextDeadlines(items: readonly YearItem[], today: Date): NextDeadlines {
  const week = endOfWeek(today);
  const month = endOfMonth(today);
  const buckets: Record<DeadlineBucket, YearItem[]> = { overdue: [], week: [], month: [] };
  let later = 0;
  let unplanned = 0;
  for (const item of items) {
    if (item.source === 'gap' || item.status === 'not_planned') {
      unplanned++;
      continue;
    }
    if (item.status === 'overdue') {
      buckets.overdue.push(item);
      continue;
    }
    const day = dueDay(item.due_at);
    if (!day) {
      continue;
    }
    if (day < week) {
      buckets.week.push(item);
    } else if (day < month) {
      buckets.month.push(item);
    } else {
      later++;
    }
  }
  return {
    groups: DEADLINE_BUCKETS.map((bucket) => ({
      bucket,
      items: buckets[bucket].sort(byDue),
    })).filter((g) => g.items.length > 0),
    overdue: buckets.overdue.length,
    later,
    unplanned,
  };
}

/** Why the item matters: an `annual.why.*` key, with the module name as `{{module}}`. */
export function whyKey(item: YearItem): string {
  if (item.source === 'recurrence') {
    return 'annual.why.recurring';
  }
  if (item.kind === 'review') {
    return 'annual.why.review';
  }
  return item.kind === 'action' ? 'annual.why.action' : 'annual.why.due';
}

function isoMidnight(day: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${day.getFullYear()}-${p(day.getMonth() + 1)}-${p(day.getDate())}T00:00:00`;
}

/**
 * The calendar file's window: today and the next 12 months (`GET reports/calendar.ics`
 * defaults to 31 days and allows at most 400).
 */
export function icsWindow(today: Date): { from: string; to: string } {
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const end = new Date(start.getFullYear() + 1, start.getMonth(), start.getDate());
  return { from: isoMidnight(start), to: isoMidnight(end) };
}
