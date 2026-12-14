import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { Subscription } from 'rxjs';
import { HasPermissionDirective } from '../../../core/auth/has-permission.directive';
import { SelectedOrgService } from '../../../core/org/selected-org.service';
import { RecordListPage } from '../../../shared/kit/record-list-page';
import { SavedView } from '../../../shared/kit/saved-views.service';
import { LocalDayPipe } from '../../../shared/locale/locale-pipes';
import { Button } from '../../../shared/ui/button/button';
import { Card } from '../../../shared/ui/card/card';
import { EmptyState } from '../../../shared/ui/empty-state/empty-state';
import { ErrorState } from '../../../shared/ui/error-state/error-state';
import { Icon } from '../../../shared/ui/icon/icon';
import { LoadingState } from '../../../shared/ui/loading-state/loading-state';
import { ModuleNav } from '../../../shared/ui/module-nav/module-nav';
import { MenuItem } from '../../../shared/ui/overflow-menu/overflow-menu';
import { Pager } from '../../../shared/ui/pager/pager';
import { StatusBadge } from '../../../shared/ui/status-badge/status-badge';
import { PeopleLookups } from '../data/people-lookups';
import { HsExposureStore } from './data/exposure-store';
import { HealthSurveillanceApi } from './data/health-surveillance-api';
import {
  DUE_CHIPS,
  DueChip,
  HS_DEFAULT_FILTERS,
  HS_PAGE_SIZE,
  HsListFilters,
  chipCount,
  dueBadge,
  hsQuery,
  hsSortKey,
  outcomeBadge,
  parseHsFilters,
} from './data/health-surveillance-format';
import {
  HealthRecord,
  HsLaw,
  RECORD_SORTS,
  RECORD_STATUSES,
  RecordCounts,
  RecordQuery,
} from './data/health-surveillance.models';
import { HsEnrolDialog, HsPlanDialog, HsProviderListDialog } from './hs-dialogs';
import {
  HS_NAV,
  HS_PEOPLE_CRUMB,
  HS_ROOT,
  HsExposureName,
  HsPrivacyNote,
  injectHsPermissions,
} from './hs-shared';

/**
 * `/people/health-surveillance` ("Helseovervåking", forskrift om utførelse av arbeid
 * kap. 14): who is under health surveillance for which exposure, and when the next
 * examination is due. Search, exposure and department filters (status and sort under
 * "Flere filtre"), due chips with counts, paging. Only the schedule and status are
 * shown; the restricted note never appears in the list.
 */
