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
import { TodoApi } from '../../core/todo/todo-api';
import { TodoCountStore } from '../../core/todo/todo-count.store';
import { TodoList, openTodoCount } from '../../core/todo/todo.models';
import { ErrorState } from '../../shared/ui/error-state/error-state';
import { Icon } from '../../shared/ui/icon/icon';
import { LoadingState } from '../../shared/ui/loading-state/loading-state';
import { ProgressRing } from '../../shared/ui/progress-ring/progress-ring';
import { SetupBanner } from '../org-modules/setup-banner/setup-banner';
import { HomeApi } from '../dashboard/data/home-api';
import { firstName, hasJourney, journeyUrl, splitUrl } from '../dashboard/data/home-format';
import { HomeResponse } from '../dashboard/data/home.models';
import { TodoActions } from '../todo/todo-actions';
import {
  TodoFormatContext,
  TodoRow,
  splitSuggestions,
  todoRow,
  todoScopes,
} from '../todo/todo-format';
import { TodoRowView } from '../todo/todo-row';
import { OversiktApi } from './data/oversikt-api';
import {
  BaseStep,
  DeadlineItem,
  MAX_TODO,
  StatusRing,
  dateTile,
  deadlineWindow,
  greetingKey,
  primaryReportKey,
  shortcuts,
  statusRings,
  todoSummaryKey,
  upcomingDeadlines,
} from './data/oversikt';

type LoadState = 'loading' | 'error' | 'ready';

/** Setup items Oversikt can point at (the wizard has its own banner). */
const SETUP_LINKS: Record<string, string> = {
  standards: '/settings/standards',
  members: '/settings',
};

/** Rows the feed read asks for (top 5 shown; suggestions sort last). */
const FEED_LIMIT = 10;

/**
 * Oversikt (docs/prototype/simple-start-spec.md "Oversikt"): the landing page of every member.
 *
 * Greeting + "Du har N ting å gjøre. Det viktigste: …" and the primary "Meld avvik" (IT orgs:
 * "Meld hendelse"); a status strip with one ring per Grunnpakke + chosen standard (click shows
 * what is missing); the Å gjøre card (top 5 of the feed, one action each, "Se alle N i Å
 * gjøre →"); and on the side "Snart i Årshjulet" (3 deadlines) and "Snarveier" (4, by
 * standard). The old next-action list lives in Å gjøre now (its suggestions, with Skjul).
 */
