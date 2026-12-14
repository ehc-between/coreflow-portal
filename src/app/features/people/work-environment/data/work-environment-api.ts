import { HttpContext } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, shareReplay } from 'rxjs';
import { codedErrorDetail } from '../../../../core/deviations/deviation-errors';
import { ApiService, QueryParams } from '../../../../core/http/api.service';
import { SKIP_ERROR_TOAST } from '../../../../core/http/error.interceptor';
import { TaskDetail } from '../../../../core/tasks/task.models';
import { ListResponse } from '../../../hse/data/hse.models';
import { hseErrorKey } from '../../../hse/data/hse-errors';
import {
  FactorActionIn,
  FactorIn,
  FactorUpdate,
  SurveyCreate,
  SurveyQuery,
  SurveyUpdate,
  WE_ERROR_CODES,
  WorkEnvCatalogue,
  WorkEnvFactor,
  WorkEnvSummary,
  WorkEnvSurvey,
} from './work-environment.models';

/** Mutations toast their own coded message (see `workEnvErrorKey`). */
const quiet = () => ({ context: new HttpContext().set(SKIP_ERROR_TOAST, true) });

/**
 * The work environment survey API, `v1/orgs/{org}/hse/work-environment`: rounds
 * (list, summary, CRUD), the factor catalogue (cached per org), the factors of a
 * round and follow-up actions (tasks) per factor.
 */
@Injectable({ providedIn: 'root' })
export class WorkEnvironmentApi {
  private readonly api = inject(ApiService);
  private readonly catalogues = new Map<string, Observable<WorkEnvCatalogue>>();

  private base(orgId: string): string {
    return `v1/orgs/${orgId}/hse/work-environment`;
  }

  list(orgId: string, query: SurveyQuery = {}): Observable<ListResponse<WorkEnvSurvey>> {
    const params: QueryParams = {
      ...query,
      q: query.q || undefined,
      department_id: query.department_id || undefined,
      status: query.status && query.status.length ? query.status.join(',') : undefined,
    };
    return this.api.get<ListResponse<WorkEnvSurvey>>(this.base(orgId), { params });
  }

  summary(orgId: string): Observable<WorkEnvSummary> {
    return this.api.get<WorkEnvSummary>(`${this.base(orgId)}/summary`);
  }

  catalogue(orgId: string): Observable<WorkEnvCatalogue> {
    let cached = this.catalogues.get(orgId);
    if (!cached) {
      cached = this.api
        .get<WorkEnvCatalogue>(`${this.base(orgId)}/catalogue`)
        .pipe(shareReplay({ bufferSize: 1, refCount: false }));
      this.catalogues.set(orgId, cached);
    }
    return cached;
  }

  /** Own factors added in a round show up in the catalogue: drop the cache. */
  invalidateCatalogue(orgId: string): void {
    this.catalogues.delete(orgId);
  }

  get(orgId: string, id: string): Observable<WorkEnvSurvey> {
    return this.api.get<WorkEnvSurvey>(`${this.base(orgId)}/${id}`);
  }

  create(orgId: string, body: SurveyCreate): Observable<WorkEnvSurvey> {
    return this.api.post<WorkEnvSurvey>(this.base(orgId), body, quiet());
  }

  update(orgId: string, id: string, body: SurveyUpdate): Observable<WorkEnvSurvey> {
    return this.api.patch<WorkEnvSurvey>(`${this.base(orgId)}/${id}`, body, quiet());
  }

  delete(orgId: string, id: string): Observable<void> {
    return this.api.delete<void>(`${this.base(orgId)}/${id}`, quiet());
  }

  addFactor(orgId: string, id: string, body: FactorIn): Observable<WorkEnvFactor> {
    return this.api.post<WorkEnvFactor>(`${this.base(orgId)}/${id}/factors`, body, quiet());
  }

  updateFactor(
    orgId: string,
    id: string,
    factorId: string,
    body: FactorUpdate,
  ): Observable<WorkEnvFactor> {
    return this.api.patch<WorkEnvFactor>(
      `${this.base(orgId)}/${id}/factors/${factorId}`,
      body,
      quiet(),
    );
  }

  deleteFactor(orgId: string, id: string, factorId: string): Observable<void> {
    return this.api.delete<void>(`${this.base(orgId)}/${id}/factors/${factorId}`, quiet());
  }

  createAction(
    orgId: string,
    id: string,
    factorId: string,
    body: FactorActionIn,
  ): Observable<TaskDetail> {
    return this.api.post<TaskDetail>(
      `${this.base(orgId)}/${id}/factors/${factorId}/actions`,
      body,
      quiet(),
    );
  }
}

/**
 * The translation key for a failed request: `workEnvironment.errors.<code>` for the
 * register's own codes, otherwise the HSE module's mapping (403, 422, status).
 */
export function workEnvErrorKey(error: unknown): string {
  const detail = codedErrorDetail(error);
  if (detail && (WE_ERROR_CODES as readonly string[]).includes(detail.code)) {
    return `workEnvironment.errors.${detail.code}`;
  }
  return hseErrorKey(error);
}
