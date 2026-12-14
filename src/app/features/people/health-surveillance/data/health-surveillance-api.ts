import { HttpContext } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiService, QueryParams } from '../../../../core/http/api.service';
import { SKIP_ERROR_TOAST } from '../../../../core/http/error.interceptor';
import {
  EnrolRequest,
  EnrolResult,
  Examination,
  ExaminationCreate,
  ExposureType,
  ExposureTypeCreate,
  ExposureTypeUpdate,
  HealthRecord,
  Items,
  PlanRequest,
  PlanResult,
  ProviderList,
  ProviderListQuery,
  RecordCreate,
  RecordList,
  RecordQuery,
  RecordUpdate,
} from './health-surveillance.models';

/** Mutations toast their own coded message (see `hsErrorKey`), so skip the generic one. */
const quiet = () => ({ context: new HttpContext().set(SKIP_ERROR_TOAST, true) });

/**
 * Health surveillance (kap. 14) API under `v1/orgs/{org}/hse/health-surveillance`.
 * Reads need `hse:health_read` (`/mine`: any member); writes `hse:health_write`.
 * The server audit-logs every record read.
 */
@Injectable({ providedIn: 'root' })
export class HealthSurveillanceApi {
  private readonly api = inject(ApiService);

  private base(orgId: string): string {
    return `v1/orgs/${orgId}/hse/health-surveillance`;
  }

  // --- exposure types -----------------------------------------------------------------

  listExposureTypes(orgId: string, includeInactive = false): Observable<Items<ExposureType>> {
    return this.api.get<Items<ExposureType>>(`${this.base(orgId)}/exposure-types`, {
      params: { include_inactive: includeInactive },
    });
  }

  createExposureType(orgId: string, body: ExposureTypeCreate): Observable<ExposureType> {
    return this.api.post<ExposureType>(`${this.base(orgId)}/exposure-types`, body, quiet());
  }

  updateExposureType(
    orgId: string,
    id: string,
    body: ExposureTypeUpdate,
  ): Observable<ExposureType> {
    return this.api.patch<ExposureType>(`${this.base(orgId)}/exposure-types/${id}`, body, quiet());
  }

  // --- records ------------------------------------------------------------------------

  list(orgId: string, query: RecordQuery = {}): Observable<RecordList> {
    const params: QueryParams = {
      q: query.q?.trim() || undefined,
      exposure_type_id: query.exposure_type_id || undefined,
      department_id: query.department_id || undefined,
      employee_id: query.employee_id || undefined,
      due: query.due || undefined,
      status: query.status || undefined,
      sort: query.sort || undefined,
      limit: query.limit,
      offset: query.offset,
    };
    return this.api.get<RecordList>(this.base(orgId), { params });
  }

  get(orgId: string, id: string): Observable<HealthRecord> {
    return this.api.get<HealthRecord>(`${this.base(orgId)}/${id}`, quiet());
  }

  create(orgId: string, body: RecordCreate): Observable<HealthRecord> {
    return this.api.post<HealthRecord>(this.base(orgId), body, quiet());
  }

  update(orgId: string, id: string, body: RecordUpdate): Observable<HealthRecord> {
    return this.api.patch<HealthRecord>(`${this.base(orgId)}/${id}`, body, quiet());
  }

  remove(orgId: string, id: string): Observable<void> {
    return this.api.delete<void>(`${this.base(orgId)}/${id}`, quiet());
  }

  examinations(orgId: string, id: string): Observable<Items<Examination>> {
    return this.api.get<Items<Examination>>(`${this.base(orgId)}/${id}/examinations`);
  }

  recordExamination(orgId: string, id: string, body: ExaminationCreate): Observable<HealthRecord> {
    return this.api.post<HealthRecord>(`${this.base(orgId)}/${id}/examinations`, body, quiet());
  }

  plan(orgId: string, body: PlanRequest): Observable<PlanResult> {
    return this.api.post<PlanResult>(`${this.base(orgId)}/plan`, body, quiet());
  }

  enrol(orgId: string, body: EnrolRequest): Observable<EnrolResult> {
    return this.api.post<EnrolResult>(`${this.base(orgId)}/enrol`, body, quiet());
  }

  providerList(orgId: string, query: ProviderListQuery = {}): Observable<ProviderList> {
    return this.api.get<ProviderList>(`${this.base(orgId)}/provider-list`, {
      params: { ...providerParams(query), format: 'json' },
    });
  }

  providerListCsv(orgId: string, query: ProviderListQuery = {}): Observable<Blob> {
    return this.api.getBlob(`${this.base(orgId)}/provider-list`, {
      params: { ...providerParams(query), format: 'csv' },
    });
  }

  mine(orgId: string): Observable<Items<HealthRecord>> {
    return this.api.get<Items<HealthRecord>>(`${this.base(orgId)}/mine`);
  }
}

function providerParams(query: ProviderListQuery): QueryParams {
  return {
    exposure_type_id: query.exposure_type_id || undefined,
    provider_supplier_id: query.provider_supplier_id || undefined,
    due_before: query.due_before || undefined,
  };
}
