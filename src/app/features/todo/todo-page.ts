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
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { Subscription, map } from 'rxjs';
import { providePageContext } from '../../core/ai/page-context';
import { LanguageService } from '../../core/i18n/language.service';
import { InboxService } from '../../core/notifications/inbox.service';
import { NotificationService } from '../../core/notifications/notification.service';
import { SelectedOrgService } from '../../core/org/selected-org.service';
import {
  TODO_FILTERS,
  TodoApi,
  TodoChip,
  TodoCountStore,
  TodoCounts,
  openTodoCount,
  TodoFilter,
  TodoItem,
  TodoList,
  isTodoChip,
} from '../../core/todo';
import { EmptyState } from '../../shared/ui/empty-state/empty-state';
import { ErrorState } from '../../shared/ui/error-state/error-state';
import { Icon } from '../../shared/ui/icon/icon';
import { LoadingState } from '../../shared/ui/loading-state/loading-state';
import { PageHeader } from '../../shared/ui/page-header/page-header';
import {
  TodoFormatContext,
  TodoRow,
  splitLearning,
  splitSuggestions,
  todoRow,
  todoScopes,
} from './todo-format';
import { TodoActions } from './todo-actions';
import { TodoRowView } from './todo-row';

/** Messages shown under the list on "Alle". */
const MESSAGE_PREVIEW = 3;

/** Filters by date: learning rows are not split out of these. */
const DATE_FILTERS: ReadonlySet<TodoChip> = new Set<TodoChip>(['overdue', 'week']);

interface FeedState {
  readonly list: TodoList | null;
  readonly loading: boolean;
  readonly error: boolean;
}

const EMPTY: FeedState = { list: null, loading: false, error: false };

/**
 * Å gjøre (`/todo`, docs/prototype/simple-start-spec.md "Å gjøre"): one list of everything
 * waiting on the caller (`GET /todo`), replacing next actions, the inbox, Mitt arbeid and the
 * task list. Filter chips with counts (`?filter=`), rows with one action each, suggestions
 * collapsed into "Forslag (N)" at the bottom, "Ferdig i dag ✓" collapsed with Angre, and on
 * "Alle" a small Meldinger section. Commands run in one click (Fullfør with undo, Godkjenn,
 * Merk som lest); "Les og bekreft" opens the document so the reading comes first.
 */
