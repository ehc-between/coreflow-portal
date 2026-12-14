import { Injectable, inject } from '@angular/core';
import { InboxService } from '../../core/notifications/inbox.service';
import { NotificationService } from '../../core/notifications/notification.service';
import { SelectedOrgService } from '../../core/org/selected-org.service';
import { TodoApi } from '../../core/todo/todo-api';
import { TodoCountStore } from '../../core/todo/todo-count.store';
import { HomeApi } from '../dashboard/data/home-api';
import { TodoRow } from './todo-format';

export interface TodoActCallbacks {
  /** The command started: hide the row (optimistic) / show it busy. */
  readonly started?: (row: TodoRow) => void;
  /** The API answered: re-read what is on screen. */
  readonly changed: () => void;
  /** The command failed: show the row again. */
  readonly failed?: (row: TodoRow) => void;
}

/**
 * Runs the one-click actions of Å gjøre rows for the page and Oversikt: `POST /todo/{id}/act`
 * with a toast ("Angre" when the API returns an undo, i.e. a completed task), suggestion
 * dismissals (`POST /next-actions/{key}/dismiss`), and the badge / inbox refresh afterwards.
 */
@Injectable({ providedIn: 'root' })
export class TodoActions {
  private readonly api = inject(TodoApi);
  private readonly homeApi = inject(HomeApi);
  private readonly countStore = inject(TodoCountStore);
  private readonly inbox = inject(InboxService);
  private readonly selectedOrg = inject(SelectedOrgService);
  private readonly toasts = inject(NotificationService);

  run(row: TodoRow, cb: TodoActCallbacks): void {
    const orgId = this.selectedOrg.currentOrgId();
    const command = row.action.command;
    if (!orgId || !command) return;
    cb.started?.(row);
    this.api.act(orgId, row.id, command).subscribe({
      next: (res) => {
        const undo = res.undo;
        this.toasts.success(
          `todo.toasts.${command}`,
          undefined,
          undo
            ? {
                label: 'todo.actions.undo',
                run: () =>
                  this.run(
                    { ...row, id: res.item.id, action: { ...row.action, command: undo.command } },
                    { changed: cb.changed },
                  ),
              }
            : undefined,
        );
        if (row.item.source === 'notification') this.inbox.refresh();
        this.countStore.refresh();
        cb.changed();
      },
      error: () => {
        cb.failed?.(row);
        this.toasts.error('todo.toasts.failed');
      },
    });
  }

  dismiss(row: TodoRow, days: number | null, cb: TodoActCallbacks): void {
    const orgId = this.selectedOrg.currentOrgId();
    if (!orgId || !row.dismissKey) return;
    cb.started?.(row);
    this.homeApi.dismiss(orgId, row.dismissKey, days ?? undefined).subscribe({
      next: () => {
        if (days) this.toasts.info('todo.toasts.snoozed', { days });
        else this.toasts.info('todo.toasts.hidden');
        this.countStore.refresh();
        cb.changed();
      },
      error: () => {
        cb.failed?.(row);
        this.toasts.error('todo.toasts.dismissFailed');
      },
    });
  }
}
