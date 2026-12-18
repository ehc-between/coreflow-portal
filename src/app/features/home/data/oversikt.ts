import { hasAnyPermission } from '../../../core/auth/permission';
import { clauseLabel, splitUrl, Translate } from '../../dashboard/data/home-format';
import { TodoItem, openTodoCount } from '../../../core/todo/todo.models';
import { TodoLink, TodoRow, splitLearning, splitSuggestions } from '../../todo/todo-format';
import {
  FrameworkStatus,
  MyWorkSummary,
  NextAction,
  QuickAction,
} from '../../dashboard/data/home.models';

/**
 * Pure helpers of the Oversikt page (IA v2 §5.1). Kept free of Angular so the rules
 * (what counts as "this week", which tiles show, which deadlines) are unit-tested.
 */

/** Rows shown in "Dette bør du gjøre nå". */
export const MAX_TODO = 5;
/** Rows shown in "Snart frist". */
export const MAX_DEADLINES = 3;
/** How far ahead "Snart frist" looks. */
export const DEADLINE_DAYS = 30;

export type Tone = 'bad' | 'warn' | 'info' | 'ok';

// --- greeting --------------------------------------------------------------------------

/** "God morgen" 05–10, "God dag" 10–17, "God kveld" 17–05 (local hour 0–23). */
export function greetingKey(hour: number): string {
  if (hour >= 5 && hour < 10) {
    return 'home.oversikt.greeting.morning';
  }
  if (hour >= 10 && hour < 17) {
    return 'home.oversikt.greeting.day';
  }
  return 'home.oversikt.greeting.evening';
}

/** What the caller has to do this week: overdue + due this week + waiting for their review. */
export function weekCount(work: MyWorkSummary | null | undefined): number {
  if (!work) {
    return 0;
  }
  return work.overdue + work.due_this_week + work.awaiting_review;
}

/** The summary sentence under the greeting (key + params). */
export function summaryKey(count: number): { key: string; params: Record<string, unknown> } {
  if (count === 0) {
    return { key: 'home.oversikt.summary.none', params: {} };
  }
  return count === 1
    ? { key: 'home.oversikt.summary.one', params: {} }
    : { key: 'home.oversikt.summary.many', params: { count } };
}

/** The most urgent action is named in the summary only when it is high priority. */
export function isUrgent(action: NextAction | null | undefined): boolean {
  return !!action && action.priority <= 1;
}

// --- to-do -----------------------------------------------------------------------------

/** Severity dot of a to-do row: overdue/urgent red, soon amber, the rest blue. */
export function actionTone(action: NextAction): Tone {
  if (action.priority === 0 && action.kind === 'overdue') {
    return 'bad';
  }
  if (action.priority <= 2) {
    return 'warn';
  }
  return 'info';
}

/**
 * Requirement chips of an action (shown only with "Vis krav"): an explicit
 * `requirement_refs` list when the API sends one, else the gap's own clause.
 */
export function actionRefs(action: NextAction, t: Translate): string[] {
  const explicit = (action as NextAction & { requirement_refs?: readonly string[] })
    .requirement_refs;
  if (explicit?.length) {
    return explicit.map((ref) => clauseLabel(ref, t));
  }
  const framework = action.params['framework'];
  const number = action.params['number'];
  if (action.kind === 'gap' && typeof framework === 'string' && typeof number === 'string') {
    return [clauseLabel(`${framework}:${number}`, t)];
  }
  return [];
}

// --- quick actions ---------------------------------------------------------------------

export interface QuickTile {
  readonly key: string;
  readonly path: string;
  readonly query: Record<string, string>;
  /** Glyph in the tile's icon square (prototype: ! + ¶ ↓). */
  readonly glyph: string;
  readonly labelKey: string;
  readonly hintKey: string | null;
}

interface TileDef extends QuickTile {
  readonly module?: string;
  readonly permission?: string | readonly string[];
}

