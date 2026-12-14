/**
 * Health surveillance (helseovervåking, forskrift om utførelse av arbeid kap. 14) DTOs,
 * mirroring `/api/v1/orgs/{org}/hse/health-surveillance`. Only the schedule and the
 * status are stored: no medical results (GDPR art. 9). Dates are ISO `YYYY-MM-DD`.
 */

/** The built-in exposure keys the backend seeds (`healthSurveillance.exposures.<key>`). */
export const BUILTIN_EXPOSURE_KEYS = [
  'noise',
  'vibration',
  'chemicals',
  'dust',
  'night_work',
  'radiation',
  'biological',
  'asbestos',
  'lead',
  'quartz',
  'isocyanates',
  'diving',
] as const;

export const DUE_FILTERS = [
  'overdue',
  'due_30',
  'due_90',
  'planned',
  'no_date',
  'follow_up',
] as const;
export type DueFilter = (typeof DUE_FILTERS)[number];

export const RECORD_STATUSES = ['active', 'ended', 'all'] as const;
export type RecordStatusFilter = (typeof RECORD_STATUSES)[number];

export const RECORD_SORTS = ['due_on', '-due_on', 'employee', 'exposure', '-updated_at'] as const;
export type RecordSort = (typeof RECORD_SORTS)[number];

export const DUE_STATES = ['overdue', 'due_soon', 'ok', 'no_date', 'ended'] as const;
export type DueState = (typeof DUE_STATES)[number];

export const OUTCOMES = ['completed', 'follow_up'] as const;
export type Outcome = (typeof OUTCOMES)[number];

export interface Ref {
  readonly id: string;
  readonly name: string | null;
}

export interface SupplierRef {
  readonly id: string;
  readonly code: string | null;
  readonly title: string | null;
  readonly url: string | null;
}

export interface ExposureType {
  readonly id: string;
  readonly key: string;
  /** Null for built-in types: translate `healthSurveillance.exposures.<key>`. */
  readonly name: string | null;
  readonly builtin: boolean;
  readonly interval_months: number;
  readonly legal_ref: string | null;
  readonly active: boolean;
  readonly position_ids: readonly string[];
  readonly positions: readonly { readonly id: string; readonly title: string }[];
  readonly active_count: number;
}

export interface ExposureTypeCreate {
  readonly name: string;
  readonly interval_months: number;
  readonly legal_ref?: string | null;
  readonly position_ids?: readonly string[];
}

export interface ExposureTypeUpdate {
  readonly name?: string;
  readonly interval_months?: number;
  readonly legal_ref?: string | null;
  readonly active?: boolean;
  readonly position_ids?: readonly string[];
}

export interface ExposureRef {
  readonly id: string;
  readonly key: string;
  readonly name: string | null;
  readonly builtin: boolean;
}

export interface EmployeeRef {
  readonly id: string;
  readonly code: string | null;
  readonly full_name: string;
  readonly user_id: string | null;
  readonly department_id: string | null;
  readonly department_name: string | null;
  readonly position_id: string | null;
  readonly position_title: string | null;
}

export interface HealthRecord {
  readonly id: string;
  readonly code: string;
  readonly url: string;
  readonly employee: EmployeeRef;
  readonly exposure_type: ExposureRef;
  readonly interval_months: number;
  readonly last_examined_on: string | null;
  readonly next_due_on: string | null;
  readonly planned_on: string | null;
  /** `planned_on ?? next_due_on`. */
  readonly due_on: string | null;
  readonly due_state: DueState;
  readonly days_until_due: number | null;
  readonly last_outcome: Outcome | null;
  readonly status: 'active' | 'ended';
  readonly started_on: string | null;
  readonly ended_on: string | null;
  /** The occupational health service (bedriftshelsetjeneste), a supplier. */
  readonly provider: SupplierRef | null;
  readonly responsible: Ref | null;
  /** Null unless the caller holds `hse:health_write` (then `note_restricted` is true). */
  readonly note: string | null;
  readonly note_restricted: boolean;
  readonly can_edit: boolean;
  readonly created_at: string;
  readonly updated_at: string;
}

export interface RecordCounts {
  readonly active: number;
  readonly overdue: number;
  readonly due_30: number;
  readonly follow_up: number;
  readonly planned: number;
}

/** The regulation behind the register, and the org's obligation record for it (if any). */
export interface HsLaw {
  readonly reference: string;
  readonly title: string | null;
  readonly obligation: { readonly id: string; readonly title: string; readonly url: string } | null;
}

export interface RecordList {
  readonly items: readonly HealthRecord[];
  readonly total: number;
  readonly counts: RecordCounts;
  readonly law?: HsLaw | null;
}

export interface RecordQuery {
  readonly q?: string;
  readonly exposure_type_id?: string;
  readonly department_id?: string;
  readonly employee_id?: string;
  readonly due?: DueFilter;
  readonly status?: RecordStatusFilter;
  readonly sort?: RecordSort;
  readonly limit?: number;
  readonly offset?: number;
}

export interface RecordCreate {
  readonly employee_id: string;
  readonly exposure_type_id: string;
  readonly interval_months?: number | null;
  readonly last_examined_on?: string | null;
  readonly next_due_on?: string | null;
  readonly planned_on?: string | null;
  readonly provider_supplier_id?: string | null;
  readonly responsible_user_id?: string | null;
  readonly note?: string | null;
}

export interface RecordUpdate {
  readonly interval_months?: number | null;
  readonly last_examined_on?: string | null;
  readonly next_due_on?: string | null;
  readonly planned_on?: string | null;
  readonly provider_supplier_id?: string | null;
  readonly responsible_user_id?: string | null;
  readonly note?: string | null;
  readonly status?: 'active' | 'ended';
  readonly ended_on?: string | null;
}

export interface Examination {
  readonly id: string;
  readonly examined_on: string;
  readonly outcome: Outcome;
  readonly provider: SupplierRef | null;
  readonly note: string | null;
  readonly recorded_by: Ref | null;
  readonly created_at: string;
}

export interface ExaminationCreate {
  readonly examined_on: string;
  readonly outcome: Outcome;
  readonly provider_supplier_id?: string | null;
  readonly note?: string | null;
}

export interface PlanRequest {
  readonly exposure_type_id: string;
  readonly planned_on: string;
  readonly provider_supplier_id?: string | null;
  readonly scope: 'due' | 'all';
  readonly due_within_days?: number;
  readonly record_ids?: readonly string[];
}

export interface PlanResult {
  readonly updated: number;
  readonly ids: readonly string[];
}

export interface EnrolRequest {
  readonly exposure_type_id: string;
  readonly employee_ids?: readonly string[];
  readonly position_ids?: readonly string[];
  readonly next_due_on?: string | null;
}

export interface EnrolResult {
  readonly created: number;
  readonly skipped: number;
  readonly ids: readonly string[];
}

export interface ProviderListQuery {
  readonly exposure_type_id?: string;
  readonly provider_supplier_id?: string;
  readonly due_before?: string;
}

export interface ProviderRow {
  readonly employee_name: string;
  readonly employee_number: string | null;
  readonly department: string | null;
  readonly position: string | null;
  readonly exposure: string;
  readonly interval_months: number;
  readonly last_examined_on: string | null;
  readonly next_due_on: string | null;
  readonly planned_on: string | null;
}

export interface ProviderList {
  readonly items: readonly ProviderRow[];
  readonly generated_at: string;
}

export interface Items<T> {
  readonly items: readonly T[];
}
