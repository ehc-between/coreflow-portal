import {
  DUE_FILTERS,
  DueFilter,
  HealthRecord,
  Outcome,
  RECORD_SORTS,
  RECORD_STATUSES,
  RecordCounts,
  RecordQuery,
  RecordSort,
  RecordStatusFilter,
} from './health-surveillance.models';

export const HS_PAGE_SIZE = 50;

/** A status badge: lifecycle tone value + label key (+ params). */
export interface HsBadge {
  readonly value: string;
  readonly labelKey: string;
  readonly params?: Record<string, unknown>;
}

/**
 * The due chip of a record: ended, overdue ("Forfalt"), planned, due soon, no date
 * or on schedule. A planned examination that has not passed reads "Planlagt".
 */
export function dueBadge(
  r: Pick<HealthRecord, 'due_state' | 'planned_on' | 'days_until_due'>,
): HsBadge {
  switch (r.due_state) {
    case 'ended':
      return { value: 'archived', labelKey: 'healthSurveillance.due.ended' };
    case 'overdue':
      return {
        value: 'overdue',
        labelKey: 'healthSurveillance.due.overdue',
      };
    case 'no_date':
      return { value: 'draft', labelKey: 'healthSurveillance.due.noDate' };
    default:
      break;
  }
  if (r.planned_on) {
    return { value: 'planned', labelKey: 'healthSurveillance.due.planned' };
  }
  if (r.due_state === 'due_soon') {
    return {
      value: 'due',
      labelKey: 'healthSurveillance.due.dueSoon',
      params: { days: r.days_until_due ?? 0 },
    };
  }
  return { value: 'scheduled', labelKey: 'healthSurveillance.due.ok' };
}

/** The outcome badge ("Gjennomført" / "Oppfølging nødvendig"); null when none yet. */
export function outcomeBadge(outcome: Outcome | null | undefined): HsBadge | null {
  if (!outcome) {
    return null;
  }
  return {
    value: outcome === 'completed' ? 'completed' : 'due',
    labelKey: `healthSurveillance.outcome.${outcome}`,
  };
}

/** The register's filters (URL / saved views); '' = any. */
export interface HsListFilters {
  readonly exposure: string;
  readonly department: string;
  /** One employee's records (the detail page's "Andre eksponeringer" link). */
  readonly employee: string;
  readonly due: DueFilter | '';
  readonly status: RecordStatusFilter;
  readonly sort: RecordSort;
}

export const HS_DEFAULT_FILTERS: HsListFilters = {
  exposure: '',
  department: '',
  employee: '',
  due: '',
  status: 'active',
  sort: 'due_on',
};

export function parseHsFilters(
  raw: Readonly<Record<string, string | null | undefined>>,
): HsListFilters {
  const pick = <T extends string>(value: string | null | undefined, allowed: readonly T[], d: T) =>
    value && (allowed as readonly string[]).includes(value) ? (value as T) : d;
  return {
    exposure: raw['exposure'] ?? '',
    department: raw['department'] ?? '',
    employee: raw['employee'] ?? '',
    due: pick<DueFilter | ''>(raw['due'], ['', ...DUE_FILTERS], ''),
    status: pick(raw['status'], RECORD_STATUSES, 'active'),
    sort: pick(raw['sort'], RECORD_SORTS, 'due_on'),
  };
}

/** The list request for a search text, the filters and the page offset. */
export function hsQuery(q: string, f: HsListFilters, offset: number): RecordQuery {
  return {
    q: q.trim() || undefined,
    exposure_type_id: f.exposure || undefined,
    department_id: f.department || undefined,
    employee_id: f.employee || undefined,
    due: f.due || undefined,
    status: f.status,
    sort: f.sort,
    limit: HS_PAGE_SIZE,
    offset,
  };
}

/** The due chips above the list, each with the count the API reports. */
export const DUE_CHIPS = ['overdue', 'due_30', 'planned', 'follow_up'] as const;
export type DueChip = (typeof DUE_CHIPS)[number];

export function chipCount(counts: RecordCounts | null, chip: DueChip): number {
  return counts ? counts[chip] : 0;
}

/** i18n key suffix of a sort option (`healthSurveillance.sort.<key>`). */
export function hsSortKey(sort: RecordSort): string {
  return sort.replace(/^-/, 'desc_');
}

/** `YYYY-MM-DD` of today in local time. */
export function todayIso(now: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** Add whole months to an ISO day (end-of-month clamps: 31 Jan + 1 → 28/29 Feb). */
export function addMonths(day: string, months: number): string {
  const [y, m, d] = day.split('-').map(Number);
  const target = new Date(y, m - 1 + months, 1);
  const last = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  target.setDate(Math.min(d, last));
  return todayIso(target);
}

/** Trimmed text or null. */
export function textOrNull(value: string | null | undefined): string | null {
  const t = (value ?? '').trim();
  return t ? t : null;
}