/** The prototype's four tiles; one the caller cannot use is replaced from `quick_actions`. */
const TILES: readonly TileDef[] = [
  {
    key: 'speakUp',
    path: '/speak-up',
    query: {},
    glyph: '!',
    labelKey: 'home.oversikt.quick.speakUp.label',
    hintKey: 'home.oversikt.quick.speakUp.hint',
  },
  {
    key: 'supplier',
    path: '/suppliers/new',
    query: {},
    glyph: '+',
    labelKey: 'home.oversikt.quick.supplier.label',
    hintKey: 'home.oversikt.quick.supplier.hint',
    module: 'suppliers',
    permission: 'suppliers:write',
  },
  {
    key: 'policy',
    path: '/documents/new',
    query: { type: 'policy' },
    glyph: '¶',
    labelKey: 'home.oversikt.quick.policy.label',
    hintKey: 'home.oversikt.quick.policy.hint',
    module: 'documents',
    permission: 'documents:draft',
  },
  {
    key: 'report',
    path: '/reports',
    query: {},
    glyph: '↓',
    labelKey: 'home.oversikt.quick.report.label',
    hintKey: 'home.oversikt.quick.report.hint',
  },
];

/** Hints for the API's quick actions (`home.quick.<key>` labels them). */
const FALLBACK_HINTS: Record<string, string> = {
  report_issue: 'home.oversikt.quick.fallbackHints.report_issue',
  suggest_improvement: 'home.oversikt.quick.fallbackHints.suggest_improvement',
  find_document: 'home.oversikt.quick.fallbackHints.find_document',
  prepare_audit: 'home.oversikt.quick.fallbackHints.prepare_audit',
  export_document: 'home.oversikt.quick.fallbackHints.export_document',
  audit_pack: 'home.oversikt.quick.fallbackHints.audit_pack',
  standards: 'home.oversikt.quick.fallbackHints.standards',
};

/**
 * The four quick-action tiles. A prototype tile whose module is off or permission
 * missing is replaced by the next API quick action not already covered.
 */
export function quickTiles(
  permissions: readonly string[],
  isEnabled: (module: string) => boolean,
  apiActions: readonly QuickAction[],
): QuickTile[] {
  const usable = (t: TileDef) =>
    (!t.module || isEnabled(t.module)) &&
    (!t.permission || hasAnyPermission(permissions, t.permission));
  const taken = new Set(TILES.filter(usable).map((t) => t.path));
  const spare = apiActions
    .filter((a) => !a.module || isEnabled(a.module))
    .filter((a) => !taken.has(splitUrl(a.url).path) && a.key !== 'report_issue');
  const out: QuickTile[] = [];
  for (const tile of TILES) {
    if (usable(tile)) {
      out.push(strip(tile));
      continue;
    }
    const next = spare.shift();
    if (next) {
      const link = splitUrl(next.url);
      out.push({
        key: next.key,
        path: link.path,
        query: link.query,
        glyph: '→',
        labelKey: `home.quick.${next.key}`,
        hintKey: FALLBACK_HINTS[next.key] ?? null,
      });
    }
  }
  return out;
}

function strip(t: TileDef): QuickTile {
  return {
    key: t.key,
    path: t.path,
    query: t.query,
    glyph: t.glyph,
    labelKey: t.labelKey,
    hintKey: t.hintKey,
  };
}

// --- deadlines -------------------------------------------------------------------------

/** The fields of a calendar item (`GET /reports/calendar`) the page uses. */
export interface DeadlineItem {
  readonly entity_id: string;
  readonly title: string;
  readonly code: string | null;
  readonly due_at: string;
  readonly url: string | null;
  readonly overdue: boolean;
  readonly state?: string;
  readonly label_key: string | null;
  readonly owner?: { readonly name?: string | null } | null;
}

/** Upcoming (not overdue: those are in the to-do) deadlines, soonest first. */
export function upcomingDeadlines(
  items: readonly DeadlineItem[],
  max = MAX_DEADLINES,
): DeadlineItem[] {
  return items
    .filter((i) => !i.overdue && i.state !== 'overdue')
    .slice()
    .sort((a, b) => a.due_at.localeCompare(b.due_at))
    .slice(0, max);
}

