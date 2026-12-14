import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { inject, provideZonelessChangeDetection, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslocoService, TranslocoTestingModule } from '@jsverse/transloco';
import { APP_CONFIG } from '../../../core/config/app-config';
import { LanguageService } from '../../../core/i18n/language.service';
import { ModuleService } from '../../../core/modules/module.service';
import { NotificationService } from '../../../core/notifications/notification.service';
import { SelectedOrgService } from '../../../core/org/selected-org.service';
import { PackageCatalogueEntry, PackagesState } from '../../../core/packages';
import { expectKeyParity } from '../../../../testing/i18n-parity';
import en from '../../../../assets/i18n/standards-settings/en.json';
import nb from '../../../../assets/i18n/standards-settings/nb.json';
import { StandardsPage } from './standards-page';

const BASE = 'http://test/api';
const ORG = 'org-1';
const URL = `${BASE}/v1/orgs/${ORG}/packages`;

function entry(
  key: string,
  kind: PackageCatalogueEntry['kind'],
  selected: boolean,
  extra: Partial<PackageCatalogueEntry> = {},
): PackageCatalogueEntry {
  return {
    key: key as PackageCatalogueEntry['key'],
    kind,
    name: `Name ${key}`,
    group: null,
    frameworks: [],
    standards: [],
    modules: [],
    features: [],
    includes: [`Includes ${key}`],
    typical_for: null,
    price_units: kind === 'standard' ? 1 : 0,
    price: kind === 'addon' ? 190 : null,
    selected,
    menu: [`Menu ${key}`],
    ...extra,
  };
}

function state(selected: string[], extra: Partial<PackagesState> = {}): PackagesState {
  const standards = selected.filter((k) => !['rekruttering', 'kontrakter'].includes(k));
  const tier = Math.min(standards.length, 2);
  const total = [490, 990, 1990][tier];
  return {
    selected: selected as PackagesState['selected'],
    standards: standards as PackagesState['standards'],
    addons: [],
    packages: ['base'],
    flags: {} as PackagesState['flags'],
    catalogue: [
      entry('base', 'base', true),
      entry('iso45001', 'standard', selected.includes('iso45001'), { group: 'hmsk' }),
      entry('iso14001', 'standard', selected.includes('iso14001'), {
        group: 'hmsk',
        modules: ['environment', 'continuity'],
        menu: ['Miljøaspekter', 'Utslipp og avfall'],
      }),
      entry('iso27001', 'standard', selected.includes('iso27001'), { group: 'sikkerhet' }),
      entry('rekruttering', 'addon', selected.includes('rekruttering')),
    ],
    frameworks: [],
    active_standards: [],
    enabled_modules: [],
    selected_modules: [],
    missing_modules: [],
    kept_modules: [],
    unselected_modules: [],
    features: [],
    enabled_features: [],
    kept_features: [],
    price: {
      estimate: true,
      currency: 'NOK',
      period: 'month',
      band: '1-10',
      band_source: 'default',
      standards: standards.length,
      addons: 0,
      tier,
      base_price: total,
      addon_price: 190,
      addons_price: 0,
      total,
      next_standard_total: [990, 1990, 1990][tier],
      table: { bands: ['1-10', '11-50', '51+'], addon_price: 190, tiers: [] },
    },
    ...extra,
  };
}

function change(s: PackagesState, extra: Record<string, unknown> = {}) {
  return {
    ...s,
    added: [],
    removed: [],
    newly_enabled_modules: [],
    disabled_modules: [],
    newly_enabled_standards: [],
    disabled_standards: [],
    unavailable_standards: [],
    ...extra,
  };
}

