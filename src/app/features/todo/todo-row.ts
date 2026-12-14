import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { Badge } from '../../shared/ui/badge/badge';
import { Icon } from '../../shared/ui/icon/icon';
import { MenuItem, OverflowMenu } from '../../shared/ui/overflow-menu/overflow-menu';
import { TodoRow } from './todo-format';

const DUE_TONE: Record<string, string> = {
  fail: 'text-fail-ink',
  warn: 'text-warn-ink',
  muted: 'text-fg-muted',
};

/** Days "Skjul" hides a suggestion for. */
export const SNOOZE_DAYS = 7;

/**
 * One Å gjøre row (the page, Oversikt's card): type chip + due label, title (links to the
 * record), why line + who, and ONE action button (primary when overdue or waiting on the
 * caller). Suggestions get "Skjul i 7 dager" / "Ikke vis igjen". Strings: scope `todo`.
 */
@Component({
  selector: 'app-todo-row',
  imports: [RouterLink, TranslocoPipe, Badge, Icon, MenuItem, OverflowMenu],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class:
      'flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-border px-4 py-3 first:border-t-0',
    role: 'listitem',
    'data-testid': 'todo-row',
    '[attr.data-type]': 'row().item.type',
  },
  template: `
    @let r = row();
    <div class="min-w-0 flex-1 basis-64">
      <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
        <app-badge size="sm" [tone]="r.typeTone" data-testid="todo-type">{{
          r.typeKey | transloco
        }}</app-badge>
        @if (r.due; as due) {
          <span
            class="text-meta font-semibold"
            [class]="dueTone[due.tone]"
            data-testid="todo-due"
            >{{ due.text }}</span
          >
        }
        @if (doneAt()) {
          <span class="text-meta text-pass-ink">{{
            'todo.done.at' | transloco: { time: doneAt() }
          }}</span>
        }
      </div>
      @if (r.link; as link) {
        <a
          [routerLink]="link.path"
          [queryParams]="link.query"
          class="mt-1 block font-semibold text-fg [overflow-wrap:anywhere] hover:underline focus-visible:outline-2 focus-visible:outline-accent"
          [class.line-through]="r.item.done"
          data-testid="todo-title"
        >
          @if (r.code) {
            <span class="font-normal text-fg-muted">{{ r.code }} ·</span>
          }
          {{ r.title }}
        </a>
      } @else {
        <b
          class="mt-1 block font-semibold text-fg [overflow-wrap:anywhere]"
          data-testid="todo-title"
          >{{ r.title }}</b
        >
      }
      @if (r.why || r.who) {
        <p class="text-ui text-fg-muted" data-testid="todo-why">
          {{ r.why }}
          @if (r.why && r.who) {
            <span class="mx-1" aria-hidden="true">·</span>
          }
          @if (r.who) {
            <span data-testid="todo-who">{{ r.who }}</span>
          }
        </p>
      }
    </div>
    <div class="ml-auto flex flex-none items-center gap-1">
      @if (r.action.command) {
        <button
          type="button"
          class="inline-flex h-8 items-center gap-1.5 rounded-tile px-3 text-ui font-semibold whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-wait disabled:opacity-60"
          [class]="r.action.primary ? primaryClass : secondaryClass"
          [disabled]="busy()"
          data-testid="todo-action"
          (click)="act.emit(r)"
        >
          @if (busy()) {
            <span class="animate-cf-pulse inline-flex"><app-icon name="spark" [size]="14" /></span>
          }
          {{ r.action.labelKey | transloco }}<span class="sr-only">: {{ r.title }}</span>
        </button>
      } @else if (r.action.link; as link) {
        <a
          [routerLink]="link.path"
          [queryParams]="link.query"
          class="inline-flex h-8 items-center rounded-tile px-3 text-ui font-semibold whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          [class]="r.action.primary ? primaryClass : secondaryClass"
          data-testid="todo-action"
          >{{ r.action.labelKey | transloco }}<span class="sr-only">: {{ r.title }}</span></a
        >
      }
      @if (r.dismissKey) {
        <app-overflow-menu [iconOnly]="true" labelKey="todo.menu.label">
          <button appMenuItem type="button" (click)="dismiss.emit({ row: r, days: snoozeDays })">
            <app-icon name="clock" [size]="15" />
            {{ 'todo.menu.snooze' | transloco: { days: snoozeDays } }}
          </button>
          <button appMenuItem type="button" (click)="dismiss.emit({ row: r, days: null })">
            <app-icon name="x" [size]="15" />
            {{ 'todo.menu.hide' | transloco }}
          </button>
        </app-overflow-menu>
      }
    </div>
  `,
})
export class TodoRowView {
  readonly row = input.required<TodoRow>();
  readonly busy = input(false);
  /** "10:32" for rows of the done-today list. */
  readonly doneAt = input<string | null>(null);

  readonly act = output<TodoRow>();
  readonly dismiss = output<{ row: TodoRow; days: number | null }>();

  protected readonly dueTone = DUE_TONE;
  protected readonly snoozeDays = SNOOZE_DAYS;
  protected readonly primaryClass =
    'border border-transparent bg-accent text-white hover:bg-accent-2';
  protected readonly secondaryClass =
    'border border-border bg-surface text-fg hover:border-border-strong hover:bg-surface-2';
}
