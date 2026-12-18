import { ChangeDetectionStrategy, Component, input, output, signal } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { LocalDuePipe } from '../../shared/locale/locale-pipes';
import { ReqPills } from '../../shared/requirement-links/req-pills';
import { pluralKey } from '../../shared/i18n/plural';
import { Badge } from '../../shared/ui/badge/badge';
import { EmptyState } from '../../shared/ui/empty-state/empty-state';
import { STATUS_TONE, statusLabel } from './data/annual-cycle.logic';
import { YearItem } from './data/annual-cycle.models';
import {
  DEADLINE_PREVIEW,
  DeadlineBucket,
  DeadlineGroup,
  NextDeadlines,
  whyKey,
} from './data/deadlines.logic';
import { AnnualItemAction } from './item-action';

const HEADING_TONE: Readonly<Record<DeadlineBucket, string>> = {
  overdue: 'text-fail-ink',
  week: 'text-fg',
  month: 'text-fg',
};

/**
 * "Neste frister" (S5, #150): what is overdue, due this week and due later this month.
 * Every row says what it is, why it matters, who owns it, when it is due, and has one
 * action. Unplanned duties are summed up with a route to the year view. The page owns
 * loading, errors and the remind / plan flows.
 */
@Component({
  selector: 'app-annual-next-deadlines',
  imports: [TranslocoPipe, Badge, EmptyState, LocalDuePipe, ReqPills, AnnualItemAction],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    @let d = deadlines();
    @if (d.unplanned > 0) {
      <div
        class="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-card border border-warn/40 bg-warn-soft px-4 py-3"
        data-testid="deadlines-unplanned"
      >
        <p class="text-ui text-fg">
          {{
            pluralKey('annual.deadlines.unplanned', d.unplanned) | transloco: { count: d.unplanned }
          }}
        </p>
        <button
          type="button"
          class="text-ui font-semibold text-accent underline-offset-2 hover:underline focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
          (click)="showYear.emit()"
        >
          {{ 'annual.deadlines.seeUnplanned' | transloco }}
        </button>
      </div>
    }

    @if (d.groups.length === 0) {
      <app-empty-state
        kind="cleared"
        [compact]="true"
        [titleKey]="filtered() ? 'annual.empty.filtered' : 'annual.deadlines.clear.title'"
        [bodyKey]="
          d.later > 0
            ? pluralKey('annual.deadlines.clear.later', d.later)
            : 'annual.deadlines.clear.nothingLater'
        "
        [bodyParams]="{ count: d.later }"
        ctaKey="annual.views.year"
        ctaVariant="secondary"
        (cta)="showYear.emit()"
        data-testid="deadlines-clear"
      />
    } @else if (d.overdue === 0) {
      <p class="mb-3 text-meta text-pass-ink" data-testid="deadlines-none-overdue">
        {{ 'annual.deadlines.noneOverdue' | transloco }}
      </p>
    }

    @for (g of d.groups; track g.bucket) {
      <section
        class="mb-5"
        [attr.aria-labelledby]="'deadlines-' + g.bucket"
        [attr.data-testid]="'deadlines-' + g.bucket"
      >
        <h3
          [id]="'deadlines-' + g.bucket"
          class="mb-2 font-display text-section font-bold"
          [class]="headingTone[g.bucket]"
        >
          {{ 'annual.deadlines.groups.' + g.bucket | transloco: { count: g.items.length } }}
        </h3>
        <ul class="flex flex-col gap-2">
          @for (item of visible(g); track item.id) {
            <li
              class="grid grid-cols-1 items-center gap-3 rounded-[10px] border bg-surface px-4 py-3 sm:grid-cols-[minmax(0,1fr)_auto_auto]"
              [class.border-fail/40]="g.bucket === 'overdue'"
              [class.border-border]="g.bucket !== 'overdue'"
              data-testid="deadline-row"
            >
              <div class="min-w-0">
                <b class="block font-semibold [overflow-wrap:anywhere] text-fg">{{ item.title }}</b>
                <span class="block text-meta text-fg-muted" data-testid="deadline-why">
                  {{
                    why(item) | transloco: { module: ('modules.names.' + item.module | transloco) }
                  }}
                </span>
                <span class="block text-meta text-fg-muted">
                  @if (item.owner_name) {
                    {{ 'annual.owner' | transloco: { name: item.owner_name } }}
                  } @else {
                    {{ 'annual.deadlines.ownerNotSet' | transloco }}
                  }
                  ·
                  {{ 'annual.deadlines.due' | transloco: { date: (item.due_at | localDue) } }}
                </span>
                <app-req-pills [refs]="item.requirement_refs" />
              </div>
              <div class="flex items-center justify-between gap-3 sm:contents">
                <div>
                  <app-badge [tone]="tone(item)">
                    {{ status(item).key | transloco: status(item).params }}
                  </app-badge>
                </div>
                <div>
                  <app-annual-item-action
                    [item]="item"
                    [canPlan]="canPlan()"
                    [reminded]="reminded().has(item.id)"
                    [busy]="reminding() === item.id"
                    (remind)="remind.emit($event)"
                    (plan)="plan.emit($event)"
                  />
                </div>
              </div>
            </li>
          }
        </ul>
        @if (g.items.length > preview) {
          <button
            type="button"
            class="mt-2 text-ui font-semibold text-accent hover:underline"
            [attr.aria-expanded]="expanded().has(g.bucket)"
            (click)="toggle(g.bucket)"
          >
            @if (expanded().has(g.bucket)) {
              {{ 'annual.list.showLess' | transloco }}
            } @else {
              {{ 'annual.list.showAll' | transloco: { count: g.items.length } }}
            }
          </button>
        }
      </section>
    }

    @if (d.groups.length > 0 && d.later > 0) {
      <p class="text-meta text-fg-muted">
        {{ pluralKey('annual.deadlines.later', d.later) | transloco: { count: d.later } }}
        <button
          type="button"
          class="font-semibold text-accent underline-offset-2 hover:underline focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
          (click)="showYear.emit()"
          data-testid="deadlines-show-year"
        >
          {{ 'annual.views.year' | transloco }}
        </button>
      </p>
    }
  `,
})
export class AnnualNextDeadlines {
  readonly deadlines = input.required<NextDeadlines>();
  /** A filter is on: an empty list says so instead of "Alt er i rute". */
  readonly filtered = input(false);
  readonly canPlan = input(false);
  readonly reminded = input<ReadonlySet<string>>(new Set());
  readonly reminding = input<string | null>(null);
  readonly remind = output<YearItem>();
  readonly plan = output<YearItem>();
  readonly showYear = output<void>();

  protected readonly preview = DEADLINE_PREVIEW;
  protected readonly pluralKey = pluralKey;
  protected readonly headingTone = HEADING_TONE;
  protected readonly expanded = signal<ReadonlySet<DeadlineBucket>>(new Set());

  protected visible(group: DeadlineGroup): readonly YearItem[] {
    return this.expanded().has(group.bucket) ? group.items : group.items.slice(0, this.preview);
  }

  protected toggle(bucket: DeadlineBucket): void {
    const next = new Set(this.expanded());
    if (next.has(bucket)) {
      next.delete(bucket);
    } else {
      next.add(bucket);
    }
    this.expanded.set(next);
  }

  protected why = whyKey;
  protected status = statusLabel;

  protected tone(item: YearItem) {
    return STATUS_TONE[item.status];
  }
}
