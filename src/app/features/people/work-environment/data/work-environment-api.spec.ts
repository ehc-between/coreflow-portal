import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { APP_CONFIG } from '../../../../core/config/app-config';
import { SKIP_ERROR_TOAST } from '../../../../core/http/error.interceptor';
import { WorkEnvironmentApi, workEnvErrorKey } from './work-environment-api';

const BASE = 'http://test/api';
const ORG = 'org-1';
const url = (path = '') => `${BASE}/v1/orgs/${ORG}/hse/work-environment${path}`;

describe('WorkEnvironmentApi', () => {
  let api: WorkEnvironmentApi;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: APP_CONFIG, useValue: { apiBaseUrl: BASE } },
      ],
    });
    api = TestBed.inject(WorkEnvironmentApi);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('lists with filters (status as csv) and omits empty ones', () => {
    api
      .list(ORG, { q: 'støy', status: ['planned', 'in_progress'], department_id: '', limit: 25 })
      .subscribe();
    const req = http.expectOne((r) => r.url === url());
    const p = req.request.params;
    expect(p.get('q')).toBe('støy');
    expect(p.get('status')).toBe('planned,in_progress');
    expect(p.has('department_id')).toBe(false);
    expect(p.get('limit')).toBe('25');
    req.flush({ items: [], total: 0 });
  });

  it('caches the catalogue per org until invalidated', () => {
    api.catalogue(ORG).subscribe();
    api.catalogue(ORG).subscribe();
    http.expectOne(url('/catalogue')).flush({ factors: [] });
    api.invalidateCatalogue(ORG);
    api.catalogue(ORG).subscribe();
    http.expectOne(url('/catalogue')).flush({ factors: [] });
  });

  it('creates, patches factors and actions quietly (own toasts)', () => {
    api.create(ORG, { title: 'A', factors: [{ key: 'noise' }] }).subscribe();
    const create = http.expectOne(url());
    expect(create.request.method).toBe('POST');
    expect(create.request.body.factors).toEqual([{ key: 'noise' }]);
    expect(create.request.context.get(SKIP_ERROR_TOAST)).toBe(true);
    create.flush({});

    api.updateFactor(ORG, 's-1', 'f-1', { assessment: 'ok' }).subscribe();
    const patch = http.expectOne(url('/s-1/factors/f-1'));
    expect(patch.request.method).toBe('PATCH');
    patch.flush({});

    api.createAction(ORG, 's-1', 'f-1', { title: 'Fiks lys' }).subscribe();
    const action = http.expectOne(url('/s-1/factors/f-1/actions'));
    expect(action.request.method).toBe('POST');
    action.flush({});

    api.deleteFactor(ORG, 's-1', 'f-1').subscribe();
    const del = http.expectOne(url('/s-1/factors/f-1'));
    expect(del.request.method).toBe('DELETE');
    del.flush(null);
  });

  it('maps coded errors to the register keys, others to the HSE mapping', () => {
    const coded = new HttpErrorResponse({
      status: 422,
      error: { detail: { code: 'factor_exists' } },
    });
    expect(workEnvErrorKey(coded)).toBe('workEnvironment.errors.factor_exists');
    expect(workEnvErrorKey(new HttpErrorResponse({ status: 403 }))).toBe('hse.errors.forbidden');
  });
});
