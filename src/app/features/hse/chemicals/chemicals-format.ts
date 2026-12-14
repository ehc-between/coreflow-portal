import { BadgeTone } from '../../../shared/ui/badge/badge';
import { ModuleNavItem } from '../../../shared/ui/module-nav/module-nav';
import { Breadcrumb } from '../../../shared/ui/page-header/page-header';
import { HSE_NAV } from '../shared/hse-shared';
import {
  CHEMICAL_SORTS,
  CHEMICAL_STATUSES,
  ChemicalQuery,
  ChemicalSort,
  ChemicalStatus,
  ExposureLevel,
  GHS_PICTOGRAMS,
  LocalizedText,
  SDS_STATUSES,
  SdsStatus,
} from './data/chemicals.models';

export const CHEMICALS_LINK = '/hse/chemicals';
export const CHEMICALS_ENTITY = 'chemical';

/** The register's breadcrumb (after the HSE root crumb). */
export const CHEMICALS_CRUMB: Breadcrumb = {
  labelKey: 'chemicals.list.title',
  link: CHEMICALS_LINK,
};

/** The HSE sub-pages (the register is one of them, `hse.nav.chemicals`). */
export const CHEMICALS_NAV: readonly ModuleNavItem[] = HSE_NAV;

/** Badge tone of a safety data sheet state: missing / outdated red, due soon amber, ok green. */
export function sdsTone(status: SdsStatus): BadgeTone {
  switch (status) {
    case 'missing':
    case 'outdated':
      return 'fail';
    case 'due_soon':
      return 'warn';
    default:
      return 'pass';
  }
}

/** Lifecycle tone value of a chemical status (`app-status-badge meaning="lifecycle"`). */
export function chemicalStatusValue(status: ChemicalStatus): string {
  return status === 'in_use' ? 'active' : 'retired';
}

/**
 * The exposure score (likelihood × consequence) and its level, as a live preview in
 * the form. Bands follow the default 5×5 risk matrix (1-4 low, 5-9 medium, 10-15
 * high, 16+ critical, as the server); the saved record carries the server's own level.
 */
export function exposurePreview(
  likelihood: number | null,
  consequence: number | null,
): { score: number; level: ExposureLevel } | null {
  if (!likelihood || !consequence) {
    return null;
  }
  const score = likelihood * consequence;
  const level: ExposureLevel =
    score >= 16 ? 'critical' : score >= 10 ? 'high' : score >= 5 ? 'medium' : 'low';
  return { score, level };
}

/** A catalogue text in the UI language (falls back to English, then the other one). */
export function localized(text: LocalizedText | null | undefined, lang: string): string {
  if (!text) {
    return '';
  }
  return (lang === 'nb' ? text.nb || text.en : text.en || text.nb) ?? '';
}

// --- list filters -----------------------------------------------------------------------

export const HAZARD_FILTERS = ['', 'hazardous', 'none', ...GHS_PICTOGRAMS] as const;

export interface ChemicalListFilters {
  readonly status: ChemicalStatus | 'all';
  readonly location: string;
  readonly hazard: string;
  readonly sds_status: SdsStatus | '';
  readonly sort: ChemicalSort;
}

export const CHEMICAL_DEFAULT_FILTERS: ChemicalListFilters = {
  status: 'in_use',
  location: '',
  hazard: '',
  sds_status: '',
  sort: 'name',
};

/** Filters from the URL or a saved view (unknown values fall back to the defaults). */
export function parseChemicalFilters(
  raw: Readonly<Record<string, string | null | undefined>>,
): ChemicalListFilters {
  const pick = <T extends string>(value: string | null | undefined, allowed: readonly T[], d: T) =>
    value && (allowed as readonly string[]).includes(value) ? (value as T) : d;
  return {
    status: pick(raw['status'], ['all', ...CHEMICAL_STATUSES], 'in_use'),
    location: (raw['location'] ?? '').trim(),
    hazard: pick(raw['hazard'], HAZARD_FILTERS, ''),
    sds_status: pick(raw['sds_status'], ['', ...SDS_STATUSES], ''),
    sort: pick(raw['sort'], CHEMICAL_SORTS, 'name'),
  };
}

export function chemicalQuery(
  q: string,
  f: ChemicalListFilters,
  offset: number,
  limit: number,
): ChemicalQuery {
  return {
    q: q.trim() || undefined,
    status: f.status === 'all' ? undefined : [f.status],
    location: f.location || undefined,
    hazard: f.hazard || undefined,
    sds_status: f.sds_status ? [f.sds_status] : undefined,
    sort: f.sort,
    limit,
    offset,
  };
}

/** i18n key suffix (`chemicals.sort.<key>`) of a sort option. */
export function chemicalSortKey(sort: ChemicalSort): string {
  return sort.replace(/^-/, 'desc_');
}
