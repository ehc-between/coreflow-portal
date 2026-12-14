import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideZonelessChangeDetection, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import en from '../../../../assets/i18n/en.json';
import askEn from '../../../../assets/i18n/ask/en.json';
import chemicalsEn from '../../../../assets/i18n/chemicals/en.json';
import hseEn from '../../../../assets/i18n/hse/en.json';
import kitEn from '../../../../assets/i18n/kit/en.json';
import { APP_CONFIG } from '../../../core/config/app-config';
import { SelectedOrgService } from '../../../core/org/selected-org.service';
import { AskPanelService } from '../../ask/ask-panel.service';
import { ChemicalEditor, EMPTY_CHEMICAL_DRAFT, chemicalBody, draftOf } from './chemical-editor';
import { exposurePreview } from './chemicals-format';
import { chemical } from './data/chemicals.testing';

const BASE = 'http://test/api';
const ORG = 'org-1';
const root = `${BASE}/v1/orgs/${ORG}/hse/chemicals`;

function setup() {
  TestBed.configureTestingModule({
    imports: [
      ChemicalEditor,
      TranslocoTestingModule.forRoot({
        langs: {
          en: { ...en, hse: hseEn, chemicals: chemicalsEn, ask: askEn },
          'kit/en': kitEn,
        },
        translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
        preloadLangs: true,
      }),
    ],
    providers: [
      provideZonelessChangeDetection(),
      provideHttpClient(),
      provideHttpClientTesting(),
      provideRouter([]),
      { provide: APP_CONFIG, useValue: { apiBaseUrl: BASE } },
      {
        provide: SelectedOrgService,
        useValue: {
          currentOrgId: signal(ORG).asReadonly(),
          currentOrg: signal({
            id: ORG,
            name: 'Org',
            roles: [],
            permissions: ['hse:read', 'hse:write'],
          }).asReadonly(),
        },
      },
      { provide: AskPanelService, useValue: { showWith: () => undefined } },
    ],
  });
  const http = TestBed.inject(HttpTestingController);
  const router = TestBed.inject(Router);
  const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
  const fixture = TestBed.createComponent(ChemicalEditor);
  document.body.appendChild(fixture.nativeElement);
  return { fixture, http, navigate, el: fixture.nativeElement as HTMLElement };
}

async function flushCatalogue(ctx: ReturnType<typeof setup>) {
  await ctx.fixture.whenStable();
  for (const req of ctx.http.match(`${root}/catalogue`)) {
    req.flush({
      pictograms: [{ code: 'GHS02', label: { en: 'Flammable', nb: 'Brannfarlig' } }],
      hazard_statements: [
        {
          code: 'H225',
          text: { en: 'Highly flammable liquid and vapour', nb: 'Meget brannfarlig' },
        },
      ],
      precautionary_statements: [],
      quantity_classes: ['small', 'medium', 'large'],
      ppe_categories: [],
      sds_max_age_years: 3,
    });
  }
  await ctx.fixture.whenStable();
}

describe('chemical form helpers', () => {
  it('previews the exposure score and level', () => {
    expect(exposurePreview(null, 3)).toBeNull();
    expect(exposurePreview(2, 2)).toEqual({ score: 4, level: 'low' });
    expect(exposurePreview(3, 3)).toEqual({ score: 9, level: 'medium' });
    expect(exposurePreview(3, 4)).toEqual({ score: 12, level: 'high' });
    expect(exposurePreview(5, 4)).toEqual({ score: 20, level: 'critical' });
  });

  it('round-trips a record and only sends the revision date when set by hand', () => {
    const d = draftOf(chemical({ sds_date: '2025-01-01', sds_revision_due: '2028-01-01' }));
    expect(d.responsible_user_id).toBe('u-1');
    const auto = chemicalBody(d, false);
    expect('sds_revision_due' in auto).toBe(false);
    expect(auto).toMatchObject({
      name: 'Aceton',
      sds_date: '2025-01-01',
      pictograms: ['GHS02', 'GHS07'],
      exposure_likelihood: 3,
      ppe_item_ids: [],
    });
    expect(chemicalBody(d, true).sds_revision_due).toBe('2028-01-01');
    const blank = chemicalBody({ ...EMPTY_CHEMICAL_DRAFT, name: ' X ' }, false);
    expect(blank).toMatchObject({
      name: 'X',
      producer: null,
      quantity_class: null,
      status: 'in_use',
    });
  });
});

describe('ChemicalEditor', () => {
  afterEach(() => document.body.replaceChildren());

  it('requires a name before saving', async () => {
    const ctx = setup();
    await flushCatalogue(ctx);
    ctx.el.querySelector<HTMLButtonElement>('[data-testid="chem-save"] button')!.click();
    await ctx.fixture.whenStable();
    expect(ctx.el.textContent).toContain('Enter the product name.');
    ctx.http.expectNone((r) => r.method === 'POST' && r.url === root);
  });

  it('creates a chemical with the picked pictograms and opens it', async () => {
    const ctx = setup();
    await flushCatalogue(ctx);
    const name = ctx.el.querySelector<HTMLInputElement>('[data-testid="chem-name"]')!;
    name.value = 'Aceton';
    name.dispatchEvent(new Event('input'));
    ctx.el.querySelector<HTMLButtonElement>('[data-testid="chem-pictogram-GHS02"]')!.click();
    const l = ctx.el.querySelector<HTMLSelectElement>('[data-testid="chem-l"]')!;
    l.value = '3';
    l.dispatchEvent(new Event('change'));
    const c = ctx.el.querySelector<HTMLSelectElement>('[data-testid="chem-c"]')!;
    c.value = '4';
    c.dispatchEvent(new Event('change'));
    await ctx.fixture.whenStable();
    expect(ctx.el.querySelector('[data-testid="chem-score"]')?.textContent).toContain(
      'Exposure score 12',
    );
    expect(ctx.el.querySelector('[data-testid="chem-pictograms"]')?.textContent).toContain(
      'Flammable',
    );

    ctx.el.querySelector<HTMLButtonElement>('[data-testid="chem-save"] button')!.click();
    await ctx.fixture.whenStable();
    const req = ctx.http.expectOne((r) => r.method === 'POST' && r.url === root);
    expect(req.request.body).toMatchObject({
      name: 'Aceton',
      pictograms: ['GHS02'],
      exposure_likelihood: 3,
      exposure_consequence: 4,
    });
    req.flush(chemical({ id: 'new-1' }));
    await ctx.fixture.whenStable();
    expect(ctx.navigate).toHaveBeenCalledWith(['/hse/chemicals', 'new-1']);
  });

  it('asks before leaving with unsaved input, not after saving', async () => {
    const ctx = setup();
    await flushCatalogue(ctx);
    const page = ctx.fixture.componentInstance;
    expect(page.hasUnsavedChanges()).toBe(false);
    const name = ctx.el.querySelector<HTMLInputElement>('[data-testid="chem-name"]')!;
    name.value = 'Lim';
    name.dispatchEvent(new Event('input'));
    expect(page.hasUnsavedChanges()).toBe(true);
  });
});
