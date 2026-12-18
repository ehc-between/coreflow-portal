import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { hasAnyPermission } from '../../core/auth/permission';
import { provideSharedScope } from '../../core/i18n/shared-scope';
import { LanguageService } from '../../core/i18n/language.service';
import { NotificationService } from '../../core/notifications/notification.service';
import { ModuleService } from '../../core/modules/module.service';
import { SelectedOrgService } from '../../core/org/selected-org.service';
import { PageHeader } from '../../shared/ui/page-header/page-header';
import { Badge, BadgeTone } from '../../shared/ui/badge/badge';
import { Button } from '../../shared/ui/button/button';
import { EmptyState } from '../../shared/ui/empty-state/empty-state';
import { ErrorState } from '../../shared/ui/error-state/error-state';
import { Icon } from '../../shared/ui/icon/icon';
import { LoadingState } from '../../shared/ui/loading-state/loading-state';
import { SpeakUpApi } from '../speak-up/data/speak-up.api';
import { saveBlob } from '../deviations/deviation-display';
import {
  CASE_TABS,
  CASE_TYPES,
  CaseItem,
  CaseList,
  CaseTab,
  CaseTone,
  CaseType,
} from '../speak-up/data/speak-up.models';
import {
  ASSIGN_PERMISSION,
  CaseAction,
  DueCell,
  caseAction,
  dueCell,
} from '../speak-up/speak-up-logic';
import { HelpStrip } from '../../shared/ui/help-strip/help-strip';

const PAGE = 50;
const TONES: Record<CaseTone, BadgeTone> = {
  bad: 'fail',
  warn: 'warn',
  info: 'accent',
  ok: 'pass',
  plain: 'neutral',
};

/** `?tab=` / `?type=` values, defaulting anything unknown. */
export function parseTab(raw: string | null): CaseTab {
  return (CASE_TABS as readonly string[]).includes(raw ?? '') ? (raw as CaseTab) : 'open';
}

export function parseType(raw: string | null): CaseType | null {
  return (CASE_TYPES as readonly string[]).includes(raw ?? '') ? (raw as CaseType) : null;
}

/**
 * Saker (IA v2 §5.2, prototype `saker`): every reported case — deviations, incidents,
 * personal data breaches, complaints, ideas and (with the intake permission) anonymous
 * reports — built on the task-page pattern: title + purpose, one primary action ("Meld fra"),
 * tabs Mine / Åpne / Forfalt / Lukket, a type filter and search, and one row per case
 * (Sak + where · Ansvarlig · Status · Frist · one next action). A row opens the record
 * (its URL is unchanged). Overdue cases are flagged above the list. Links to the
 * deviation module's own pages sit under the list.
 */
