import { LinkedRef, PpeCategory, UserRef } from '../../data/hse.models';

/** The chemical register (stoffkartotek), `v1/orgs/{org}/hse/chemicals`. */

export const CHEMICAL_STATUSES = ['in_use', 'phased_out'] as const;
export type ChemicalStatus = (typeof CHEMICAL_STATUSES)[number];

export const SDS_STATUSES = ['missing', 'outdated', 'due_soon', 'ok'] as const;
export type SdsStatus = (typeof SDS_STATUSES)[number];

export const QUANTITY_CLASSES = ['small', 'medium', 'large'] as const;
export type QuantityClass = (typeof QUANTITY_CLASSES)[number];

export const SIGNAL_WORDS = ['danger', 'warning'] as const;
export type SignalWord = (typeof SIGNAL_WORDS)[number];

export const EXPOSURE_LEVELS = ['low', 'medium', 'high', 'critical'] as const;
export type ExposureLevel = (typeof EXPOSURE_LEVELS)[number];

/** The nine GHS pictograms (CLP). */
export const GHS_PICTOGRAMS = [
  'GHS01',
  'GHS02',
  'GHS03',
  'GHS04',
  'GHS05',
  'GHS06',
  'GHS07',
  'GHS08',
  'GHS09',
] as const;

export const CHEMICAL_SORTS = [
  'name',
  '-created_at',
  'code',
  'sds_revision_due',
  '-exposure_score',
] as const;
export type ChemicalSort = (typeof CHEMICAL_SORTS)[number];

/** Codes the chemical endpoints return in a 422 `detail: {code}`. */
export const CHEMICAL_ERROR_CODES = [
  'name_required',
  'invalid_user',
  'invalid_department',
  'invalid_supplier',
  'invalid_risk',
  'invalid_ppe_item',
  'invalid_statement',
  'invalid_pictogram',
] as const;

export interface DepartmentRef {
  readonly id: string;
  readonly name: string;
}

/** Writable fields (`ChemicalIn`); every one optional except `name` on create. */
export interface ChemicalFields {
  readonly name?: string;
  readonly producer?: string | null;
  readonly supplier_id?: string | null;
  readonly cas_number?: string | null;
  readonly use_description?: string | null;
  readonly location?: string | null;
  readonly department_id?: string | null;
  readonly quantity_class?: QuantityClass | null;
  readonly quantity_note?: string | null;
  readonly signal_word?: SignalWord | null;
  readonly pictograms?: readonly string[];
  readonly hazard_statements?: readonly string[];
  readonly precautionary_statements?: readonly string[];
  readonly sds_date?: string | null;
  readonly sds_revision_due?: string | null;
  readonly exposure_likelihood?: number | null;
  readonly exposure_consequence?: number | null;
  readonly exposure_measures?: string | null;
  readonly risk_id?: string | null;
  readonly required_ppe?: readonly string[];
  readonly ppe_item_ids?: readonly string[];
  readonly substitution_assessed?: boolean;
  readonly substitution_note?: string | null;
  readonly responsible_user_id?: string | null;
  readonly status?: ChemicalStatus;
  readonly notes?: string | null;
}

export interface ChemicalCreate extends ChemicalFields {
  readonly name: string;
}

export type ChemicalUpdate = ChemicalFields;

export interface Chemical {
  readonly id: string;
  readonly org_id: string;
  readonly code: string;
  readonly name: string;
  readonly producer: string | null;
  readonly supplier_id: string | null;
  readonly supplier: LinkedRef | null;
  readonly cas_number: string | null;
  readonly use_description: string | null;
  readonly location: string | null;
  readonly department_id: string | null;
  readonly department: DepartmentRef | null;
  readonly quantity_class: QuantityClass | null;
  readonly quantity_note: string | null;
  readonly signal_word: SignalWord | null;
  readonly pictograms: readonly string[];
  readonly hazard_statements: readonly string[];
  readonly precautionary_statements: readonly string[];
  readonly sds_date: string | null;
  readonly sds_revision_due: string | null;
  readonly exposure_likelihood: number | null;
  readonly exposure_consequence: number | null;
  readonly exposure_measures: string | null;
  readonly risk_id: string | null;
  readonly risk: LinkedRef | null;
  readonly required_ppe: readonly (PpeCategory | string)[];
  readonly ppe_item_ids: readonly string[];
  readonly ppe_items: readonly LinkedRef[];
  readonly substitution_assessed: boolean;
  readonly substitution_note: string | null;
  /** Not on the wire (the API sends `responsible`); kept optional for older payloads. */
  readonly responsible_user_id?: string | null;
  readonly responsible: UserRef | null;
  readonly status: ChemicalStatus;
  readonly notes: string | null;
  readonly hazardous: boolean;
  readonly sds_status: SdsStatus;
  readonly sds_file_count: number;
  readonly exposure_score: number | null;
  readonly exposure_level: ExposureLevel | null;
  readonly phased_out_at: string | null;
  readonly created_by: UserRef | null;
  readonly created_at: string;
  readonly updated_at: string;
  readonly url: string;
}

export interface ChemicalQuery {
  readonly q?: string;
  readonly status?: readonly ChemicalStatus[];
  readonly location?: string;
  readonly department_id?: string;
  /** A GHS code (`GHS02`), `hazardous` or `none`. */
  readonly hazard?: string;
  readonly sds_status?: readonly SdsStatus[];
  readonly sort?: ChemicalSort;
  readonly limit?: number;
  readonly offset?: number;
}

export interface ChemicalSummary {
  readonly total: number;
  readonly in_use: number;
  readonly phased_out: number;
  readonly hazardous: number;
  readonly sds_missing: number;
  readonly sds_outdated: number;
  readonly sds_due_soon: number;
  /** Distinct non-empty locations (filter dropdown). */
  readonly locations: readonly string[];
}

export interface LocalizedText {
  readonly en: string;
  readonly nb: string;
}

export interface CataloguePictogram {
  readonly code: string;
  readonly label: LocalizedText;
}

export interface CatalogueStatement {
  readonly code: string;
  readonly text: LocalizedText;
}

export interface ChemicalCatalogue {
  readonly pictograms: readonly CataloguePictogram[];
  readonly hazard_statements: readonly CatalogueStatement[];
  readonly precautionary_statements: readonly CatalogueStatement[];
  readonly quantity_classes: readonly string[];
  readonly ppe_categories: readonly string[];
  readonly sds_max_age_years: number;
}

export const EMPTY_CATALOGUE: ChemicalCatalogue = {
  pictograms: [],
  hazard_statements: [],
  precautionary_statements: [],
  quantity_classes: [...QUANTITY_CLASSES],
  ppe_categories: [],
  sds_max_age_years: 3,
};