/** The date tile of a naive-UTC ISO datetime: "27" / "nov" in the UI language. */
export function dateTile(iso: string, lang: string): { day: string; month: string } {
  const date = new Date(iso.endsWith('Z') || /[+-]\d\d:\d\d$/.test(iso) ? iso : `${iso}Z`);
  if (Number.isNaN(date.getTime())) {
    return { day: '', month: '' };
  }
  const locale = lang === 'nb' ? 'nb-NO' : 'en-GB';
  return {
    day: String(date.getDate()).padStart(2, '0'),
    month: new Intl.DateTimeFormat(locale, { month: 'short' })
      .format(date)
      .replace('.', '')
      .slice(0, 3),
  };
}

/** `[from, to)` ISO dates for the "Snart frist" calendar call. */
export function deadlineWindow(now: Date, days = DEADLINE_DAYS): { from: string; to: string } {
  const to = new Date(now.getTime() + days * 86_400_000);
  return { from: now.toISOString().slice(0, 10), to: to.toISOString().slice(0, 10) };
}

// --- standards -------------------------------------------------------------------------

/** Bar colour: green ≥ 80, amber 50–79, red < 50. */
export function barTone(percent: number): Tone {
  if (percent >= 80) {
    return 'ok';
  }
  return percent >= 50 ? 'warn' : 'bad';
}

/** Target standards first (every standard when none is a target). */
export function shownStandards(
  frameworks: readonly FrameworkStatus[],
  showAll: boolean,
): { shown: FrameworkStatus[]; hidden: number } {
  const targets = frameworks.filter((f) => f.is_target !== false);
  if (showAll || !targets.length) {
    return { shown: [...frameworks], hidden: 0 };
  }
  return { shown: targets, hidden: frameworks.length - targets.length };
}

// --- Oversikt v2 (simple-start-spec "Oversikt") -----------------------------------------

/** The counts of the Å gjøre feed the greeting needs. */
export interface TodoSummaryCounts {
  readonly all: number;
  readonly suggestions: number;
}

/** "Du har N ting å gjøre." (+ "Det viktigste: …" when there is a first row). */
export function todoSummaryKey(counts: TodoSummaryCounts | null | undefined): {
  key: string;
  count: number;
} {
  const count = openTodoCount(counts);
  if (count === 0) return { key: 'home.oversikt.summaryTodo.none', count };
  return {
    key: count === 1 ? 'home.oversikt.summaryTodo.one' : 'home.oversikt.summaryTodo.many',
    count,
  };
}

/** One line of a ring's "what is missing" list. */
export interface RingMissing {
  readonly key: string;
  /** Literal text (a clause title) or null when `labelKey` is set. */
  readonly text: string | null;
  readonly labelKey: string | null;
  readonly number: string | null;
  readonly missing: number | null;
  readonly total: number | null;
  readonly url: string;
}

/** One ring of the status strip: the Grunnpakke or one chosen standard. */
export interface StatusRing {
  /** `base` or a standard key (`iso27001`, `ai`), or a framework key without packages. */
  readonly key: string;
  readonly nameKey: string;
  readonly percent: number;
  /** Requirements (or Grunnpakke steps) still missing. */
  readonly missing: number;
  readonly items: readonly RingMissing[];
  readonly journeyUrl: string | null;
  /**
   * Where the "N mangler" counts lead, one per framework that still misses something: the
   * list of missing requirements (`/standards/gaps/…`, each with where in CoreFlow it is
   * filled in), or the HMS basics for the stand-in ring. A ring over several frameworks
   * (KI-styring: ISO 42001 + KI-forordningen) gets one count and link per framework.
   */
  readonly missingLinks: readonly RingMissingLink[];
}

/** One "N mangler" count of a ring, linked to the list of what is missing. */
export interface RingMissingLink {
  readonly key: string;
  /** The framework's short name, or null when the ring has a single source. */
  readonly nameKey: string | null;
  readonly missing: number;
  readonly url: string;
}

