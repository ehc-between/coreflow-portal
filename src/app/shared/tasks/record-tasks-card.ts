import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { provideSharedScope } from '../../core/i18n/shared-scope';
import { LanguageService } from '../../core/i18n/language.service';
import { roleLabel } from '../../core/org/roles';
import { SelectedOrgService } from '../../core/org/selected-org.service';
import { Task } from '../../core/tasks/task.models';
import { LocalizedTitlePipe } from '../i18n/localized-title.pipe';
import { LocalDuePipe } from '../locale/locale-pipes';
import { Avatar } from '../ui/avatar/avatar';
import { SlideOver } from '../ui/slide-over/slide-over';
import { RecordTasksStore } from './record-tasks-store';
import { TaskForm, TaskFormResult } from './task-form';

/** Open tasks listed in the aside before "Se alle oppgaver (N)". */
export const ASIDE_TASKS_TOP = 5;

/**
 * "Oppgaver" in a record page's aside (owner decision 2026-12-04: tasks instead of
 * "Koblet til"): the record's open tasks, soonest due first, at most
 * {@link ASIDE_TASKS_TOP} rows (tick box to complete, title → the task, assignee
 * initials, due date; overdue in the warning colour), "Se alle oppgaver (N)" → the
 * Tasks tab, how many are done, and "+ Ny oppgave" (the Tasks tab's create form).
 *
 * Reads the page's {@link RecordTasksStore}, which the Tasks tab (`app-entity-tasks`)
 * claims and loads: no request of its own, and nothing renders on pages without a
 * Tasks tab, while loading, after an error (e.g. no `tasks:read`) or without
 * `tasks:read`.
 */
@Component({
  selector: 'app-record-tasks-card',
  imports: [
    RouterLink,
    TranslocoPipe,
    LocalizedTitlePipe,
    LocalDuePipe,
    Avatar,
    SlideOver,
    TaskForm,
  ],
  viewProviders: [provideSharedScope('tasks')],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (visible()) {
      <section
        [attr.aria-labelledby]="headingId"
        data-testid="record-tasks"
        [class]="
          variant() === 'card'
            ? 'rounded-card border border-border bg-surface p-4 shadow-card'
            : 'block'
        "
      >
        <div class="flex items-baseline gap-2">
          <h2 [id]="headingId" class="font-display text-ui font-bold text-fg">
            {{ 'tasks.aside.title' | transloco }}
          </h2>
          @if (store.openTasks().length > 0) {
            <span
              class="rounded-full bg-surface-2 px-1.5 text-micro font-semibold text-fg-muted"
              data-testid="record-tasks-count"
              >{{ store.openTasks().length }}</span
            >
          }
          @if (store.doneCount() > 0) {
            <span class="ml-auto text-micro text-fg-subtle" data-testid="record-tasks-done">
              {{ 'tasks.aside.done' | transloco: { count: store.doneCount() } }}
            </span>
          }
        </div>

        @if (store.openTasks().length === 0) {
          <p class="mt-2 text-meta text-fg-muted" data-testid="record-tasks-empty">
            {{ 'tasks.aside.empty' | transloco }}
          </p>
        } @else {
          <ul class="mt-2 flex flex-col gap-1.5">
            @for (task of shown(); track task.id) {
              <li class="flex min-w-0 items-center gap-2" data-testid="record-tasks-row">
                <input
                  type="checkbox"
                  class="h-4 w-4 flex-none accent-accent"
                  [checked]="false"
                  [disabled]="!!store.busyId()"
                  [attr.aria-label]="
                    'tasks.entity.complete' | transloco: { title: (task | localizedTitle) }
                  "
                  (change)="store.complete(task)"
                />
                <a
                  [routerLink]="['/tasks', task.id]"
                  [title]="task | localizedTitle"
                  class="min-w-0 flex-1 truncate text-meta font-semibold text-fg hover:text-accent hover:underline"
                  >{{ task | localizedTitle }}</a
                >
                @if (assigneeName(task); as name) {
                  <app-avatar
                    size="sm"
                    [name]="name"
                    [gradient]="false"
                    [title]="name"
                    class="flex-none [&>span]:h-5 [&>span]:w-5 [&>span]:text-[10px]"
                  />
                }
                @if (task.due_at) {
                  <span
                    class="flex-none text-micro whitespace-nowrap"
                    [class]="task.overdue ? 'font-semibold text-warn-ink' : 'text-fg-muted'"
                    [attr.data-overdue]="task.overdue ? '' : null"
                    >{{ task.due_at | localDue }}</span
                  >
                }
              </li>
            }
          </ul>
        }

        <div class="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
          @if (store.openTasks().length > shown().length) {
            <button
              type="button"
              class="inline-flex min-h-6 items-center gap-1 text-meta font-semibold text-accent hover:underline"
              data-testid="record-tasks-all"
              (click)="showAll.emit()"
            >
              {{ 'tasks.aside.showAll' | transloco: { count: store.openTasks().length } }}
              <span aria-hidden="true">→</span>
            </button>
          }
          @if (store.canCreate()) {
            <button
              type="button"
              class="inline-flex min-h-6 items-center text-meta font-semibold text-accent hover:underline"
              data-testid="record-tasks-new"
              (click)="formOpen.set(true)"
            >
              {{ 'tasks.aside.new' | transloco }}
            </button>
          }
        </div>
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
            [value]="store.formValue()"
            (saved)="onSaved($event)"
            (cancelled)="formOpen.set(false)"
          />
        }
      </app-slide-over>
    }
  `,
})
export class RecordTasksCard {
  protected readonly store = inject(RecordTasksStore);
  private readonly selectedOrg = inject(SelectedOrgService);
  private readonly language = inject(LanguageService);

  /** `section`: a part of the record page's "Oppfølging" card; `card`: its own card. */
  readonly variant = input<'card' | 'section'>('section');
  /** "Se alle oppgaver": open the Tasks tab. */
  readonly showAll = output<void>();

  protected readonly headingId = `cf-record-tasks-${Math.random().toString(36).slice(2, 9)}`;
  protected readonly formOpen = signal(false);

  protected readonly visible = computed(
    () =>
      !!this.store.key() &&
      this.store.state() === 'ready' &&
      (this.selectedOrg.currentOrg()?.permissions ?? []).includes('tasks:read'),
  );

  protected readonly shown = computed(() => this.store.openTasks().slice(0, ASIDE_TASKS_TOP));

  /** The name behind the assignee's initials (people, roles, departments), or null. */
  protected assigneeName(task: Task): string | null {
    const a = task.assignee;
    if (!a) {
      return null;
    }
    if (a.type === 'role') {
      const roles = a.name ? [{ key: a.value, name: a.name }] : [];
      return roleLabel((key) => this.language.translate(key), a.value, roles);
    }
    return a.name || a.value;
  }

  protected onSaved(result: TaskFormResult): void {
    this.formOpen.set(false);
    if (result.task) {
      this.store.replace(result.task);
    }
  }
}
