import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  output,
  signal,
  untracked,
} from '@angular/core';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { Subscription } from 'rxjs';
import { LanguageService } from '../../core/i18n/language.service';
import { EntityTypesService, camelCase, humanize } from '../../core/kit/entity-types.service';
import { KitApi } from '../../core/kit/kit-api';
import { kitErrorKey } from '../../core/kit/kit-errors';
import { RevisionSummary, TimelineItem } from '../../core/kit/kit.models';
import { SelectedOrgService } from '../../core/org/selected-org.service';
import { LocalDatePipe } from '../locale/locale-pipes';
import { RelativeTimePipe } from '../relative-time/relative-time';
import { Button } from '../ui/button/button';
import { Icon } from '../ui/icon/icon';
import { fieldLabel, inlineValue, linkTypeKey } from './kit-format';
import { provideKitScope } from './kit-scope';
import { RevisionDiff, RevisionView } from './revision-diff';

const PAGE_SIZE = 50;
/** Comment events: the record page's "Kommentarer" tab lists them, not its history. */
function isCommentKind(kind: string): boolean {
  return kind.startsWith('comment.') || kind.startsWith('comment_');
}

/** Event params whose values a module may label (`<scope>.timelineValues.<param>.<value>`). */
const VALUE_LABEL_PARAM = /(^|_)(stage|status)$/;

/** `"risk:timeline.ownerChanged"` -> scope `risk`, key `timeline.ownerChanged`. */
export function splitLabelKey(labelKey: string): { scope: string | null; key: string } {
  const at = labelKey.indexOf(':');
  return at > 0
    ? { scope: labelKey.slice(0, at), key: labelKey.slice(at + 1) }
    : { scope: null, key: labelKey };
}

interface RenderedItem {
  readonly item: TimelineItem;
  readonly text: string;
  readonly changes: readonly string[];
}

/**
 * A history row a module renders itself (e.g. a deviation's case events), for
 * `[events]`: the history then shows these instead of the timeline API's events.
 */
export interface HistoryEvent {
  readonly id: string;
  readonly created_at: string;
  readonly summary: string;
  readonly detail?: string | null;
  readonly actor_user_id?: string | null;
  readonly actor_name?: string | null;
  /** "Ola Hansen · 3. des. 2026" under the row (else the time, relative). */
  readonly byline?: string | null;
}

/** One row of the history: an event, an audit row or a saved revision. */
export interface HistoryEntry {
  readonly key: string;
  readonly source: 'event' | 'audit' | 'revision';
  readonly createdAt: string;
  readonly text: string;
  readonly lines: readonly string[];
  /** "av Ola · 3. des." line of module events (the timeline shows relative time). */
  readonly byline: string | null;
  readonly actorId: string | null;
  /** The saved revision this change produced (expandable "Versjon 3 → 4"). */
  readonly revision: RevisionSummary | null;
}

/** Events and revisions written by the same save land within this many ms. */
const REVISION_MATCH_MS = 30_000;

/** Milliseconds of an API timestamp (naive timestamps are UTC). */
export function timestampMs(value: string): number {
  const iso = /[zZ]|[+-]\d{2}:?\d{2}$/.test(value) ? value : `${value}Z`;
  return Date.parse(iso);
}

/**
 * Attach each revision to the change event the same save wrote (same actor, within
 * {@link REVISION_MATCH_MS}, closest first); the rest become rows of their own.
 * Newest first. `olderThan`: revisions before it wait until older events are loaded.
 */
export function mergeHistory(
  events: readonly HistoryEntry[],
  revisions: readonly RevisionSummary[],
  revisionEntry: (rev: RevisionSummary) => HistoryEntry,
  olderThan: string | null = null,
): HistoryEntry[] {
  const merged = [...events];
  const taken = new Set<number>();
  const cutoff = olderThan ? timestampMs(olderThan) : null;
  for (const rev of revisions) {
    const at = timestampMs(rev.created_at);
    let best = -1;
    let bestGap = Infinity;
    merged.forEach((entry, index) => {
      if (taken.has(index) || entry.source === 'revision' || entry.revision) {
        return;
      }
      if (rev.actor.user_id && entry.actorId && rev.actor.user_id !== entry.actorId) {
        return;
      }
      const gap = Math.abs(timestampMs(entry.createdAt) - at);
      if (gap <= REVISION_MATCH_MS && gap < bestGap) {
        best = index;
        bestGap = gap;
      }
    });
    if (best >= 0) {
      taken.add(best);
      merged[best] = { ...merged[best], revision: rev };
    } else if (cutoff === null || at >= cutoff) {
      merged.push(revisionEntry(rev));
    }
  }
  return merged.sort((a, b) => timestampMs(b.createdAt) - timestampMs(a.createdAt));
}

