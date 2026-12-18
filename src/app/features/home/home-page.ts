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
import { RouterLink } from '@angular/router';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { Subscription } from 'rxjs';
import { providePageContext } from '../../core/ai/page-context';
import { AuthService } from '../../core/auth/auth.service';
import { hasAnyPermission } from '../../core/auth/permission';
import { LanguageService } from '../../core/i18n/language.service';
import { provideSharedScope } from '../../core/i18n/shared-scope';
import { ModuleService } from '../../core/modules/module.service';
import { SelectedOrgService } from '../../core/org/selected-org.service';
import { PackagesStore } from '../../core/packages/packages.store';
import { RequirementsVisibilityService } from '../../core/shell/requirements-visibility.service';
import { TodoApi } from '../../core/todo/todo-api';
import { TodoCountStore } from '../../core/todo/todo-count.store';
import { TodoItem, TodoList, openTodoCount } from '../../core/todo/todo.models';
import { Badge } from '../../shared/ui/badge/badge';
import { ErrorState } from '../../shared/ui/error-state/error-state';
import { Icon } from '../../shared/ui/icon/icon';
import { LoadingState } from '../../shared/ui/loading-state/loading-state';
import { ProgressRing } from '../../shared/ui/progress-ring/progress-ring';
import { SetupBanner } from '../org-modules/setup-banner/setup-banner';
import { HomeApi } from '../dashboard/data/home-api';
import {
  clauseLabel,
  firstName,
  hasJourney,
  journeyUrl,
  splitUrl,
} from '../dashboard/data/home-format';
import { HomeResponse, JourneySummary } from '../dashboard/data/home.models';
import { TodoActions } from '../todo/todo-actions';
import { TodoFormatContext, TodoRow, todoRow, todoScopes } from '../todo/todo-format';
import { TodoRowView } from '../todo/todo-row';
import { OversiktApi } from './data/oversikt-api';
import {
  BaseStep,
  DeadlineItem,
  MAX_LEARNING,
  StatusRing,
  deadlineWindow,
  greetingKey,
  primaryReportKey,
  shortcuts,
  splitStart,
  statusRings,
  todoSummaryKey,
  upcomingRows,
} from './data/oversikt';

type LoadState = 'loading' | 'error' | 'ready';

/** Setup items Oversikt can point at (the wizard has its own banner). */
const SETUP_LINKS: Record<string, string> = {
  standards: '/settings/standards',
  members: '/settings',
};

/** Rows the feed read asks for (Gjør nå, Kommende frister and Opplæring share it). */
const FEED_LIMIT = 20;

/**
 * Roles whose default home template is not the employee one (mirrors coreflow-core
 * `journeys/workspace.py` DEFAULT_ROLE_WORKSPACES); only a guess until `GET /home` answers.
 */
const NON_EMPLOYEE_ROLES = new Set([
  'admin',
  'quality_manager',
  'auditor',
  'dpo',
  'ciso',
  'hse_manager',
  'hr_manager',
  'ai_officer',
]);

/** Whether `GET /home` will most likely answer with the employee template. */
export function likelyEmployee(roles: readonly string[], permissions: readonly string[]): boolean {
  return (
    !roles.some((r) => NON_EMPLOYEE_ROLES.has(r)) &&
    !hasAnyPermission(permissions, ['org:manage', 'standards:manage'])
  );
}

/** Journeys shown with their next step. */
const MAX_JOURNEYS = 2;

/** Link styled as a secondary button (router links cannot be `app-button`s). */
const SECONDARY_LINK =
  'inline-flex h-8 flex-none items-center rounded-tile border border-border bg-surface px-3 text-ui font-semibold whitespace-nowrap text-fg hover:border-border-strong hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';

/** Link styled as the primary button. */
const PRIMARY_LINK =
  'inline-flex h-8 flex-none items-center rounded-tile border border-transparent bg-accent px-3 text-ui font-semibold whitespace-nowrap text-white hover:bg-accent-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';

/**
 * Start / Oversikt (`/home`, IA v2 §5.1, simplification pilot S1): the landing page of every
 * member, in three clearly separate parts:
 *
 * 1. **Gjør nå**: the top 5 of the Å gjøre feed that need the caller now (overdue, due within
 *    two days, waiting on them, undated work; suggestions fill up). Each row says what it is,
 *    why, who owns it, when it is due, and has ONE action.
 * 2. **Kommende frister**: dated work due later plus the calendar's upcoming deadlines
 *    (`GET /reports/calendar`), one row per record, soonest first.
 * 3. **Status per standard**: requirement coverage per Grunnpakke and chosen standard. The
 *    "N mangler" count links to the list of missing requirements (`/standards/gaps/…`), where
 *    each requirement shows where in CoreFlow it is filled in. Below it, the next step of each
 *    active journey with the evidence it still needs.
 *
 * Courses and training ("Opplæring") sit in their own secondary card, not in Gjør nå.
 */
