import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { of } from 'rxjs';
import {
  NotificationAction,
  NotificationService,
} from '../../core/notifications/notification.service';
import { Task } from '../../core/tasks/task.models';
import { TasksApi } from '../../core/tasks/tasks-api';
import { EntityTasks } from '../tasks/entity-tasks';
import { makeTask, taskTestingProviders } from '../tasks/tasks.testing';
import { KIT_ORG, configureKit, tick } from './kit.testing';
import { RecordDetailLayout, RecordTab } from './record-detail-layout';

async function render(fixture: ComponentFixture<unknown>) {
  fixture.detectChanges();
  await fixture.whenStable();
  await tick(0);
  fixture.detectChanges();
}

@Component({
  imports: [RecordDetailLayout, EntityTasks],
  template: `
    <app-record-detail-layout
      entityType="deviation"
      entityId="d1"
      title="Leak"
      [anatomy]="true"
      [tabs]="tabs()"
      [canEdit]="true"
    >
      <p>The details</p>
      @if (tabs().includes('tasks')) {
        <div tasks data-testid="tasks-tab">
          <app-entity-tasks entityType="deviation" entityId="d1" [canCreate]="true" />
        </div>
      }
    </app-record-detail-layout>
  `,
})
class Host {
  readonly tabs = signal<readonly RecordTab[]>(['details', 'related', 'tasks']);
}

const day = (n: number) => `2026-12-${String(n).padStart(2, '0')}T23:59:59`;

function setup(tasks: Task[], permissions = ['tasks:read', 'tasks:write']) {
  const done = (t: Task) => ({ ...t, status: 'done' as const });
  const api = {
    list: vi.fn(() => of({ items: tasks, total: tasks.length })),
    complete: vi.fn((_org: string, id: string) => of(done(tasks.find((t) => t.id === id)!))),
    reopen: vi.fn((_org: string, id: string) => of(tasks.find((t) => t.id === id)!)),
    create: vi.fn(),
  };
  const toasts = { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() };
  // The task stubs minus their org (configureKit's org carries the permissions).
  const stubs = taskTestingProviders().providers.slice(1);
  configureKit(Host, {
    permissions,
    providers: [
      ...stubs,
      { provide: TasksApi, useValue: api },
      { provide: NotificationService, useValue: toasts },
    ],
  });
  const fixture = TestBed.createComponent(Host);
  const el = fixture.nativeElement as HTMLElement;
  const aside = () => el.querySelector<HTMLElement>('[data-testid="record-tasks"]');
  const asideTitles = () =>
    [...(aside()?.querySelectorAll('[data-testid="record-tasks-row"] a') ?? [])].map((a) =>
      a.textContent?.trim(),
    );
  const tabTitles = () =>
    [...el.querySelectorAll('[data-testid="tasks-tab"] ul:first-of-type a')].map((a) =>
      a.textContent?.trim(),
    );
  return { fixture, el, api, toasts, aside, asideTitles, tabTitles };
}