/**
 * Activity timeline of any record (F3 timeline API): domain events rendered
 * with their module's scoped timeline text (the module's Transloco scope is
 * loaded on demand), optionally interleaved with audit-log rows for users who
 * hold `audit:read` ("Ta med endringsloggen"). Newest first, paged.
 *
 * As a record page's "Historikk" tab (`history`, owner decision 2026-12-04: Activity
 * and History are one tab) it also merges the record's saved revisions: a change
 * event that saved a revision expands to "Versjon 3 → 4" with before / after per
 * field ({@link RevisionDiff}), revisions without an event are rows of their own,
 * comments are left out (they have their own tab), and "Sammenlign versjoner" picks
 * any two versions. `events` swaps the API's events for a module's own rows.
 */
@Component({
  selector: 'app-timeline',
  imports: [TranslocoPipe, LocalDatePipe, RelativeTimePipe, Button, Icon, RevisionDiff],
  viewProviders: [provideKitScope()],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section [attr.aria-labelledby]="headingId">
      <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 [id]="headingId" class="font-display text-[16px] font-bold tracking-[-0.02em] text-fg">
          {{ (history() ? 'kit.history.title' : 'kit.timeline.title') | transloco }}
        </h2>
        <div class="flex flex-wrap items-center gap-3">
          @if (canAudit() && events() === null) {
            <label class="inline-flex items-center gap-2 text-[12.5px] text-fg-muted">
              <input
                type="checkbox"
                class="h-4 w-4 accent-[var(--accent)]"
                [checked]="withAudit()"
                (change)="withAudit.set($any($event.target).checked)"
                data-testid="timeline-audit"
              />
              {{ 'kit.timeline.includeAudit' | transloco }}
            </label>
          }
          @if (revisions().length > 1) {
            <app-button
              size="sm"
              variant="secondary"
              [attr.aria-expanded]="comparing()"
              (click)="toggleCompare()"
              data-testid="history-compare"
            >
              {{ 'kit.history.compare' | transloco }}
            </app-button>
          }
        </div>
      </div>

      @if (comparing()) {
        <div
          class="mb-4 flex flex-col gap-3 rounded-[10px] border border-border bg-surface p-3"
          data-testid="history-compare-panel"
        >
          <div class="flex flex-wrap items-end gap-3">
            <label class="flex flex-col gap-1 text-[12px] font-semibold text-fg-muted">
              {{ 'kit.history.compareFrom' | transloco }}
              <select
                class="h-9 rounded-tile border border-border bg-bg px-2 text-[13px] text-fg"
                data-testid="history-compare-from"
                [value]="compareFrom() ?? ''"
                (change)="compareFrom.set($any($event.target).value)"
              >
                @for (rev of revisions(); track rev.id) {
                  <option [value]="rev.id">
                    {{ 'kit.history.version' | transloco: { no: rev.revision_no } }}
                  </option>
                }
              </select>
            </label>
            <label class="flex flex-col gap-1 text-[12px] font-semibold text-fg-muted">
              {{ 'kit.history.compareTo' | transloco }}
              <select
                class="h-9 rounded-tile border border-border bg-bg px-2 text-[13px] text-fg"
                data-testid="history-compare-to"
                [value]="compareTo() ?? ''"
                (change)="compareTo.set($any($event.target).value)"
              >
                @for (rev of revisions(); track rev.id) {
                  <option [value]="rev.id">
                    {{ 'kit.history.version' | transloco: { no: rev.revision_no } }}
                  </option>
                }
              </select>
            </label>
            <app-button
              size="sm"
              [disabled]="!compareFrom() || compareFrom() === compareTo()"
              [loading]="compareView() === 'loading'"
              (click)="runCompare()"
              data-testid="history-compare-run"
            >
              {{ 'kit.revisions.compare' | transloco }}
            </app-button>
          </div>
          @switch (compareState()) {
            @case ('error') {
              <p class="text-[12.5px] text-fail">{{ 'kit.errors.generic' | transloco }}</p>
            }
            @case ('ready') {
              @if (compareResult(); as view) {
                <app-revision-diff
                  [view]="view"
                  [entityType]="entityType()"
                  [entityId]="entityId()"
                  [fieldLabels]="fieldLabels()"
                  (hide)="toggleCompare()"
                />
              }
            }
          }
        </div>
      }

      @if (loading()) {
        <p class="text-[13px] text-fg-muted">{{ 'common.loading' | transloco }}</p>
      } @else if (loadErrorKey(); as key) {
        <p class="text-[13px] text-fg-muted">{{ key | transloco }}</p>
      } @else if (entries().length === 0) {
        <div
          class="rounded-[10px] border border-dashed border-border px-4 py-5"
          data-testid="timeline-empty"
        >
          <p class="text-[13.5px] font-semibold text-fg">
            {{ (history() ? 'kit.history.empty' : 'kit.timeline.empty') | transloco }}
          </p>
          <p class="mt-1 text-[12.5px] text-fg-muted">
            {{ (history() ? 'kit.history.emptyHint' : 'kit.timeline.emptyHint') | transloco }}
          </p>
        </div>
      } @else {
        <ol class="relative flex flex-col gap-3 border-l border-border pl-4">
          @for (entry of entries(); track entry.key) {
            <li
              class="relative"
              data-testid="timeline-item"
              [attr.data-source]="entry.source"
              [attr.data-revision]="entry.revision?.revision_no ?? null"
            >
              <span
                class="absolute top-1.5 -left-[21px] h-2.5 w-2.5 rounded-full border-2 border-surface"
                [class]="entry.source === 'audit' ? 'bg-fg-subtle' : 'bg-accent'"
                aria-hidden="true"
              ></span>
              <p class="text-[13px] text-fg">{{ entry.text }}</p>
              @if (entry.lines.length > 0) {
                <ul class="mt-0.5 flex flex-col text-[12px] text-fg-muted">
                  @for (line of entry.lines; track $index) {
                    <li class="break-words whitespace-pre-line">{{ line }}</li>
                  }
                </ul>
              }
              @if (entry.byline) {
                <p class="text-[11.5px] text-fg-subtle">{{ entry.byline }}</p>
              } @else {
                <time
                  class="text-[11.5px] text-fg-subtle"
                  [attr.datetime]="entry.createdAt"
                  [title]="entry.createdAt | localDate: 'medium'"
                  >{{ entry.createdAt | relativeTime: lang() : now() }}</time
                >
              }
              @if (entry.revision; as rev) {
                <button
                  type="button"
                  class="mt-1 flex items-center gap-1 text-[12px] font-semibold text-accent hover:underline"
                  [attr.aria-expanded]="isOpen(rev.id)"
                  (click)="toggleRevision(rev)"
                  data-testid="history-expand"
                >
                  <app-icon
                    name="chevron"
                    [size]="13"
                    class="transition-transform"
                    [class.-rotate-90]="!isOpen(rev.id)"
                  />
                  @if (previousOf(rev); as prev) {
                    {{
                      'kit.history.versionStep'
                        | transloco: { from: prev.revision_no, to: rev.revision_no }
                    }}
                  } @else {
                    {{ 'kit.history.showVersion' | transloco: { no: rev.revision_no } }}
                  }
                </button>
                @if (isOpen(rev.id)) {
                  @let state = opened()[rev.id];
                  @if (state === 'loading') {
                    <p class="mt-1 text-[12.5px] text-fg-muted">
                      {{ 'common.loading' | transloco }}
                    </p>
                  } @else if (state === 'error') {
                    <p class="mt-1 text-[12.5px] text-fail">
                      {{ 'kit.errors.generic' | transloco }}
                    </p>
                  } @else if (state) {
                    <app-revision-diff
                      class="mt-2 block"
                      [view]="state"
                      [step]="true"
                      [entityType]="entityType()"
                      [entityId]="entityId()"
                      [fieldLabels]="fieldLabels()"
                      (hide)="toggleRevision(rev)"
                    />
                  }
                }
              }
            </li>
          }
        </ol>
        @if (nextBefore()) {
          <div class="mt-3">
            <app-button
              size="sm"
              variant="secondary"
              [loading]="loadingMore()"
              (click)="loadMore()"
              data-testid="timeline-more"
            >
              {{ (history() ? 'kit.history.loadMore' : 'kit.timeline.loadMore') | transloco }}
            </app-button>
          </div>
        }
        @if (moreErrorKey(); as key) {
          <p class="mt-2 text-[12.5px] text-fail">{{ key | transloco }}</p>
        }
      }
    </section>
  `,
})
export class Timeline {
  private readonly api = inject(KitApi);
  private readonly selectedOrg = inject(SelectedOrgService);
  private readonly language = inject(LanguageService);
  private readonly transloco = inject(TranslocoService);
  private readonly entityTypes = inject(EntityTypesService);

  readonly entityType = input.required<string>();
  readonly entityId = input.required<string>();
  /** Interleave audit-log rows (shown only to users holding `audit:read`). */
  readonly includeAudit = input(false);
  /**
   * The record page's "Historikk": merge the saved revisions (expandable "Versjon 3 →
   * 4", "Sammenlign versjoner") and leave out comments (they have their own tab).
   */
  readonly history = input(false);
  /** Snapshot field name -> i18n key of its label (history). */
  readonly fieldLabels = input<Readonly<Record<string, string>> | undefined>(undefined);
  /** A module's own event rows, shown instead of the timeline API's events. */
  readonly events = input<readonly HistoryEvent[] | null>(null);
  /** How many rows the history shows (the tab's count badge), once loaded. */
  readonly count = output<number>();

  protected readonly headingId = `cf-timeline-${Math.random().toString(36).slice(2, 9)}`;
  protected readonly items = signal<readonly TimelineItem[]>([]);
  protected readonly nextBefore = signal<string | null>(null);
  protected readonly loading = signal(true);
  protected readonly loadingMore = signal(false);
  protected readonly loadErrorKey = signal<string | null>(null);
  protected readonly moreErrorKey = signal<string | null>(null);
  protected readonly now = signal(Date.now());
  protected readonly lang = this.language.active;

  protected readonly canAudit = computed(() =>
    (this.selectedOrg.currentOrg()?.permissions ?? []).includes('audit:read'),
  );
  /** The user's audit toggle, starting from the `includeAudit` input. */
  protected readonly withAudit = linkedSignal(() => this.includeAudit());

  /** `scope/lang` paths whose translations have been loaded (or failed to). */
  private readonly loadedScopes = signal<ReadonlySet<string>>(new Set());
  private readonly requestedScopes = new Set<string>();

  protected readonly rendered = computed<readonly RenderedItem[]>(() => {
    this.loadedScopes();
    const lang = this.lang();
    return this.items().map((item) => this.render(item, lang));
  });

  /** The record's saved revisions, newest first (history only). */
  protected readonly revisions = signal<readonly RevisionSummary[]>([]);
  private readonly revisionsLoading = signal(false);

  /** The rows: events (or the module's own), revisions merged in, newest first. */
  protected readonly entries = computed<readonly HistoryEntry[]>(() => {
    const custom = this.events();
    const history = this.history();
    let base: HistoryEntry[];
    if (custom) {
      base = custom.map((ev) => ({
        key: `c:${ev.id}`,
        source: 'event' as const,
        createdAt: ev.created_at,
        text: ev.summary,
        lines: ev.detail ? [ev.detail] : [],
        byline: ev.byline ?? null,
        actorId: ev.actor_user_id ?? null,
        revision: null,
      }));
    } else {
      base = this.rendered()
        .filter((r) => !history || !isCommentKind(r.item.kind))
        .map((r) => ({
          key: `${r.item.source}:${r.item.id}`,
          source: r.item.source,
          createdAt: r.item.created_at,
          text: r.text,
          lines: r.changes,
          byline: null,
          actorId: r.item.actor?.user_id ?? null,
          revision: null,
        }));
    }
    if (!history) {
      return base;
    }
    this.lang();
    const oldest = this.nextBefore() && base.length > 0 ? base[base.length - 1].createdAt : null;
    return mergeHistory(base, this.revisions(), (rev) => this.revisionEntry(rev), oldest);
  });

  /** Revision id -> its expanded diff (or the request's state). */
  protected readonly opened = signal<Readonly<Record<string, RevisionView | 'loading' | 'error'>>>(
    {},
  );
  protected readonly comparing = signal(false);
  protected readonly compareFrom = signal<string | null>(null);
  protected readonly compareTo = signal<string | null>(null);
  protected readonly compareView = signal<RevisionView | 'loading' | 'error' | null>(null);
  protected readonly compareState = computed(() => {
    const view = this.compareView();
    return view === null || view === 'loading' || view === 'error' ? view : 'ready';
  });
  protected readonly compareResult = computed(() => {
    const view = this.compareView();
    return view === null || view === 'loading' || view === 'error' ? null : view;
  });

  private loadSub: Subscription | null = null;
  private revisionsSub: Subscription | null = null;
  private readonly viewSubs: Subscription[] = [];

  constructor() {
    this.entityTypes.ensureLoaded();
    effect(() => {
      const orgId = this.selectedOrg.currentOrgId();
      const entityType = this.entityType();
      const entityId = this.entityId();
      const audit = this.withAudit() && this.canAudit();
      const custom = this.events() !== null;
      untracked(() => {
        if (custom) {
          this.loadSub?.unsubscribe();
          this.loading.set(false);
        } else {
          this.load(orgId, entityType, entityId, audit);
        }
      });
    });
    effect(() => {
      const orgId = this.selectedOrg.currentOrgId();
      const entityType = this.entityType();
      const entityId = this.entityId();
      if (this.history()) {
        untracked(() => this.loadRevisions(orgId, entityType, entityId));
      }
    });
    effect(() => {
      if (!this.loading() && !this.revisionsLoading()) {
        const count = this.entries().length;
        untracked(() => this.count.emit(count));
      }
    });
    // Load each module scope the visible events need, in the active language.
    effect(() => {
      const lang = this.lang();
      for (const item of this.items()) {
        const scope = item.label_key ? splitLabelKey(item.label_key).scope : null;
        if (scope) {
          untracked(() => this.ensureScope(scope, lang));
        }
      }
    });
    inject(DestroyRef).onDestroy(() => {
      this.loadSub?.unsubscribe();
      this.revisionsSub?.unsubscribe();
      this.viewSubs.forEach((sub) => sub.unsubscribe());
    });
  }

  /** The revision saved before `rev` (null for the first). */
  protected previousOf(rev: RevisionSummary): RevisionSummary | null {
    return this.revisions().find((r) => r.revision_no === rev.revision_no - 1) ?? null;
  }

  protected isOpen(revisionId: string): boolean {
    return revisionId in this.opened();
  }

  /** Expand a change to "Versjon 3 → 4" (or the first version's contents), or fold it. */
  protected toggleRevision(rev: RevisionSummary): void {
    const orgId = this.selectedOrg.currentOrgId();
    if (this.isOpen(rev.id)) {
      this.opened.update((map) => {
        const next = { ...map };
        delete next[rev.id];
        return next;
      });
      return;
    }
    if (!orgId) {
      return;
    }
    const set = (state: RevisionView | 'loading' | 'error') =>
      this.opened.update((map) => ({ ...map, [rev.id]: state }));
    set('loading');
    const previous = this.previousOf(rev);
    this.viewSubs.push(
      previous
        ? this.api.compareRevisions(orgId, previous.id, rev.id).subscribe({
            next: (data) => set({ kind: 'compare', data }),
            error: () => set('error'),
          })
        : this.api.revision(orgId, rev.id).subscribe({
            next: (data) => set({ kind: 'snapshot', data }),
            error: () => set('error'),
          }),
    );
  }

  /** "Sammenlign versjoner": pick two, starting from the last two. */
  protected toggleCompare(): void {
    const open = !this.comparing();
    this.comparing.set(open);
    this.compareView.set(null);
    if (open) {
      const [latest, before] = this.revisions();
      this.compareFrom.set(before?.id ?? null);
      this.compareTo.set(latest?.id ?? null);
    }
  }

  protected runCompare(): void {
    const orgId = this.selectedOrg.currentOrgId();
    const byId = (id: string | null) => this.revisions().find((r) => r.id === id);
    const picked = [byId(this.compareFrom()), byId(this.compareTo())];
    if (!orgId || !picked[0] || !picked[1] || picked[0].id === picked[1].id) {
      return;
    }
    const [from, to] = (picked as RevisionSummary[]).sort((a, b) => a.revision_no - b.revision_no);
    this.compareView.set('loading');
    this.viewSubs.push(
      this.api.compareRevisions(orgId, from.id, to.id).subscribe({
        next: (data) => this.compareView.set({ kind: 'compare', data }),
        error: () => this.compareView.set('error'),
      }),
    );
  }

  /** A revision no event explains: "Ola lagret versjon 4" with its fields and reason. */
  private revisionEntry(rev: RevisionSummary): HistoryEntry {
    const actor =
      rev.actor.name ??
      this.language.translate(
        rev.actor.kind === 'ai'
          ? 'kit.timeline.assistant'
          : rev.actor.kind === 'system'
            ? 'kit.timeline.system'
            : 'kit.timeline.someone',
      );
    const lines: string[] = [];
    if (rev.revision_no > 1 && rev.changed_fields.length > 0) {
      const fields = rev.changed_fields
        .map((f) => fieldLabel(f, this.fieldLabels(), (key) => this.language.translate(key)))
        .join(', ');
      lines.push(this.language.translate('kit.revisions.changed', { fields }));
    }
    if (rev.change_reason) {
      lines.push(this.language.translate('kit.revisions.reason', { reason: rev.change_reason }));
    }
    return {
      key: `revision:${rev.id}`,
      source: 'revision',
      createdAt: rev.created_at,
      text: this.language.translate(
        rev.revision_no === 1 ? 'kit.history.firstVersion' : 'kit.history.savedVersion',
        { actor, no: rev.revision_no },
      ),
      lines,
      byline: null,
      actorId: rev.actor.user_id,
      revision: rev,
    };
  }

  private loadRevisions(orgId: string | null, entityType: string, entityId: string): void {
    this.revisionsSub?.unsubscribe();
    this.revisions.set([]);
    this.opened.set({});
    if (!orgId) {
      return;
    }
    this.revisionsLoading.set(true);
    this.revisionsSub = this.api.revisions(orgId, entityType, entityId).subscribe({
      next: (list) => {
        this.revisions.set([...list.items].sort((a, b) => b.revision_no - a.revision_no));
        this.revisionsLoading.set(false);
      },
      // A record type without revisions: the history is its events.
      error: () => this.revisionsLoading.set(false),
    });
  }

  protected loadMore(): void {
    const orgId = this.selectedOrg.currentOrgId();
    const before = this.nextBefore();
    if (!orgId || !before || this.loadingMore()) {
      return;
    }
    this.loadingMore.set(true);
    this.moreErrorKey.set(null);
    this.api
      .timeline(orgId, this.entityType(), this.entityId(), {
        limit: PAGE_SIZE,
        before,
        includeAudit: this.withAudit() && this.canAudit(),
      })
      .subscribe({
        next: (page) => {
          this.loadingMore.set(false);
          const seen = new Set(this.items().map((i) => i.source + i.id));
          this.items.update((list) => [
            ...list,
            ...page.items.filter((i) => !seen.has(i.source + i.id)),
          ]);
          this.nextBefore.set(page.next_before);
        },
        error: (error: unknown) => {
          this.loadingMore.set(false);
          this.moreErrorKey.set(kitErrorKey(error));
        },
      });
  }

  private render(item: TimelineItem, lang: string): RenderedItem {
    const actor = this.actorName(item);
    const empty = this.language.translate('kit.revisions.emptyValue');
    const changes = (item.changes ?? []).map((c) =>
      this.language.translate('kit.timeline.change', {
        field: humanize(c.field),
        before: inlineValue(c.before, empty),
        after: inlineValue(c.after, empty),
      }),
    );
    if (item.label_key) {
      const { scope, key } = splitLabelKey(item.label_key);
      const fullKey = scope ? `${camelCase(scope)}.${key}` : key;
      const loaded = !scope || this.loadedScopes().has(`${scope}/${lang}`) || scope === 'kit';
      if (loaded) {
        const text = this.language.translate(
          fullKey,
          this.params(item, actor, scope ? camelCase(scope) : null),
        );
        if (text && text !== fullKey) {
          return { item, text, changes };
        }
      }
    }
    if (item.source === 'audit' && !(lang === 'en' && item.summary)) {
      // The audit summary is English free text: outside English, say it from the action.
      return { item, text: this.auditText(item.kind, actor), changes };
    }
    const text = this.language.translate('kit.timeline.fallback', {
      actor,
      kind: item.source === 'audit' && item.summary ? item.summary : humanize(item.kind),
    });
    return { item, text, changes };
  }

  /** "Ola created: Root cause analysis" from an audit action (`deviation_root_cause.created`). */
  private auditText(action: string, actor: string): string {
    const dot = action.lastIndexOf('.');
    const entity = dot > 0 ? action.slice(0, dot) : action;
    const verb = dot > 0 ? action.slice(dot + 1) : '';
    const verbKey = `kit.timeline.auditVerbs.${verb}`;
    const verbText = verb ? this.language.translate(verbKey) : '';
    return this.language.translate('kit.timeline.auditAction', {
      actor,
      action:
        verbText && verbText !== verbKey
          ? verbText
          : this.language.translate('kit.timeline.auditVerbs.changed'),
      entity: this.entityTypes.label(entity),
    });
  }

  /**
   * Event params plus display labels for entity / link types they carry, and for
   * module values the scope translates under `<scope>.timelineValues.<param>.<value>`
   * (e.g. `stage` / `from_stage` → `stage_label` / `from_stage_label`). Only stage and
   * status params are looked up, so other params never log missing keys.
   */
  private params(
    item: TimelineItem,
    actor: string,
    scopePrefix: string | null = null,
  ): Record<string, unknown> {
    const params: Record<string, unknown> = { ...item.params, actor_name: actor };
    for (const [key, value] of Object.entries(item.params)) {
      if (typeof value !== 'string') {
        continue;
      }
      if (key === 'link_type') {
        const direction = item.params['direction'] === 'incoming' ? 'incoming' : 'outgoing';
        params['link_type_label'] = this.language.translate(linkTypeKey(value, direction));
      } else if (key.endsWith('_type') || key === 'entity_type') {
        params[`${key}_label`] = this.entityTypes.label(value);
      } else if (scopePrefix && VALUE_LABEL_PARAM.test(key)) {
        const valueKey = `${scopePrefix}.timelineValues.${key}.${value}`;
        const label = this.language.translate(valueKey);
        if (label && label !== valueKey) {
          params[`${key}_label`] = label;
        }
      }
    }
    return params;
  }

  private actorName(item: TimelineItem): string {
    const named = item.params['actor_name'] ?? item.actor?.name;
    if (typeof named === 'string' && named) {
      return named;
    }
    if (item.actor?.kind === 'ai') {
      return this.language.translate('kit.timeline.assistant');
    }
    if (item.actor?.kind === 'system') {
      return this.language.translate('kit.timeline.system');
    }
    return this.language.translate('kit.timeline.someone');
  }

  private ensureScope(scope: string, lang: string): void {
    const path = `${scope}/${lang}`;
    if (scope === 'kit' || this.requestedScopes.has(path)) {
      return;
    }
    this.requestedScopes.add(path);
    const done = () => this.loadedScopes.update((set) => new Set([...set, path]));
    this.transloco.load(path).subscribe({ next: done, error: done });
  }

  private load(
    orgId: string | null,
    entityType: string,
    entityId: string,
    includeAudit: boolean,
  ): void {
    this.loadSub?.unsubscribe();
    this.items.set([]);
    this.nextBefore.set(null);
    this.loadErrorKey.set(null);
    this.moreErrorKey.set(null);
    if (!orgId) {
      this.loading.set(false);
      return;
    }
    this.loading.set(true);
    this.loadSub = this.api
      .timeline(orgId, entityType, entityId, { limit: PAGE_SIZE, includeAudit })
      .subscribe({
        next: (page) => {
          this.now.set(Date.now());
          this.items.set(page.items);
          this.nextBefore.set(page.next_before);
          this.loading.set(false);
        },
        error: (error: unknown) => {
          this.loadErrorKey.set(kitErrorKey(error));
          this.loading.set(false);
        },
      });
  }
}