@Component({
  selector: 'app-hs-list',
  imports: [
    RouterLink,
    TranslocoPipe,
    LocalDayPipe,
    Button,
    Card,
    EmptyState,
    ErrorState,
    HasPermissionDirective,
    HsEnrolDialog,
    HsExposureName,
    HsPlanDialog,
    HsPrivacyNote,
    HsProviderListDialog,
    Icon,
    LoadingState,
    MenuItem,
    ModuleNav,
    Pager,
    RecordListPage,
    StatusBadge,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-record-list-page
      titleKey="healthSurveillance.title"
      descriptionKey="healthSurveillance.list.description"
      scope="health-surveillance"
      page="list"
      searchPlaceholderKey="healthSurveillance.list.search"
      [breadcrumbs]="crumbs"
      [settingsLink]="settingsLink"
      [query]="query()"
      [filters]="viewFilters()"
      [moreFiltersActive]="moreActive()"
      [empty]="isEmptyRegister()"
      (search)="onSearch($event)"
      (viewApplied)="applyView($event)"
    >
      <a primary *appHasPermission="'hse:health_write'" [routerLink]="newLink" tabindex="-1">
        <app-button data-testid="hs-new">
          <app-icon name="plus" [size]="15" />
          {{ 'healthSurveillance.actions.new' | transloco }}
        </app-button>
      </a>
      <app-button
        secondary
        *appHasPermission="'hse:health_write'"
        variant="secondary"
        (click)="planOpen.set(true)"
        data-testid="hs-plan"
      >
        <app-icon name="calendar" [size]="15" />
        {{ 'healthSurveillance.actions.plan' | transloco }}
      </app-button>
      <app-button
        secondary
        variant="secondary"
        (click)="providerOpen.set(true)"
        data-testid="hs-provider-list"
      >
        <app-icon name="download" [size]="15" />
        {{ 'healthSurveillance.actions.providerList' | transloco }}
      </app-button>
      <button
        appMenuItem
        overflow
        type="button"
        *appHasPermission="'hse:health_write'"
        (click)="enrolOpen.set(true)"
        data-testid="hs-enrol"
      >
        {{ 'healthSurveillance.actions.enrol' | transloco }}
      </button>

      <app-module-nav nav class="mb-4 block" [items]="nav" labelKey="healthSurveillance.title" />
      <div help class="mb-4 flex flex-col gap-2">
        <app-hs-privacy-note />
        @if (law(); as l) {
          <p class="text-ui text-fg-muted" data-testid="hs-law">
            <span class="font-semibold text-fg"
              >{{ 'healthSurveillance.list.law' | transloco }}:</span
            >
            @if (l.obligation; as o) {
              <a [routerLink]="o.url" class="text-accent hover:underline">{{ o.title }}</a>
            } @else {
              {{ l.title || l.reference }}
            }
            <span class="font-mono text-meta">({{ l.reference }})</span>
          </p>
        }
      </div>

      <select
        filters
        class="cf-filter"
        [attr.aria-label]="'healthSurveillance.fields.exposure' | transloco"
        (change)="setFilter('exposure', $any($event.target).value)"
        data-testid="hs-filter-exposure"
      >
        <option value="" [selected]="filters().exposure === ''">
          {{ 'healthSurveillance.list.allExposures' | transloco }}
        </option>
        @for (e of exposures.all(); track e.id) {
          <option [value]="e.id" [selected]="e.id === filters().exposure">
            {{
              e.builtin || !e.name ? ('healthSurveillance.exposures.' + e.key | transloco) : e.name
            }}
          </option>
        }
      </select>
      <select
        filters
        class="cf-filter"
        [attr.aria-label]="'healthSurveillance.fields.department' | transloco"
        (change)="setFilter('department', $any($event.target).value)"
        data-testid="hs-filter-department"
      >
        <option value="" [selected]="filters().department === ''">
          {{ 'healthSurveillance.list.allDepartments' | transloco }}
        </option>
        @for (d of lookups.departments(); track d.id) {
          <option [value]="d.id" [selected]="d.id === filters().department">{{ d.label }}</option>
        }
      </select>
      <div more-filters class="flex flex-col gap-3">
        @if (filters().employee) {
          <button
            type="button"
            class="inline-flex min-h-8 items-center gap-2 text-left text-ui text-fg"
            (click)="setFilter('employee', '')"
            data-testid="hs-filter-employee"
          >
            <app-icon name="x" [size]="13" />
            {{ 'healthSurveillance.list.oneEmployee' | transloco }}
          </button>
        }
        <label class="flex flex-col gap-1 text-ui font-semibold text-fg-muted">
          {{ 'healthSurveillance.fields.status' | transloco }}
          <select
            class="cf-filter"
            (change)="setFilter('status', $any($event.target).value)"
            data-testid="hs-filter-status"
          >
            @for (s of statuses; track s) {
              <option [value]="s" [selected]="s === filters().status">
                {{ 'healthSurveillance.status.' + s | transloco }}
              </option>
            }
          </select>
        </label>
        <label class="flex flex-col gap-1 text-ui font-semibold text-fg-muted">
          {{ 'healthSurveillance.list.sort' | transloco }}
          <select class="cf-filter" (change)="setFilter('sort', $any($event.target).value)">
            @for (s of sorts; track s) {
              <option [value]="s" [selected]="s === filters().sort">
                {{ 'healthSurveillance.sort.' + sortKey(s) | transloco }}
              </option>
            }
          </select>
        </label>
      </div>

      <div
        class="mb-3 flex flex-wrap gap-2"
        role="group"
        [attr.aria-label]="'healthSurveillance.list.dueChips' | transloco"
        data-testid="hs-chips"
      >
        <button
          type="button"
          class="cf-chip"
          [class.cf-chip-on]="filters().due === ''"
          [attr.aria-pressed]="filters().due === ''"
          (click)="setFilter('due', '')"
        >
          {{ 'healthSurveillance.chips.all' | transloco }}
          @if (counts(); as c) {
            <span class="cf-chip-count">{{ c.active }}</span>
          }
        </button>
        @for (chip of chips; track chip) {
          <button
            type="button"
            class="cf-chip"
            [class.cf-chip-on]="filters().due === chip"
            [attr.aria-pressed]="filters().due === chip"
            (click)="toggleChip(chip)"
            [attr.data-testid]="'hs-chip-' + chip"
          >
            {{ 'healthSurveillance.chips.' + chip | transloco }}
            @if (count(chip) > 0) {
              <span class="cf-chip-count" [class.cf-chip-warn]="chip === 'overdue'">{{
                count(chip)
              }}</span>
            }
          </button>
        }
      </div>

      @if (state() === 'error') {
        <app-error-state (retry)="reload()" />
      } @else if (state() === 'loading' && items().length === 0) {
        <app-loading-state [rows]="5" />
      } @else if (items().length === 0) {
        <app-card>
          <app-empty-state kind="filtered" [compact]="true" data-testid="hs-no-matches" />
          <div class="-mt-2 pb-4 text-center">
            <app-button variant="secondary" size="sm" (click)="clearFilters()">
              {{ 'healthSurveillance.list.clearFilters' | transloco }}
            </app-button>
          </div>
        </app-card>
      } @else {
        <app-card [padded]="false">
          <div class="overflow-x-auto">
            <table
              class="w-full text-left text-ui"
              [attr.aria-busy]="state() === 'loading'"
              data-testid="hs-rows"
            >
              <thead class="border-b border-border text-meta text-fg-muted">
                <tr>
                  <th class="px-4 py-2.5 font-semibold">
                    {{ 'healthSurveillance.fields.employee' | transloco }}
                  </th>
                  <th class="hidden px-4 py-2.5 font-semibold lg:table-cell">
                    {{ 'healthSurveillance.fields.positionDepartment' | transloco }}
                  </th>
                  <th class="px-4 py-2.5 font-semibold">
                    {{ 'healthSurveillance.fields.exposure' | transloco }}
                  </th>
                  <th class="hidden px-4 py-2.5 font-semibold md:table-cell">
                    {{ 'healthSurveillance.fields.last_examined_on' | transloco }}
                  </th>
                  <th class="px-4 py-2.5 font-semibold">
                    {{ 'healthSurveillance.fields.due' | transloco }}
                  </th>
                  <th class="hidden px-4 py-2.5 font-semibold md:table-cell">
                    {{ 'healthSurveillance.fields.outcome' | transloco }}
                  </th>
                  <th class="hidden px-4 py-2.5 font-semibold xl:table-cell">
                    {{ 'healthSurveillance.fields.provider' | transloco }}
                  </th>
                </tr>
              </thead>
              <tbody class="divide-y divide-border">
                @for (r of items(); track r.id) {
                  @let due = dueOf(r);
                  @let outcome = outcomeOf(r);
                  <tr class="align-top hover:bg-surface-2" [attr.data-testid]="'hs-row-' + r.id">
                    <td class="px-4 py-3">
                      <a
                        [routerLink]="[root, r.id]"
                        class="font-semibold text-fg hover:text-accent hover:underline"
                        >{{ r.employee.full_name }}</a
                      >
                      <span class="block font-mono text-meta text-fg-subtle">{{ r.code }}</span>
                    </td>
                    <td class="hidden px-4 py-3 text-fg-muted lg:table-cell">
                      <span class="block">{{ r.employee.position_title }}</span>
                      <span class="block text-meta">{{ r.employee.department_name }}</span>
                    </td>
                    <td class="px-4 py-3"><app-hs-exposure-name [exposure]="r.exposure_type" /></td>
                    <td class="hidden px-4 py-3 md:table-cell">
                      {{ r.last_examined_on | localDay }}
                    </td>
                    <td class="px-4 py-3">
                      @if (r.due_on) {
                        <span class="block">{{ r.due_on | localDay }}</span>
                      }
                      <app-status-badge
                        meaning="lifecycle"
                        [value]="due.value"
                        [labelKey]="due.labelKey"
                        [labelParams]="due.params"
                      />
                    </td>
                    <td class="hidden px-4 py-3 md:table-cell">
                      @if (outcome) {
                        <app-status-badge
                          meaning="lifecycle"
                          [value]="outcome.value"
                          [labelKey]="outcome.labelKey"
                          [attr.data-testid]="'hs-outcome-' + r.id"
                        />
                      }
                    </td>
                    <td class="hidden px-4 py-3 text-fg-muted xl:table-cell">
                      {{ r.provider?.title }}
                    </td>
                  </tr>
                }
              </tbody>
            </table>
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
          <app-empty-state
            icon="shield"
            titleKey="healthSurveillance.empty.title"
            bodyKey="healthSurveillance.empty.body"
            ctaKey="healthSurveillance.empty.cta"
            [ctaLink]="exposuresLink"
            ctaVariant="secondary"
            data-testid="hs-empty"
          />
        </app-card>
      </div>
    </app-record-list-page>

    <app-hs-plan-dialog
      [open]="planOpen()"
      [exposure]="filters().exposure"
      (closed)="planOpen.set(false)"
      (done)="reload()"
    />
    <app-hs-enrol-dialog
      [open]="enrolOpen()"
      [exposure]="filters().exposure"
      (closed)="enrolOpen.set(false)"
      (done)="reload()"
    />
    <app-hs-provider-list-dialog
      [open]="providerOpen()"
      [exposure]="filters().exposure"
      (closed)="providerOpen.set(false)"
    />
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
      .cf-chip {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        height: 32px;
        padding: 0 12px;
        border-radius: 999px;
        border: 1px solid var(--border);
        background: var(--bg);
        color: var(--fg-muted);
        font-size: 13px;
        font-weight: 600;
      }
      .cf-chip:hover {
        color: var(--fg);
      }
      .cf-chip-on {
        border-color: var(--accent);
        background: var(--accent-soft);
        color: var(--fg);
      }
      .cf-chip-count {
        min-width: 20px;
        padding: 0 6px;
        border-radius: 999px;
        background: var(--surface-2);
        font-size: 12px;
        text-align: center;
      }
      .cf-chip-warn {
        background: var(--warn-soft);
        color: var(--warn-ink);
      }
    `,
  ],
})
export class HsList {
  private readonly api = inject(HealthSurveillanceApi);
  private readonly selectedOrg = inject(SelectedOrgService);
  private readonly route = inject(ActivatedRoute);
  protected readonly exposures = inject(HsExposureStore);
  protected readonly lookups = inject(PeopleLookups);

  protected readonly perms = injectHsPermissions();
  protected readonly nav = HS_NAV;
  protected readonly root = HS_ROOT;
  protected readonly newLink = `${HS_ROOT}/new`;
  protected readonly exposuresLink = `${HS_ROOT}/exposures`;
  protected readonly settingsLink = `${HS_ROOT}/exposures`;
  protected readonly crumbs = [HS_PEOPLE_CRUMB, { labelKey: 'healthSurveillance.title' }];
  protected readonly chips = DUE_CHIPS;
  protected readonly statuses = RECORD_STATUSES;
  protected readonly sorts = RECORD_SORTS;
  protected readonly sortKey = hsSortKey;
  protected readonly pageSize = HS_PAGE_SIZE;

  protected readonly query = signal('');
  protected readonly filters = signal<HsListFilters>(
    parseHsFilters({ ...this.route.snapshot.queryParams }),
  );
  protected readonly offset = signal(0);
  protected readonly items = signal<readonly HealthRecord[]>([]);
  protected readonly total = signal(0);
  protected readonly counts = signal<RecordCounts | null>(null);
  protected readonly law = signal<HsLaw | null>(null);
  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');

  protected readonly planOpen = signal(false);
  protected readonly enrolOpen = signal(false);
  protected readonly providerOpen = signal(false);

  protected readonly viewFilters = computed<Record<string, string>>(() => ({ ...this.filters() }));
  protected readonly moreActive = computed(
    () =>
      (this.filters().employee ? 1 : 0) +
      (this.filters().status !== HS_DEFAULT_FILTERS.status ? 1 : 0) +
      (this.filters().sort !== HS_DEFAULT_FILTERS.sort ? 1 : 0),
  );
  protected readonly isEmptyRegister = computed(
    () =>
      this.state() === 'ready' &&
      this.total() === 0 &&
      !this.query() &&
      JSON.stringify(this.filters()) === JSON.stringify(HS_DEFAULT_FILTERS),
  );

  protected readonly dueOf = dueBadge;
  protected readonly outcomeOf = (r: HealthRecord) => outcomeBadge(r.last_outcome);

  private request = new Subscription();

  constructor() {
    this.exposures.ensureLoaded();
    this.lookups.ensureLoaded();
    effect(() => {
      const orgId = this.selectedOrg.currentOrgId();
      const query = hsQuery(this.query(), this.filters(), this.offset());
      untracked(() => this.load(orgId, query));
    });
  }

  private load(orgId: string | null, query: RecordQuery): void {
    this.request.unsubscribe();
    if (!orgId) {
      return;
    }
    this.state.set('loading');
    this.request = this.api.list(orgId, query).subscribe({
      next: (res) => {
        this.items.set(res.items);
        this.total.set(res.total);
        this.counts.set(res.counts);
        this.law.set(res.law ?? null);
        this.state.set('ready');
      },
      error: () => {
        this.items.set([]);
        this.state.set('error');
      },
    });
  }

  protected reload(): void {
    this.load(
      this.selectedOrg.currentOrgId(),
      hsQuery(this.query(), this.filters(), this.offset()),
    );
  }

  protected count(chip: DueChip): number {
    return chipCount(this.counts(), chip);
  }

  protected onSearch(text: string): void {
    this.query.set(text.trim());
    this.offset.set(0);
  }

  protected setFilter(key: keyof HsListFilters, value: string): void {
    this.filters.set(parseHsFilters({ ...this.filters(), [key]: value }));
    this.offset.set(0);
  }

  protected toggleChip(chip: DueChip): void {
    this.setFilter('due', this.filters().due === chip ? '' : chip);
  }

  protected clearFilters(): void {
    this.filters.set(HS_DEFAULT_FILTERS);
    this.query.set('');
    this.offset.set(0);
  }

  protected applyView(view: SavedView): void {
    this.filters.set(parseHsFilters(view.filters));
    this.offset.set(0);
  }
}
