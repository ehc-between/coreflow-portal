import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { Subscription } from 'rxjs';
import { LanguageService } from '../../core/i18n/language.service';
import { KitApi } from '../../core/kit/kit-api';
import { kitErrorKey } from '../../core/kit/kit-errors';
import { RevisionSummary } from '../../core/kit/kit.models';
import { SelectedOrgService } from '../../core/org/selected-org.service';
import { LocalDatePipe } from '../locale/locale-pipes';
import { Alert } from '../ui/alert/alert';
import { Button } from '../ui/button/button';
import { fieldLabel } from './kit-format';
import { RevisionDiff, RevisionView } from './revision-diff';
import { provideKitScope } from './kit-scope';

/**
 * Revision history of a controlled record (F8 revisions): who changed which
 * fields, when and why, newest first. "Show changes" compares a revision with
 * the one before it; ticking any two revisions compares them side by side;
 * the first revision can be shown in full. `fieldLabels` maps snapshot field
 * names to i18n keys (unmapped fields are humanized).
 */
@Component({
  selector: 'app-revision-history',
  imports: [TranslocoPipe, LocalDatePipe, Alert, Button, RevisionDiff],
  viewProviders: [provideKitScope()],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section [attr.aria-labelledby]="headingId">
      <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 [id]="headingId" class="font-display text-[16px] font-bold tracking-[-0.02em] text-fg">
          {{ 'kit.revisions.title' | transloco }}
        </h2>
        @if (revisions().length > 1) {
          <app-button
            size="sm"
            variant="secondary"
            [disabled]="selected().length !== 2 || viewLoading()"
            (click)="compareSelected()"
            data-testid="revisions-compare"
          >
            {{ 'kit.revisions.compareSelected' | transloco }}
          </app-button>
        }
      </div>

      @if (loading()) {
        <p class="text-[13px] text-fg-muted">{{ 'common.loading' | transloco }}</p>
      } @else if (loadErrorKey(); as key) {
        <p class="text-[13px] text-fg-muted">{{ key | transloco }}</p>
      } @else if (revisions().length === 0) {
        <div
          class="rounded-[10px] border border-dashed border-border px-4 py-5"
          data-testid="revisions-empty"
        >
          <p class="text-[13.5px] font-semibold text-fg">
            {{ 'kit.revisions.empty' | transloco }}
          </p>
          <p class="mt-1 text-[12.5px] text-fg-muted">
            {{ 'kit.revisions.emptyHint' | transloco }}
          </p>
        </div>
      } @else {
        @if (revisions().length > 1) {
          <p class="mb-2 text-[12.5px] text-fg-subtle">
            {{ 'kit.revisions.compareHint' | transloco }}
          </p>
        }
        <ol class="flex flex-col divide-y divide-border rounded-[10px] border border-border">
          @for (rev of revisions(); track rev.id; let i = $index) {
            <li class="flex gap-3 px-3 py-2.5" data-testid="revision">
              @if (revisions().length > 1) {
                <input
                  type="checkbox"
                  class="mt-1 h-4 w-4 flex-none accent-[var(--accent)]"
                  [checked]="isSelected(rev.id)"
                  [disabled]="!isSelected(rev.id) && selected().length >= 2"
                  [attr.aria-label]="'kit.revisions.select' | transloco: { no: rev.revision_no }"
                  (change)="toggle(rev.id)"
                />
              }
              <div class="min-w-0 flex-1">
                <div class="flex flex-wrap items-baseline gap-x-2">
                  <span class="text-[13.5px] font-semibold text-fg">{{
                    'kit.revisions.revision' | transloco: { no: rev.revision_no }
                  }}</span>
                  <span class="text-[12px] text-fg-muted">{{ actorText(rev) }}</span>
                  <time class="text-[12px] text-fg-subtle" [attr.datetime]="rev.created_at">{{
                    rev.created_at | localDate: 'medium'
                  }}</time>
                </div>
                <p class="mt-0.5 text-[12.5px] text-fg-muted">
                  @if (rev.revision_no === 1) {
                    {{ 'kit.revisions.created' | transloco }}
                  } @else {
                    {{ 'kit.revisions.changed' | transloco: { fields: changedText(rev) } }}
                  }
                </p>
                @if (rev.change_reason) {
                  <p class="mt-0.5 text-[12.5px] whitespace-pre-wrap text-fg">
                    {{ 'kit.revisions.reason' | transloco: { reason: rev.change_reason } }}
                  </p>
                }
              </div>
              <div class="flex-none">
                @if (i < revisions().length - 1) {
                  <button
                    type="button"
                    class="text-[12px] font-semibold text-accent hover:underline disabled:opacity-60"
                    [disabled]="viewLoading()"
                    (click)="compareWithPrevious(i)"
                  >
                    {{ 'kit.revisions.showChanges' | transloco }}
                  </button>
                } @else {
                  <button
                    type="button"
                    class="text-[12px] font-semibold text-accent hover:underline disabled:opacity-60"
                    [disabled]="viewLoading()"
                    (click)="showSnapshot(rev)"
                  >
                    {{ 'kit.revisions.showSnapshot' | transloco }}
                  </button>
                }
              </div>
            </li>
          }
        </ol>

        @if (viewErrorKey(); as key) {
          <div class="mt-3">
            <app-alert tone="error">{{ key | transloco }}</app-alert>
          </div>
        }

        @if (viewLoading()) {
          <p class="mt-3 text-[13px] text-fg-muted">{{ 'common.loading' | transloco }}</p>
        } @else if (view(); as v) {
          <app-revision-diff
            class="mt-4 block"
            [view]="v"
            [entityType]="entityType()"
            [entityId]="entityId()"
            [fieldLabels]="fieldLabels()"
            (hide)="view.set(null)"
          />
        }
      }
    </section>
  `,
})
export class RevisionHistory {
  private readonly api = inject(KitApi);
  private readonly selectedOrg = inject(SelectedOrgService);
  private readonly language = inject(LanguageService);

  readonly entityType = input.required<string>();
  readonly entityId = input.required<string>();
  /** Snapshot field name -> i18n key of its label. */
  readonly fieldLabels = input<Readonly<Record<string, string>> | undefined>(undefined);

  protected readonly headingId = `cf-revisions-${Math.random().toString(36).slice(2, 9)}`;
  protected readonly revisions = signal<readonly RevisionSummary[]>([]);
  protected readonly loading = signal(true);
  protected readonly loadErrorKey = signal<string | null>(null);
  protected readonly selected = signal<readonly string[]>([]);
  protected readonly view = signal<RevisionView | null>(null);
  protected readonly viewLoading = signal(false);
  protected readonly viewErrorKey = signal<string | null>(null);

  private loadSub: Subscription | null = null;
  private viewSub: Subscription | null = null;

  constructor() {
    effect(() => {
      const orgId = this.selectedOrg.currentOrgId();
      const entityType = this.entityType();
      const entityId = this.entityId();
      untracked(() => this.load(orgId, entityType, entityId));
    });
    inject(DestroyRef).onDestroy(() => {
      this.loadSub?.unsubscribe();
      this.viewSub?.unsubscribe();
    });
  }

  protected actorText(rev: RevisionSummary): string {
    if (rev.actor.kind === 'ai') {
      return this.language.translate('kit.revisions.byAssistant');
    }
    if (rev.actor.kind === 'system') {
      return this.language.translate('kit.revisions.bySystem');
    }
    return rev.actor.name
      ? this.language.translate('kit.revisions.by', { name: rev.actor.name })
      : this.language.translate('kit.revisions.unknownActor');
  }

  protected changedText(rev: RevisionSummary): string {
    return rev.changed_fields.map((f) => this.label(f)).join(', ');
  }

  protected isSelected(id: string): boolean {
    return this.selected().includes(id);
  }

  protected toggle(id: string): void {
    this.selected.update((list) =>
      list.includes(id) ? list.filter((x) => x !== id) : [...list, id].slice(-2),
    );
  }

  protected compareSelected(): void {
    const [a, b] = this.selected()
      .map((id) => this.revisions().find((r) => r.id === id))
      .filter((r): r is RevisionSummary => !!r)
      .sort((x, y) => x.revision_no - y.revision_no);
    if (a && b) {
      this.compare(a.id, b.id);
    }
  }

  /** Revisions are newest first, so the previous one is the next in the list. */
  protected compareWithPrevious(index: number): void {
    const list = this.revisions();
    const current = list[index];
    const previous = list[index + 1];
    if (current && previous) {
      this.compare(previous.id, current.id);
    }
  }

  protected showSnapshot(rev: RevisionSummary): void {
    const orgId = this.selectedOrg.currentOrgId();
    if (!orgId) {
      return;
    }
    this.startView();
    this.viewSub = this.api.revision(orgId, rev.id).subscribe({
      next: (data) => this.finishView({ kind: 'snapshot', data }),
      error: (error: unknown) => this.failView(error),
    });
  }

  private compare(fromId: string, toId: string): void {
    const orgId = this.selectedOrg.currentOrgId();
    if (!orgId) {
      return;
    }
    this.startView();
    this.viewSub = this.api.compareRevisions(orgId, fromId, toId).subscribe({
      next: (data) => this.finishView({ kind: 'compare', data }),
      error: (error: unknown) => this.failView(error),
    });
  }

  private startView(): void {
    this.viewSub?.unsubscribe();
    this.viewLoading.set(true);
    this.viewErrorKey.set(null);
    this.view.set(null);
  }

  private finishView(view: RevisionView): void {
    this.viewLoading.set(false);
    this.view.set(view);
  }

  private failView(error: unknown): void {
    this.viewLoading.set(false);
    this.viewErrorKey.set(kitErrorKey(error));
  }

  private label(field: string): string {
    return fieldLabel(field, this.fieldLabels(), (key) => this.language.translate(key));
  }

  private load(orgId: string | null, entityType: string, entityId: string): void {
    this.loadSub?.unsubscribe();
    this.viewSub?.unsubscribe();
    this.revisions.set([]);
    this.selected.set([]);
    this.view.set(null);
    this.viewLoading.set(false);
    this.viewErrorKey.set(null);
    this.loadErrorKey.set(null);
    if (!orgId) {
      this.loading.set(false);
      return;
    }
    this.loading.set(true);
    this.loadSub = this.api.revisions(orgId, entityType, entityId).subscribe({
      next: (list) => {
        this.revisions.set(list.items);
        this.loading.set(false);
      },
      error: (error: unknown) => {
        this.loadErrorKey.set(kitErrorKey(error));
        this.loading.set(false);
      },
    });
  }
}
