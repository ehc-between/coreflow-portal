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
import { LocalDayPipe } from '../../../shared/locale/locale-pipes';
import { AssigneeOptionsService } from '../../../shared/tasks/assignee-options';
import { Badge } from '../../../shared/ui/badge/badge';
import { Button } from '../../../shared/ui/button/button';
import { Card } from '../../../shared/ui/card/card';
import { EmptyState } from '../../../shared/ui/empty-state/empty-state';
import { ErrorState } from '../../../shared/ui/error-state/error-state';
import { Icon } from '../../../shared/ui/icon/icon';
import { KpiTile, KpiTone } from '../../../shared/ui/kpi-tile/kpi-tile';
import { LoadingState } from '../../../shared/ui/loading-state/loading-state';
import { Pager } from '../../../shared/ui/pager/pager';
import { RecordRow, RecordRowHeader } from '../../../shared/ui/record-row/record-row';
import { StatusBadge } from '../../../shared/ui/status-badge/status-badge';
import { injectHsePermissions } from '../../hse/shared/hse-shared';
import { directoryOptions } from '../../hse/shared/hse-shared';
import { WorkEnvironmentApi } from './data/work-environment-api';
import {
  WE_DEFAULT_FILTERS,
  WE_ENTITY,
  WE_MODULE,
  WE_PEOPLE_CRUMB,
  WE_ROOT,
  WeListFilters,
  parseWeFilters,
  surveyStatusValue,
  weQuery,
  weSortKey,
} from './data/work-environment-format';
import {
  SURVEY_SORTS,
  SURVEY_STATUSES,
  SurveyQuery,
  WorkEnvSummary,
  WorkEnvSurvey,
} from './data/work-environment.models';

const PAGE_SIZE = 25;

interface WeKpi {
  readonly key: 'inProgress' | 'completed' | 'withoutAction' | 'nextDue';
  readonly labelKey: string;
  readonly value: string | number;
  readonly tone: KpiTone;
  readonly filter: Partial<WeListFilters> | null;
}

/**
 * `/people/work-environment` ("Arbeidsmiljøkartlegging"): the mapping rounds of the
 * org (arbeidsmiljøloven § 3-1, internkontrollforskriften § 5 nr. 6, ISO 45001 6.1.2).
 * Headline figures (in progress, completed, findings without action, next mapping
 * due), search, status and department filters, sorting under "Flere filtre". Each row:
 * code, title, scope and period, status and the "må utbedres" / "bør forbedres" counts,
 * the responsible person and the next mapping date. An empty register explains the
 * duty and starts a round with factors proposed for the org's industry.
 */
