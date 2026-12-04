import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { Subscription } from 'rxjs';
import { NotificationService } from '../../core/notifications/notification.service';
import { taskErrorKey } from '../../core/tasks/task-errors';
import { CreateTaskRequest, Task } from '../../core/tasks/task.models';
import { TasksApi } from '../../core/tasks/tasks-api';
import { isClosedStatus } from './task-display';
import { TaskFormValue } from './task-form';

/** Tasks fetched per record (the API's page cap). */
export const RECORD_TASKS_LIMIT = 200;

export type RecordTasksState = 'idle' | 'loading' | 'error' | 'ready';

/**
 * The tasks of one record, shared by the record page's Tasks tab
 * (`app-entity-tasks`) and the aside's "Oppgaver" card (`app-record-tasks-card`).
 *
 * `app-record-detail-layout` provides one per page; the tab claims it for the page's
 * record (one list request) and the aside reads the same signals, so completing a
 * task in either place updates both. Outside a record page `app-entity-tasks` makes
 * its own instance.
 */
@Injectable()
export class RecordTasksStore {
  private readonly api = inject(TasksApi);
  private readonly notifications = inject(NotificationService);

  /** `org:type:id` of the loaded record, or null while nobody has claimed the store. */
  readonly key = signal<string | null>(null);
  readonly state = signal<RecordTasksState>('idle');
  readonly tasks = signal<readonly Task[]>([]);
  readonly openTasks = computed(() => this.tasks().filter((t) => !isClosedStatus(t.status)));
  readonly closedTasks = computed(() => this.tasks().filter((t) => isClosedStatus(t.status)));
  readonly doneCount = computed(() => this.tasks().filter((t) => t.status === 'done').length);
  /** Whether the user may add tasks to the record (set by the Tasks tab). */
  readonly canCreate = signal(false);
  /** The create form's defaults for this record (set by the Tasks tab). */
  readonly formValue = signal<TaskFormValue>({});
  /** A task whose completion is on its way to the server. */
  readonly busyId = signal<string | null>(null);

  private orgId: string | null = null;
  private entityType = '';
  private entityId = '';
  private request = new Subscription();

  constructor() {
    inject(DestroyRef).onDestroy(() => this.request.unsubscribe());
  }

  /** Load the record's tasks unless they are already loaded (or loading). */
  ensure(orgId: string | null, entityType: string, entityId: string): void {
    const key = orgId && entityType && entityId ? `${orgId}:${entityType}:${entityId}` : null;
    if (key && key === this.key() && this.state() !== 'error') {
      return;
    }
    this.load(orgId, entityType, entityId);
  }

  load(orgId: string | null, entityType: string, entityId: string, spinner = true): void {
    this.request.unsubscribe();
    this.orgId = orgId;
    this.entityType = entityType;
    this.entityId = entityId;
    if (!orgId || !entityType || !entityId) {
      this.key.set(null);
      this.state.set('idle');
      return;
    }
    this.key.set(`${orgId}:${entityType}:${entityId}`);
    if (spinner) {
      this.state.set('loading');
    }
    this.request = this.api
      .list(orgId, {
        entity_type: entityType,
        entity_id: entityId,
        sort: 'due_at',
        limit: RECORD_TASKS_LIMIT,
      })
      .subscribe({
        next: (page) => {
          this.tasks.set(sortTasks(page.items));
          this.state.set('ready');
        },
        error: () => this.state.set('error'),
      });
  }

  /** Create a task on the record (quick add). Resolves to whether it worked. */
  create(body: Omit<CreateTaskRequest, 'entity_type' | 'entity_id'>, done: (ok: boolean) => void) {
    if (!this.orgId) {
      done(false);
      return;
    }
    this.api
      .create(this.orgId, { ...body, entity_type: this.entityType, entity_id: this.entityId })
      .subscribe({
        next: (task) => {
          this.replace(task);
          done(true);
        },
        error: (error: unknown) => {
          this.notifications.error(taskErrorKey(error));
          done(false);
        },
      });
  }

  /**
   * Mark a task done: the row leaves the open list at once (optimistic), the toast
   * offers "Angre" (reopen); a failure puts the row back.
   */
  complete(task: Task): void {
    const orgId = this.orgId;
    if (!orgId || this.busyId()) {
      return;
    }
    this.busyId.set(task.id);
    this.replace({ ...task, status: 'done' });
    this.api.complete(orgId, task.id).subscribe({
      next: (done) => {
        this.busyId.set(null);
        this.replace(done);
        this.notifications.success('tasks.notices.completed', undefined, {
          label: 'tasks.notices.undo',
          run: () => this.reopen(done),
        });
        // A recurring task may have spawned its next occurrence.
        if (done.recurrence_id) {
          this.load(orgId, this.entityType, this.entityId, false);
        }
      },
      error: (error: unknown) => {
        this.busyId.set(null);
        this.replace(task);
        this.notifications.error(taskErrorKey(error));
      },
    });
  }

  /** Undo of a completion. */
  reopen(task: Task): void {
    if (!this.orgId) {
      return;
    }
    this.api.reopen(this.orgId, task.id).subscribe({
      next: (open) => {
        this.replace(open);
        this.notifications.success('tasks.notices.reopened');
      },
      error: (error: unknown) => this.notifications.error(taskErrorKey(error)),
    });
  }

  /** Put a created or changed task into the list. */
  replace(task: Task): void {
    this.tasks.update((tasks) => {
      const exists = tasks.some((t) => t.id === task.id);
      return sortTasks(exists ? tasks.map((t) => (t.id === task.id ? task : t)) : [...tasks, task]);
    });
  }
}

/** Soonest due first, undated last, then by title. */
export function sortTasks(tasks: readonly Task[]): Task[] {
  return [...tasks].sort((a, b) => {
    const ad = a.due_at ?? '￿';
    const bd = b.due_at ?? '￿';
    return ad === bd ? a.title.localeCompare(b.title) : ad < bd ? -1 : 1;
  });
}
