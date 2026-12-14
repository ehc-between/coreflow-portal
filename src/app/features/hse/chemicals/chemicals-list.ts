import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { Subscription } from 'rxjs';
import { providePageContext } from '../../../core/ai/page-context';
import { LanguageService } from '../../../core/i18n/language.service';
import { SelectedOrgService } from '../../../core/org/selected-org.service';
import { RecordListPage } from '../../../shared/kit/record-list-page';
import { SavedView } from '../../../shared/kit/saved-views.service';
import { Badge } from '../../../shared/ui/badge/badge';
import { Button } from '../../../shared/ui/button/button';
import { Card } from '../../../shared/ui/card/card';
import { EmptyState } from '../../../shared/ui/empty-state/empty-state';
import { ErrorState } from '../../../shared/ui/error-state/error-state';
import { Icon } from '../../../shared/ui/icon/icon';
import { KpiTile, KpiTone } from '../../../shared/ui/kpi-tile/kpi-tile';
import { LoadingState } from '../../../shared/ui/loading-state/loading-state';
import { ModuleNav } from '../../../shared/ui/module-nav/module-nav';
import { Pager } from '../../../shared/ui/pager/pager';
import { RecordRow, RecordRowHeader } from '../../../shared/ui/record-row/record-row';
import { StatusBadge } from '../../../shared/ui/status-badge/status-badge';
import { HSE_MODULE, HSE_ROOT_CRUMB, injectHsePermissions } from '../shared/hse-shared';
import {
  CHEMICALS_CRUMB,
  CHEMICALS_ENTITY,
  CHEMICALS_LINK,
  CHEMICALS_NAV,
  CHEMICAL_DEFAULT_FILTERS,
  ChemicalListFilters,
  HAZARD_FILTERS,
  chemicalQuery,
  chemicalSortKey,
  chemicalStatusValue,
  localized,
  parseChemicalFilters,
  sdsTone,
} from './chemicals-format';
import { ChemicalsApi } from './data/chemicals-api';
import {
  CHEMICAL_SORTS,
  CHEMICAL_STATUSES,
  Chemical,
  ChemicalCatalogue,
  ChemicalQuery,
  ChemicalSummary,
  SDS_STATUSES,
} from './data/chemicals.models';
import { GhsBadge } from './ui/ghs-badge';

const PAGE_SIZE = 25;

/** A headline figure that filters the list when clicked. */
interface ChemicalKpi {
  readonly key: 'inUse' | 'hazardous' | 'sdsMissing' | 'sdsOutdated';
  readonly labelKey: string;
  readonly value: number;
  readonly tone: KpiTone;
  readonly filter: Partial<ChemicalListFilters>;
}

/**
 * `/hse/chemicals` ("Stoffkartotek"): the register of hazardous chemicals the
 * workplace uses (forskrift om utførelse av arbeid kap. 3). Headline figures (in
 * use, hazardous, SDS missing / outdated) filter the list on click. Search, SDS
 * status and hazard filters; location, status (in use by default) and sorting under
 * "Flere filtre". Each row: code, name, location, GHS pictograms, the SDS state,
 * the exposure level and who is responsible. An empty register explains what a
 * stoffkartotek is and where to start.
 */