@Component({
  selector: 'app-cases-page',
  imports: [
    RouterLink,
    TranslocoPipe,
    Badge,
    Button,
    EmptyState,
    ErrorState,
    HelpStrip,
    Icon,
    LoadingState,
    PageHeader,
  ],
  viewProviders: [provideSharedScope('speakup')],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mx-auto max-w-[1180px] px-4 pt-6 pb-12 sm:px-8 sm:pt-7" data-testid="cases-page">
      <app-page-header titleKey="speakup.cases.title" descriptionKey="speakup.cases.intro">
        <a primary routerLink="/speak-up" tabindex="-1" data-testid="report"
          ><app-button>
            <app-icon name="plus" [size]="15" />
            {{ 'speakup.cases.report' | transloco }}</app-button
          ></a
        >
        <app-button
          secondary
          variant="secondary"
          data-testid="cases-export"
          [loading]="exporting()"
          (click)="exportCsv()"
        >
          <app-icon name="download" [size]="15" />
          {{ 'speakup.cases.export' | transloco }}
        </app-button>
      </app-page-header>

      <app-help-strip scope="cases" page="list" />

      @if (overdueCount(); as late) {
        @if (tab() !== 'overdue' && !error()) {
          <div
            class="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-tile border border-warn/30 bg-warn-soft px-3.5 py-2.5 text-ui text-warn-ink"
            role="status"
            data-testid="overdue-banner"
          >
            <app-icon name="clock" [size]="16" />
            <span class="flex-1 font-medium">{{
              'speakup.cases.overdueBanner' | transloco: { count: late }
            }}</span>
            <button
              type="button"
              class="rounded-tile px-1 font-semibold underline hover:no-underline"
              data-testid="show-overdue"
              (click)="go({ tab: 'overdue' })"
            >
              {{ 'speakup.cases.showOverdue' | transloco }}
            </button>
          </div>
        }
      }

      <div
        class="mb-4 flex gap-1 overflow-x-auto border-b border-border"
        role="tablist"
        [attr.aria-label]="'speakup.cases.tabs.label' | transloco"
      >
        @for (t of tabs; track t) {
          <button
            type="button"
            role="tab"
            class="-mb-px border-b-2 px-3.5 py-2.5 text-body font-semibold whitespace-nowrap"
            [class]="
              tab() === t
                ? 'border-accent text-fg'
                : 'border-transparent text-fg-muted hover:text-fg'
            "
            [attr.aria-selected]="tab() === t"
            [attr.data-testid]="'tab-' + t"
            (click)="go({ tab: t === 'open' ? null : t })"
          >
            @let n = count(t);
            @if (n !== null) {
              {{ 'speakup.cases.tabs.' + t | transloco: { count: n } }}
            } @else {
              {{ 'speakup.cases.tabs.plain.' + t | transloco }}
            }
          </button>
        }
      </div>

      <div class="mb-4 flex flex-col-reverse gap-3 lg:flex-row lg:items-start">
        <div
          class="flex flex-1 flex-wrap gap-1.5"
          role="group"
          [attr.aria-label]="'speakup.cases.filterLabel' | transloco"
        >
          <button
            type="button"
            class="rounded-full border px-3 py-1 text-ui"
            [class]="chipClass(type() === null)"
            [attr.aria-pressed]="type() === null"
            (click)="go({ type: null })"
          >
            {{ 'speakup.cases.all' | transloco }}
          </button>
          @for (t of typeChips(); track t) {
            <button
              type="button"
              class="rounded-full border px-3 py-1 text-ui"
              [class]="chipClass(type() === t)"
              [attr.aria-pressed]="type() === t"
              [attr.data-testid]="'type-' + t"
              (click)="go({ type: t })"
            >
              {{ 'speakup.types.' + t + '.label' | transloco }}
            </button>
          }
        </div>
        <label class="relative w-full flex-none sm:w-72">
          <span class="sr-only">{{ 'speakup.cases.search' | transloco }}</span>
          <span class="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-fg-subtle"
            ><app-icon name="search" [size]="15"
          /></span>
          <input
            type="search"
            data-testid="cases-search"
            class="h-9 w-full rounded-tile border border-border bg-surface pr-3 pl-9 text-ui text-fg outline-none focus:border-accent"
            [placeholder]="'speakup.cases.searchPlaceholder' | transloco"
            [value]="q()"
            (change)="go({ q: $any($event.target).value || null })"
          />
        </label>
      </div>

      @if (error()) {
        <app-error-state (retry)="reload()" />
      } @else if (data() === null) {
        <app-loading-state [rows]="5" />
      } @else if (items().length === 0) {
        <app-empty-state
          icon="inbox"
          [kind]="filtered() ? 'filtered' : 'cleared'"
          [titleKey]="filtered() ? 'speakup.cases.empty.filtered' : 'speakup.cases.empty.' + tab()"
          [bodyKey]="
            filtered()
              ? 'speakup.cases.empty.filteredBody'
              : 'speakup.cases.empty.' + tab() + 'Body'
          "
          [ctaKey]="
            filtered()
              ? 'speakup.cases.clearFilters'
              : tab() === 'closed' || tab() === 'overdue'
                ? null
                : 'speakup.cases.report'
          "
          [ctaLink]="filtered() ? null : '/speak-up'"
          (cta)="clearFilters()"
        />
      } @else {
        <!-- Desktop / tablet: the prototype's table. -->
        <div class="hidden overflow-hidden rounded-card border border-border bg-surface sm:block">
          <table class="w-full border-collapse text-left" data-testid="cases-table">
            <thead>
              <tr class="border-b border-border">
                @for (c of columns; track c) {
                  <th
                    scope="col"
                    class="px-4 py-3 text-meta font-semibold tracking-[0.06em] text-fg-subtle uppercase"
                  >
                    {{ 'speakup.cases.columns.' + c | transloco }}
                  </th>
                }
              </tr>
            </thead>
            <tbody>
              @for (item of items(); track item.entity_type + item.id) {
                @let due = dueOf(item);
                <tr
                  class="cursor-pointer border-b border-border last:border-b-0 hover:bg-surface-2"
                  data-testid="case-row"
                  (click)="open(item)"
                >
                  <td class="px-4 py-3.5 align-middle">
                    <span class="block font-semibold text-fg">{{ item.title }}</span>
                    <span class="block text-ui text-fg-muted">{{ sub(item) }}</span>
                    @if (item.where.label) {
                      <span class="block text-ui text-fg-subtle">{{
                        'speakup.cases.whereLine' | transloco: { where: item.where.label }
                      }}</span>
                    }
                  </td>
                  <td class="px-4 py-3.5 align-middle text-ui" data-testid="case-owner">
                    @if (item.owner_name) {
                      <span class="text-fg">{{ item.owner_name }}</span>
                    } @else {
                      <span class="text-fg-subtle">{{ 'speakup.cases.noOwner' | transloco }}</span>
                    }
                  </td>
                  <td class="px-4 py-3.5 align-middle">
                    <app-badge [tone]="badgeTone(item.tone)">{{ item.status_label }}</app-badge>
                  </td>
                  <td class="px-4 py-3.5 align-middle whitespace-nowrap">
                    @if (due; as d) {
                      @if (d.tone) {
                        <app-badge [tone]="d.tone === 'bad' ? 'fail' : 'warn'">{{
                          d.text
                        }}</app-badge>
                      } @else {
                        <span class="text-ui text-fg-muted">{{ d.text }}</span>
                      }
                    } @else {
                      <span class="text-ui text-fg-subtle">{{
                        'speakup.cases.noDue' | transloco
                      }}</span>
                    }
                  </td>
                  <td class="px-4 py-3.5 text-right align-middle whitespace-nowrap">
                    @let act = actionOf(item);
                    <a
                      [routerLink]="item.url"
                      class="inline-flex items-center gap-1 rounded-tile border px-2.5 py-1 text-ui font-semibold"
                      [class]="actionClass(act)"
                      data-testid="case-action"
                      [attr.aria-label]="
                        'speakup.cases.actionAria'
                          | transloco
                            : {
                                action: 'speakup.cases.action.' + act | transloco,
                                title: item.title,
                              }
                      "
                      (click)="$event.stopPropagation()"
                      >{{ 'speakup.cases.action.' + act | transloco }}
                      <app-icon name="arrow" [size]="14"
                    /></a>
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>

        <!-- Phones: one card per case. -->
        <ul class="flex flex-col gap-2 sm:hidden" data-testid="cases-list">
          @for (item of items(); track item.entity_type + item.id) {
            @let due = dueOf(item);
            <li>
              <a
                [routerLink]="item.url"
                class="block rounded-tile border border-border bg-surface px-4 py-3 hover:bg-surface-2"
              >
                <span class="block font-semibold text-fg">{{ item.title }}</span>
                <span class="block text-ui text-fg-muted">{{ sub(item) }}</span>
                @if (item.where.label) {
                  <span class="mt-0.5 block text-ui text-fg-muted">{{
                    'speakup.cases.whereLine' | transloco: { where: item.where.label }
                  }}</span>
                }
                @let noOwner = 'speakup.cases.noOwner' | transloco;
                <span class="mt-0.5 block text-ui text-fg-muted">{{
                  'speakup.cases.ownerLine' | transloco: { owner: item.owner_name || noOwner }
                }}</span>
                <span class="mt-2 flex flex-wrap items-center gap-1.5">
                  <app-badge [tone]="badgeTone(item.tone)">{{ item.status_label }}</app-badge>
                  @if (due; as d) {
                    <app-badge
                      [tone]="d.tone === 'bad' ? 'fail' : d.tone === 'warn' ? 'warn' : 'neutral'"
                      >{{ d.text }}</app-badge
                    >
                  }
                </span>
                <span
                  class="mt-2 flex items-center gap-1 text-ui font-semibold text-accent"
                  data-testid="case-action-mobile"
                  >{{ 'speakup.cases.action.' + actionOf(item) | transloco }}
                  <app-icon name="arrow" [size]="14"
                /></span>
              </a>
            </li>
          }
        </ul>

        @if (data(); as d) {
          @if (d.total > items().length) {
            <div class="mt-3 flex items-center justify-between gap-3">
              <span class="text-ui text-fg-muted">{{
                'speakup.cases.shown' | transloco: { shown: items().length, total: d.total }
              }}</span>
              <app-button
                variant="secondary"
                size="sm"
                data-testid="more"
                [loading]="loadingMore()"
                (click)="more()"
              >
                {{ 'speakup.cases.more' | transloco }}
              </app-button>
            </div>
          }
        }
      }

      @if (moduleLinks(); as links) {
        @if (links.length) {
          <nav
            class="mt-6 flex flex-wrap gap-x-5 gap-y-2 text-ui"
            [attr.aria-label]="'speakup.cases.links.label' | transloco"
          >
            @for (l of links; track l.path) {
              <a [routerLink]="l.path" class="font-semibold text-accent hover:underline">{{
                l.key | transloco: { count: l.count }
              }}</a>
            }
          </nav>
        }
      }
    </div>
  `,
})
export class CasesPage {
  private readonly api = inject(SpeakUpApi);
  private readonly org = inject(SelectedOrgService);
  private readonly modules = inject(ModuleService);
  private readonly language = inject(LanguageService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly notifications = inject(NotificationService);

  protected readonly tabs = CASE_TABS;
  protected readonly columns = ['case', 'owner', 'status', 'due', 'action'] as const;

  private readonly query = toSignal(this.route.queryParamMap, {
    initialValue: this.route.snapshot.queryParamMap,
  });
  protected readonly tab = computed(() => parseTab(this.query().get('tab')));
  protected readonly type = computed(() => parseType(this.query().get('type')));
  protected readonly q = computed(() => this.query().get('q') ?? '');
  protected readonly filtered = computed(() => this.type() !== null || this.q() !== '');

  protected readonly loadingMore = signal(false);
  protected readonly exporting = signal(false);
  protected readonly data = signal<CaseList | null>(null);
  protected readonly error = signal(false);
  protected readonly items = computed(() => this.data()?.items ?? []);
  /** Open cases past their due date (null when the API does not report it). */
  protected readonly overdueCount = computed(() => this.data()?.counts.overdue ?? null);

  private readonly permissions = computed(() => this.org.currentOrg()?.permissions ?? []);

  protected readonly typeChips = computed<CaseType[]>(() => {
    const perms = this.permissions();
    return CASE_TYPES.filter((t) => {
      if (t === 'intake') {
        return hasAnyPermission(perms, 'deviations:intake');
      }
      if (t === 'feedback') {
        return this.modules.isEnabled('feedback') && hasAnyPermission(perms, 'feedback:read');
      }
      return true;
    });
  });

  protected readonly moduleLinks = computed(() => {
    const perms = this.permissions();
    if (!this.modules.isEnabled('deviations') || !hasAnyPermission(perms, 'deviations:read')) {
      return [];
    }
    const intakeOpen = this.data()?.intake_open ?? null;
    const links: { path: string; key: string; count: number | null }[] = [
      { path: '/deviations/actions', key: 'speakup.cases.links.actions', count: null },
      { path: '/deviations/stats', key: 'speakup.cases.links.stats', count: null },
    ];
    if (hasAnyPermission(perms, 'deviations:intake')) {
      links.push({
        path: '/deviations/intake',
        key: intakeOpen ? 'speakup.cases.links.intakeCount' : 'speakup.cases.links.intake',
        count: intakeOpen,
      });
    }
    links.push({ path: '/deviations/all', key: 'speakup.cases.links.advanced', count: null });
    return links;
  });

  constructor() {
    effect(() => {
      const orgId = this.org.currentOrgId();
      const query = this.currentQuery();
      if (orgId) {
        untracked(() => this.load(orgId, query));
      }
    });
  }

  private currentQuery(offset = 0): Parameters<SpeakUpApi['cases']>[1] {
    return {
      tab: this.tab(),
      type: this.type(),
      q: this.q() || null,
      limit: PAGE,
      offset,
      lang: this.language.active(),
    };
  }

  private load(orgId: string, query: Parameters<SpeakUpApi['cases']>[1]): void {
    this.error.set(false);
    this.api.cases(orgId, query).subscribe({
      next: (list) => this.data.set(list),
      error: () => this.error.set(true),
    });
  }

  protected reload(): void {
    this.data.set(null);
    const orgId = this.org.currentOrgId();
    if (orgId) {
      this.load(orgId, this.currentQuery());
    }
  }

  protected go(changes: Record<string, string | null>): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: changes,
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  /** "Vis flere": append the next page (the API caps `limit`, so page by `offset`). */
  protected more(): void {
    const orgId = this.org.currentOrgId();
    const current = this.data();
    if (!orgId || !current || this.loadingMore()) {
      return;
    }
    this.loadingMore.set(true);
    this.api.cases(orgId, this.currentQuery(current.items.length)).subscribe({
      next: (next) => {
        this.loadingMore.set(false);
        this.data.set({ ...next, items: [...current.items, ...next.items] });
      },
      error: () => {
        this.loadingMore.set(false);
        this.error.set(true);
      },
    });
  }

  /** The tab's count; null while loading or when the API does not report it. */
  protected count(tab: CaseTab): number | null {
    return this.data()?.counts[tab] ?? null;
  }

  /** Download what the list shows (tab, type, search) as CSV; opens in Excel. */
  protected exportCsv(): void {
    const orgId = this.org.currentOrgId();
    if (!orgId || this.exporting()) {
      return;
    }
    this.exporting.set(true);
    const { tab, type, q, lang } = this.currentQuery();
    this.api.exportCases(orgId, { tab, type, q, lang }).subscribe({
      next: (blob) => {
        this.exporting.set(false);
        const day = new Date().toISOString().slice(0, 10);
        saveBlob(blob, `${this.language.translate('speakup.cases.exportFile')}-${day}.csv`);
      },
      error: () => {
        this.exporting.set(false);
        this.notifications.error('speakup.cases.exportFailed');
      },
    });
  }

  protected clearFilters(): void {
    this.go({ type: null, q: null });
  }

  protected actionOf(item: CaseItem): CaseAction {
    const perm = ASSIGN_PERMISSION[item.module];
    const canAssign = !!perm && hasAnyPermission(this.permissions(), perm);
    return caseAction(item, this.tab() === 'closed', canAssign);
  }

  /** Outline buttons (the page keeps one primary action); urgent ones get the accent edge. */
  protected actionClass(action: CaseAction): string {
    return action === 'followUp' || action === 'triage' || action === 'assign'
      ? 'border-accent bg-accent-soft text-accent hover:bg-surface-2'
      : 'border-border bg-surface text-accent hover:bg-surface-2';
  }

  protected chipClass(on: boolean): string {
    return on
      ? 'border-accent bg-accent-soft text-accent'
      : 'border-border bg-surface text-fg-muted hover:bg-surface-2 hover:text-fg';
  }

  protected badgeTone(tone: CaseTone): BadgeTone {
    return TONES[tone] ?? 'neutral';
  }

  protected sub(item: CaseItem): string {
    return [item.code, item.type_label, item.reporter_name].filter(Boolean).join(' · ');
  }

  protected dueOf(item: CaseItem): DueCell | null {
    return dueCell(item, this.language.locale());
  }

  protected open(item: CaseItem): void {
    void this.router.navigateByUrl(item.url);
  }
}
