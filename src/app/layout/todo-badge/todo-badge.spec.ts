import { provideZonelessChangeDetection, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { TodoCountStore } from '../../core/todo/todo-count.store';
import { TodoCount } from '../../core/todo/todo.models';
import { TodoBadge, todoBadge } from './todo-badge';

describe('TodoBadge', () => {
  function setup(count: TodoCount | null) {
    const value = signal<TodoCount | null>(count);
    TestBed.configureTestingModule({
      imports: [TodoBadge, TranslocoTestingModule.forRoot({ langs: { en: {} } })],
      providers: [
        provideZonelessChangeDetection(),
        provideRouter([]),
        { provide: TodoCountStore, useValue: { count: value } },
      ],
    });
    const fixture = TestBed.createComponent(TodoBadge);
    fixture.detectChanges();
    return { el: fixture.nativeElement as HTMLElement, value, fixture };
  }

  it('formats the count', () => {
    expect(todoBadge(0)).toBe('');
    expect(todoBadge(null)).toBe('');
    expect(todoBadge(13)).toBe('13');
    expect(todoBadge(140)).toBe('99+');
  });

  it('links to Å gjøre with my open count', () => {
    const { el } = setup({
      mine_open: 13,
      overdue: 0,
      waiting: 9,
      messages: 40,
      total: 52,
      open: 13,
    });
    const link = el.querySelector('[data-testid="todo-badge"]')!;
    expect(link.getAttribute('href')).toBe('/todo');
    expect(link.getAttribute('aria-label')).toContain('todo.badge.labelCount');
    const count = el.querySelector('[data-testid="todo-badge-count"]')!;
    expect(count.textContent?.trim()).toBe('13');
    expect(count.className).toContain('bg-accent');
  });

  it('turns red when something is overdue, and hides the count at zero', async () => {
    const { el, value, fixture } = setup({
      mine_open: 2,
      overdue: 1,
      waiting: 0,
      messages: 0,
      total: 2,
      open: 2,
    });
    expect(el.querySelector('[data-testid="todo-badge-count"]')!.className).toContain('bg-fail');
    value.set({ mine_open: 0, overdue: 0, waiting: 0, messages: 0, total: 0, open: 0 });
    await fixture.whenStable();
    expect(el.querySelector('[data-testid="todo-badge-count"]')).toBeNull();
    expect(el.querySelector('[data-testid="todo-badge"]')!.getAttribute('aria-label')).toMatch(
      /todo\.badge\.label$/,
    );
  });
});