describe('Record aside: tasks instead of connections (owner decision 2026-12-04)', () => {
  it('lists the open tasks next to the record from the Tasks tab’s single request', async () => {
    const tasks = [
      ...[1, 2, 3, 4, 5, 6].map((n) =>
        makeTask({ id: `t${n}`, title: `Task ${n}`, due_at: day(n + 10) }),
      ),
      makeTask({
        id: 'late',
        title: 'Overdue one',
        due_at: day(1),
        overdue: true,
        assignee: { type: 'user', value: 'u-1', name: 'Ada Lovelace' },
      }),
      makeTask({ id: 'd1', title: 'Done one', status: 'done' }),
      makeTask({ id: 'd2', title: 'Done two', status: 'done' }),
    ];
    const { fixture, el, api, aside, asideTitles, tabTitles } = setup(tasks);
    await render(fixture);

    expect(api.list).toHaveBeenCalledTimes(1);
    expect(el.querySelector('[data-testid="connections-panel"]')).toBeNull();
    const card = el.querySelector('[data-testid="record-follow-up"]')!;
    expect(card.contains(aside())).toBe(true);
    // Soonest due first, five rows at most, then "Se alle oppgaver (7)".
    expect(asideTitles()).toEqual(['Overdue one', 'Task 1', 'Task 2', 'Task 3', 'Task 4']);
    expect(tabTitles()).toHaveLength(7);
    expect(aside()!.querySelector('[data-testid="record-tasks-count"]')?.textContent?.trim()).toBe(
      '7',
    );
    expect(aside()!.querySelector('[data-testid="record-tasks-done"]')).not.toBeNull();
    const first = aside()!.querySelector('[data-testid="record-tasks-row"]')!;
    expect(first.querySelector('a')?.getAttribute('href')).toBe('/tasks/late');
    expect(first.querySelector('a')?.getAttribute('title')).toBe('Overdue one');
    expect(first.querySelector('app-avatar')?.textContent?.trim()).toBe('AL');
    expect(first.querySelector('[data-overdue]')).not.toBeNull();
    expect(aside()!.querySelector('[data-testid="record-tasks-new"]')).not.toBeNull();

    aside()!.querySelector<HTMLElement>('[data-testid="record-tasks-all"]')!.click();
    await render(fixture);
    expect(TestBed.inject(Router).url).toBe('/?tab=tasks');
    expect(api.list).toHaveBeenCalledTimes(1);
  });

  it('completing a task in the aside updates the Tasks tab too, with undo', async () => {
    const tasks = [
      makeTask({ id: 'a', title: 'First', due_at: day(5) }),
      makeTask({ id: 'b', title: 'Second', due_at: day(6) }),
    ];
    const { fixture, api, toasts, aside, asideTitles, tabTitles } = setup(tasks);
    await render(fixture);
    expect(tabTitles()).toEqual(['First', 'Second']);

    aside()!
      .querySelector<HTMLInputElement>('input[type="checkbox"]')!
      .dispatchEvent(new Event('change'));
    await render(fixture);
    expect(api.complete).toHaveBeenCalledWith(KIT_ORG, 'a');
    expect(asideTitles()).toEqual(['Second']);
    expect(tabTitles()).toEqual(['Second']);
    const action = toasts.success.mock.calls[0][2] as NotificationAction;
    expect(action.label).toBe('tasks.notices.undo');

    action.run!();
    await render(fixture);
    expect(api.reopen).toHaveBeenCalledWith(KIT_ORG, 'a');
    expect(asideTitles()).toEqual(['First', 'Second']);
    expect(tabTitles()).toEqual(['First', 'Second']);
  });

  it('shows one muted line and "+ Ny oppgave" without open tasks', async () => {
    const { fixture, aside, asideTitles } = setup([
      makeTask({ id: 'x', title: 'Done', status: 'done' }),
    ]);
    await render(fixture);
    expect(asideTitles()).toEqual([]);
    expect(aside()!.querySelector('[data-testid="record-tasks-empty"]')).not.toBeNull();
    expect(aside()!.querySelector('[data-testid="record-tasks-new"]')).not.toBeNull();
    expect(aside()!.querySelector('[data-testid="record-tasks-all"]')).toBeNull();
  });

  it('hides the card without tasks:read', async () => {
    const { fixture, aside } = setup([makeTask({ id: 'a', title: 'First' })], []);
    await render(fixture);
    expect(aside()).toBeNull();
  });

  it('hides the card on pages without a Tasks tab', async () => {
    const { fixture, api, aside } = setup([makeTask({ id: 'a', title: 'First' })]);
    fixture.componentInstance.tabs.set(['details', 'related']);
    await render(fixture);
    expect(api.list).not.toHaveBeenCalled();
    expect(aside()).toBeNull();
  });
});