@Component({
  selector: 'app-home-page',
  imports: [
    RouterLink,
    TranslocoPipe,
    Badge,
    ErrorState,
    Icon,
    LoadingState,
    ProgressRing,
    SetupBanner,
    TodoRowView,
  ],
  viewProviders: [provideSharedScope('home', 'tasks', 'todo')],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mx-auto max-w-[1180px] px-4 pt-6 pb-12 sm:px-8 sm:pt-7">
      <header class="mb-6 flex flex-wrap items-start gap-x-6 gap-y-3">
        <div class="min-w-0 flex-1 basis-80">
          <h1
            class="font-display text-page font-bold text-balance text-fg"
            data-testid="home-greeting"
          >
            {{ greeting() }}
          </h1>
          @if (todoState() === 'ready') {
            <p class="mt-1.5 max-w-[62ch] text-body text-fg-muted" data-testid="home-summary">
              {{ summary() }}
            </p>
          }
        </div>
        <a
          routerLink="/speak-up"
          class="inline-flex h-10 flex-none items-center gap-2 rounded-tile bg-accent px-4 text-ui font-semibold text-white hover:bg-accent-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          data-testid="home-primary"
        >
          <app-icon name="alert" [size]="16" />
          {{ primaryKey() | transloco }}
        </a>
      </header>

      <app-setup-banner class="mb-6 block" />

      <div class="grid gap-5 min-[900px]:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div class="flex min-w-0 flex-col gap-5">
          <!-- 1. Gjør nå -->
          <section
            class="min-w-0 overflow-hidden rounded-card border border-border bg-surface"
            aria-labelledby="home-todo-title"
            data-testid="home-todo"
          >
            <div class="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 px-4 pt-4">
              <h2 id="home-todo-title" class="font-display text-card font-semibold text-fg">
                {{ 'home.start.now.title' | transloco }}
              </h2>
              @if (todoTotal()) {
                <a
                  routerLink="/todo"
                  class="text-ui font-medium text-accent hover:underline"
                  data-testid="home-all-work"
                  >{{ 'home.oversikt.todoCard.seeAll' | transloco: { count: todoTotal() } }} →</a
                >
              }
            </div>
            <p class="px-4 pb-2 text-meta text-fg-muted">
              {{ 'home.start.now.purpose' | transloco }}
            </p>
            @if (todoState() === 'ready' && overdueCount()) {
              <a
                routerLink="/todo"
                [queryParams]="{ filter: 'overdue' }"
                class="mx-4 mb-2 flex items-center gap-2 rounded-tile bg-fail-soft px-3 py-2 text-ui font-semibold text-fail-ink hover:underline focus-visible:outline-2 focus-visible:outline-accent"
                data-testid="home-overdue"
              >
                <app-icon name="alert" [size]="15" />
                {{
                  (overdueCount() === 1 ? 'home.start.now.overdueOne' : 'home.start.now.overdue')
                    | transloco: { count: overdueCount() }
                }}
                →
              </a>
            }
            @switch (todoState()) {
              @case ('loading') {
                <div class="px-4 pb-4"><app-loading-state [rows]="5" /></div>
              }
              @case ('error') {
                <div class="px-4 pb-4"><app-error-state (retry)="loadTodo()" /></div>
              }
              @default {
                @if (todoRows().length) {
                  <div role="list" data-testid="home-todo-list">
                    @for (row of todoRows(); track row.id) {
                      <app-todo-row
                        [row]="row"
                        [busy]="busy().has(row.id)"
                        (act)="act($event)"
                        (dismiss)="dismiss($event.row, $event.days)"
                      />
                    }
                  </div>
                } @else if (allDone()) {
                  <p
                    class="flex items-center gap-2 px-4 pb-4 text-ui text-fg-muted"
                    data-testid="home-todo-done"
                  >
                    <span class="flex text-pass-ink"
                      ><app-icon name="checkcircle" [size]="18"
                    /></span>
                    {{ 'home.start.now.allDone' | transloco }}
                  </p>
                } @else {
                  <p class="px-4 pb-4 text-ui text-fg-muted" data-testid="home-todo-empty">
                    {{ 'home.start.now.empty' | transloco }}
                  </p>
                }
              }
            }
            @if (missingSetup().length) {
              <ul
                class="flex flex-col gap-1.5 border-t border-border px-4 py-3"
                data-testid="home-setup-missing"
              >
                @for (item of missingSetup(); track item) {
                  <li>
                    <a
                      [routerLink]="setupLinks[item]"
                      class="inline-flex items-center gap-2 text-ui font-semibold text-accent hover:underline"
                    >
                      <app-icon name="plus" [size]="14" />
                      {{ 'home.setup.' + item | transloco }}
                    </a>
                  </li>
                }
              </ul>
            }
          </section>

          <!-- 2. Kommende frister -->
          <section
            class="min-w-0 rounded-card border border-border bg-surface p-4"
            aria-labelledby="home-deadlines-title"
            data-testid="home-deadlines"
          >
            <div class="mb-1 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
              <h2 id="home-deadlines-title" class="font-display text-card font-semibold text-fg">
                {{ 'home.start.upcoming.title' | transloco }}
              </h2>
              @if (showDeadlines()) {
                <a
                  routerLink="/annual-cycle"
                  class="text-ui font-medium text-accent hover:underline"
                  >{{ 'home.oversikt.deadlines.all' | transloco }}</a
                >
              }
            </div>
            <p class="mb-3 text-meta text-fg-muted">
              {{ 'home.start.upcoming.purpose' | transloco }}
            </p>
            @if (upcomingLoading()) {
              <app-loading-state [rows]="3" />
            } @else {
              @if (deadlineState() === 'error') {
                <p class="mb-2 text-ui text-fg-muted" data-testid="home-deadlines-error">
                  {{ 'home.oversikt.deadlines.error' | transloco }}
                  <button
                    type="button"
                    class="font-semibold text-accent hover:underline focus-visible:outline-2 focus-visible:outline-accent"
                    (click)="loadDeadlines()"
                  >
                    {{ 'home.oversikt.retry' | transloco }}
                  </button>
                </p>
              }
              @if (upcoming().length) {
                <ul>
                  @for (d of upcoming(); track d.key) {
                    <li
                      class="grid grid-cols-[44px_minmax(0,1fr)] items-start gap-x-3 gap-y-2 border-t border-border py-2.5 first:border-t-0 first:pt-0 sm:grid-cols-[44px_minmax(0,1fr)_auto]"
                      data-testid="home-deadline"
                    >
                      <div
                        class="text-center font-display leading-tight font-semibold text-fg tabular-nums"
                        aria-hidden="true"
                      >
                        {{ d.day }}
                        <small
                          class="block font-sans text-micro tracking-[.06em] text-fg-subtle uppercase"
                          >{{ d.month }}</small
                        >
                      </div>
                      <div class="min-w-0">
                        <span class="sr-only">{{
                          'home.start.upcoming.date' | transloco: { day: d.day, month: d.month }
                        }}</span>
                        @if (d.link) {
                          <a
                            [routerLink]="d.link.path"
                            [queryParams]="d.link.query"
                            class="font-semibold text-fg [overflow-wrap:anywhere] hover:underline focus-visible:outline-2 focus-visible:outline-accent"
                            >{{ d.title }}</a
                          >
                        } @else {
                          <b class="font-semibold text-fg [overflow-wrap:anywhere]">{{
                            d.title
                          }}</b>
                        }
                        <span class="block text-meta text-fg-muted" data-testid="home-deadline-why">
                          @if (d.why) {
                            {{ d.why }} <span aria-hidden="true">·</span>
                          }
                          {{ d.owner }}
                        </span>
                      </div>
                      @if (d.actionLink; as link) {
                        <a
                          [routerLink]="link.path"
                          [queryParams]="link.query"
                          [class]="secondaryLink"
                          class="col-start-2 justify-self-start sm:col-start-3"
                          data-testid="home-deadline-action"
                          >{{ d.actionKey | transloco
                          }}<span class="sr-only">: {{ d.title }}</span></a
                        >
                      }
                    </li>
                  }
                </ul>
              } @else if (deadlineState() !== 'error') {
                <p class="text-ui text-fg-muted" data-testid="home-deadlines-empty">
                  {{ 'home.start.upcoming.empty' | transloco }}
                </p>
              }
              @if (showDeadlines()) {
                <p class="mt-3 text-meta text-fg-muted">
                  {{ 'home.oversikt.annual.hint' | transloco }}
                </p>
              }
            }
          </section>
        </div>

        <div class="flex min-w-0 flex-col gap-5">
          <!-- 3. Status per standard (kravdekning) -->
          @if (showStatus()) {
            <section
              class="rounded-card border border-border bg-surface p-4"
              aria-labelledby="home-status-title"
              data-testid="home-status"
            >
              <div class="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                <h2 id="home-status-title" class="font-display text-card font-semibold text-fg">
                  {{ 'home.start.status.title' | transloco }}
                </h2>
                <!-- The one full status view (Rapporter › Status); this card is its summary. -->
                @if (showDeadlines()) {
                  <a
                    routerLink="/reports/status"
                    class="text-ui font-medium text-accent hover:underline"
                    data-testid="home-status-all"
                    >{{ 'home.start.status.all' | transloco }} →</a
                  >
                }
              </div>
              <p class="mb-3 text-meta text-fg-muted">
                {{ 'home.start.status.purpose' | transloco }}
              </p>
              @if (homeLoading()) {
                <div
                  class="flex flex-col gap-2"
                  aria-hidden="true"
                  data-testid="home-status-loading"
                >
                  @for (i of [1, 2, 3]; track i) {
                    <span class="flex items-center gap-2.5">
                      <span
                        class="h-11 w-11 animate-pulse rounded-full bg-surface-3 motion-reduce:animate-none"
                      ></span>
                      <span
                        class="h-3 w-28 animate-pulse rounded-full bg-surface-3 motion-reduce:animate-none"
                      ></span>
                    </span>
                  }
                </div>
              } @else if (homeError()) {
                <p class="text-ui text-fg-muted" data-testid="home-status-error">
                  {{ 'home.start.status.error' | transloco }}
                  <button
                    type="button"
                    class="font-semibold text-accent hover:underline focus-visible:outline-2 focus-visible:outline-accent"
                    (click)="reloadHome()"
                  >
                    {{ 'home.oversikt.retry' | transloco }}
                  </button>
                </p>
              } @else if (!rings().length) {
                <p class="text-ui text-fg-muted" data-testid="home-status-empty">
                  {{ 'home.start.status.empty' | transloco }}
                  @if (canChooseStandards()) {
                    <a
                      routerLink="/settings/standards"
                      class="font-semibold text-accent hover:underline"
                      >{{ 'home.start.status.choose' | transloco }}</a
                    >
                  }
                </p>
              } @else {
                <ul class="flex flex-col">
                  @for (ring of rings(); track ring.key) {
                    <li
                      class="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-border py-2 first:border-t-0 first:pt-0"
                    >
                      <button
                        type="button"
                        class="flex min-w-0 items-center gap-2.5 rounded-tile px-1 py-0.5 text-left hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-accent"
                        [class.bg-accent-soft]="openRing() === ring.key"
                        [attr.aria-expanded]="openRing() === ring.key"
                        aria-controls="home-ring-panel"
                        [attr.data-testid]="'home-ring-' + ring.key"
                        (click)="toggleRing(ring.key)"
                      >
                        <span aria-hidden="true"
                          ><app-progress-ring
                            [value]="ring.percent"
                            [size]="40"
                            [stroke]="5"
                            [color]="ringColor(ring.percent)"
                        /></span>
                        <span class="min-w-0">
                          <span class="sr-only">{{
                            'home.oversikt.status.ring'
                              | transloco
                                : { name: (ring.nameKey | transloco), percent: ring.percent }
                          }}</span>
                          <b class="block text-ui font-semibold text-fg" aria-hidden="true">{{
                            ring.nameKey | transloco
                          }}</b>
                          <span class="block text-meta text-fg-muted" aria-hidden="true">{{
                            'home.start.status.coverage' | transloco: { percent: ring.percent }
                          }}</span>
                        </span>
                      </button>
                      @if (ring.missing === 0) {
                        <span class="text-meta font-semibold text-pass-ink">{{
                          'home.oversikt.status.complete' | transloco
                        }}</span>
                      } @else {
                        <!-- One count per framework, each to its list of what is missing -->
                        <span class="flex flex-col items-end gap-0.5">
                          @for (l of ring.missingLinks; track l.key) {
                            <a
                              [routerLink]="link(l.url).path"
                              [queryParams]="link(l.url).query"
                              class="text-ui font-semibold text-accent hover:underline focus-visible:outline-2 focus-visible:outline-accent"
                              [attr.data-testid]="
                                'home-ring-count-' + ring.key + (l.nameKey ? '-' + l.key : '')
                              "
                            >
                              @if (l.nameKey) {
                                {{ l.nameKey | transloco }}:
                              }
                              {{
                                l.missing === 1
                                  ? ('home.oversikt.status.missingOne' | transloco)
                                  : ('home.oversikt.status.missing'
                                    | transloco: { count: l.missing })
                              }}
                              →<span class="sr-only"> {{ ring.nameKey | transloco }}</span></a
                            >
                          }
                        </span>
                      }
                    </li>
                  }
                </ul>
                @if (selectedRing(); as ring) {
                  <div
                    id="home-ring-panel"
                    class="mt-3 border-t border-border pt-3"
                    data-testid="home-ring-panel"
                  >
                    <h3 class="mb-2 text-body font-semibold text-fg">
                      {{
                        'home.oversikt.status.panelTitle'
                          | transloco: { name: (ring.nameKey | transloco) }
                      }}
                    </h3>
                    @if (ring.items.length) {
                      <ul class="flex flex-col gap-1.5">
                        @for (m of ring.items; track m.key) {
                          <li>
                            <a
                              [routerLink]="link(m.url).path"
                              [queryParams]="link(m.url).query"
                              class="group block text-ui"
                              data-testid="home-ring-missing"
                            >
                              <span class="font-medium text-fg group-hover:underline">
                                @if (m.number) {
                                  <span class="text-fg-muted tabular-nums">{{ m.number }}</span>
                                }
                                {{ m.labelKey ? (m.labelKey | transloco) : m.text }}
                              </span>
                              @if (m.missing !== null) {
                                <span class="block text-meta text-fg-muted">{{
                                  'home.oversikt.status.gap'
                                    | transloco: { missing: m.missing, total: m.total }
                                }}</span>
                              }
                            </a>
                          </li>
                        }
                      </ul>
                    } @else {
                      <p class="text-ui text-fg-muted">
                        {{ 'home.oversikt.status.nothingMissing' | transloco }}
                      </p>
                    }
                    <p class="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-ui">
                      @for (l of ring.missingLinks; track l.key) {
                        <a
                          [routerLink]="link(l.url).path"
                          [queryParams]="link(l.url).query"
                          class="font-medium text-accent hover:underline"
                          >{{ 'home.start.status.whereFilled' | transloco }}
                          @if (l.nameKey) {
                            ({{ l.nameKey | transloco }})
                          }
                          →</a
                        >
                      }
                      @if (ring.journeyUrl) {
                        <a
                          [routerLink]="ring.journeyUrl"
                          class="font-medium text-accent hover:underline"
                          >{{ 'home.oversikt.status.journey' | transloco }}</a
                        >
                      }
                    </p>
                  </div>
                }
              }
            </section>
          }

          <!-- The journey's next step, with the evidence it still needs -->
          @for (j of journeys(); track j.id) {
            @if (j.next_step; as step) {
              <section
                class="rounded-card border border-border bg-surface p-4"
                [attr.aria-label]="'home.start.journey.label' | transloco: { title: j.title }"
                data-testid="home-journey"
              >
                <p class="flex flex-wrap items-center gap-x-2 gap-y-1 text-meta text-fg-muted">
                  <span>{{
                    'home.start.journey.progress'
                      | transloco: { title: j.title, done: j.done, total: j.total }
                  }}</span>
                  @if (j.schedule?.status === 'behind') {
                    <app-badge size="sm" tone="warn">{{
                      'home.start.journey.behind' | transloco: { weeks: j.schedule!.weeks_behind }
                    }}</app-badge>
                  } @else if (j.schedule?.status === 'overdue') {
                    <app-badge size="sm" tone="fail">{{
                      'home.start.journey.overdue' | transloco
                    }}</app-badge>
                  }
                </p>
                <h2 class="mt-1 font-display text-card font-semibold text-fg">
                  <span class="sr-only">{{ 'home.start.journey.next' | transloco }}: </span
                  >{{ step.title }}
                </h2>
                @if (step.body) {
                  <p class="mt-1 line-clamp-2 text-ui text-fg-muted" data-testid="home-journey-why">
                    {{ step.body }}
                  </p>
                }
                @if (step.evidence) {
                  <p class="mt-2 text-ui text-fg" data-testid="home-journey-evidence">
                    <b class="font-semibold">{{ 'home.start.journey.evidence' | transloco }}</b>
                    {{ step.evidence }}
                  </p>
                } @else if (step.needs_link) {
                  <p class="mt-2 text-ui text-fg" data-testid="home-journey-evidence">
                    <b class="font-semibold">{{ 'home.start.journey.evidence' | transloco }}</b>
                    {{ 'home.start.journey.needsLink' | transloco }}
                  </p>
                }
                @if (reqVis.show() && step.requirement_refs?.length) {
                  <ul class="mt-2 flex flex-wrap gap-1" data-testid="home-journey-refs">
                    @for (ref of step.requirement_refs; track ref) {
                      <li>
                        <app-badge size="sm" tone="neutral">{{ clause(ref) }}</app-badge>
                      </li>
                    }
                  </ul>
                }
                <div class="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
                  <a
                    [routerLink]="link(step.url).path"
                    [queryParams]="link(step.url).query"
                    [class]="primaryLink"
                    data-testid="home-journey-action"
                    >{{ step.action_label || ('home.start.journey.go' | transloco) }}</a
                  >
                  <a [routerLink]="j.url" class="text-ui font-medium text-accent hover:underline">{{
                    'home.oversikt.status.journey' | transloco
                  }}</a>
                </div>
              </section>
            }
          }

          <!-- Opplæring (secondary: courses and training are not "Gjør nå") -->
          @if (learningRows().length) {
            <section
              class="overflow-hidden rounded-card border border-border bg-surface"
              aria-labelledby="home-learning-title"
              data-testid="home-learning"
            >
              <div class="flex items-baseline justify-between gap-3 px-4 pt-4">
                <h2 id="home-learning-title" class="text-body font-semibold text-fg">
                  {{ 'home.start.learning.title' | transloco: { count: learningCount() } }}
                </h2>
                <a
                  routerLink="/todo"
                  class="text-ui font-medium text-accent hover:underline"
                  data-testid="home-learning-all"
                  >{{ 'home.start.learning.seeAll' | transloco }} →</a
                >
              </div>
              <p class="px-4 pb-2 text-meta text-fg-muted">
                {{ 'home.start.learning.purpose' | transloco }}
              </p>
              <div role="list">
                @for (row of learningRows(); track row.id) {
                  <app-todo-row [row]="row" [busy]="busy().has(row.id)" (act)="act($event)" />
                }
              </div>
            </section>
          }

          <!-- Snarveier -->
          @if (tiles().length) {
            <nav
              class="rounded-card border border-border bg-surface p-5"
              [attr.aria-label]="'home.oversikt.quick.title' | transloco"
              data-testid="home-quick"
            >
              <h2 class="mb-3 font-display text-card font-semibold text-fg" aria-hidden="true">
                {{ 'home.oversikt.quick.title' | transloco }}
              </h2>
              <ul class="grid grid-cols-2 gap-2.5">
                @for (q of tiles(); track q.key) {
                  <li class="min-w-0">
                    <a
                      [routerLink]="q.path"
                      [queryParams]="q.query"
                      class="flex h-full min-w-0 flex-col gap-0.5 rounded-tile border border-border p-3 hover:border-accent focus-visible:outline-2 focus-visible:outline-accent"
                      [attr.data-testid]="'home-quick-' + q.key"
                    >
                      <b class="text-ui font-semibold text-fg">{{ q.labelKey | transloco }}</b>
                      @if (q.hintKey) {
                        <span class="text-meta text-fg-muted">{{ q.hintKey | transloco }}</span>
                      }
                    </a>
                  </li>
                }
              </ul>
            </nav>
          }
        </div>
      </div>
    </div>
  `,
})
export class HomePage {
  private readonly homeApi = inject(HomeApi);
  private readonly oversiktApi = inject(OversiktApi);
  private readonly todoApi = inject(TodoApi);
  private readonly todoActions = inject(TodoActions);
  private readonly countStore = inject(TodoCountStore);
  private readonly packages = inject(PackagesStore);
  private readonly auth = inject(AuthService);
  private readonly selectedOrg = inject(SelectedOrgService);
  private readonly language = inject(LanguageService);
  private readonly modules = inject(ModuleService);
  private readonly transloco = inject(TranslocoService);
  /** "Vis krav": requirement chips of the journey step only when the switch is on. */
  protected readonly reqVis = inject(RequirementsVisibilityService);

  protected readonly setupLinks = SETUP_LINKS;
  protected readonly primaryLink = PRIMARY_LINK;
  protected readonly secondaryLink = SECONDARY_LINK;

  protected readonly home = signal<HomeResponse | null>(null);
  protected readonly homeLoading = signal(true);
  protected readonly homeError = signal(false);
  protected readonly todoState = signal<LoadState>('loading');
  private readonly feed = signal<TodoList | null>(null);
  private readonly hidden = signal<ReadonlySet<string>>(new Set());
  protected readonly busy = signal<ReadonlySet<string>>(new Set());
  protected readonly deadlineState = signal<LoadState>('loading');
  private readonly deadlineItems = signal<readonly DeadlineItem[]>([]);
  private readonly baseSteps = signal<readonly BaseStep[] | null>(null);
  protected readonly openRing = signal<string | null>(null);

  private readonly permissions = computed(() => this.selectedOrg.currentOrg()?.permissions ?? []);

  /** The calendar part of "Kommende frister" (reports module + `reports:read`). */
  protected readonly showDeadlines = computed(
    () => this.modules.isEnabled('reports') && hasAnyPermission(this.permissions(), 'reports:read'),
  );
  private readonly canReadHse = computed(
    () => this.modules.isEnabled('hse') && hasAnyPermission(this.permissions(), 'hse:read'),
  );
  protected readonly canChooseStandards = computed(() =>
    hasAnyPermission(this.permissions(), ['standards:manage', 'org:manage']),
  );

  protected readonly primaryKey = computed(() => primaryReportKey(this.packages.flags()));

  protected readonly tiles = computed(() =>
    shortcuts(this.packages.flags(), this.permissions(), (m) => this.modules.isEnabled(m)),
  );

  private readonly ctx = computed<TodoFormatContext>(() => {
    const t = (key: string, params?: Record<string, unknown>) =>
      this.language.translate(key, params);
    return {
      t,
      has: (key) => t(key) !== key,
      lang: this.language.active(),
      orgId: this.selectedOrg.currentOrgId() ?? '',
    };
  });

  /** The feed split into Gjør nå, later deadlines and learning. */
  private readonly split = computed(() => {
    const hidden = this.hidden();
    return splitStart((this.feed()?.items ?? []).filter((i) => !hidden.has(i.id)));
  });

  private rows(items: readonly TodoItem[]): TodoRow[] {
    const ctx = this.ctx();
    return items.map((i) => todoRow(i, ctx));
  }

  /** Gjør nå: top 5, work first, then suggestions to fill up. */
  protected readonly todoRows = computed(() => this.rows(this.split().now));
  protected readonly learningRows = computed(() =>
    this.rows(this.split().learning.slice(0, MAX_LEARNING)),
  );
  protected readonly learningCount = computed(() => this.split().learning.length);

  protected readonly todoTotal = computed(() => openTodoCount(this.feed()?.counts));
  /**
   * The overdue banner: the feed's overdue count, the same rows Å gjøre › Forfalt lists
   * (overdue courses included; they stay in Gjør nå too), never fewer than Gjør nå shows.
   */
  protected readonly overdueCount = computed(() => {
    const hidden = this.hidden();
    const shown = (this.feed()?.items ?? []).filter((i) => i.overdue && !hidden.has(i.id)).length;
    return Math.max(this.feed()?.counts.overdue ?? 0, shown);
  });
  /** Nothing open at all (no work, no suggestions, no learning, nothing coming up). */
  protected readonly allDone = computed(
    () =>
      this.todoTotal() === 0 &&
      !this.split().upcoming.length &&
      !this.split().learning.length &&
      !this.upcoming().length,
  );

  protected readonly greeting = computed(() => {
    const name = firstName(this.auth.user()?.full_name);
    return this.language.translate(greetingKey(new Date().getHours()), { name });
  });

  protected readonly summary = computed(() => {
    const { key, count } = todoSummaryKey(this.feed()?.counts);
    const text = this.language.translate(key, { count });
    const first = this.todoRows().find((r) => !r.suggestion);
    return count && first
      ? `${text} ${this.language.translate('home.oversikt.summaryTodo.top', { title: first.title })}`
      : text;
  });

  /** Kommende frister: dated work due later + the calendar, one row per record. */
  protected readonly upcoming = computed(() =>
    upcomingRows(
      this.rows(this.split().upcoming),
      this.showDeadlines() ? this.deadlineItems() : [],
      (key, params) => this.language.translate(key, params),
      this.language.active(),
    ),
  );

  protected readonly upcomingLoading = computed(
    () =>
      !this.upcoming().length &&
      (this.todoState() === 'loading' ||
        (this.showDeadlines() && this.deadlineState() === 'loading')),
  );

  /** Employees do not get the status card. */
  protected readonly showStatus = computed(() => {
    const h = this.home();
    if (h) return h.workspace.key !== 'employee';
    // Before (or without) `GET /home` the workspace is not known: placeholder and error only
    // for callers whose roles or permissions give a non-employee template.
    return (
      (this.homeLoading() || this.homeError()) &&
      !!this.selectedOrg.currentOrgId() &&
      !likelyEmployee(this.selectedOrg.currentOrg()?.roles ?? [], this.permissions())
    );
  });

  /** One ring per Grunnpakke + chosen standard. */
  protected readonly rings = computed<StatusRing[]>(() => {
    const h = this.home();
    if (!h || h.workspace.key === 'employee') return [];
    const state = this.packages.state();
    const chosen = state
      ? state.standards.map((key) => ({
          key,
          frameworks: state.catalogue.find((c) => c.key === key)?.frameworks ?? [],
        }))
      : null;
    return statusRings(chosen, h.frameworks, this.baseSteps(), (fw) =>
      hasJourney(fw) ? journeyUrl(fw) : null,
    );
  });

  protected readonly selectedRing = computed(
    () => this.rings().find((r) => r.key === this.openRing()) ?? null,
  );

  /** Active journeys with an open next step. */
  protected readonly journeys = computed<JourneySummary[]>(() =>
    (this.home()?.journeys ?? [])
      .filter((j) => j.status === 'active' && !!j.next_step)
      .slice(0, MAX_JOURNEYS),
  );

  /** Missing setup the caller can act on. */
  protected readonly missingSetup = computed(() => {
    const perms = this.permissions();
    const canAct: Record<string, boolean> = {
      standards: perms.includes('standards:manage') || perms.includes('org:manage'),
      members: perms.includes('users:invite') || perms.includes('org:manage'),
    };
    return (this.home()?.setup.missing ?? []).filter((item) => item in SETUP_LINKS && canAct[item]);
  });

  private homeRequest = new Subscription();
  private todoRequest = new Subscription();
  private deadlineRequest = new Subscription();
  private hseRequest = new Subscription();
  private loadedOrg: string | null = null;
  private readonly requestedScopes = new Set<string>();

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.homeRequest.unsubscribe();
      this.todoRequest.unsubscribe();
      this.deadlineRequest.unsubscribe();
      this.hseRequest.unsubscribe();
    });

    providePageContext(() => ({
      module: null,
      view: 'dashboard',
      title: this.language.translate('home.oversikt.title'),
    }));

    effect(() => {
      const orgId = this.selectedOrg.currentOrgId();
      const lang = this.language.active();
      untracked(() => this.load(orgId, lang));
    });

    effect(() => {
      this.selectedOrg.currentOrgId();
      this.showDeadlines();
      untracked(() => this.loadDeadlines());
    });

    effect(() => {
      const orgId = this.selectedOrg.currentOrgId();
      const on = this.canReadHse();
      untracked(() => this.loadBase(orgId, on));
    });

    // Module keys of suggestions and messages need their scope files.
    effect(() => {
      const lang = this.language.active();
      const scopes = todoScopes(this.feed()?.items ?? []);
      untracked(() => {
        for (const scope of scopes) {
          const path = `${scope}/${lang}`;
          if (this.requestedScopes.has(path)) continue;
          this.requestedScopes.add(path);
          this.transloco.load(path).subscribe({ error: () => undefined });
        }
      });
    });
  }

  /** Coverage is accent, never red (docs/ux-guide.md §1); a full ring reads as done. */
  protected ringColor(percent: number): string {
    return percent >= 100 ? 'var(--pass)' : 'var(--accent)';
  }

  protected link(url: string): { path: string; query: Record<string, string> } {
    return splitUrl(url);
  }

  protected clause(ref: string): string {
    return clauseLabel(ref, (key, params) => this.language.translate(key, params));
  }

  protected toggleRing(key: string): void {
    this.openRing.update((k) => (k === key ? null : key));
  }

  protected act(row: TodoRow): void {
    if (this.busy().has(row.id)) return;
    const undo = row.action.command === 'reopen';
    this.todoActions.run(row, {
      started: (r) => this.setBusy(r.id, true),
      changed: () => {
        this.setBusy(row.id, false);
        if (!undo) this.hidden.update((s) => new Set([...s, row.id]));
        this.loadTodo();
      },
      failed: (r) => this.setBusy(r.id, false),
    });
  }

  protected dismiss(row: TodoRow, days: number | null): void {
    this.todoActions.dismiss(row, days, {
      started: (r) => this.hidden.update((s) => new Set([...s, r.id])),
      changed: () => this.loadTodo(),
      failed: (r) => this.hidden.update((s) => new Set([...s].filter((x) => x !== r.id))),
    });
  }

  protected reloadHome(): void {
    this.load(this.selectedOrg.currentOrgId(), this.language.active(), false);
  }

  loadTodo(): void {
    this.todoRequest.unsubscribe();
    const orgId = this.selectedOrg.currentOrgId();
    if (!orgId) {
      this.feed.set(null);
      this.todoState.set('ready');
      return;
    }
    if (!this.feed()) this.todoState.set('loading');
    this.todoRequest = this.todoApi
      .list(orgId, 'all', this.language.active(), { limit: FEED_LIMIT })
      .subscribe({
        next: (list) => {
          this.feed.set(list);
          this.hidden.set(new Set());
          this.todoState.set('ready');
          this.countStore.setFromList(list.counts);
        },
        error: () => this.todoState.set(this.feed() ? 'ready' : 'error'),
      });
  }

  loadDeadlines(): void {
    this.deadlineRequest.unsubscribe();
    const orgId = this.selectedOrg.currentOrgId();
    if (!orgId || !this.showDeadlines()) {
      this.deadlineItems.set([]);
      this.deadlineState.set('ready');
      return;
    }
    this.deadlineState.set('loading');
    const window = deadlineWindow(new Date());
    this.deadlineRequest = this.oversiktApi.deadlines(orgId, window.from, window.to).subscribe({
      next: (res) => {
        this.deadlineItems.set(res.items ?? []);
        this.deadlineState.set('ready');
      },
      error: () => this.deadlineState.set('error'),
    });
  }

  private loadBase(orgId: string | null, on: boolean): void {
    this.hseRequest.unsubscribe();
    this.baseSteps.set(null);
    if (!orgId || !on) return;
    this.hseRequest = this.oversiktApi.hseOverview(orgId).subscribe({
      next: (res) => this.baseSteps.set(res.getting_started?.steps ?? null),
      error: () => this.baseSteps.set(null),
    });
  }

  private load(orgId: string | null, lang: string, withTodo = true): void {
    this.homeRequest.unsubscribe();
    if (orgId !== this.loadedOrg) {
      this.home.set(null);
      this.feed.set(null);
      this.openRing.set(null);
      this.loadedOrg = orgId;
    }
    if (withTodo) this.loadTodo();
    if (!orgId) {
      this.homeLoading.set(false);
      return;
    }
    // `GET /home`: standards coverage, journeys, setup and workspace.
    if (!this.home()) this.homeLoading.set(true);
    this.homeError.set(false);
    this.homeRequest = this.homeApi.home(orgId, lang).subscribe({
      next: (home) => {
        this.home.set(home);
        this.homeLoading.set(false);
      },
      error: () => {
        this.homeLoading.set(false);
        // Keep what was shown; say so only when there is nothing to show.
        this.homeError.set(!this.home());
      },
    });
  }

  private setBusy(id: string, on: boolean): void {
    this.busy.update((s) => {
      const next = new Set(s);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  }
}