/** The Grunnpakke basics (HMS overview `getting_started.steps`). */
export interface BaseStep {
  readonly key: string;
  readonly done: boolean;
  readonly url: string;
}

/** The chosen standards with their frameworks (from the packages catalogue). */
export interface ChosenStandard {
  readonly key: string;
  readonly frameworks: readonly string[];
}

/** The Grunnpakke's law catalogue (`no-ik-2026`) as a framework key. */
export const BASE_FRAMEWORK = 'no_ik';

/** Gaps listed per ring when it is opened. */
export const MAX_RING_GAPS = 5;

function frameworkRing(
  key: string,
  nameKey: string,
  fws: readonly FrameworkStatus[],
  journey: (framework: string) => string | null,
): StatusRing {
  const applicable = fws.reduce((n, f) => n + f.applicable, 0);
  const percent = applicable
    ? Math.round(fws.reduce((n, f) => n + f.percent * f.applicable, 0) / applicable)
    : Math.round(fws.reduce((n, f) => n + f.percent, 0) / fws.length);
  const items = fws
    .flatMap((f) => f.top_gaps)
    .slice(0, MAX_RING_GAPS)
    .map((g) => ({
      key: g.ref,
      text: g.title,
      labelKey: null,
      number: g.number,
      missing: g.missing,
      total: g.total,
      url: g.url,
    }));
  return {
    key,
    nameKey,
    percent,
    missing: fws.reduce((n, f) => n + f.remaining, 0),
    items,
    journeyUrl: journey(fws[0].framework),
    missingLinks: fws
      .filter((f) => f.remaining > 0)
      .map((f) => ({
        key: f.framework,
        nameKey: fws.length > 1 ? `home.standards.${f.framework}.short` : null,
        missing: f.remaining,
        url: f.remaining_url,
      })),
  };
}

/**
 * The status strip: one ring for the Grunnpakke (readiness of the `no-ik-2026` catalogue;
 * without it, the HMS basics done when the HMS overview is readable) and one per chosen standard (requirement coverage of its frameworks, weighted by
 * applicable requirements; "ai" joins ISO 42001 and the AI Act). Without packages (not loaded,
 * or an older backend) every target standard of `GET /home` gets its own ring.
 */
export function statusRings(
  chosen: readonly ChosenStandard[] | null,
  frameworks: readonly FrameworkStatus[],
  baseSteps: readonly BaseStep[] | null,
  journey: (framework: string) => string | null,
): StatusRing[] {
  const rings: StatusRing[] = [];
  const byKey = new Map(frameworks.map((f) => [f.framework, f]));
  // The Grunnpakke's law catalogue (`no-ik-2026`, framework `no_ik`): the same readiness as
  // the other rings. The HMS basics are only the stand-in when the catalogue is not there.
  const base = byKey.get(BASE_FRAMEWORK);
  if (base) {
    rings.push(frameworkRing('base', 'home.oversikt.status.names.base', [base], journey));
  } else if (baseSteps?.length) {
    const open = baseSteps.filter((s) => !s.done);
    rings.push({
      key: 'base',
      nameKey: 'home.oversikt.status.names.base',
      percent: Math.round(((baseSteps.length - open.length) / baseSteps.length) * 100),
      missing: open.length,
      items: open.map((s) => ({
        key: s.key,
        text: null,
        labelKey: `home.oversikt.status.baseSteps.${s.key}`,
        number: null,
        missing: null,
        total: null,
        url: s.url,
      })),
      journeyUrl: null,
      missingLinks: open.length
        ? [{ key: 'base', nameKey: null, missing: open.length, url: '/hse' }]
        : [],
    });
  }
  if (chosen) {
    for (const std of chosen) {
      const fws = std.frameworks.map((f) => byKey.get(f)).filter((f): f is FrameworkStatus => !!f);
      if (fws.length) {
        rings.push(frameworkRing(std.key, `home.oversikt.status.names.${std.key}`, fws, journey));
      }
    }
    return rings;
  }
  for (const f of shownStandards(frameworks, false).shown) {
    if (base && f.framework === BASE_FRAMEWORK) continue;
    rings.push(frameworkRing(f.framework, `home.standards.${f.framework}.short`, [f], journey));
  }
  return rings;
}

