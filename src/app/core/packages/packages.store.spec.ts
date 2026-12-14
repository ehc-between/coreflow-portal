import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideZonelessChangeDetection, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { APP_CONFIG } from '../config/app-config';
import { ModuleService } from '../modules/module.service';
import { SelectedOrgService } from '../org/selected-org.service';
import { PackagesStore } from './packages.store';
import { packagesState } from './packages.testing';

const BASE = 'http://test/api';
const url = (org: string) => `${BASE}/v1/orgs/${org}/packages`;

describe('PackagesStore', () => {
  let http: HttpTestingController;
  const orgId = signal<string | null>('org-1');
  const reload = vi.fn();

  beforeEach(() => {
    orgId.set('org-1');
    reload.mockReset();
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: APP_CONFIG, useValue: { apiBaseUrl: BASE } },
        { provide: SelectedOrgService, useValue: { currentOrgId: orgId } },
        { provide: ModuleService, useValue: { reload } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('loads the selected org and derives flags, features and menu modules', () => {
    const store = TestBed.inject(PackagesStore);
    TestBed.tick();
    expect(store.loaded()).toBe(false);
    http.expectOne(url('org-1')).flush(packagesState());
    expect(store.loaded()).toBe(true);
    expect(store.flags()?.sec).toBe(true);
    expect(store.selected().has('iso27001')).toBe(true);
    expect(store.isVisible('security.assets')).toBe(true);
    expect(store.isVisible('privacy.extended')).toBe(false);
    expect([...store.menuModules()].sort()).toEqual(['assets', 'documents', 'environment', 'risk']);
    expect(store.keptModules().has('environment')).toBe(true);
  });

  it('reloads on an org change and treats a failed load as loaded with no state', () => {
    const store = TestBed.inject(PackagesStore);
    TestBed.tick();
    http.expectOne(url('org-1')).flush(packagesState());
    orgId.set('org-2');
    TestBed.tick();
    expect(store.state()).toBeNull();
    http.expectOne(url('org-2')).flush('boom', { status: 500, statusText: 'Server Error' });
    expect(store.loaded()).toBe(true);
    expect(store.state()).toBeNull();
  });

  it('applies a PUT result and reloads the module gates', () => {
    const store = TestBed.inject(PackagesStore);
    TestBed.tick();
    http.expectOne(url('org-1')).flush(packagesState());
    store.replace('org-1', { standards: ['gdpr'], addons: [], source: 'settings' }).subscribe();
    const req = http.expectOne(url('org-1'));
    expect(req.request.method).toBe('PUT');
    req.flush(packagesState({ selected: ['gdpr'], standards: ['gdpr'] }));
    expect(store.selected().has('gdpr')).toBe(true);
    expect(reload).toHaveBeenCalledTimes(1);
  });
});
