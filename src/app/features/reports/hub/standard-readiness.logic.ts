import { AuditPrepAudit } from '../../../core/standards/standards.models';
import { ReportRow } from './report-groups';

/**
 * "Klar for revisjon" (S5, #150): the produce → review → export path of one standard.
 * Pure, so the step rules are unit tested.
 */
export const STEPS = ['fill', 'make', 'share'] as const;
export type Step = (typeof STEPS)[number];
export type StepState = 'done' | 'current' | 'todo';

/**
 * 1 "Fyll ut det som mangler" is done when no requirement lacks documentation.
 * 2 "Se gjennom og lag rapporten" is done once a report of the standard has been made.
 * 3 "Last ned og del" follows step 2 (a made file is in Arkiv).
 * The first step that is not done is the current one.
 */
export function stepStates(gapTotal: number, rows: readonly ReportRow[]): Record<Step, StepState> {
  const made = rows.some((r) => !!r.output.last);
  const done: Record<Step, boolean> = { fill: gapTotal === 0, make: made, share: made };
  const out = {} as Record<Step, StepState>;
  let current = false;
  for (const step of STEPS) {
    if (done[step]) {
      out[step] = 'done';
    } else if (!current) {
      out[step] = 'current';
      current = true;
    } else {
      out[step] = 'todo';
    }
  }
  return out;
}

/** The next audit's date has passed (date-only, local). */
export function auditOverdue(audit: AuditPrepAudit | null, today: Date): boolean {
  const m = audit?.date?.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) {
    return false;
  }
  const day = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return day < new Date(today.getFullYear(), today.getMonth(), today.getDate());
}