/** Menu flags the shortcuts look at (`PackageFlags`, all optional). */
export interface ShortcutFlags {
  readonly ohs?: boolean;
  readonly q?: boolean;
  readonly sec?: boolean;
  readonly nis?: boolean;
  readonly gdpr?: boolean;
}

interface ShortcutDef extends TileDef {
  readonly flag?: keyof ShortcutFlags;
}

/** Shortcuts by standard first (the industry's daily work), then the general ones. */
const SHORTCUTS: readonly ShortcutDef[] = [
  {
    key: 'sja',
    path: '/hse/sja/new',
    query: {},
    glyph: '!',
    labelKey: 'home.oversikt.shortcuts.sja.label',
    hintKey: 'home.oversikt.shortcuts.sja.hint',
    module: 'hse',
    permission: 'hse:write',
    flag: 'ohs',
  },
  {
    key: 'asset',
    path: '/assets/new',
    query: {},
    glyph: '+',
    labelKey: 'home.oversikt.shortcuts.asset.label',
    hintKey: 'home.oversikt.shortcuts.asset.hint',
    module: 'assets',
    permission: 'assets:write',
    flag: 'sec',
  },
  {
    key: 'feedback',
    path: '/feedback/items/new',
    query: {},
    glyph: '+',
    labelKey: 'home.oversikt.shortcuts.feedback.label',
    hintKey: 'home.oversikt.shortcuts.feedback.hint',
    module: 'feedback',
    permission: 'feedback:write',
    flag: 'q',
  },
  {
    key: 'breach',
    path: '/privacy/breaches/new',
    query: {},
    glyph: '!',
    labelKey: 'home.oversikt.shortcuts.breach.label',
    hintKey: 'home.oversikt.shortcuts.breach.hint',
    module: 'privacy',
    permission: 'privacy:write',
    flag: 'gdpr',
  },
  ...TILES.filter((t) => t.key !== 'speakUp'),
  {
    key: 'risk',
    path: '/risk/risks/new',
    query: {},
    glyph: '?',
    labelKey: 'home.oversikt.shortcuts.risk.label',
    hintKey: 'home.oversikt.shortcuts.risk.hint',
    module: 'risk',
    permission: 'risk:write',
  },
];

/** Shortcuts on Oversikt. */
export const MAX_SHORTCUTS = 4;

/**
 * "Snarveier": four links that fit the org's standards (Meld avvik is the page's primary
 * button, so it is not repeated). A shortcut needs its standard (when it has one), its
 * module and its write permission.
 */
export function shortcuts(
  flags: ShortcutFlags | null | undefined,
  permissions: readonly string[],
  isEnabled: (module: string) => boolean,
): QuickTile[] {
  return SHORTCUTS.filter(
    (t) =>
      (!t.flag || !!flags?.[t.flag]) &&
      (!t.module || isEnabled(t.module)) &&
      (!t.permission || hasAnyPermission(permissions, t.permission)),
  )
    .slice(0, MAX_SHORTCUTS)
    .map(strip);
}

/** "Meld hendelse" for security orgs without the OHS standard (IT), else "Meld avvik". */
export function primaryReportKey(flags: ShortcutFlags | null | undefined): string {
  return (flags?.sec || flags?.nis) && !flags?.ohs
    ? 'home.oversikt.primary.incident'
    : 'home.oversikt.primary.deviation';
}

// --- Start (S1): Gjør nå · Kommende frister · Opplæring --------------------------------

/** A dated row due more than this many days ahead is an upcoming deadline, not "Gjør nå". */
export const NOW_DAYS = 2;
/** Rows in "Kommende frister". */
export const MAX_UPCOMING = 5;
/** Rows in the "Opplæring" card. */
export const MAX_LEARNING = 3;

