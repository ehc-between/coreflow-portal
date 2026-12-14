import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideZonelessChangeDetection, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import en from '../../../../assets/i18n/en.json';
import chemicalsEn from '../../../../assets/i18n/chemicals/en.json';
import hseEn from '../../../../assets/i18n/hse/en.json';
import kitEn from '../../../../assets/i18n/kit/en.json';
import { APP_CONFIG } from '../../../core/config/app-config';
import { SelectedOrgService } from '../../../core/org/selected-org.service';
import { AskPanelService } from '../../ask/ask-panel.service';
import { ChemicalsList } from './chemicals-list';
import { CHEMICAL_DEFAULT_FILTERS, chemicalQuery, parseChemicalFilters } from './chemicals-format';
import { Chemical, ChemicalSummary } from './data/chemicals.models';
import { chemical } from './data/chemicals.testing';

const BASE = 'http://test/api';
const ORG = 'org-1';
const listUrl = `${BASE}/v1/orgs/${ORG}/hse/chemicals`;

const summary = (over: Partial<ChemicalSummary> = {}): ChemicalSummary => ({
  total: 1,
  in_use: 1,
  phased_out: 0,
  hazardous: 1,
  sds_missing: 1,
  sds_outdated: 0,
  sds_due_soon: 0,
  locations: ['Lager B'],
  ...over,
});

function setup(permissions: readonly string[] = ['hse:read', 'hse:write']) {
  TestBed.configureTestingModule({
    imports: [
      ChemicalsList,
      TranslocoTestingModule.forRoot({
        langs: { en: { ...en, hse: hseEn, chemicals: chemicalsEn }, 'kit/en': kitEn },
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
          currentOrg: signal({ id: ORG, name: 'Org', roles: [], permissions }).asReadonly(),
        },
      },
      { provide: AskPanelService, useValue: { showWith: () => undefined } },
    ],
  });
  const http = TestBed.inject(HttpTestingController);
  const fixture = TestBed.createComponent(ChemicalsList);
  document.body.appendChild(fixture.nativeElement);
  return { fixture, http, root: fixture.nativeElement as HTMLElement };
}

async function flush(
  ctx: ReturnType<typeof setup>,
  items: readonly Chemical[],
  sum: ChemicalSummary = summary(),
) {
  await ctx.fixture.whenStable();
  for (const req of ctx.http.match((r) => r.url === listUrl)) {
    req.flush({ items, total: items.length });
  }
  for (const req of ctx.http.match(`${listUrl}/summary`)) {
    req.flush(sum);
  }
  for (const req of ctx.http.match(`${listUrl}/catalogue`)) {
    req.flush({
      pictograms: [{ code: 'GHS02', label: { en: 'Flammable', nb: 'Brannfarlig' } }],
      hazard_statements: [],
      precautionary_statements: [],
      quantity_classes: [],
      ppe_categories: [],
      sds_max_age_years: 3,
    });
  }
  await ctx.fixture.whenStable();
}

describe('chemical list filters', () => {
  it('defaults to chemicals in use, sorted by name', () => {
    expect(parseChemicalFilters({})).toEqual(CHEMICAL_DEFAULT_FILTERS);
    const q = chemicalQuery('', CHEMICAL_DEFAULT_FILTERS, 0, 25);
    expect(q.status).toEqual(['in_use']);
    expect(q.sort).toBe('name');
  });

  it('accepts URL filters and drops unknown values', () => {
    const f = parseChemicalFilters({ sds_status: 'outdated', hazard: 'GHS05', status: 'all' });
    expect(f).toMatchObject({ sds_status: 'outdated', hazard: 'GHS05', status: 'all' });
    expect(chemicalQuery(' x ', f, 25, 25)).toMatchObject({
      q: 'x',
      status: undefined,
      sds_status: ['outdated'],
      hazard: 'GHS05',
      offset: 25,
    });
    expect(parseChemicalFilters({ sds_status: 'bogus', hazard: 'GHS99' })).toMatchObject({
      sds_status: '',
      hazard: '',
    });
  });
});

describe('ChemicalsList', () => {
  afterEach(() => document.body.replaceChildren());

  it('shows rows with code, pictograms, the SDS chip, exposure level and owner', async () => {
    const ctx = setup();
    await flush(ctx, [chemical()]);
    const rows = ctx.root.querySelectorAll('[data-testid="chemical-rows"] app-record-row');
    expect(rows.length).toBe(1);
    const text = rows[0].textContent ?? '';
    expect(text).toContain('KJ-0001');
    expect(text).toContain('Aceton');
    expect(text).toContain('Lager B');
    expect(text).toContain('SDS missing');
    expect(text).toContain('High exposure');
    expect(text).toContain('Kari');
    expect(rows[0].querySelectorAll('[data-testid="ghs-badge"]').length).toBe(2);
  });

  it('filters on "SDS missing" when the figure is clicked', async () => {
    const ctx = setup();
    await flush(ctx, [chemical()]);
    ctx.root.querySelector<HTMLButtonElement>('[data-testid="kpi-sdsMissing"]')!.click();
    await ctx.fixture.whenStable();
    const req = ctx.http.expectOne((r) => r.url === listUrl);
    expect(req.request.params.get('sds_status')).toBe('missing');
    expect(req.request.params.get('status')).toBe('in_use');
    req.flush({ items: [], total: 0 });
  });

  it('teaches an empty register with a starter action for writers', async () => {
    const ctx = setup();
    await flush(
      ctx,
      [],
      summary({ total: 0, in_use: 0, hazardous: 0, sds_missing: 0, locations: [] }),
    );
    const empty = ctx.root.querySelector('[data-testid="chemicals-empty"]');
    expect(empty?.textContent).toContain('Register the first chemical');
    expect(empty?.textContent).toContain('cleaning agents, paint, glue, fuel, gas');
  });

  it('hides create actions without hse:write', async () => {
    const ctx = setup(['hse:read']);
    await flush(ctx, [], summary({ total: 0, in_use: 0, locations: [] }));
    expect(ctx.root.querySelector('[data-testid="chemicals-empty-cta"]')).toBeNull();
    expect(ctx.root.querySelector('[data-testid="chemical-new"]')).toBeNull();
  });
});
