import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { SelectedOrgService } from '../../core/org/selected-org.service';
import { AssigneeIn } from '../../core/tasks/task.models';
import { RecordPageContext } from '../kit/record-page-context';
import { LocalizedTitlePipe } from '../i18n/localized-title.pipe';
import { LocalDayPipe } from '../locale/locale-pipes';
import { Badge } from '../ui/badge/badge';
import { Button } from '../ui/button/button';
import { Icon } from '../ui/icon/icon';
import { SlideOver } from '../ui/slide-over/slide-over';
import { AssigneeLabel } from './assignee-label';
import { TaskForm, TaskFormResult, TaskFormValue } from './task-form';
import { provideSharedScope } from '../../core/i18n/shared-scope';
import { RecordTasksStore } from './record-tasks-store';
import { taskPriorityKey, taskPriorityTone, taskStatusKey, taskStatusTone } from './task-display';

/**
 * The tasks on one record (deviation, risk, audit …), for record detail pages:
 * open tasks first with a tick box to complete them, a quick-add line, a full
 * form in a side panel, and closed tasks behind a toggle. Reads need
 * `tasks:read` (and read access to the record); `canCreate` should reflect the
 * caller's edit right on the record plus `tasks:write`.
 *
 * On a record page (inside `app-record-detail-layout`) the tasks of the page's own
 * record live in the layout's {@link RecordTasksStore}, shared with the aside's
 * "Oppgaver" card (one request; completing in either place updates both).
 *
 *   <app-entity-tasks entityType="deviation" [entityId]="id" [canCreate]="canEdit()" />
 */