@Component({
  selector: 'app-we-list',
  imports: [
    RouterLink,
    TranslocoPipe,
    Badge,
    Button,
    Card,
    EmptyState,
    ErrorState,
    Icon,
    KpiTile,
    LoadingState,
    Pager,
    RecordListPage,
    RecordRow,
    RecordRowHeader,
    StatusBadge,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-record-list-page
      titleKey="workEnvironment.title"
      descriptionKey="workEnvironment.list.description"
      scope="work-environment"
      page="list"
      searchPlaceholderKey="workEnvironment.list.search"
      [breadcrumbs]="crumbs"
      [query]="query()"
      [filters]="viewFilters()"
      [moreFiltersActive]="moreActive()"
      [empty]="isEmptyRegister()"
      (search)="onSearch($event)"
      (viewApplied)="applyView($event)"
    >
      @if (perms.write()) {
        <a primary [routerLink]="newLink" tabindex="-1">
          <app-button data-testid="we-new">
            <app-icon name="plus" [size]="15" />
            {{ 'workEnvironment.new' | transloco }}
          </app-button>
        </a>
      }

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
        [attr.aria-label]="'workEnvironment.fields.status' | transloco"
        (change)="setFilter('status', $any($event.target).value)"
        data-testid="we-filter-status"
      >
        <option value="" [selected]="filters().status === ''">
          {{ 'workEnvironment.list.allStatuses' | transloco }}
        </option>
        @for (s of statuses; track s) {
          <option [value]="s" [selected]="s === filters().status">
            {{ 'workEnvironment.status.' + s | transloco }}
          </option>
        }
      </select>
      <select
        filters
        class="cf-filter"
        [attr.aria-label]="'workEnvironment.fields.department' | transloco"
        (change)="setFilter('department_id', $any($event.target).value)"
        data-testid="we-filter-department"
      >
        <option value="" [selected]="filters().department_id === ''">
          {{ 'workEnvironment.list.allDepartments' | transloco }}
        </option>
        @for (d of departments(); track d.value) {
          <option [value]="d.value" [selected]="d.value === filters().department_id">
            {{ d.label }}
          </option>
        }
      </select>
      <div more-filters class="flex flex-col gap-3">
        <label class="flex flex-col gap-1 text-ui font-semibold text-fg-muted">
          {{ 'workEnvironment.list.sort' | transloco }}
          <select class="cf-filter" (change)="setFilter('sort', $any($event.target).value)">
            @for (s of sorts; track s) {
              <option [value]="s" [selected]="s === filters().sort">
                {{ 'workEnvironment.sort.' + sortKey(s) | transloco }}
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
            titleKey="workEnvironment.list.noMatchesTitle"
            bodyKey="workEnvironment.list.noMatches"
            [compact]="true"
            data-testid="no-matches"
          />
          <div class="-mt-2 pb-4 text-center">
            <app-button variant="secondary" size="sm" (click)="clearFilters()">
              {{ 'workEnvironment.list.clearFilters' | transloco }}
            </app-button>
          </div>
        </app-card>
      } @else {
        <app-card [padded]="false">
          <div role="list" [attr.aria-busy]="state() === 'loading'" data-testid="we-rows">
            <app-record-row-header dateKind="next" [coverage]="false" />
            @for (row of items(); track row.id) {
              <app-record-row
                [code]="row.code"
                [title]="row.title"
                [subtitle]="subtitle(row)"
                [link]="[root, row.id]"
                [owner]="row.responsible?.name"
                [date]="row.status === 'completed' ? row.next_due_on : row.period_end"
                [dateKind]="row.status === 'completed' ? 'next' : 'due'"
                [overdue]="row.next_due_overdue"
              >
                <app-status-badge
                  badges
                  meaning="lifecycle"
                  [value]="statusValue(row.status)"
                  [labelKey]="'workEnvironment.status.' + row.status"
                />
                @if (row.counts.must_fix) {
                  <app-badge badges tone="fail" data-testid="we-row-must-fix">
                    {{ 'workEnvironment.list.mustFix' | transloco: { count: row.counts.must_fix } }}
                  </app-badge>
                }
                @if (row.counts.improve) {
                  <app-badge badges tone="warn" data-testid="we-row-improve">
                    {{ 'workEnvironment.list.improve' | transloco: { count: row.counts.improve } }}
                  </app-badge>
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
          <div class="flex flex-col gap-3 py-2" data-testid="we-empty">
            <h2 class="font-display text-card font-bold text-fg">
              {{ 'workEnvironment.empty.title' | transloco }}
            </h2>
            <p class="max-w-[68ch] text-ui text-fg-muted">
              {{ 'workEnvironment.empty.body' | transloco }}
            </p>
            <p class="max-w-[68ch] text-ui text-fg-muted">
              {{ 'workEnvironment.empty.duty' | transloco }}
            </p>
            @if (perms.write()) {
              <div>
                <app-button (click)="create()" data-testid="we-empty-cta">
                  <app-icon name="plus" [size]="15" />
                  {{ 'workEnvironment.empty.cta' | transloco }}
                </app-button>
              </div>
            }
            <p class="flex items-start gap-2 text-meta text-fg-muted">
              <app-icon name="help" [size]="14" class="mt-0.5 flex-none" />
              {{ 'workEnvironment.empty.hint' | transloco }}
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
export class WeList {
  private readonly api = inject(WorkEnvironmentApi);
  private readonly selectedOrg = inject(SelectedOrgService);
  private readonly language = inject(LanguageService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly directory = inject(AssigneeOptionsService);
  private readonly day = new LocalDayPipe();

  protected readonly perms = injectHsePermissions();
  protected readonly root = WE_ROOT;
  protected readonly newLink = `${WE_ROOT}/new`;
  protected readonly crumbs = [WE_PEOPLE_CRUMB, { labelKey: 'workEnvironment.title' }];
  protected readonly statuses = SURVEY_STATUSES;
  protected readonly sorts = SURVEY_SORTS;
  protected readonly pageSize = PAGE_SIZE;
  protected readonly sortKey = weSortKey;
  protected readonly statusValue = surveyStatusValue;

  protected readonly query = signal('');
  protected readonly filters = signal<WeListFilters>(
    parseWeFilters({ ...this.route.snapshot.queryParams }),
  );
  protected readonly offset = signal(0);
  protected readonly items = signal<readonly WorkEnvSurvey[]>([]);
  protected readonly total = signal(0);
  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly summary = signal<WorkEnvSummary | null>(null);

  protected readonly departments = computed(() => directoryOptions(this.directory, 'department'));
  protected readonly viewFilters = computed<Record<string, string>>(() => ({ ...this.filters() }));
  protected readonly moreActive = computed(() =>
    this.filters().sort !== WE_DEFAULT_FILTERS.sort ? 1 : 0,
  );
  protected readonly isEmptyRegister = computed(
    () =>
      this.state() === 'ready' &&
      this.total() === 0 &&
      (this.summary()?.total ?? 0) === 0 &&
      !this.query() &&
      JSON.stringify(this.filters()) === JSON.stringify(WE_DEFAULT_FILTERS),
  );
  protected readonly kpis = computed<readonly WeKpi[]>(() => {
    const s = this.summary();
    if (!s || s.total === 0) {
      return [];
    }
    return [
      {
        key: 'inProgress',
        labelKey: 'workEnvironment.kpi.inProgress',
        value: s.in_progress,
        tone: 'accent',
        filter: { status: 'in_progress' },
      },
      {
        key: 'completed',
        labelKey: 'workEnvironment.kpi.completed',
        value: s.completed,
        tone: 'neutral',
        filter: { status: 'completed' },
      },
      {
        key: 'withoutAction',
        labelKey: 'workEnvironment.kpi.withoutAction',
        value: s.findings_without_action,
        tone: s.findings_without_action ? 'warn' : 'pass',
        filter: null,
      },
      {
        key: 'nextDue',
        labelKey: 'workEnvironment.kpi.nextDue',
        value: s.next_due_on
          ? this.day.transform(s.next_due_on)
          : this.language.translate('workEnvironment.kpi.notPlanned'),
        tone: s.next_due_overdue ? 'warn' : 'neutral',
        filter: null,
      },
    ];
  });

  private request = new Subscription();

  constructor() {
    inject(DestroyRef).onDestroy(() => this.request.unsubscribe());
    this.directory.ensureLoaded();
    providePageContext(() => ({
      module: WE_MODULE,
      entityType: WE_ENTITY,
      view: 'list',
      title: this.language.translate('workEnvironment.title'),
    }));
    effect(() => {
      const orgId = this.selectedOrg.currentOrgId();
      const query = weQuery(this.query(), this.filters(), this.offset(), PAGE_SIZE);
      untracked(() => this.load(orgId, query));
    });
    effect(() => {
      const orgId = this.selectedOrg.currentOrgId();
      untracked(() => this.loadSummary(orgId));
    });
  }

  private load(orgId: string | null, query: SurveyQuery): void {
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
  }

  protected reload(): void {
    this.load(
      this.selectedOrg.currentOrgId(),
      weQuery(this.query(), this.filters(), this.offset(), PAGE_SIZE),
    );
  }

  /** "Verksted · 01.03.2026–31.03.2026". */
  protected subtitle(row: WorkEnvSurvey): string {
    const where =
      row.scope === 'department'
        ? row.department?.name
        : row.scope === 'location'
          ? row.location
          : row.scope === 'position'
            ? row.position?.title
            : this.language.translate('workEnvironment.scope.org');
    const period = [row.period_start, row.period_end]
      .filter((d): d is string => !!d)
      .map((d) => this.day.transform(d))
      .join('–');
    return [where, period].filter(Boolean).join(' · ');
  }

  protected kpiActive(k: WeKpi): boolean {
    if (!k.filter) {
      return false;
    }
    const f = this.filters();
    return (
      JSON.stringify(f) === JSON.stringify({ ...WE_DEFAULT_FILTERS, ...k.filter, sort: f.sort })
    );
  }

  protected applyKpi(k: WeKpi): void {
    if (!k.filter) {
      return;
    }
    const sort = this.filters().sort;
    this.filters.set(
      this.kpiActive(k)
        ? { ...WE_DEFAULT_FILTERS, sort }
        : { ...WE_DEFAULT_FILTERS, ...k.filter, sort },
    );
    this.offset.set(0);
  }

  protected onSearch(text: string): void {
    this.query.set(text.trim());
    this.offset.set(0);
  }

  protected setFilter(key: keyof WeListFilters, value: string): void {
    this.filters.set(parseWeFilters({ ...this.filters(), [key]: value }));
    this.offset.set(0);
  }

  protected clearFilters(): void {
    this.filters.set(WE_DEFAULT_FILTERS);
    this.query.set('');
    this.offset.set(0);
  }

  protected applyView(view: SavedView): void {
    this.filters.set(parseWeFilters({ ...view.filters }));
    this.offset.set(0);
  }

  protected create(): void {
    void this.router.navigate([this.newLink], { queryParams: { proposal: '1' } });
  }
}
