import { HttpContext } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiService } from '../../../core/http/api.service';
import { SKIP_ERROR_TOAST } from '../../../core/http/error.interceptor';
import { BaseStep, DeadlineItem } from './oversikt';

interface CalendarResponse {
  readonly items: readonly DeadlineItem[];
}

/** The part of `GET /hse/overview` the Grunnpakke ring reads. */
interface HseOverview {
  readonly getting_started?: { readonly steps?: readonly BaseStep[] } | null;
}

const quiet = () => ({ context: new HttpContext().set(SKIP_ERROR_TOAST, true) });

/**
 * The reads Oversikt makes beyond `HomeApi` and the Å gjøre feed: upcoming deadlines for
 * "Snart i Årshjulet" (`GET /reports/calendar`, reports module + `reports:read`) and the HMS
 * basics for the Grunnpakke ring (`GET /hse/overview`, hse module + `hse:read`). A failure only
 * hides the card or ring, so no error toast.
 */
@Injectable({ providedIn: 'root' })
export class OversiktApi {
  private readonly api = inject(ApiService);

  deadlines(orgId: string, from: string, to: string): Observable<CalendarResponse> {
    return this.api.get<CalendarResponse>(`v1/orgs/${orgId}/reports/calendar`, {
      params: { from, to },
      ...quiet(),
    });
  }

  hseOverview(orgId: string): Observable<HseOverview> {
    return this.api.get<HseOverview>(`v1/orgs/${orgId}/hse/overview`, quiet());
  }
}
