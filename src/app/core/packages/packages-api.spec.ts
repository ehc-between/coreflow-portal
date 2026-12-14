import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { APP_CONFIG } from '../config/app-config';
import { SKIP_ERROR_TOAST } from '../http/error.interceptor';
import { PackagesApi } from './packages-api';
import { bandFor, isAddonKey, isStandardKey, priceFor } from './packages.models';
import { PRICE } from './packages.testing';

const BASE = 'http://test/api';
const ORG = 'org-1';

describe('PackagesApi', () => {
  let api: PackagesApi;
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
    api = TestBed.inject(PackagesApi);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('reads the packages, with an optional employee count', () => {
    api.get(ORG).subscribe();
    http.expectOne(`${BASE}/v1/orgs/${ORG}/packages`).flush({});
    api.get(ORG, 32).subscribe();
    const req = http.expectOne((r) => r.url === `${BASE}/v1/orgs/${ORG}/packages`);
    expect(req.request.params.get('employees')).toBe('32');
    req.flush({});
  });

  it('replaces the selection with PUT, quietly', () => {
    const body = { standards: ['iso27001' as const], addons: [], source: 'onboarding' as const };
    api.put(ORG, body).subscribe();
    const req = http.expectOne(`${BASE}/v1/orgs/${ORG}/packages`);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual(body);
    expect(req.request.context.get(SKIP_ERROR_TOAST)).toBe(true);
    req.flush({});
  });

  it('adds and removes with PATCH', () => {
    api.patch(ORG, { add: ['gdpr'], remove: ['iso27001'], source: 'settings' }).subscribe();
    const req = http.expectOne(`${BASE}/v1/orgs/${ORG}/packages`);
    expect(req.request.method).toBe('PATCH');
    expect(req.request.body).toEqual({ add: ['gdpr'], remove: ['iso27001'], source: 'settings' });
    req.flush({});
  });

  it('asks for a recommendation and looks the register up', () => {
    api.recommend(ORG, { orgnr: '923609016' }).subscribe();
    const rec = http.expectOne(`${BASE}/v1/orgs/${ORG}/packages/recommend`);
    expect(rec.request.method).toBe('POST');
    expect(rec.request.body).toEqual({ orgnr: '923609016' });
    rec.flush({});

    api.registry(ORG, '923609016').subscribe();
    const reg = http.expectOne(`${BASE}/v1/orgs/${ORG}/setup/registry/923609016`);
    expect(reg.request.context.get(SKIP_ERROR_TOAST)).toBe(true);
    reg.flush({});
  });
});

describe('packages models', () => {
  it('prices a selection from the table', () => {
    expect(priceFor(PRICE.table, '1-10', 0, 0)).toBe(490);
    expect(priceFor(PRICE.table, '11-50', 1, 1)).toBe(1680);
    // From two standards on, more standards cost nothing extra.
    expect(priceFor(PRICE.table, '51+', 2, 0)).toBe(4490);
    expect(priceFor(PRICE.table, '51+', 7, 2)).toBe(4870);
  });

  it('maps employees to a price band', () => {
    expect(bandFor(null)).toBe('1-10');
    expect(bandFor(10)).toBe('1-10');
    expect(bandFor(11)).toBe('11-50');
    expect(bandFor(51)).toBe('51+');
  });

  it('tells standards from add-ons', () => {
    expect(isStandardKey('nis2')).toBe(true);
    expect(isStandardKey('kontrakter')).toBe(false);
    expect(isAddonKey('kontrakter')).toBe(true);
    expect(isAddonKey('base')).toBe(false);
  });
});
