import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { internalLink } from '../../core/search/internal-link';
import { YearItem } from './data/annual-cycle.models';

const ACTION_BASE =
  'inline-flex h-8 items-center justify-center gap-2 rounded-tile border px-3 text-ui font-semibold whitespace-nowrap focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-60';
const ACTION = `${ACTION_BASE} border-border bg-surface text-fg hover:border-border-strong hover:bg-surface-2`;
const PLAN = `${ACTION_BASE} border-transparent bg-accent text-white hover:bg-accent-2`;

/**
 * The one action of an Årshjul item (from the API): open the record, remind the owner,
 * or plan a missing duty. Without `tasks:write` (`canPlan` false) a missing duty links
 * to its module instead. The page owns the remind and plan flows.
 */
@Component({
  selector: 'app-annual-item-action',
  imports: [RouterLink, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'contents' },
  template: `
    @let it = item();
    @switch (it.action.kind) {
      @case ('remind') {
        <button
          type="button"
          [class]="actionClass"
          [disabled]="reminded() || busy()"
          (click)="remind.emit(it)"
        >
          {{ (reminded() ? 'annual.actions.reminded' : it.action.label_key) | transloco }}
        </button>
      }
      @case ('plan') {
        @if (canPlan()) {
          <button type="button" [class]="planClass" (click)="plan.emit(it)">
            {{ it.action.label_key | transloco }}
          </button>
        } @else if (link(); as l) {
          <!-- No tasks:write: plan it in the module itself. -->
          <a [class]="actionClass" [routerLink]="l.path" [queryParams]="l.queryParams">{{
            'annual.actions.open' | transloco
          }}</a>
        }
      }
      @default {
        @if (link(); as l) {
          <a [class]="actionClass" [routerLink]="l.path" [queryParams]="l.queryParams">{{
            it.action.label_key | transloco
          }}</a>
        }
      }
    }
  `,
})
export class AnnualItemAction {
  readonly item = input.required<YearItem>();
  readonly canPlan = input(false);
  readonly reminded = input(false);
  readonly busy = input(false);
  readonly remind = output<YearItem>();
  readonly plan = output<YearItem>();

  protected readonly actionClass = ACTION;
  protected readonly planClass = PLAN;
  protected readonly link = computed(() => internalLink(this.item().action.url));
}
