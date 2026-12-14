import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { APP_CONFIG } from '../../../../core/config/app-config';
import { SKIP_ERROR_TOAST } from '../../../../core/http/error.interceptor';
import { HealthSurveillanceApi } from './health-surveillance-api';
import { existingRecordId, hsErrorKey } from './health-surveillance-errors';

const BASE = 'http://test/api';
const ORG = 'org-1';
const url = (path = '') => `${BASE}/v1/orgs/${ORG}/hse/health-surveillance${path}`;

describe('HealthSurveillanceApi', () => {
  let api: HealthSurveillanceApi;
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
    api = TestBed.inject(HealthSurveillanceApi);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('lists records with filters and drops empty ones', () => {
    api
      .list(ORG, {
        q: ' ada ',
        exposure_type_id: 'x-1',
        department_id: '',
        due: 'overdue',
        status: 'active',
        sort: 'due_on',
        limit: 50,
        offset: 0,
      })
      .subscribe();
    const req = http.expectOne((r) => r.url === url());
    const p = req.request.params;
    expect(req.request.method).toBe('GET');
    expect(p.get('q')).toBe('ada');
    expect(p.get('exposure_type_id')).toBe('x-1');
    expect(p.has('department_id')).toBe(false);
    expect(p.get('due')).toBe('overdue');
    expect(p.get('status')).toBe('active');
    expect(p.get('sort')).toBe('due_on');
    expect(p.get('limit')).toBe('50');
    req.flush({ items: [], total: 0, counts: {} });
  });

  it('creates a record quietly (own error toasts)', () => {
    api.create(ORG, { employee_id: 'e-1', exposure_type_id: 'x-1' }).subscribe();
    const req = http.expectOne(url());
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ employee_id: 'e-1', exposure_type_id: 'x-1' });
    expect(req.request.context.get(SKIP_ERROR_TOAST)).toBe(true);
    req.flush({});
  });

  it('records an examination and plans in bulk', () => {
    api
      .recordExamination(ORG, 'r-1', { examined_on: '2026-12-01', outcome: 'completed' })
      .subscribe();
    http.expectOne(url('/r-1/examinations')).flush({});
    api
      .plan(ORG, {
        exposure_type_id: 'x-1',
        planned_on: '2027-01-10',
        scope: 'due',
        due_within_days: 90,
      })
      .subscribe();
    const req = http.expectOne(url('/plan'));
    expect(req.request.body.scope).toBe('due');
    req.flush({ updated: 2, ids: [] });
  });

  it('downloads the provider list as CSV (blob) and previews it as JSON', () => {
    api.providerListCsv(ORG, { exposure_type_id: 'x-1' }).subscribe();
    const csv = http.expectOne((r) => r.url === url('/provider-list'));
    expect(csv.request.params.get('format')).toBe('csv');
    expect(csv.request.params.get('exposure_type_id')).toBe('x-1');
    expect(csv.request.responseType).toBe('blob');
    csv.flush(new Blob(['a;b']));
    api.providerList(ORG).subscribe();
    const json = http.expectOne((r) => r.url === url('/provider-list'));
    expect(json.request.params.get('format')).toBe('json');
    json.flush({ items: [], generated_at: '' });
  });

  it('loads my own schedule and the exposure catalogue', () => {
    api.mine(ORG).subscribe();
    http.expectOne(url('/mine')).flush({ items: [] });
    api.listExposureTypes(ORG, true).subscribe();
    const req = http.expectOne((r) => r.url === url('/exposure-types'));
    expect(req.request.params.get('include_inactive')).toBe('true');
    req.flush({ items: [] });
  });
});

describe('health surveillance errors', () => {
  const err = (status: number, detail: unknown) =>
    new HttpErrorResponse({ status, error: { detail } });

  it('maps coded errors to their own keys', () => {
    expect(hsErrorKey(err(422, { code: 'invalid_interval' }))).toBe(
      'healthSurveillance.errors.invalid_interval',
    );
    expect(hsErrorKey(err(422, { code: 'something_else' }))).toBe(
      'healthSurveillance.errors.validation',
    );
    expect(hsErrorKey(err(403, null))).toBe('healthSurveillance.errors.forbidden');
  });

  it('reads the existing record id from a 409 already_registered', () => {
    expect(existingRecordId(err(409, { code: 'already_registered', id: 'r-9' }))).toBe('r-9');
    expect(existingRecordId(err(422, { code: 'already_registered', id: 'r-9' }))).toBeNull();
  });
});
