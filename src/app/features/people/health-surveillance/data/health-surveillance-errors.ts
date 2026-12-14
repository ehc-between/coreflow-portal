import { HttpErrorResponse } from '@angular/common/http';
import { codedErrorDetail } from '../../../../core/deviations/deviation-errors';
import { httpErrorMessageKey } from '../../../../core/http/error.interceptor';

/** Codes the endpoints return in a 4xx `detail: {code}`; each has `healthSurveillance.errors.<code>`. */
export const HS_ERROR_CODES = [
  'invalid_employee',
  'invalid_exposure_type',
  'invalid_supplier',
  'invalid_user',
  'invalid_interval',
  'invalid_outcome',
  'already_registered',
] as const;

export type HsErrorCode = (typeof HS_ERROR_CODES)[number];

/**
 * The translation key for a failed request: the coded message when known,
 * `forbidden` for a 403, `validation` for another 422, otherwise the neutral
 * global status message. The backend's English text is never shown.
 */
export function hsErrorKey(error: unknown): string {
  const detail = codedErrorDetail(error);
  if (detail && (HS_ERROR_CODES as readonly string[]).includes(detail.code)) {
    return `healthSurveillance.errors.${detail.code}`;
  }
  if (error instanceof HttpErrorResponse) {
    if (error.status === 403) {
      return 'healthSurveillance.errors.forbidden';
    }
    if (error.status === 422) {
      return 'healthSurveillance.errors.validation';
    }
    return httpErrorMessageKey(error.status);
  }
  return 'errors.generic';
}

/** The id of the existing record from a 409 `already_registered` answer (else null). */
export function existingRecordId(error: unknown): string | null {
  if (!(error instanceof HttpErrorResponse) || error.status !== 409) {
    return null;
  }
  const detail = (error.error as { detail?: { code?: unknown; id?: unknown } } | null)?.detail;
  return detail?.code === 'already_registered' && typeof detail.id === 'string' ? detail.id : null;
}
