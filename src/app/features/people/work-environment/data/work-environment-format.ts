import { BadgeTone } from '../../../../shared/ui/badge/badge';
import { Breadcrumb } from '../../../../shared/ui/page-header/page-header';
import {
  Assessment,
  CatalogueFactor,
  FACTOR_CATEGORIES,
  FactorCategory,
  FactorIn,
  SURVEY_SORTS,
  SURVEY_STATUSES,
  SurveyQuery,
  SurveySort,
  SurveyStatus,
  WeRiskLevel,
  WorkEnvFactor,
  WorkEnvSurvey,
} from './work-environment.models';

/** Portal root of the register (Folk › Arbeidsmiljøkartlegging). */
export const WE_ROOT = '/people/work-environment';
/** Entity type of a round (record kit, tasks, outputs, requirement links). */
export const WE_ENTITY = 'work_environment_survey';
/** The module that owns it (page context, permissions). */
export const WE_MODULE = 'hse';

export const WE_PEOPLE_CRUMB: Breadcrumb = { labelKey: 'modules.names.people', link: '/people' };
export const WE_ROOT_CRUMB: Breadcrumb = { labelKey: 'workEnvironment.title', link: WE_ROOT };

/** Badge tone of an assessment: ok green, improve amber, must fix red, the rest grey. */
export function assessmentTone(a: Assessment): BadgeTone {
  switch (a) {
    case 'ok':
      return 'pass';
    case 'improve':
      return 'warn';
    case 'must_fix':
      return 'fail';
    default:
      return 'neutral';
  }
}

/** A finding that needs follow-up ("avvik" in the matrix filter). */
export function isFinding(f: Pick<WorkEnvFactor, 'assessment'>): boolean {
  return f.assessment === 'improve' || f.assessment === 'must_fix';
}

/** Lifecycle tone value of a round status (`app-status-badge meaning="lifecycle"`). */
export function surveyStatusValue(status: SurveyStatus): string {
  // planned (info) · in_progress (accent) · completed (pass) are lifecycle values as is.
  return status;
}

/** Risk score and level of likelihood × consequence (bands of the default 5×5 matrix). */
export function riskPreview(
  likelihood: number | null,
  consequence: number | null,
): { score: number; level: WeRiskLevel } | null {
  if (!likelihood || !consequence) {
    return null;
  }
  const score = likelihood * consequence;
  const level: WeRiskLevel =
    score <= 4 ? 'low' : score <= 9 ? 'medium' : score <= 15 ? 'high' : 'critical';
  return { score, level };
}

/** The translation key of a factor name: built-ins are translated, own names are text. */
export function factorLabel(
  f: Pick<WorkEnvFactor | CatalogueFactor, 'key' | 'name' | 'builtin'>,
  translate: (key: string) => string,
): string {
  if (f.builtin && f.key) {
    return translate(`workEnvironment.factors.${f.key}`);
  }
  return f.name || f.key || '';
}

export interface FactorGroup<T> {
  readonly category: FactorCategory;
  readonly items: readonly T[];
}

/** Factors grouped by category in catalogue order (empty categories dropped). */
export function groupByCategory<T extends { category: FactorCategory; sort?: number }>(
  factors: readonly T[],
): FactorGroup<T>[] {
  return FACTOR_CATEGORIES.map((category) => ({
    category,
    items: factors
      .filter((f) => f.category === category)
      .slice()
      .sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0)),
  })).filter((g) => g.items.length > 0);
}

/** The status sentence of a round (Hovedinformasjon). */
export function surveyStatusLine(s: WorkEnvSurvey): {
  key: string;
  tone: 'pass' | 'warn' | 'neutral' | 'info';
} {
  if (s.status === 'completed') {
    if (s.next_due_overdue) {
      return { key: 'workEnvironment.statusLine.dueAgain', tone: 'warn' };
    }
    if (s.findings_without_action > 0 || s.actions.open > 0) {
      return { key: 'workEnvironment.statusLine.completedOpen', tone: 'warn' };
    }
    return { key: 'workEnvironment.statusLine.completed', tone: 'pass' };
  }
  if (s.status === 'in_progress') {
    return { key: 'workEnvironment.statusLine.inProgress', tone: 'info' };
  }
  return { key: 'workEnvironment.statusLine.planned', tone: 'neutral' };
}

// --- list filters ---------------------------------------------------------------------

export interface WeListFilters {
  readonly status: SurveyStatus | '';
  readonly department_id: string;
  readonly sort: SurveySort;
}

export const WE_DEFAULT_FILTERS: WeListFilters = {
  status: '',
  department_id: '',
  sort: '-period_start',
};

/** Filters from query params / a saved view; unknown values fall back to the defaults. */
export function parseWeFilters(raw: Record<string, unknown>): WeListFilters {
  const status = String(raw['status'] ?? '');
  const sort = String(raw['sort'] ?? '');
  return {
    status: (SURVEY_STATUSES as readonly string[]).includes(status) ? (status as SurveyStatus) : '',
    department_id: typeof raw['department_id'] === 'string' ? raw['department_id'] : '',
    sort: (SURVEY_SORTS as readonly string[]).includes(sort)
      ? (sort as SurveySort)
      : WE_DEFAULT_FILTERS.sort,
  };
}

export function weQuery(q: string, f: WeListFilters, offset: number, limit: number): SurveyQuery {
  return {
    q: q || undefined,
    status: f.status ? [f.status] : undefined,
    department_id: f.department_id || undefined,
    sort: f.sort,
    limit,
    offset,
  };
}

/** `-period_start` -> `periodStartDesc` (i18n key of the sort option). */
export function weSortKey(sort: SurveySort): string {
  const desc = sort.startsWith('-');
  const name = sort.replace(/^-/, '').replace(/_([a-z])/g, (_, c: string) => c.toUpperCase());
  return desc ? `${name}Desc` : name;
}

// --- form: factor selection -----------------------------------------------------------

/** The selection key of a catalogue factor: `k:<key>` or `n:<category>:<name>`. */
export function pickKey(f: Pick<CatalogueFactor, 'key' | 'name' | 'category'>): string {
  return f.key ? `k:${f.key}` : `n:${f.category}:${f.name ?? ''}`;
}

/** The picked selection keys as the create body's `factors`. */
export function factorsBody(picked: readonly string[]): FactorIn[] {
  return picked.map((k) => {
    if (k.startsWith('k:')) {
      return { key: k.slice(2) };
    }
    const [, category, ...name] = k.split(':');
    return { name: name.join(':'), category: category as FactorCategory };
  });
}

/** Today as `YYYY-MM-DD` (local day). */
export function todayIso(now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}
