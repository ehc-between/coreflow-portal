import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { LocalDuePipe } from '../../locale/locale-pipes';
import { Icon } from '../icon/icon';
import { StatusBadge } from '../status-badge/status-badge';
import { ToneMeaning } from '../tones';

/** What the date of a task means: its deadline, or the next time it is due (recurring). */
export type TaskDateKind = 'due' | 'next';

/**
 * The status · owner · next date line of a task page or a task item
 * (docs/ux-guide.md §2.8). In a page header it goes in the `[meta]` slot:
 *
 *   <app-task-meta meta status="in_progress" owner="Kari Nordmann" due="2027-01-12" />
 *
 * Every part is optional. Overdue is amber **and** says "Forfalt" (colour is never the
 * only signal); done shows "Fullført" instead of the date. `ownerRequired` shows
 * "Mangler ansvarlig" when there is no owner (an incomplete task), instead of nothing.
 */
@Component({
  selector: 'app-task-meta',
  imports: [TranslocoPipe, LocalDuePipe, Icon, StatusBadge],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'inline-flex min-w-0', 'data-testid': 'task-meta' },
  template: `
    <span class="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-meta text-fg-muted">
      @if (status()) {
        <app-status-badge
          [meaning]="statusMeaning()"
          [value]="status()"
          [labelKey]="statusLabelKey()"
          [plain]="plain()"
          data-testid="task-meta-status"
        />
      }
      @if (owner()) {
        <span class="min-w-0 truncate" data-testid="task-meta-owner">{{
          'ui.task.owner' | transloco: { name: owner() }
        }}</span>
      } @else if (ownerRequired()) {
        <span class="font-semibold text-warn-ink" data-testid="task-meta-no-owner">{{
          'ui.task.noOwner' | transloco
        }}</span>
      }
      @if (done()) {
        <span
          class="inline-flex items-center gap-1 font-semibold text-pass-ink"
          data-testid="task-meta-done"
          ><app-icon name="checkcircle" [size]="13" />{{ 'ui.task.done' | transloco }}</span
        >
      } @else if (due()) {
        <span
          class="inline-flex items-center gap-1 whitespace-nowrap"
          [class]="overdue() ? 'font-semibold text-warn-ink' : ''"
          data-testid="task-meta-due"
          [attr.data-overdue]="overdue() ? 'true' : null"
        >
          @if (overdue()) {
            <app-icon name="alert" [size]="13" />
          }
          {{ dateKey() | transloco: { date: (due() | localDue) } }}</span
        >
      } @else if (dueRequired()) {
        <span data-testid="task-meta-no-due">{{ 'ui.task.noDue' | transloco }}</span>
      }
    </span>
  `,
})
export class TaskMeta {
  /** A workflow value (`in_progress`), shown with `app-status-badge`. */
  readonly status = input<string | null | undefined>(null);
  readonly statusMeaning = input<ToneMeaning>('lifecycle');
  readonly statusLabelKey = input<string | null | undefined>(null);
  /** Show the plain status word (Åpen / Pågår / Forfalt / Lukket). */
  readonly plain = input(false);
  /** The owner's display name. */
  readonly owner = input<string | null | undefined>(null);
  /** Say "Mangler ansvarlig" when there is no owner. */
  readonly ownerRequired = input(false);
  /** ISO date (or date-time) of the deadline / next occurrence. */
  readonly due = input<string | null | undefined>(null);
  readonly dueKind = input<TaskDateKind>('due');
  /** Say "Ingen frist" when there is no date. */
  readonly dueRequired = input(false);
  readonly overdue = input(false);
  readonly done = input(false);

  protected readonly dateKey = computed(() =>
    this.overdue() ? 'ui.task.overdue' : this.dueKind() === 'next' ? 'ui.task.next' : 'ui.task.due',
  );
}
