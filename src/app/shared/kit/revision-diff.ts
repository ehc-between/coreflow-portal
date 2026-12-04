import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { TranslocoPipe } from '@jsverse/transloco';
import { AiAvailability } from '../../core/ai/ai-availability';
import { LanguageService } from '../../core/i18n/language.service';
import { EntityTypesService } from '../../core/kit/entity-types.service';
import { RevisionCompare, RevisionDetail } from '../../core/kit/kit.models';
import { AskPanelService } from '../../features/ask/ask-panel.service';
import { Button } from '../ui/button/button';
import { Icon } from '../ui/icon/icon';
import { DisplayValue, displayValue, fieldLabel } from './kit-format';
import { provideKitScope } from './kit-scope';

/** What a diff panel shows: a comparison of two revisions, or one revision's contents. */
export type RevisionView =
  | { readonly kind: 'compare'; readonly data: RevisionCompare }
  | { readonly kind: 'snapshot'; readonly data: RevisionDetail };

interface ViewRow {
  readonly field: string;
  readonly label: string;
  readonly before: DisplayValue | null;
  readonly after: DisplayValue;
}

/**
 * Before / after per field of two revisions (or one revision's contents), with
 * "Forklar endringene" (assistant) and "Skjul". Shared by the record page's
 * "Historikk" tab (a change event expanded, "Sammenlign versjoner") and
 * `app-revision-history`. `fieldLabels` maps snapshot field names to i18n keys.
 */
@Component({
  selector: 'app-revision-diff',
  imports: [NgTemplateOutlet, TranslocoPipe, Button, Icon],
  viewProviders: [provideKitScope()],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let v = view();
    <div
      class="rounded-[10px] border border-border bg-surface-2/40"
      data-testid="revision-view"
      aria-live="polite"
    >
      <div
        class="flex flex-wrap items-center justify-between gap-2 border-b border-border px-3 py-2"
      >
        <h3 class="text-[13.5px] font-semibold text-fg" data-testid="revision-view-title">
          @if (v.kind === 'compare') {
            {{
              (step() ? 'kit.history.versionStep' : 'kit.revisions.comparing')
                | transloco: { from: v.data.from.revision_no, to: v.data.to.revision_no }
            }}
          } @else {
            {{ 'kit.revisions.snapshotTitle' | transloco: { no: v.data.revision_no } }}
          }
        </h3>
        <div class="flex items-center gap-2">
          @if (v.kind === 'compare' && aiAvailable() && v.data.changes.length > 0) {
            <app-button
              size="sm"
              variant="ghost"
              data-testid="revision-explain"
              (click)="explain(v.data)"
            >
              <app-icon name="spark" [size]="14" />
              {{ 'kit.revisions.explain' | transloco }}
            </app-button>
          }
          <app-button size="sm" variant="ghost" (click)="hide.emit()">
            {{ 'kit.revisions.hide' | transloco }}
          </app-button>
        </div>
      </div>
      @if (rows().length === 0) {
        <p class="px-3 py-3 text-[13px] text-fg-muted">
          {{ 'kit.revisions.noChanges' | transloco }}
        </p>
      } @else {
        <div class="overflow-x-auto">
          <table class="w-full min-w-[480px] text-left text-[12.5px]">
            <thead>
              <tr class="text-[11.5px] tracking-[0.04em] text-fg-subtle uppercase">
                <th scope="col" class="w-[24%] px-3 py-2 font-semibold">
                  {{ 'kit.revisions.field' | transloco }}
                </th>
                @if (v.kind === 'compare') {
                  <th scope="col" class="px-3 py-2 font-semibold">
                    {{ 'kit.revisions.before' | transloco: { no: v.data.from.revision_no } }}
                  </th>
                  <th scope="col" class="px-3 py-2 font-semibold">
                    {{ 'kit.revisions.after' | transloco: { no: v.data.to.revision_no } }}
                  </th>
                } @else {
                  <th scope="col" class="px-3 py-2 font-semibold">
                    {{ 'kit.revisions.value' | transloco }}
                  </th>
                }
              </tr>
            </thead>
            <tbody class="divide-y divide-border">
              @for (row of rows(); track row.field) {
                <tr class="align-top" data-testid="revision-row">
                  <th scope="row" class="px-3 py-2 font-semibold text-fg">{{ row.label }}</th>
                  @if (v.kind === 'compare') {
                    <td class="bg-fail-soft/40 px-3 py-2 text-fg">
                      <ng-container
                        *ngTemplateOutlet="valueTpl; context: { $implicit: row.before }"
                      />
                    </td>
                  }
                  <td
                    [class]="
                      v.kind === 'compare'
                        ? 'bg-pass-soft/40 px-3 py-2 text-fg'
                        : 'px-3 py-2 text-fg'
                    "
                  >
                    <ng-container *ngTemplateOutlet="valueTpl; context: { $implicit: row.after }" />
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      }
    </div>

    <ng-template #valueTpl let-value>
      @if (!value || value.empty) {
        <span class="text-fg-subtle italic">{{ 'kit.revisions.emptyValue' | transloco }}</span>
      } @else if (value.block) {
        <pre class="font-sans break-words whitespace-pre-wrap">{{ value.text }}</pre>
      } @else {
        <span class="break-words">{{ value.text }}</span>
      }
    </ng-template>
  `,
})
export class RevisionDiff {
  private readonly language = inject(LanguageService);
  private readonly entityTypes = inject(EntityTypesService);
  private readonly ai = inject(AiAvailability);
  private readonly ask = inject(AskPanelService);

  readonly view = input.required<RevisionView>();
  readonly entityType = input.required<string>();
  readonly entityId = input.required<string>();
  /** Snapshot field name -> i18n key of its label. */
  readonly fieldLabels = input<Readonly<Record<string, string>> | undefined>(undefined);
  /** Title a comparison as one step, "Versjon 3 → 4", instead of "Sammenligner …". */
  readonly step = input(false);
  readonly hide = output<void>();

  protected readonly aiAvailable = computed(() => !this.ai.unavailable());

  protected readonly rows = computed<readonly ViewRow[]>(() => {
    const view = this.view();
    const yes = this.language.translate('kit.revisions.yes');
    const no = this.language.translate('kit.revisions.no');
    if (view.kind === 'compare') {
      return view.data.changes.map((change) => ({
        field: change.field,
        label: this.label(change.field),
        before: displayValue(change.before, yes, no),
        after: displayValue(change.after, yes, no),
      }));
    }
    return Object.entries(view.data.snapshot).map(([field, value]) => ({
      field,
      label: this.label(field),
      before: null,
      after: displayValue(value, yes, no),
    }));
  });

  protected explain(data: RevisionCompare): void {
    this.ask.showWith(
      this.language.translate('kit.ai.explainRevisions', {
        from: data.from.revision_no,
        to: data.to.revision_no,
        type: this.entityTypes.label(this.entityType()),
        entity_type: this.entityType(),
        entity_id: this.entityId(),
      }),
    );
  }

  private label(field: string): string {
    return fieldLabel(field, this.fieldLabels(), (key) => this.language.translate(key));
  }
}