@Component({
  selector: 'app-chemicals-list',
  imports: [
    RouterLink,
    TranslocoPipe,
    Badge,
    Button,
    Card,
    EmptyState,
    ErrorState,
    GhsBadge,
    Icon,
    KpiTile,
    LoadingState,
    ModuleNav,
    Pager,
    RecordListPage,
    RecordRow,
    RecordRowHeader,
    StatusBadge,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-record-list-page
      exportRegister="hse_chemicals"
      titleKey="chemicals.list.title"
      descriptionKey="chemicals.list.subtitle"
      scope="chemicals"
      page="list"
      searchPlaceholderKey="chemicals.list.search"
      [breadcrumbs]="crumbs"
      [query]="query()"
      [filters]="viewFilters()"
      [moreFiltersActive]="moreActive()"
      [empty]="isEmptyRegister()"
      (search)="onSearch($event)"
      (viewApplied)="applyView($event)"
    >
      @if (perms.write()) {
        <a primary routerLink="/hse/chemicals/new" tabindex="-1">
          <app-button data-testid="chemical-new">
            <app-icon name="plus" [size]="15" />
            {{ 'chemicals.new' | transloco }}
          </app-button>
        </a>
      }

      <app-module-nav nav class="mb-4 block" [items]="nav" labelKey="modules.names.hse" />

      <ng-container ngProjectAs="[kpis]">
        @for (k of kpis(); track k.key) {
          <button
            type="button"
            class="block h-full w-full rounded-card text-left focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none [&_app-kpi-tile]:block [&_app-kpi-tile]:h-full [&_app-kpi-tile>div]:h-full"
            [class.ring-2]="kpiActive(k)"
            [class.ring-accent]="kpiActive(k)"
            [attr.aria-pressed]="kpiActive(k)"
            [attr.data-testid]="'kpi-' + k.key"
            (click)="applyKpi(k)"
          >
            <app-kpi-tile [label]="k.labelKey | transloco" [value]="k.value" [tone]="k.tone" />
          </button>
        }
      </ng-container>

      <select
        filters
        class="cf-filter"
        [attr.aria-label]="'chemicals.fields.sds_status' | transloco"
        (change)="setFilter('sds_status', $any($event.target).value)"
        data-testid="chemical-filter-sds"
      >
        <option value="" [selected]="filters().sds_status === ''">
          {{ 'chemicals.list.allSds' | transloco }}
        </option>
        @for (s of sdsStatuses; track s) {
          <option [value]="s" [selected]="s === filters().sds_status">
            {{ 'chemicals.sdsStatus.' + s | transloco }}
          </option>
        }
      </select>
      <select
        filters
        class="cf-filter"
        [attr.aria-label]="'chemicals.list.hazard' | transloco"
        (change)="setFilter('hazard', $any($event.target).value)"
        data-testid="chemical-filter-hazard"
      >
        @for (h of hazards; track h) {
          <option [value]="h" [selected]="h === filters().hazard">{{ hazardLabel(h) }}</option>
        }
      </select>
      <div more-filters class="flex flex-col gap-3">
        <label class="flex flex-col gap-1 text-ui font-semibold text-fg-muted">
          {{ 'chemicals.fields.location' | transloco }}
          <select
            class="cf-filter"
            (change)="setFilter('location', $any($event.target).value)"
            data-testid="chemical-filter-location"
          >
            <option value="" [selected]="filters().location === ''">
              {{ 'chemicals.list.allLocations' | transloco }}
            </option>
            @for (l of locations(); track l) {
              <option [value]="l" [selected]="l === filters().location">{{ l }}</option>
            }
          </select>
        </label>
        <label class="flex flex-col gap-1 text-ui font-semibold text-fg-muted">
          {{ 'chemicals.fields.status' | transloco }}
          <select
            class="cf-filter"
            (change)="setFilter('status', $any($event.target).value)"
            data-testid="chemical-filter-status"
          >
            @for (s of statuses; track s) {
              <option [value]="s" [selected]="s === filters().status">
                {{ 'chemicals.status.' + s | transloco }}
              </option>
            }
            <option value="all" [selected]="filters().status === 'all'">
              {{ 'chemicals.list.allStatuses' | transloco }}
            </option>
          </select>
        </label>
        <label class="flex flex-col gap-1 text-ui font-semibold text-fg-muted">
          {{ 'chemicals.list.sort' | transloco }}
          <select class="cf-filter" (change)="setFilter('sort', $any($event.target).value)">
            @for (s of sorts; track s) {
              <option [value]="s" [selected]="s === filters().sort">
                {{ 'chemicals.sort.' + sortKey(s) | transloco }}
              </option>
            }
          </select>
        </label>
      </div>

      @if (state() === 'error') {
        <app-error-state (retry)="reload()" />
      } @else if (state() === 'loading' && items().length === 0) {
        <app-loading-state [rows]="5" />
      } @else if (items().length === 0) {
        <app-card>
          <app-empty-state
            icon="search"
            titleKey="hse.common.noMatchesTitle"
            bodyKey="hse.common.noMatches"
            [compact]="true"
            data-testid="no-matches"
          />
          <div class="-mt-2 pb-4 text-center">
            <app-button variant="secondary" size="sm" (click)="clearFilters()">
              {{ 'hse.common.clearFilters' | transloco }}
            </app-button>
          </div>
        </app-card>
      } @else {
        <app-card [padded]="false">
          <div role="list" [attr.aria-busy]="state() === 'loading'" data-testid="chemical-rows">
            <app-record-row-header dateKind="due" [coverage]="false" />
            @for (row of items(); track row.id) {
              <app-record-row
                [code]="row.code"
                [title]="row.name"
                [subtitle]="subtitle(row)"
                [link]="[link, row.id]"
                [owner]="row.responsible?.name"
                [date]="row.sds_revision_due"
                dateKind="due"
                [overdue]="row.sds_status === 'outdated'"
              >
                <span coverage class="flex flex-wrap items-center gap-0.5">
                  @for (p of row.pictograms; track p) {
                    <app-ghs-badge [code]="p" [label]="pictogramLabel(p)" />
                  }
                </span>
                @if (row.status === 'phased_out') {
                  <app-status-badge
                    badges
                    meaning="lifecycle"
                    [value]="statusValue(row.status)"
                    [labelKey]="'chemicals.status.' + row.status"
                  />
                }
                <app-badge badges [tone]="sdsTone(row.sds_status)" data-testid="chemical-sds-chip">
                  {{ 'chemicals.sdsChip.' + row.sds_status | transloco }}
                </app-badge>
                @if (row.exposure_level; as level) {
                  <app-status-badge
                    badges
                    meaning="severity"
                    [value]="level"
                    [labelKey]="'chemicals.exposureLevel.' + level"
                  />
                }
              </app-record-row>
            }
          </div>
        </app-card>
        <div class="mt-3">
          <app-pager
            [offset]="offset()"
            [pageSize]="pageSize"
            [count]="items().length"
            [total]="total()"
            (pageChange)="offset.set($event)"
          />
        </div>
      }

      <div empty>
        <app-card>
          <div class="flex flex-col gap-3 py-2" data-testid="chemicals-empty">
            <h2 class="font-display text-card font-bold text-fg">
              {{ 'chemicals.empty.title' | transloco }}
            </h2>
            <p class="max-w-[68ch] text-ui text-fg-muted">
              {{ 'chemicals.empty.body' | transloco }}
            </p>
            <p class="max-w-[68ch] text-ui text-fg-muted">
              {{ 'chemicals.empty.duty' | transloco }}
            </p>
            @if (perms.write()) {
              <div>
                <app-button (click)="create()" data-testid="chemicals-empty-cta">
                  <app-icon name="plus" [size]="15" />
                  {{ 'chemicals.empty.cta' | transloco }}
                </app-button>
              </div>
            }
            <p class="flex items-start gap-2 text-meta text-fg-muted">
              <app-icon name="help" [size]="14" class="mt-0.5 flex-none" />
              {{ 'chemicals.empty.hint' | transloco }}
            </p>
          </div>
        </app-card>
      </div>
    </app-record-list-page>
  `,
  styles: [
    `
      .cf-filter {
        height: 40px;
        max-width: 100%;
        border-radius: 10px;
        border: 1px solid var(--border);
        background: var(--bg);
        color: var(--fg);
        font-size: 13px;
        font-weight: 400;
        padding: 0 10px;
        outline: none;
      }
      .cf-filter:focus {
        border-color: var(--accent);
        box-shadow: 0 0 0 3px var(--accent-soft);
      }
    `,
  ],
})
export class ChemicalsList {
  private readonly api = inject(ChemicalsApi);
  private readonly selectedOrg = inject(SelectedOrgService);
  private readonly language = inject(LanguageService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  protected readonly perms = injectHsePermissions();
  protected readonly nav = CHEMICALS_NAV;
  protected readonly link = CHEMICALS_LINK;
  protected readonly crumbs = [HSE_ROOT_CRUMB, { labelKey: CHEMICALS_CRUMB.labelKey }];
  protected readonly statuses = CHEMICAL_STATUSES;
  protected readonly sdsStatuses = SDS_STATUSES;
  protected readonly hazards = HAZARD_FILTERS;
  protected readonly sorts = CHEMICAL_SORTS;
  protected readonly pageSize = PAGE_SIZE;
  protected readonly sortKey = chemicalSortKey;
  protected readonly statusValue = chemicalStatusValue;
  protected readonly sdsTone = sdsTone;

  protected readonly query = signal('');
  protected readonly filters = signal<ChemicalListFilters>(
    parseChemicalFilters({ ...this.route.snapshot.queryParams }),
  );
  protected readonly offset = signal(0);
  protected readonly items = signal<readonly Chemical[]>([]);
  protected readonly total = signal(0);
  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly summary = signal<ChemicalSummary | null>(null);
  private readonly catalogue = signal<ChemicalCatalogue | null>(null);

  /** Saved views and the register export get the API's own filter names. */
  protected readonly viewFilters = computed<Record<string, string>>(() => {
    const f = this.filters();
    return {
      status: f.status === 'all' ? '' : f.status,
      location: f.location,
      hazard: f.hazard,
      sds_status: f.sds_status,
      sort: f.sort,
    };
  });
  protected readonly moreActive = computed(
    () =>
      (this.filters().location ? 1 : 0) +
      (this.filters().status !== CHEMICAL_DEFAULT_FILTERS.status ? 1 : 0) +
      (this.filters().sort !== CHEMICAL_DEFAULT_FILTERS.sort ? 1 : 0),
  );
  protected readonly isEmptyRegister = computed(
    () =>
      this.state() === 'ready' &&
      this.total() === 0 &&
      (this.summary()?.total ?? 0) === 0 &&
      !this.query() &&
      JSON.stringify(this.filters()) === JSON.stringify(CHEMICAL_DEFAULT_FILTERS),
  );
  protected readonly locations = computed(() => {
    const list = this.summary()?.locations ?? [];
    const current = this.filters().location;
    return current && !list.includes(current) ? [current, ...list] : list;
  });
  protected readonly kpis = computed<readonly ChemicalKpi[]>(() => {
    const s = this.summary();
    if (!s || s.total === 0) {
      return [];
    }
    return [
      {
        key: 'inUse',
        labelKey: 'chemicals.kpi.inUse',
        value: s.in_use,
        tone: 'accent',
        filter: { status: 'in_use' },
      },
      {
        key: 'hazardous',
        labelKey: 'chemicals.kpi.hazardous',
        value: s.hazardous,
        tone: 'neutral',
        filter: { status: 'in_use', hazard: 'hazardous' },
      },
      {
        key: 'sdsMissing',
        labelKey: 'chemicals.kpi.sdsMissing',
        value: s.sds_missing,
        tone: s.sds_missing ? 'fail' : 'pass',
        filter: { status: 'in_use', sds_status: 'missing' },
      },
      {
        key: 'sdsOutdated',
        labelKey: 'chemicals.kpi.sdsOutdated',
        value: s.sds_outdated,
        tone: s.sds_outdated ? 'fail' : 'pass',
        filter: { status: 'in_use', sds_status: 'outdated' },
      },
    ];
  });

  private request = new Subscription();

  constructor() {
    inject(DestroyRef).onDestroy(() => this.request.unsubscribe());
    providePageContext(() => ({
      module: HSE_MODULE,
      entityType: CHEMICALS_ENTITY,
      view: 'list',
      title: this.language.translate('chemicals.list.title'),
    }));
    effect(() => {
      const orgId = this.selectedOrg.currentOrgId();
      const query = chemicalQuery(this.query(), this.filters(), this.offset(), PAGE_SIZE);
      untracked(() => this.load(orgId, query));
    });
    effect(() => {
      const orgId = this.selectedOrg.currentOrgId();
      untracked(() => this.loadSummary(orgId));
    });
  }

  private load(orgId: string | null, query: ChemicalQuery): void {
    this.request.unsubscribe();
    if (!orgId) {
      return;
    }
    this.state.set('loading');
    this.request = this.api.list(orgId, query).subscribe({
      next: (res) => {
        this.items.set(res.items);
        this.total.set(res.total);
        this.state.set('ready');
      },
      error: () => {
        this.items.set([]);
        this.state.set('error');
      },
    });
  }

  private loadSummary(orgId: string | null): void {
    if (!orgId) {
      return;
    }
    this.api.summary(orgId).subscribe({
      next: (s) => this.summary.set(s),
      error: () => this.summary.set(null),
    });
    this.api.catalogue(orgId).subscribe({
      next: (c) => this.catalogue.set(c),
      error: () => this.catalogue.set(null),
    });
  }

  protected reload(): void {
    this.load(
      this.selectedOrg.currentOrgId(),
      chemicalQuery(this.query(), this.filters(), this.offset(), PAGE_SIZE),
    );
  }

  /** "Lager B · Mapei AS". */
  protected subtitle(row: Chemical): string {
    return [row.location, row.producer].filter(Boolean).join(' · ');
  }

  protected pictogramLabel(code: string): string {
    const p = this.catalogue()?.pictograms.find((x) => x.code === code);
    return p ? `${code} ${localized(p.label, this.language.active())}` : code;
  }

  protected hazardLabel(value: string): string {
    if (!value) {
      return this.language.translate('chemicals.list.allHazards');
    }
    if (value === 'hazardous' || value === 'none') {
      return this.language.translate(`chemicals.hazardFilter.${value}`);
    }
    return this.pictogramLabel(value);
  }

  protected kpiActive(k: ChemicalKpi): boolean {
    const f = this.filters();
    const target = { ...CHEMICAL_DEFAULT_FILTERS, ...k.filter, sort: f.sort };
    return k.key !== 'inUse' && JSON.stringify(f) === JSON.stringify(target);
  }

  /** A figure filters the list; clicking the active one again clears it. */
  protected applyKpi(k: ChemicalKpi): void {
    const sort = this.filters().sort;
    this.filters.set(
      this.kpiActive(k)
        ? { ...CHEMICAL_DEFAULT_FILTERS, sort }
        : { ...CHEMICAL_DEFAULT_FILTERS, ...k.filter, sort },
    );
    this.offset.set(0);
  }

  protected onSearch(text: string): void {
    this.query.set(text.trim());
    this.offset.set(0);
  }

  protected setFilter(key: keyof ChemicalListFilters, value: string): void {
    this.filters.set(parseChemicalFilters({ ...this.filters(), [key]: value }));
    this.offset.set(0);
  }

  protected clearFilters(): void {
    this.filters.set(CHEMICAL_DEFAULT_FILTERS);
    this.query.set('');
    this.offset.set(0);
  }

  protected applyView(view: SavedView): void {
    this.filters.set(
      parseChemicalFilters({ ...view.filters, status: view.filters['status'] || 'all' }),
    );
    this.offset.set(0);
  }

  protected create(): void {
    void this.router.navigate(['/hse/chemicals/new']);
  }
}
