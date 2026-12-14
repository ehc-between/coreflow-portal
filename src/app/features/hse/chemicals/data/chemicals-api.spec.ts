import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { APP_CONFIG } from '../../../../core/config/app-config';
import { SKIP_ERROR_TOAST } from '../../../../core/http/error.interceptor';
import { ChemicalsApi, chemicalErrorKey } from './chemicals-api';

const BASE = 'http://test/api';
const ORG = 'org-1';
const url = (path = '') => `${BASE}/v1/orgs/${ORG}/hse/chemicals${path}`;

describe('ChemicalsApi', () => {
  let api: ChemicalsApi;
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
    api = TestBed.inject(ChemicalsApi);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('lists with filters (status and sds_status as csv) and omits empty ones', () => {
    api
      .list(ORG, {
        q: 'aceton',
        status: ['in_use', 'phased_out'],
        location: 'Lager B',
        hazard: 'GHS02',
        sds_status: ['missing', 'outdated'],
        sort: '-exposure_score',
        limit: 25,
        offset: 50,
      })
      .subscribe();
    const req = http.expectOne((r) => r.url === url());
    const p = req.request.params;
    expect(req.request.method).toBe('GET');
    expect(p.get('q')).toBe('aceton');
    expect(p.get('status')).toBe('in_use,phased_out');
    expect(p.get('location')).toBe('Lager B');
    expect(p.get('hazard')).toBe('GHS02');
    expect(p.get('sds_status')).toBe('missing,outdated');
    expect(p.get('sort')).toBe('-exposure_score');
    expect(p.get('limit')).toBe('25');
    expect(p.get('offset')).toBe('50');
    req.flush({ items: [], total: 0 });

    api.list(ORG, { status: [], location: '', hazard: '' }).subscribe();
    const bare = http.expectOne((r) => r.url === url());
    for (const key of ['status', 'location', 'hazard', 'q', 'sds_status']) {
      expect(bare.request.params.has(key)).toBe(false);
    }
    bare.flush({ items: [], total: 0 });
  });

  it('loads the summary', () => {
    api.summary(ORG).subscribe();
    http.expectOne(url('/summary')).flush({});
  });

  it('loads the catalogue once per org', () => {
    let calls = 0;
    api.catalogue(ORG).subscribe(() => calls++);
    http.expectOne(url('/catalogue')).flush({ pictograms: [] });
    api.catalogue(ORG).subscribe(() => calls++);
    http.expectNone(url('/catalogue'));
    expect(calls).toBe(2);
  });

  it('creates, updates and deletes without the generic error toast', () => {
    api.create(ORG, { name: 'Aceton' }).subscribe();
    const create = http.expectOne(url());
    expect(create.request.method).toBe('POST');
    expect(create.request.body).toEqual({ name: 'Aceton' });
    expect(create.request.context.get(SKIP_ERROR_TOAST)).toBe(true);
    create.flush({});

    api.get(ORG, 'c1').subscribe();
    http.expectOne(url('/c1')).flush({});

    api.update(ORG, 'c1', { status: 'phased_out' }).subscribe();
    const update = http.expectOne(url('/c1'));
    expect(update.request.method).toBe('PATCH');
    expect(update.request.body).toEqual({ status: 'phased_out' });
    update.flush({});

    api.delete(ORG, 'c1').subscribe();
    const del = http.expectOne(url('/c1'));
    expect(del.request.method).toBe('DELETE');
    expect(del.request.context.get(SKIP_ERROR_TOAST)).toBe(true);
    del.flush(null, { status: 204, statusText: 'No Content' });
  });
});

describe('chemicalErrorKey', () => {
  const coded = (status: number, code: string) =>
    new HttpErrorResponse({ status, error: { detail: { code } } });

  it('maps the register codes to its own keys', () => {
    expect(chemicalErrorKey(coded(422, 'invalid_statement'))).toBe(
      'chemicals.errors.invalid_statement',
    );
    expect(chemicalErrorKey(coded(422, 'name_required'))).toBe('chemicals.errors.name_required');
  });

  it('falls back to the HSE mapping', () => {
    expect(chemicalErrorKey(new HttpErrorResponse({ status: 403 }))).toBe('hse.errors.forbidden');
    expect(chemicalErrorKey(coded(422, 'something_else'))).toBe('hse.errors.validation');
  });
});