@Component({
  selector: 'app-home-page',
  imports: [
    RouterLink,
    TranslocoPipe,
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

      <!-- Status strip (a placeholder while GET /home is under way, so nothing jumps) -->
      @if (homeLoading()) {
        <div
          class="mb-6 flex flex-wrap gap-2 rounded-card border border-border bg-surface p-4"
          aria-hidden="true"
          data-testid="home-status-loading"
        >
          @for (i of [1, 2, 3]; track i) {
            <span class="flex items-center gap-2.5 rounded-tile border border-border px-2.5 py-1.5">
              <span
                class="h-11 w-11 animate-pulse rounded-full bg-surface-3 motion-reduce:animate-none"
              ></span>
              <span
                class="h-3 w-20 animate-pulse rounded-full bg-surface-3 motion-reduce:animate-none"
              ></span>
            </span>
          }
        </div>
      } @else if (rings().length) {
        <section
          class="mb-6 rounded-card border border-border bg-surface p-4"
          aria-labelledby="home-status-title"
          data-testid="home-status"
        >
          <h2 id="home-status-title" class="mb-3 font-display text-card font-semibold text-fg">
            {{ 'home.oversikt.status.title' | transloco }}
          </h2>
          <ul class="flex flex-wrap gap-2">
            @for (ring of rings(); track ring.key) {
              <li>
                <button
                  type="button"
                  class="flex items-center gap-2.5 rounded-tile border px-2.5 py-1.5 text-left hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-accent"
                  [class]="
                    openRing() === ring.key ? 'border-accent bg-accent-soft' : 'border-border'
                  "
                  [attr.aria-expanded]="openRing() === ring.key"
                  aria-controls="home-ring-panel"
                  [attr.data-testid]="'home-ring-' + ring.key"
                  (click)="toggleRing(ring.key)"
                >
                  <span aria-hidden="true"
                    ><app-progress-ring
                      [value]="ring.percent"
                      [size]="44"
                      [stroke]="5"
                      [color]="ringColor(ring.percent)"
                  /></span>
                  <span class="min-w-0">
                    <span class="sr-only">{{
                      'home.oversikt.status.ring'
                        | transloco: { name: (ring.nameKey | transloco), percent: ring.percent }
                    }}</span>
                    <b class="block text-ui font-semibold text-fg" aria-hidden="true">{{
                      ring.nameKey | transloco
                    }}</b>
                    <span class="block text-meta text-fg-muted">{{
                      ring.missing === 0
                        ? ('home.oversikt.status.complete' | transloco)
                        : ring.missing === 1
                          ? ('home.oversikt.status.missingOne' | transloco)
                          : ('home.oversikt.status.missing' | transloco: { count: ring.missing })
                    }}</span>
                  </span>
                </button>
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
                @if (ring.seeAllUrl) {
                  <a [routerLink]="ring.seeAllUrl" class="font-medium text-accent hover:underline"
                    >{{ 'home.oversikt.status.seeAll' | transloco }} →</a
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
        </section>
      }

      <div class="grid gap-5 min-[900px]:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <!-- Å gjøre -->
        <section
          class="min-w-0 self-start overflow-hidden rounded-card border border-border bg-surface"
          aria-labelledby="home-todo-title"
          data-testid="home-todo"
        >
          <div class="flex items-baseline justify-between gap-3 px-4 pt-4 pb-2">
            <h2 id="home-todo-title" class="font-display text-card font-semibold text-fg">
              {{ 'home.oversikt.todoCard.title' | transloco }}
            </h2>
          </div>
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
              } @else {
                <p class="px-4 pb-4 text-ui text-fg-muted" data-testid="home-todo-empty">
                  {{ 'home.oversikt.todoCard.empty' | transloco }}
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
          @if (todoTotal()) {
            <p class="border-t border-border px-4 py-3 text-ui">
              <a
                routerLink="/todo"
                class="font-medium text-accent hover:underline"
                data-testid="home-all-work"
                >{{ 'home.oversikt.todoCard.seeAll' | transloco: { count: todoTotal() } }} →</a
              >
            </p>
          }
        </section>

        <div class="flex min-w-0 flex-col gap-5">
          <!-- Snart i Årshjulet -->
          @if (showDeadlines()) {
            <section
              class="rounded-card border border-border bg-surface p-5"
              aria-labelledby="home-deadlines-title"
              data-testid="home-deadlines"
            >
              <div class="mb-3.5 flex items-baseline justify-between gap-3">
                <h2 id="home-deadlines-title" class="font-display text-card font-semibold text-fg">
                  {{ 'home.oversikt.annual.title' | transloco }}
                </h2>
                <a
                  routerLink="/annual-cycle"
                  class="text-ui font-medium text-accent hover:underline"
                  >{{ 'home.oversikt.deadlines.all' | transloco }}</a
                >
              </div>
              @switch (deadlineState()) {
                @case ('loading') {
                  <app-loading-state [rows]="3" />
                }
                @case ('error') {
                  <p class="text-ui text-fg-muted">
                    {{ 'home.oversikt.deadlines.error' | transloco }}
                    <button
                      type="button"
                      class="font-semibold text-accent hover:underline"
                      (click)="loadDeadlines()"
                    >
                      {{ 'home.oversikt.retry' | transloco }}
                    </button>
                  </p>
                }
                @default {
                  @if (deadlines().length) {
                    <ul>
                      @for (d of deadlines(); track d.key) {
                        <li
                          class="grid grid-cols-[54px_minmax(0,1fr)] gap-3 border-t border-border py-2.5 first:border-t-0 first:pt-0"
                          data-testid="home-deadline"
                        >
                          <div
                            class="text-center font-display leading-tight font-semibold text-fg tabular-nums"
                          >
                            {{ d.day }}
                            <small
                              class="block font-sans text-micro tracking-[.06em] text-fg-subtle uppercase"
                              >{{ d.month }}</small
                            >
                          </div>
                          <div class="min-w-0">
                            @if (d.link) {
                              <a
                                [routerLink]="d.link.path"
                                [queryParams]="d.link.query"
                                class="font-semibold text-fg [overflow-wrap:anywhere] hover:underline"
                                >{{ d.title }}</a
                              >
                            } @else {
                              <b class="font-semibold text-fg">{{ d.title }}</b>
                            }
                            <span class="block text-meta text-fg-muted">{{ d.line }}</span>
                          </div>
                        </li>
                      }
                    </ul>
                  } @else {
                    <p class="text-ui text-fg-muted" data-testid="home-deadlines-empty">
                      {{ 'home.oversikt.deadlines.empty' | transloco }}
                    </p>
                  }
                  <p class="mt-3 text-meta text-fg-muted">
                    {{ 'home.oversikt.annual.hint' | transloco }}
                  </p>
                }
              }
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

  protected readonly setupLinks = SETUP_LINKS;

  protected readonly home = signal<HomeResponse | null>(null);
  protected readonly homeLoading = signal(true);
  protected readonly todoState = signal<LoadState>('loading');
  private readonly feed = signal<TodoList | null>(null);
  private readonly hidden = signal<ReadonlySet<string>>(new Set());
  protected readonly busy = signal<ReadonlySet<string>>(new Set());
  protected readonly deadlineState = signal<LoadState>('loading');
  private readonly deadlineItems = signal<readonly DeadlineItem[]>([]);
  private readonly baseSteps = signal<readonly BaseStep[] | null>(null);
  protected readonly openRing = signal<string | null>(null);

  private readonly permissions = computed(() => this.selectedOrg.currentOrg()?.permissions ?? []);

  /** "Snart i Årshjulet" reads the calendar aggregation (reports module + `reports:read`). */
  protected readonly showDeadlines = computed(
    () => this.modules.isEnabled('reports') && hasAnyPermission(this.permissions(), 'reports:read'),
  );
  private readonly canReadHse = computed(
    () => this.modules.isEnabled('hse') && hasAnyPermission(this.permissions(), 'hse:read'),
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

  /** Top 5: work first, then suggestions to fill up. */
  protected readonly todoRows = computed<TodoRow[]>(() => {
    const hidden = this.hidden();
    const items = (this.feed()?.items ?? []).filter((i) => !hidden.has(i.id));
    const { main, suggestions } = splitSuggestions(items);
    const ctx = this.ctx();
    return [...main, ...suggestions].slice(0, MAX_TODO).map((i) => todoRow(i, ctx));
  });

  protected readonly todoTotal = computed(() => openTodoCount(this.feed()?.counts));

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

  protected readonly deadlines = computed(() => {
    const lang = this.language.active();
    const t = (key: string, params?: Record<string, unknown>) =>
      this.language.translate(key, params);
    return upcomingDeadlines(this.deadlineItems()).map((d) => {
      const tile = dateTile(d.due_at, lang);
      const owner = d.owner?.name;
      return {
        key: `${d.entity_id}:${d.due_at}`,
        day: tile.day,
        month: tile.month,
        title: d.code ? `${d.code} · ${d.title}` : d.title,
        line: owner
          ? t('home.oversikt.deadlines.owner', { name: owner })
          : d.label_key
            ? t(d.label_key)
            : '',
        link: d.url ? splitUrl(d.url) : null,
      };
    });
  });

  /** One ring per Grunnpakke + chosen standard; employees do not get the strip. */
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

  private load(orgId: string | null, lang: string): void {
    this.homeRequest.unsubscribe();
    if (orgId !== this.loadedOrg) {
      this.home.set(null);
      this.feed.set(null);
      this.openRing.set(null);
      this.loadedOrg = orgId;
    }
    this.loadTodo();
    if (!orgId) {
      this.homeLoading.set(false);
      return;
    }
    // `GET /home`: standards coverage, setup and workspace (a failure only hides the strip).
    if (!this.home()) this.homeLoading.set(true);
    this.homeRequest = this.homeApi.home(orgId, lang).subscribe({
      next: (home) => {
        this.home.set(home);
        this.homeLoading.set(false);
      },
      error: () => {
        this.home.set(null);
        this.homeLoading.set(false);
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