/** Not overdue and due after the "now" window: it belongs in "Kommende frister". */
export function isUpcoming(item: TodoItem): boolean {
  return !item.overdue && typeof item.days === 'number' && item.days > NOW_DAYS;
}

/** The Å gjøre feed split for the landing page. */
export interface StartSplit {
  /** "Gjør nå": overdue, due within {@link NOW_DAYS}, waiting on the caller or undated work; suggestions fill up. */
  readonly now: TodoItem[];
  /** Dated work due later (merged into "Kommende frister"). */
  readonly upcoming: TodoItem[];
  /** Courses and training (their own secondary card). */
  readonly learning: TodoItem[];
}

export function splitStart(items: readonly TodoItem[], max = MAX_TODO): StartSplit {
  const { work, learning } = splitLearning(items);
  const { main, suggestions } = splitSuggestions(work);
  return {
    now: [...main.filter((i) => !isUpcoming(i)), ...suggestions].slice(0, max),
    upcoming: main.filter(isUpcoming),
    learning,
  };
}

/** One row of "Kommende frister": a dated Å gjøre row or a calendar deadline. */
export interface UpcomingRow {
  readonly key: string;
  /** ISO calendar day (sort order). */
  readonly date: string;
  readonly day: string;
  readonly month: string;
  readonly title: string;
  /** Why it matters, one plain line. */
  readonly why: string;
  /** Who owns it ("Ansvarlig: …", or nobody yet). */
  readonly owner: string;
  readonly link: TodoLink | null;
  /** The one action: a link (commands run from Gjør nå and Å gjøre). */
  readonly actionKey: string;
  readonly actionLink: TodoLink | null;
}

function linkOf(url: string | null | undefined): TodoLink | null {
  return url && url.startsWith('/') ? splitUrl(url) : null;
}

/**
 * "Kommende frister": the dated Å gjøre rows due after the now window plus the calendar's
 * upcoming deadlines (`GET /reports/calendar`), one row per record, soonest first.
 */
export function upcomingRows(
  feed: readonly TodoRow[],
  calendar: readonly DeadlineItem[],
  t: Translate,
  lang: string,
  max = MAX_UPCOMING,
): UpcomingRow[] {
  const seen = new Set<string>();
  const out: UpcomingRow[] = [];
  for (const row of feed) {
    const due = row.item.due ?? row.item.due_at?.slice(0, 10);
    if (!due) continue;
    if (row.item.entity?.id) seen.add(row.item.entity.id);
    const tile = dateTile(`${due.slice(0, 10)}T12:00:00`, lang);
    const link = row.action.command ? (row.link ?? row.action.link) : (row.action.link ?? row.link);
    out.push({
      key: row.id,
      date: due.slice(0, 10),
      day: tile.day,
      month: tile.month,
      title: row.code ? `${row.code} · ${row.title}` : row.title,
      why: row.why,
      owner: row.who ?? t('home.start.owner.none'),
      link: row.link,
      actionKey: row.action.command ? 'todo.actions.open' : row.action.labelKey,
      actionLink: link,
    });
  }
  for (const d of upcomingDeadlines(calendar, Number.MAX_SAFE_INTEGER)) {
    if (seen.has(d.entity_id)) continue;
    seen.add(d.entity_id);
    const tile = dateTile(d.due_at, lang);
    const owner = d.owner?.name;
    const link = linkOf(d.url);
    out.push({
      key: `${d.entity_id}:${d.due_at}`,
      date: d.due_at.slice(0, 10),
      day: tile.day,
      month: tile.month,
      title: d.code ? `${d.code} · ${d.title}` : d.title,
      why: d.label_key ? t(d.label_key) : t('home.start.upcoming.why'),
      owner: owner
        ? t('home.oversikt.deadlines.owner', { name: owner })
        : t('home.start.owner.none'),
      link,
      actionKey: 'todo.actions.open',
      actionLink: link,
    });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date)).slice(0, max);
}
