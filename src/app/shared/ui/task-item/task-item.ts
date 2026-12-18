import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { buttonClasses } from '../button/button';
import { TaskDateKind, TaskMeta } from '../task-meta/task-meta';

/**
 * One task in a task list (docs/ux-guide.md §2.8 "Task page"): what it is, why it
 * matters, who owns it, when it is due, and ONE clear action.
 *
 *   <div role="list" class="rounded-card border border-border bg-surface">
 *     <app-task-item title="Gjennomfør vernerunde" [link]="['/hse/safety-rounds', r.id]"
 *         why="Arbeidsmiljøloven krever jevnlig kartlegging" owner="Kari Nordmann"
 *         due="2027-01-12" [overdue]="r.overdue"
 *         actionLabelKey="start.tasks.start" [actionLink]="['/hse/safety-rounds', r.id]">
 *       <app-status-badge status meaning="lifecycle" [value]="r.status" />
 *     </app-task-item>
 *   </div>
 *
 * Slots: `[status]` (a badge after the title) and `[action]` (your own single button,
 * instead of `actionLabelKey`). The built-in action is a link (`actionLink`) or a button
 * that emits `(action)`; it is secondary unless `actionPrimary` (use primary for at most
 * one item, the most urgent). Done items show "Fullført" and no action. Unlike
 * `app-record-row` (a register row where the whole row is the link), the title and the
 * action are separate targets, so the action is never hidden inside a clickable row.
 * Stacks at 375 px: the action moves under the text.
 */
@Component({
  selector: 'app-task-item',
  imports: [RouterLink, TranslocoPipe, TaskMeta],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block', role: 'listitem' },
  template: `
    <div
      class="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-border px-4 py-3"
      data-testid="task-item"
      [attr.data-state]="state()"
    >
      <div class="min-w-0 flex-1 basis-[min(100%,280px)]">
        <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
          @if (link(); as target) {
            <a
              [routerLink]="target"
              [queryParams]="queryParams()"
              class="min-w-0 rounded-tile text-body font-semibold [overflow-wrap:anywhere] hover:underline"
              [class]="done() ? 'text-fg-muted' : 'text-fg'"
              data-testid="task-item-title"
              >{{ title() }}</a
            >
          } @else {
            <span
              class="min-w-0 text-body font-semibold [overflow-wrap:anywhere]"
              [class]="done() ? 'text-fg-muted' : 'text-fg'"
              data-testid="task-item-title"
              >{{ title() }}</span
            >
          }
          <ng-content select="[status]" />
        </div>
        @if (why()) {
          <p class="mt-0.5 text-meta text-fg-muted" data-testid="task-item-why">
            <span class="sr-only">{{ 'ui.task.why' | transloco }}: </span>{{ why() }}
          </p>
        }
        <app-task-meta
          class="mt-1"
          [owner]="owner()"
          [ownerRequired]="ownerRequired()"
          [due]="due()"
          [dueKind]="dueKind()"
          [dueRequired]="dueRequired()"
          [overdue]="overdue() && !done()"
          [done]="done()"
        />
      </div>
      @if (!done()) {
        <div class="flex flex-none items-center gap-2 empty:hidden" data-testid="task-item-action">
          <ng-content select="[action]" />
          @if (actionLabelKey(); as key) {
            @if (actionLink(); as target) {
              <a
                [routerLink]="target"
                [queryParams]="actionQueryParams()"
                [class]="actionClasses()"
                >{{ key | transloco: actionLabelParams() }}</a
              >
            } @else {
              <button type="button" [class]="actionClasses()" (click)="action.emit()">
                {{ key | transloco: actionLabelParams() }}
              </button>
            }
          }
        </div>
      }
    </div>
  `,
})
export class TaskItem {
  /** What: the task, in plain words ("Gjennomfør vernerunde"). */
  readonly title = input.required<string>();
  /** Where the task lives (its record or page). */
  readonly link = input<string | readonly unknown[] | null | undefined>(null);
  readonly queryParams = input<Record<string, unknown> | null | undefined>(null);
  /** Why it matters: one short line (the requirement or the consequence). */
  readonly why = input<string | null | undefined>(null);
  /** Who: the owner's display name. */
  readonly owner = input<string | null | undefined>(null);
  /** Say "Mangler ansvarlig" when there is no owner (an incomplete task). */
  readonly ownerRequired = input(true);
  /** When: ISO date of the deadline or the next occurrence. */
  readonly due = input<string | null | undefined>(null);
  readonly dueKind = input<TaskDateKind>('due');
  /** Say "Ingen frist" when there is no date. */
  readonly dueRequired = input(false);
  readonly overdue = input(false);
  readonly done = input(false);

  /** The one action: its label (an i18n key). */
  readonly actionLabelKey = input<string | null | undefined>(null);
  readonly actionLabelParams = input<Record<string, unknown> | undefined>(undefined);
  /** Route of the action; without it the action is a button that emits `(action)`. */
  readonly actionLink = input<string | readonly unknown[] | null | undefined>(null);
  readonly actionQueryParams = input<Record<string, unknown> | null | undefined>(null);
  /** Draw the action as the page's primary (the single most urgent task only). */
  readonly actionPrimary = input(false);
  readonly action = output<void>();

  /** `done` · `overdue` · `incomplete` (no owner) · `open`, for styling and tests. */
  protected readonly state = computed(() => {
    if (this.done()) return 'done';
    if (this.overdue()) return 'overdue';
    if (this.ownerRequired() && !this.owner()) return 'incomplete';
    return 'open';
  });

  protected readonly actionClasses = computed(() =>
    buttonClasses(this.actionPrimary() ? 'primary' : 'secondary', 'sm'),
  );
}