@Component({
  selector: 'app-todo-page',
  imports: [
    RouterLink,
    TranslocoPipe,
    EmptyState,
    ErrorState,
    Icon,
    LoadingState,
    PageHeader,
    TodoRowView,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mx-auto max-w-[980px] px-4 pt-6 pb-12 sm:px-8 sm:pt-7">
      <app-page-header titleKey="todo.title" descriptionKey="todo.intro" />

      <nav
        class="-mx-1 mb-4 flex gap-1.5 overflow-x-auto px-1 pb-1"
        [attr.aria-label]="'todo.filters.label' | transloco"
        data-testid="todo-filters"
      >
        @for (chip of chips(); track chip.key) {
          <a
            [routerLink]="[]"
            [queryParams]="{ filter: chip.key === 'all' ? null : chip.key }"
            queryParamsHandling="merge"
            [attr.aria-current]="chip.key === filter() ? 'page' : null"
            class="inline-flex h-9 flex-none items-center gap-1.5 rounded-full border px-3.5 text-ui font-medium whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            [class]="
              chip.key === filter()
                ? 'border-accent bg-accent text-white'
                : 'border-border bg-surface text-fg hover:bg-surface-2'
            "
            [attr.data-testid]="'todo-filter-' + chip.key"
          >
            {{ 'todo.filters.' + chip.key | transloco }}
            @if (chip.count !== null) {
              <span
                class="rounded-full px-1.5 text-micro leading-[18px] font-semibold tabular-nums"
                [class]="
                  chip.key === filter()
                    ? 'bg-white/20 text-white'
                    : chip.key === 'overdue' && chip.count > 0
                      ? 'bg-fail-soft text-fail-ink'
                      : 'bg-surface-2 text-fg-muted'
                "
                >{{ chip.count }}</span
              >
            }
          </a>
        }
      </nav>

      @let s = current();
      @if (!s.list && (s.loading || !loadedOnce())) {
        <p class="mb-2 text-ui text-fg-muted" data-testid="todo-loading-note">
          {{ 'todo.list.loadingFirst' | transloco }}
        </p>
        <app-loading-state [rows]="6" />
      } @else if (s.error && !s.list) {
        <app-error-state (retry)="reload()" />
      } @else {
        @if (mainRows().length) {
          <section class="overflow-hidden rounded-card border border-border bg-surface">
            <h2 class="sr-only">{{ 'todo.list.label' | transloco }}</h2>
            <div role="list" aria-live="polite" data-testid="todo-list">
              @for (row of mainRows(); track row.id) {
                <app-todo-row
                  [row]="row"
                  [busy]="busy().has(row.id)"
                  (act)="act($event)"
                  (dismiss)="dismiss($event.row, $event.days)"
                />
              }
            </div>
            @if (s.list?.next_cursor) {
              <div class="border-t border-border px-4 py-2.5">
                <button
                  type="button"
                  class="text-ui font-semibold text-accent hover:underline disabled:opacity-60"
                  [disabled]="loadingMore()"
                  data-testid="todo-more"
                  (click)="loadMore()"
                >
                  {{ 'todo.list.more' | transloco }}
                </button>
              </div>
            }
          </section>
        } @else if (!suggestionRows().length && !learningRows().length) {
          <app-empty-state
            icon="checkcircle"
            [titleKey]="'todo.empty.' + filter() + '.title'"
            [bodyKey]="'todo.empty.' + filter() + '.body'"
          />
        }

        @if (filter() === 'messages' && mainRows().length) {
          <div class="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-ui">
            <button
              type="button"
              class="font-semibold text-accent hover:underline disabled:opacity-60"
              [disabled]="markingAll()"
              data-testid="todo-mark-all"
              (click)="markAllRead()"
            >
              {{ 'todo.messages.markAllRead' | transloco }}
            </button>
            <a routerLink="/account/notifications" class="text-fg-muted hover:text-fg">{{
              'todo.messages.settings' | transloco
            }}</a>
          </div>
        }

        <!-- Opplæring (collapsed): courses and training, apart from the work -->
        @if (learningRows().length) {
          <section
            class="mt-4 rounded-card border border-border bg-surface"
            data-testid="todo-learning"
          >
            <h2>
              <button
                type="button"
                class="flex w-full items-center gap-2 px-4 py-3 text-left text-body font-semibold text-fg hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-accent"
                [attr.aria-expanded]="showLearning()"
                aria-controls="todo-learning-list"
                data-testid="todo-learning-toggle"
                (click)="showLearning.set(!showLearning())"
              >
                <app-icon
                  name="chevron"
                  [size]="16"
                  class="transition-transform"
                  [class.-rotate-90]="!showLearning()"
                />
                {{ 'todo.learning.title' | transloco: { count: learningRows().length } }}
              </button>
            </h2>
            @if (showLearning()) {
              <div id="todo-learning-list">
                <p class="border-t border-border px-4 py-2 text-meta text-fg-muted">
                  {{ 'todo.learning.hint' | transloco }}
                </p>
                <div role="list" class="border-t border-border">
                  @for (row of learningRows(); track row.id) {
                    <app-todo-row [row]="row" [busy]="busy().has(row.id)" (act)="act($event)" />
                  }
                </div>
              </div>
            }
          </section>
        }

        <!-- Forslag (collapsed) -->
        @if (suggestionRows().length) {
          <section
            class="mt-4 rounded-card border border-border bg-surface"
            data-testid="todo-suggestions"
          >
            <h2>
              <button
                type="button"
                class="flex w-full items-center gap-2 px-4 py-3 text-left text-body font-semibold text-fg hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-accent"
                [attr.aria-expanded]="showSuggestions()"
                aria-controls="todo-suggestions-list"
                data-testid="todo-suggestions-toggle"
                (click)="showSuggestions.set(!showSuggestions())"
              >
                <app-icon
                  name="chevron"
                  [size]="16"
                  class="transition-transform"
                  [class.-rotate-90]="!showSuggestions()"
                />
                {{ 'todo.suggestions.title' | transloco: { count: suggestionRows().length } }}
              </button>
            </h2>
            @if (showSuggestions()) {
              <div id="todo-suggestions-list">
                <p class="border-t border-border px-4 py-2 text-meta text-fg-muted">
                  {{ 'todo.suggestions.hint' | transloco }}
                </p>
                <div role="list" class="border-t border-border">
                  @for (row of suggestionRows(); track row.id) {
                    <app-todo-row
                      [row]="row"
                      [busy]="busy().has(row.id)"
                      (act)="act($event)"
                      (dismiss)="dismiss($event.row, $event.days)"
                    />
                  }
                </div>
              </div>
            }
          </section>
        }

        <!-- Meldinger (Alle only) -->
        @if (filter() === 'all' && messageRows().length) {
          <section
            class="mt-4 rounded-card border border-border bg-surface"
            data-testid="todo-messages"
          >
            <div class="flex items-baseline justify-between gap-3 px-4 pt-3 pb-1">
              <h2 class="text-body font-semibold text-fg">
                {{ 'todo.messages.title' | transloco }}
              </h2>
              <a
                [routerLink]="[]"
                [queryParams]="{ filter: 'messages' }"
                class="text-ui font-medium text-accent hover:underline"
                data-testid="todo-messages-all"
                >{{ 'todo.messages.seeAll' | transloco: { count: messageCount() } }} →</a
              >
            </div>
            <div role="list">
              @for (row of messageRows(); track row.id) {
                <app-todo-row [row]="row" [busy]="busy().has(row.id)" (act)="act($event)" />
              }
            </div>
          </section>
        }

        <!-- Ferdig i dag (collapsed) -->
        @if (doneRows().length) {
          <section
            class="mt-4 rounded-card border border-border bg-surface"
            data-testid="todo-done"
          >
            <h2>
              <button
                type="button"
                class="flex w-full items-center gap-2 px-4 py-3 text-left text-body font-semibold text-fg hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-accent"
                [attr.aria-expanded]="showDone()"
                aria-controls="todo-done-list"
                data-testid="todo-done-toggle"
                (click)="showDone.set(!showDone())"
              >
                <app-icon
                  name="chevron"
                  [size]="16"
                  class="transition-transform"
                  [class.-rotate-90]="!showDone()"
                />
                {{ 'todo.done.title' | transloco: { count: doneRows().length } }}
              </button>
            </h2>
            @if (showDone()) {
              <div id="todo-done-list" role="list" class="border-t border-border">
                @for (d of doneRows(); track d.row.id) {
                  <app-todo-row
                    [row]="d.row"
                    [doneAt]="d.time"
                    [busy]="busy().has(d.row.id)"
                    (act)="act($event)"
                  />
                }
              </div>
            }
          </section>
        }
      }
    </div>
  `,
})
export class TodoPage {
  private readonly api = inject(TodoApi);
  private readonly actions = inject(TodoActions);
  private readonly countStore = inject(TodoCountStore);
  private readonly inbox = inject(InboxService);
  private readonly selectedOrg = inject(SelectedOrgService);
  private readonly language = inject(LanguageService);
  private readonly transloco = inject(TranslocoService);
  private readonly toasts = inject(NotificationService);

  protected readonly filter = toSignal(
    inject(ActivatedRoute).queryParamMap.pipe(
      map((q): TodoChip => {
        const value = q.get('filter');
        return isTodoChip(value) ? value : 'all';
      }),
    ),
    { initialValue: 'all' as TodoChip },
  );

  /** Feed per filter: switching back to a chip shows its last list at once. */
  private readonly feeds = signal<ReadonlyMap<TodoFilter, FeedState>>(new Map());
  protected readonly loadedOnce = signal(false);
  protected readonly loadingMore = signal(false);
  protected readonly markingAll = signal(false);
  /** Rows hidden in this visit (acted on or dismissed), until the next read confirms it. */
  private readonly hidden = signal<ReadonlySet<string>>(new Set());
  protected readonly busy = signal<ReadonlySet<string>>(new Set());
  protected readonly showSuggestions = signal(false);
  protected readonly showLearning = signal(false);
  protected readonly showDone = signal(false);

  protected readonly current = computed(() => this.feed(this.filter()));

  /** The counts of the latest read (every filter answers with all counts). */
  private readonly counts = signal<TodoCounts | null>(null);

  protected readonly chips = computed(() => {
    const c = this.counts();
    // "Alle" leaves the suggestions out: they have their own "Forslag (N)".
    return TODO_FILTERS.map((key) => ({
      key,
      count: c ? (key === 'all' ? openTodoCount(c) : c[key]) : null,
    }));
  });

  protected readonly messageCount = computed(() => this.counts()?.messages ?? 0);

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

  private visibleItems(f: TodoFilter): TodoItem[] {
    const hidden = this.hidden();
    return (this.feed(f).list?.items ?? []).filter((i) => !hidden.has(i.id));
  }

  private rows(items: readonly TodoItem[]): TodoRow[] {
    const ctx = this.ctx();
    return items.map((i) => todoRow(i, ctx));
  }

  /** Learning rows go to their own "Opplæring" section; suggestions to "Forslag". */
  private readonly split = computed(() => {
    const items = this.visibleItems(this.filter());
    // The date filters (Forfalt, Denne uken) show every row they match in the list;
    // elsewhere courses not yet overdue get their own section.
    const { work, learning } = DATE_FILTERS.has(this.filter())
      ? { work: items, learning: [] }
      : splitLearning(items);
    return { ...splitSuggestions(work), learning };
  });
  protected readonly mainRows = computed(() => this.rows(this.split().main));
  protected readonly suggestionRows = computed(() => this.rows(this.split().suggestions));
  protected readonly learningRows = computed(() => this.rows(this.split().learning));
  protected readonly messageRows = computed(() =>
    this.rows(this.visibleItems('messages').slice(0, MESSAGE_PREVIEW)),
  );
  protected readonly doneRows = computed(() => {
    const locale = this.language.active() === 'nb' ? 'nb-NO' : 'en-GB';
    const time = new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit' });
    return this.rows(this.feed('done_today').list?.items ?? []).map((row) => ({
      row,
      time: row.item.done_at ? time.format(utc(row.item.done_at)) : null,
    }));
  });

  private readonly subs = new Map<TodoFilter, Subscription>();
  private readonly requestedScopes = new Set<string>();
  private loadedOrg: string | null = null;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.subs.forEach((s) => s.unsubscribe()));

    providePageContext(() => ({
      module: null,
      view: 'list',
      title: this.language.translate('todo.title'),
    }));

    // Org or language change: start over; filter change: read that filter.
    effect(() => {
      const orgId = this.selectedOrg.currentOrgId();
      const lang = this.language.active();
      const filter = this.filter();
      untracked(() => {
        if (orgId !== this.loadedOrg) {
          this.loadedOrg = orgId;
          this.feeds.set(new Map());
          this.counts.set(null);
          this.hidden.set(new Set());
          this.loadedOnce.set(false);
        }
        this.load(filter, lang);
        if (filter === 'all') this.load('messages', lang, MESSAGE_PREVIEW);
        this.load('done_today', lang);
      });
    });

    // Module keys of suggestions and messages (`risk:next.…`) need their scope files.
    effect(() => {
      const lang = this.language.active();
      const scopes = todoScopes([...this.feeds().values()].flatMap((f) => f.list?.items ?? []));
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

  protected reload(): void {
    const lang = this.language.active();
    this.load(this.filter(), lang);
    if (this.filter() === 'all') this.load('messages', lang, MESSAGE_PREVIEW);
    this.load('done_today', lang);
  }

  protected loadMore(): void {
    const orgId = this.selectedOrg.currentOrgId();
    const f = this.filter();
    const list = this.feed(f).list;
    if (!orgId || !list?.next_cursor) return;
    this.loadingMore.set(true);
    this.api.list(orgId, f, this.language.active(), { cursor: list.next_cursor }).subscribe({
      next: (more) => {
        this.loadingMore.set(false);
        this.patch(f, {
          list: { ...more, items: [...list.items, ...more.items] },
          loading: false,
          error: false,
        });
      },
      error: () => {
        this.loadingMore.set(false);
        this.toasts.error('todo.error');
      },
    });
  }

  protected act(row: TodoRow): void {
    if (this.busy().has(row.id)) return;
    const undo = row.action.command === 'reopen';
    this.actions.run(row, {
      started: (r) => this.setBusy(r.id, true),
      changed: () => {
        this.setBusy(row.id, false);
        if (!undo) this.hide(row.id);
        this.reload();
      },
      failed: (r) => this.setBusy(r.id, false),
    });
  }

  protected dismiss(row: TodoRow, days: number | null): void {
    this.actions.dismiss(row, days, {
      started: (r) => this.hide(r.id),
      changed: () => this.reload(),
      failed: (r) => this.unhide(r.id),
    });
  }

  protected markAllRead(): void {
    this.markingAll.set(true);
    this.inbox.markAllRead().subscribe({
      next: () => {
        this.markingAll.set(false);
        this.toasts.success('todo.toasts.allRead');
        this.afterChange();
      },
      error: () => {
        this.markingAll.set(false);
        this.toasts.error('todo.toasts.failed');
      },
    });
  }

  /** After a write: re-read what is on screen and the badge (the API dropped its cache). */
  private afterChange(): void {
    this.reload();
    this.countStore.refresh();
  }

  private feed(f: TodoFilter): FeedState {
    return this.feeds().get(f) ?? EMPTY;
  }

  private patch(f: TodoFilter, state: FeedState): void {
    this.feeds.update((m) => new Map(m).set(f, state));
  }

  private load(f: TodoFilter, lang: string, limit?: number): void {
    const orgId = this.selectedOrg.currentOrgId();
    this.subs.get(f)?.unsubscribe();
    if (!orgId) {
      this.patch(f, EMPTY);
      this.loadedOnce.set(true);
      return;
    }
    const prev = this.feed(f);
    this.patch(f, { ...prev, loading: true, error: false });
    this.subs.set(
      f,
      this.api.list(orgId, f, lang, limit ? { limit } : {}).subscribe({
        next: (list) => {
          if (this.selectedOrg.currentOrgId() !== orgId) return;
          this.patch(f, { list, loading: false, error: false });
          this.counts.set(list.counts);
          if (f === this.filter()) {
            this.loadedOnce.set(true);
            // The read reflects every acted row: forget the optimistic hides.
            this.hidden.set(new Set());
          }
          this.countStore.setFromList(list.counts);
        },
        error: () => {
          this.patch(f, { ...this.feed(f), loading: false, error: true });
          if (f === this.filter()) this.loadedOnce.set(true);
        },
      }),
    );
  }

  private hide(id: string): void {
    this.hidden.update((s) => new Set([...s, id]));
  }

  private unhide(id: string): void {
    this.hidden.update((s) => new Set([...s].filter((x) => x !== id)));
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

/** A naive-UTC API datetime as a Date. */
function utc(iso: string): Date {
  return new Date(/Z$|[+-]\d\d:\d\d$/.test(iso) ? iso : `${iso}Z`);
}
