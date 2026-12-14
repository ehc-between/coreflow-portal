/**
 * DTOs of the work environment survey API (`/api/v1/orgs/{org}/hse/work-environment`),
 * mirroring coreflow-core `app/modules/hse/work_environment/schemas.py`.
 */
import { AssigneeIn, TaskPriority } from '../../../../core/tasks/task.models';
import { LinkedRef, UserRef } from '../../../hse/data/hse.models';

export const SURVEY_STATUSES = ['planned', 'in_progress', 'completed'] as const;
export type SurveyStatus = (typeof SURVEY_STATUSES)[number];

export const SURVEY_SCOPES = ['org', 'department', 'location', 'position'] as const;
export type SurveyScope = (typeof SURVEY_SCOPES)[number];

export const FACTOR_CATEGORIES = [
  'physical',
  'chemical',
  'biological',
  'ergonomic',
  'organisational',
  'psychosocial',
] as const;
export type FactorCategory = (typeof FACTOR_CATEGORIES)[number];

export const ASSESSMENTS = ['not_assessed', 'ok', 'improve', 'must_fix', 'not_relevant'] as const;
export type Assessment = (typeof ASSESSMENTS)[number];

export const METHODS = [
  'walkthrough',
  'interviews',
  'questionnaire',
  'measurements',
  'documents',
] as const;
export type Method = (typeof METHODS)[number];

export const RISK_LEVELS = ['low', 'medium', 'high', 'critical'] as const;
export type WeRiskLevel = (typeof RISK_LEVELS)[number];

export const SURVEY_SORTS = [
  '-period_start',
  'period_start',
  '-created_at',
  'code',
  'title',
  'next_due_on',
] as const;
export type SurveySort = (typeof SURVEY_SORTS)[number];

/** The built-in factor keys of the backend catalogue (`catalogue.py`). */
export const BUILTIN_FACTORS = [
  'noise',
  'lighting',
  'indoor_climate',
  'thermal',
  'vibration',
  'radiation',
  'machinery',
  'falls',
  'electrical',
  'fire',
  'chemicals',
  'dust_fumes',
  'biological_agents',
  'heavy_lifting',
  'repetitive_work',
  'work_postures',
  'screen_work',
  'standing_work',
  'working_hours',
  'shift_night_work',
  'lone_work',
  'training_instruction',
  'change_management',
  'remote_work',
  'workload',
  'role_clarity',
  'autonomy',
  'conflicts',
  'harassment',
  'violence_threats',
  'leadership_support',
  'emotional_demands',
] as const;

export const WE_ERROR_CODES = [
  'title_required',
  'invalid_factor',
  'factor_exists',
  'invalid_scope',
  'invalid_survey',
  'invalid_risk',
  'invalid_chemical',
  'invalid_department',
  'invalid_member',
] as const;

export interface ActionCounts {
  readonly total: number;
  readonly open: number;
  readonly overdue: number;
  readonly done: number;
}

export interface WorkEnvFactor {
  readonly id: string;
  readonly survey_id: string;
  readonly category: FactorCategory;
  readonly key: string | null;
  readonly name: string | null;
  readonly builtin: boolean;
  readonly sort: number;
  readonly assessment: Assessment;
  readonly finding: string | null;
  readonly likelihood: number | null;
  readonly consequence: number | null;
  readonly risk_score: number | null;
  readonly risk_level: WeRiskLevel | null;
  readonly risk_id: string | null;
  readonly risk: LinkedRef | null;
  readonly chemical_ids: readonly string[];
  readonly chemicals: readonly LinkedRef[];
  readonly action_task_ids: readonly string[];
  readonly actions: ActionCounts;
  readonly updated_at: string;
}

export interface AssessmentCounts {
  readonly not_assessed: number;
  readonly ok: number;
  readonly improve: number;
  readonly must_fix: number;
  readonly not_relevant: number;
}