describe('StandardsPage', () => {
  let fixture: ComponentFixture<StandardsPage>;
  let http: HttpTestingController | undefined;
  const reload = vi.fn();
  const success = vi.fn();

  async function setup(permissions: string[], initial: PackagesState): Promise<HTMLElement> {
    reload.mockReset();
    success.mockReset();
    TestBed.configureTestingModule({
      imports: [StandardsPage, TranslocoTestingModule.forRoot({ langs: { en: {} } })],
      providers: [
        provideZonelessChangeDetection(),
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: APP_CONFIG, useValue: { apiBaseUrl: BASE } },
        {
          provide: SelectedOrgService,
          useValue: {
            currentOrgId: signal(ORG),
            currentOrg: signal({ id: ORG, name: 'Org', permissions }),
          },
        },
        { provide: ModuleService, useValue: { reload } },
        { provide: NotificationService, useValue: { success } },
        {
          provide: LanguageService,
          useFactory: () => {
            const transloco = inject(TranslocoService);
            return {
              active: signal('en'),
              locale: () => 'en-US',
              translate: (key: string, params?: Record<string, unknown>) =>
                transloco.translate(key, params),
            };
          },
        },
      ],
    });
    const ctrl = TestBed.inject(HttpTestingController);
    http = ctrl;
    fixture = TestBed.createComponent(StandardsPage);
    await fixture.whenStable();
    ctrl.expectOne((r) => r.method === 'GET' && r.url === URL).flush(initial);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  const q = (root: HTMLElement, id: string) =>
    root.querySelector<HTMLElement>(`[data-testid="${id}"]`);

  afterEach(() => {
    http?.verify();
    http = undefined;
  });

  it('keeps en/nb at parity', () => expectKeyParity(en, nb));

  it('renders the base package, standards by group, add-ons, price and next-standard hint', async () => {
    const root = await setup(['org:manage'], state(['iso45001']));
    expect(q(root, 'standards-base')?.textContent).toContain('standardsSettings.base.always');
    expect(q(root, 'standards-row-iso45001')).not.toBeNull();
    expect(q(root, 'standards-row-iso27001')).not.toBeNull();
    expect(q(root, 'standards-row-rekruttering')).not.toBeNull();
    expect(q(root, 'standards-status-iso45001')?.textContent).toContain(
      'standardsSettings.status.active',
    );
    expect(q(root, 'standards-status-iso14001')?.textContent).toContain(
      'standardsSettings.status.inactive',
    );
    // Details are on demand.
    expect(q(root, 'standards-details-iso14001')).toBeNull();
    expect(q(root, 'standards-base')?.textContent).toContain('standardsSettings.base.summary');
    expect(q(root, 'standards-price-total')?.textContent).toContain(
      'standardsSettings.price.total',
    );
    expect(q(root, 'standards-level')?.textContent).toContain('standardsSettings.price.level1');
    expect(q(root, 'standards-next')?.textContent).toContain(
      'standardsSettings.price.nextStandard',
    );
    expect(q(root, 'standards-remove-iso45001')).not.toBeNull();
    expect(q(root, 'standards-add-iso14001')).not.toBeNull();
    expect(q(root, 'standards-read-only')).toBeNull();
  });

  it('lists the menu items every standard adds once and shows only own items on demand', async () => {
    const shared = ['Revisjoner', 'Policyer'];
    const base = state(['iso45001']);
    const catalogue = base.catalogue.map((e) =>
      e.kind === 'standard' ? { ...e, menu: [...shared, ...e.menu] } : e,
    );
    const root = await setup(['org:manage'], { ...base, catalogue });

    expect(q(root, 'standards-shared-menu')?.textContent).toContain('standardsSettings.sharedMenu');

    const toggle = q(root, 'standards-details-toggle-iso14001')!;
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    toggle.click();
    await fixture.whenStable();

    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    const details = q(root, 'standards-details-iso14001')!;
    expect(details.textContent).toContain('Includes iso14001');
    expect(q(root, 'standards-menu-iso14001')?.textContent).toContain('standardsSettings.inMenu');
    const iso14001 = catalogue.find((e) => e.key === 'iso14001')!;
    expect(fixture.componentInstance['ownMenuOf'](iso14001)).toEqual([
      'Miljøaspekter',
      'Utslipp og avfall',
    ]);
    expect(fixture.componentInstance['sharedMenu']()).toEqual(shared);
    expect(q(root, 'standards-details-iso45001')).toBeNull();

    toggle.click();
    await fixture.whenStable();
    expect(q(root, 'standards-details-iso14001')).toBeNull();
  });

  it('says more standards cost nothing extra from two standards on', async () => {
    const root = await setup(['org:manage'], state(['iso45001', 'iso27001']));
    expect(q(root, 'standards-next')?.textContent).toContain('standardsSettings.price.noMore');
  });

  it('adds a standard with PATCH, refreshes the shared state and toasts the new menu items', async () => {
    const root = await setup(['org:manage'], state(['iso45001']));
    q(root, 'standards-add-iso14001')!.querySelector('button')!.click();
    const req = http!.expectOne((r) => r.method === 'PATCH' && r.url === URL);
    expect(req.request.body).toEqual({ add: ['iso14001'], source: 'settings' });
    req.flush(change(state(['iso45001', 'iso14001']), { added: ['iso14001'] }));
    await fixture.whenStable();

    expect(reload).toHaveBeenCalled();
    expect(success).toHaveBeenCalledWith('standardsSettings.toast.added', {
      name: 'Name iso14001',
      items: 'Miljøaspekter, Utslipp og avfall',
    });
    expect(q(root, 'standards-status-iso14001')?.textContent).toContain(
      'standardsSettings.status.active',
    );
    expect(q(root, 'standards-next')?.textContent).toContain('standardsSettings.price.noMore');
  });

  it('removes after an in-page confirmation and lists the modules kept for their data', async () => {
    const root = await setup(['org:manage'], state(['iso45001', 'iso14001']));
    q(root, 'standards-remove-iso14001')!.querySelector('button')!.click();
    await fixture.whenStable();
    const dialog = root.querySelector('[role="alertdialog"]');
    expect(dialog?.textContent).toContain('standardsSettings.confirm.body');
    http!.expectNone((r) => r.method === 'PATCH');

    const confirm = [...dialog!.querySelectorAll('button')].find((b) =>
      b.textContent?.includes('standardsSettings.confirm.confirm'),
    )!;
    confirm.click();
    const req = http!.expectOne((r) => r.method === 'PATCH' && r.url === URL);
    expect(req.request.body).toEqual({ remove: ['iso14001'], source: 'settings' });
    req.flush(
      change(state(['iso45001'], { kept_modules: ['environment'] }), { removed: ['iso14001'] }),
    );
    await fixture.whenStable();

    expect(root.querySelector('[role="alertdialog"]')).toBeNull();
    expect(q(root, 'standards-removed')?.textContent).toContain(
      'standardsSettings.kept.afterRemove',
    );
    expect(q(root, 'standards-kept')?.textContent).toContain('modules.names.environment');
    expect(success).toHaveBeenCalledWith('standardsSettings.toast.removed', {
      name: 'Name iso14001',
    });
  });

  it('shows the error in place when a change fails', async () => {
    const root = await setup(['org:manage'], state([]));
    q(root, 'standards-add-iso27001')!.querySelector('button')!.click();
    http!
      .expectOne((r) => r.method === 'PATCH')
      .flush({ detail: 'nope' }, { status: 500, statusText: 'Server Error' });
    await fixture.whenStable();
    expect(q(root, 'standards-error')?.textContent).toContain('standardsSettings.errors.save');
    expect(success).not.toHaveBeenCalled();
  });

  it('is read-only without org:manage', async () => {
    const root = await setup(['users:invite'], state(['iso45001']));
    expect(q(root, 'standards-read-only')).not.toBeNull();
    expect(root.querySelector('[data-testid^="standards-add-"]')).toBeNull();
    expect(root.querySelector('[data-testid^="standards-remove-"]')).toBeNull();
    expect(q(root, 'standards-tab-advanced')).toBeNull();
    expect(q(root, 'standards-status-iso45001')?.textContent).toContain(
      'standardsSettings.status.active',
    );
  });
});
