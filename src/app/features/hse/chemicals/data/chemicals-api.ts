import { HttpContext } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, shareReplay } from 'rxjs';
import { codedErrorDetail } from '../../../../core/deviations/deviation-errors';
import { ApiService, QueryParams } from '../../../../core/http/api.service';
import { SKIP_ERROR_TOAST } from '../../../../core/http/error.interceptor';
import { ListResponse } from '../../data/hse.models';
import { hseErrorKey } from '../../data/hse-errors';
import {
  CHEMICAL_ERROR_CODES,
  Chemical,
  ChemicalCatalogue,
  ChemicalCreate,
  ChemicalQuery,
  ChemicalSummary,
  ChemicalUpdate,
} from './chemicals.models';

/** Mutations toast their own coded message (see `chemicalErrorKey`). */
const quiet = () => ({ context: new HttpContext().set(SKIP_ERROR_TOAST, true) });

function csv(values: readonly string[] | undefined): string | undefined {
  return values && values.length ? values.join(',') : undefined;
}

/**
 * The chemical register (stoffkartotek) API, `v1/orgs/{org}/hse/chemicals`: list
 * with filters, a summary (counters + locations), the GHS / H / P catalogue (cached
 * per org; it does not change at runtime) and CRUD.
 */
@Injectable({ providedIn: 'root' })
export class ChemicalsApi {
  private readonly api = inject(ApiService);
  private readonly catalogues = new Map<string, Observable<ChemicalCatalogue>>();

  private base(orgId: string): string {
    return `v1/orgs/${orgId}/hse/chemicals`;
  }

  list(orgId: string, query: ChemicalQuery = {}): Observable<ListResponse<Chemical>> {
    const params: QueryParams = {
      ...query,
      q: query.q || undefined,
      location: query.location || undefined,
      department_id: query.department_id || undefined,
      hazard: query.hazard || undefined,
      status: csv(query.status),
      sds_status: csv(query.sds_status),
    };
    return this.api.get<ListResponse<Chemical>>(this.base(orgId), { params });
  }

  summary(orgId: string): Observable<ChemicalSummary> {
    return this.api.get<ChemicalSummary>(`${this.base(orgId)}/summary`);
  }

  catalogue(orgId: string): Observable<ChemicalCatalogue> {
    let cached = this.catalogues.get(orgId);
    if (!cached) {
      cached = this.api
        .get<ChemicalCatalogue>(`${this.base(orgId)}/catalogue`)
        .pipe(shareReplay({ bufferSize: 1, refCount: false }));
      this.catalogues.set(orgId, cached);
    }
    return cached;
  }

  get(orgId: string, id: string): Observable<Chemical> {
    return this.api.get<Chemical>(`${this.base(orgId)}/${id}`);
  }

  create(orgId: string, body: ChemicalCreate): Observable<Chemical> {
    return this.api.post<Chemical>(this.base(orgId), body, quiet());
  }

  update(orgId: string, id: string, body: ChemicalUpdate): Observable<Chemical> {
    return this.api.patch<Chemical>(`${this.base(orgId)}/${id}`, body, quiet());
  }

  delete(orgId: string, id: string): Observable<void> {
    return this.api.delete<void>(`${this.base(orgId)}/${id}`, quiet());
  }
}

/**
 * The translation key for a failed chemical request: `chemicals.errors.<code>` for
 * the register's own codes, otherwise the HSE module's mapping (403, 422, status).
 */
export function chemicalErrorKey(error: unknown): string {
  const detail = codedErrorDetail(error);
  if (detail && (CHEMICAL_ERROR_CODES as readonly string[]).includes(detail.code)) {
    return `chemicals.errors.${detail.code}`;
  }
  return hseErrorKey(error);
}