@Component({
  selector: 'app-entity-tasks',
  imports: [
    RouterLink,
    TranslocoPipe,
    LocalDayPipe,
    LocalizedTitlePipe,
    Badge,
    Button,
    Icon,
    SlideOver,
    AssigneeLabel,
    TaskForm,
  ],
  viewProviders: [provideSharedScope('tasks')],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="flex flex-col gap-3" [attr.aria-label]="'tasks.entity.title' | transloco">
      <div class="flex items-center gap-2">
        <h3 class="font-display text-[15px] font-bold text-fg">
          {{ 'tasks.entity.title' | transloco }}
        </h3>
        @if (store().state() === 'ready') {
          <app-badge tone="neutral">{{ store().openTasks().length }}</app-badge>
        }
      </div>

      @if (store().state() === 'loading') {
        <p class="text-[13px] text-fg-muted">{{ 'tasks.common.loading' | transloco }}</p>
      } @else if (store().state() === 'error') {
        <p class="text-[13px] text-fail">{{ 'tasks.common.loadFailed' | transloco }}</p>
      } @else if (store().state() === 'ready') {
        @if (store().openTasks().length === 0) {
          <p class="text-[13px] text-fg-muted">{{ 'tasks.entity.empty' | transloco }}</p>
        } @else {
          <ul class="divide-y divide-border rounded-card border border-border bg-surface">
            @for (task of store().openTasks(); track task.id) {
              <li class="flex items-center gap-3 px-3 py-2.5" [class.bg-fail-soft]="task.overdue">
                <input
                  type="checkbox"
                  class="h-4 w-4 flex-none"
                  [checked]="store().busyId() === task.id"
                  [disabled]="store().busyId() === task.id"
                  [attr.aria-label]="
                    'tasks.entity.complete' | transloco: { title: (task | localizedTitle) }
                  "
                  (change)="store().complete(task)"
                />
                <a
                  [routerLink]="['/tasks', task.id]"
                  class="min-w-0 flex-1 truncate text-[13.5px] font-semibold text-fg hover:underline"
                >
                  {{ task | localizedTitle }}
                </a>
                <span class="hidden text-[12.5px] text-fg-muted sm:inline-flex">
                  <app-assignee-label [assignee]="task.assignee" />
                </span>
                @if (task.priority === 'high' || task.priority === 'urgent') {
                  <app-badge [tone]="priorityTone(task.priority)">
                    {{ priorityKey(task.priority) | transloco }}
                  </app-badge>
                }
                @if (task.status !== 'open') {
                  <app-badge [tone]="statusTone(task.status)">
                    {{ statusKey(task.status) | transloco }}
                  </app-badge>
                }
                <span
                  class="w-[96px] flex-none text-right text-[12.5px]"
                  [class.text-fail]="task.overdue"
                  [class.font-semibold]="task.overdue"
                  [class.text-fg-muted]="!task.overdue"
                >
                  {{ task.due_at | localDay }}
                </span>
              </li>
            }
          </ul>
        }

        @if (canCreate()) {
          <form
            class="flex flex-wrap items-center gap-2"
            (submit)="$event.preventDefault(); quickAdd()"
          >
            <input
              type="text"
              maxlength="255"
              class="h-9 min-w-0 flex-1 rounded-tile border border-border bg-bg px-3 text-[13.5px]"
              [attr.aria-label]="'tasks.entity.quickAddLabel' | transloco"
              [placeholder]="'tasks.entity.quickAddPlaceholder' | transloco"
              [value]="quickTitle()"
              [disabled]="adding()"
              (input)="quickTitle.set($any($event.target).value)"
            />
            <app-button
              size="sm"
              type="submit"
              [disabled]="!quickTitle().trim()"
              [loading]="adding()"
            >
              {{ 'tasks.entity.add' | transloco }}
            </app-button>
            <app-button size="sm" variant="ghost" (click)="formOpen.set(true)">
              {{ 'tasks.entity.moreOptions' | transloco }}
            </app-button>
          </form>
        }

        @if (store().closedTasks().length) {
          <button
            type="button"
            class="self-start text-[12.5px] font-semibold text-accent hover:underline"
            [attr.aria-expanded]="showClosed()"
            (click)="showClosed.set(!showClosed())"
          >
            {{
              (showClosed() ? 'tasks.entity.hideClosed' : 'tasks.entity.showClosed')
                | transloco: { count: store().closedTasks().length }
            }}
          </button>
          @if (showClosed()) {
            <ul class="divide-y divide-border rounded-card border border-border bg-surface">
              @for (task of store().closedTasks(); track task.id) {
                <li class="flex items-center gap-3 px-3 py-2">
                  <app-icon
                    [name]="task.status === 'done' ? 'checkcircle' : 'x'"
                    [size]="15"
                    class="flex-none text-fg-subtle"
                  />
                  <a
                    [routerLink]="['/tasks', task.id]"
                    class="min-w-0 flex-1 truncate text-[13px] text-fg-muted line-through hover:underline"
                  >
                    {{ task | localizedTitle }}
                  </a>
                  <app-badge [tone]="statusTone(task.status)">
                    {{ statusKey(task.status) | transloco }}
                  </app-badge>
                </li>
              }
            </ul>
          }
        }
      }
    </section>

    <app-slide-over
      [open]="formOpen()"
      [title]="'tasks.new.title' | transloco"
      [closeLabel]="'tasks.common.close' | transloco"
      [width]="560"
      (closed)="formOpen.set(false)"
    >
      @if (formOpen()) {
        <app-task-form
          [value]="formValue()"
          (saved)="onSaved($event)"
          (cancelled)="formOpen.set(false)"
        />
      }
    </app-slide-over>
  `,
})
export class EntityTasks {
  private readonly selectedOrg = inject(SelectedOrgService);
  private readonly page = inject(RecordPageContext, { optional: true });
  private readonly shared = inject(RecordTasksStore, { optional: true });
  private readonly local = new RecordTasksStore();

  readonly entityType = input.required<string>();
  readonly entityId = input.required<string>();
  readonly canCreate = input(false);
  readonly defaultAssignee = input<AssigneeIn | null>(null);
  /** Shown in the full form as "Linked to …". */
  readonly entityLabel = input<string | null>(null);

  protected readonly statusKey = taskStatusKey;
  protected readonly statusTone = taskStatusTone;
  protected readonly priorityKey = taskPriorityKey;
  protected readonly priorityTone = taskPriorityTone;

  /** The page's shared store when this lists the page's own record, else a local one. */
  protected readonly store = signal<RecordTasksStore>(this.local);
  protected readonly showClosed = signal(false);
  protected readonly quickTitle = signal('');
  protected readonly adding = signal(false);
  protected readonly formOpen = signal(false);
  protected readonly formValue = computed<TaskFormValue>(() => ({
    entityType: this.entityType(),
    entityId: this.entityId(),
    entityLabel: this.entityLabel(),
    assignee: this.defaultAssignee(),
  }));

  constructor() {
    effect(() => {
      const orgId = this.selectedOrg.currentOrgId();
      const entityType = this.entityType();
      const entityId = this.entityId();
      const pageType = this.page?.entityType() ?? '';
      const pageId = this.page?.entityId() ?? '';
      untracked(() => {
        if (this.shared && this.page) {
          if (!pageId) {
            return; // the layout has not said which record the page shows yet
          }
          if (pageType === entityType && pageId === entityId) {
            this.store.set(this.shared);
            this.shared.ensure(orgId, entityType, entityId);
            return;
          }
        }
        this.store.set(this.local);
        this.local.load(orgId, entityType, entityId);
      });
    });
    // Hand the aside what it needs to offer "+ Ny oppgave" for this record.
    effect(() => {
      const store = this.store();
      const canCreate = this.canCreate();
      const value = this.formValue();
      untracked(() => {
        store.canCreate.set(canCreate);
        store.formValue.set(value);
      });
    });
  }

  protected quickAdd(): void {
    const title = this.quickTitle().trim();
    if (!title || this.adding()) {
      return;
    }
    this.adding.set(true);
    this.store().create({ title, assignee: this.defaultAssignee() }, (ok) => {
      this.adding.set(false);
      if (ok) {
        this.quickTitle.set('');
      }
    });
  }

  protected onSaved(result: TaskFormResult): void {
    this.formOpen.set(false);
    if (result.task) {
      this.store().replace(result.task);
    }
  }
}

export { sortTasks } from './record-tasks-store';
