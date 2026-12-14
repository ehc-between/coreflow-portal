import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { provideSharedScope } from '../../core/i18n/shared-scope';
import { TodoCountStore } from '../../core/todo/todo-count.store';
import { Icon } from '../../shared/ui/icon/icon';

/** The badge text: "99+" above 99, empty at zero. */
export function todoBadge(count: number | null | undefined): string {
  if (!count || count <= 0) return '';
  return count > 99 ? '99+' : String(count);
}

/**
 * "Å gjøre N" in the header (docs/prototype/simple-start-spec.md "Header"): opens `/todo`.
 * N is the open count without suggestions (`TodoCountStore.count().open`, the same number as
 * the greeting, the "Alle" chip and "Se alle N"; polled, refreshed on focus and after actions). Below `sm` only the icon and the count show.
 */
@Component({
  selector: 'app-todo-badge',
  imports: [RouterLink, RouterLinkActive, TranslocoPipe, Icon],
  viewProviders: [provideSharedScope('todo')],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <a
      routerLink="/todo"
      routerLinkActive="bg-accent-soft text-accent"
      #rla="routerLinkActive"
      [attr.aria-current]="rla.isActive ? 'page' : null"
      data-testid="todo-badge"
      [attr.aria-label]="
        count() > 0
          ? ('todo.badge.labelCount' | transloco: { count: count() })
          : ('todo.badge.label' | transloco)
      "
      class="relative flex h-10 items-center gap-1.5 rounded-tile px-2 text-ui font-semibold whitespace-nowrap text-fg hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none sm:px-2.5"
    >
      <app-icon name="checkcircle" [size]="19" />
      <span class="hidden sm:inline" aria-hidden="true">{{ 'todo.badge.label' | transloco }}</span>
      @if (text()) {
        <span
          data-testid="todo-badge-count"
          aria-hidden="true"
          class="flex h-[20px] min-w-[20px] items-center justify-center rounded-full px-1.5 text-[11px] leading-none font-bold tabular-nums"
          [class]="overdue() ? 'bg-fail text-white' : 'bg-accent text-white'"
          >{{ text() }}</span
        >
      }
    </a>
  `,
})
export class TodoBadge {
  private readonly store = inject(TodoCountStore);

  protected readonly count = computed(() => this.store.count()?.open ?? 0);
  protected readonly overdue = computed(() => (this.store.count()?.overdue ?? 0) > 0);
  protected readonly text = computed(() => todoBadge(this.count()));
}
