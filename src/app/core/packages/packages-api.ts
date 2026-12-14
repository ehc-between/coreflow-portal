/**
 * SHARED: `src/app/core/packages/packages-api.ts`. HTTP for the Grunnpakke + standards API
 * (`coreflow-core/docs/packages-api.md`). Stateless; for the selected org's packages as
 * signals use `PackagesStore` (`packages.store.ts`). Writes skip the generic error toast so
 * callers can message in place.
 */
import { HttpContext } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiService } from '../http/api.service';
import { SKIP_ERROR_TOAST } from '../http/error.interceptor';
import {
  PackagesChange,
  PackagesPatch,
  PackagesState,
  PackagesUpdate,
  RecommendRequest,
  RecommendResponse,
  RegistryFacts,
} from './packages.models';

const quiet = () => ({ context: new HttpContext().set(SKIP_ERROR_TOAST, true) });

@Injectable({ providedIn: 'root' })
export class PackagesApi {
  private readonly api = inject(ApiService);

  /** The selection, catalogue, derived menu state and example price (any member). */
  get(orgId: string, employees?: number | null): Observable<PackagesState> {
    return this.api.get<PackagesState>(`v1/orgs/${orgId}/packages`, {
      params: { employees: employees ?? undefined },
    });
  }

  /** Replace the selection (`org:manage`). Always switches the Grunnpakke modules on. */
  put(orgId: string, body: PackagesUpdate): Observable<PackagesChange> {
    return this.api.put<PackagesChange>(`v1/orgs/${orgId}/packages`, body, quiet());
  }

  /** Add / remove single packages (`org:manage`). */
  patch(orgId: string, body: PackagesPatch): Observable<PackagesChange> {
    return this.api.patch<PackagesChange>(`v1/orgs/${orgId}/packages`, body, quiet());
  }

  /** Recommended standards from org number / NACE / employees (`org:manage`). */
  recommend(orgId: string, body: RecommendRequest): Observable<RecommendResponse> {
    return this.api.post<RecommendResponse>(`v1/orgs/${orgId}/packages/recommend`, body, quiet());
  }

  /** Brønnøysund lookup (`org:manage`): 422 invalid_orgnr, 404 orgnr_not_found, 503 registry_unavailable. */
  registry(orgId: string, orgnr: string): Observable<RegistryFacts> {
    return this.api.get<RegistryFacts>(
      `v1/orgs/${orgId}/setup/registry/${encodeURIComponent(orgnr)}`,
      quiet(),
    );
  }
}