export interface WorkEnvSurvey {
  readonly id: string;
  readonly org_id: string;
  readonly code: string;
  readonly title: string;
  readonly scope: SurveyScope;
  readonly department_id: string | null;
  readonly department: { readonly id: string; readonly name: string | null } | null;
  readonly location: string | null;
  readonly position_id: string | null;
  readonly position: { readonly id: string; readonly title: string | null } | null;
  readonly status: SurveyStatus;
  readonly period_start: string | null;
  readonly period_end: string | null;
  readonly responsible: UserRef | null;
  readonly participant_user_ids: readonly string[];
  readonly participant_users: readonly UserRef[];
  readonly participants: readonly string[];
  readonly safety_rep_involved: boolean | null;
  readonly safety_rep: UserRef | null;
  readonly methods: readonly Method[];
  readonly feedback_survey_id: string | null;
  readonly feedback_survey: LinkedRef | null;
  readonly summary: string | null;
  readonly completed_on: string | null;
  readonly interval_months: number;
  readonly next_due_on: string | null;
  readonly next_due_overdue: boolean;
  readonly counts: AssessmentCounts;
  readonly factor_count: number;
  readonly actions: ActionCounts;
  readonly findings_without_action: number;
  readonly factors: readonly WorkEnvFactor[] | null;
  readonly created_by: UserRef | null;
  readonly created_at: string;
  readonly updated_at: string;
  readonly url: string;
}

export interface WorkEnvSummary {
  readonly total: number;
  readonly planned: number;
  readonly in_progress: number;
  readonly completed: number;
  readonly open_findings: number;
  readonly findings_without_action: number;
  readonly open_actions: number;
  readonly next_due_on: string | null;
  readonly next_due_overdue: boolean;
  readonly last_completed_on: string | null;
}

export interface CatalogueFactor {
  readonly key: string | null;
  readonly category: FactorCategory;
  readonly builtin: boolean;
  readonly name: string | null;
  readonly proposed: boolean;
}

export interface WorkEnvCatalogue {
  readonly categories: readonly FactorCategory[];
  readonly assessments: readonly Assessment[];
  readonly methods: readonly Method[];
  readonly factors: readonly CatalogueFactor[];
  readonly industries: readonly string[];
  readonly proposed_keys: readonly string[];
  readonly interval_months: number;
}

export interface FactorIn {
  readonly key?: string | null;
  readonly name?: string | null;
  readonly category?: FactorCategory | null;
}

export interface SurveyFieldsIn {
  readonly scope?: SurveyScope | null;
  readonly department_id?: string | null;
  readonly location?: string | null;
  readonly position_id?: string | null;
  readonly period_start?: string | null;
  readonly period_end?: string | null;
  readonly responsible_user_id?: string | null;
  readonly participant_user_ids?: readonly string[] | null;
  readonly participants?: readonly string[] | null;
  readonly safety_rep_involved?: boolean | null;
  readonly safety_rep_user_id?: string | null;
  readonly methods?: readonly Method[] | null;
  readonly feedback_survey_id?: string | null;
  readonly summary?: string | null;
  readonly interval_months?: number | null;
  readonly next_due_on?: string | null;
}

export interface SurveyCreate extends SurveyFieldsIn {
  readonly title: string;
  readonly status?: SurveyStatus;
  readonly factors?: readonly FactorIn[];
}

export interface SurveyUpdate extends SurveyFieldsIn {
  readonly title?: string;
  readonly status?: SurveyStatus;
  readonly completed_on?: string | null;
}

export interface FactorUpdate {
  readonly name?: string | null;
  readonly assessment?: Assessment;
  readonly finding?: string | null;
  readonly likelihood?: number | null;
  readonly consequence?: number | null;
  readonly risk_id?: string | null;
  readonly chemical_ids?: readonly string[];
  readonly sort?: number;
}

export interface FactorActionIn {
  readonly title: string;
  readonly description?: string | null;
  readonly assignee?: AssigneeIn | null;
  readonly due_at?: string | null;
  readonly priority?: TaskPriority;
}

export interface SurveyQuery {
  readonly q?: string;
  readonly status?: readonly SurveyStatus[];
  readonly department_id?: string;
  readonly sort?: SurveySort;
  readonly limit?: number;
  readonly offset?: number;
}
