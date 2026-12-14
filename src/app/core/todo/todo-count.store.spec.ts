import { provideZonelessChangeDetection, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { AuthService } from '../auth/auth.service';
import { LanguageService } from '../i18n/language.service';
import { SelectedOrgService } from '../org/selected-org.service';
import { TodoApi } from './todo-api';
import { TODO_POLL_INTERVAL_MS, TodoCountStore } from './todo-count.store';
import { makeCounts } from './todo.testing';

describe('TodoCountStore', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    TestBed.resetTestingModule();
    vi.useRealTimers();
  });

  function setup(orgId: string | null = 'org-1') {
    const org = signal<string | null>(orgId);
    let open = 5;
    const api = {
      count: vi.fn(),
      list: vi.fn(() =>
        of({ counts: makeCounts({ mine: open, all: 9, overdue: 1, suggestions: 3 }) }),
      ),
    };
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        { provide: TodoApi, useValue: api },
        { provide: AuthService, useValue: { isAuthenticated: signal(true) } },
        { provide: SelectedOrgService, useValue: { currentOrgId: org } },
        { provide: LanguageService, useValue: { active: signal('nb') } },
      ],
    });
    const store = TestBed.inject(TodoCountStore);
    TestBed.tick();
    return { store, api, org, setOpen: (n: number) => (open = n) };
  }

  it('loads the count for the selected org', () => {
    const { store, api } = setup();
    expect(api.list).toHaveBeenCalledWith('org-1', 'all', 'nb', { limit: 1 });
    expect(store.count()?.mine_open).toBe(5);
    expect(store.count()?.open).toBe(6);
  });

  it('polls, and refreshes on window focus', () => {
    const { store, api, setOpen } = setup();
    setOpen(7);
    vi.advanceTimersByTime(TODO_POLL_INTERVAL_MS);
    expect(store.count()?.mine_open).toBe(7);
    setOpen(2);
    window.dispatchEvent(new Event('focus'));
    expect(store.count()?.mine_open).toBe(2);
    expect(api.list).toHaveBeenCalledTimes(3);
  });

  it('takes the counts of a list read', () => {
    const { store } = setup();
    store.setFromList(makeCounts({ mine: 11, all: 40, overdue: 4 }));
    expect(store.count()).toEqual({
      mine_open: 11,
      overdue: 4,
      waiting: 1,
      messages: 4,
      total: 40,
      open: 40 - makeCounts().suggestions,
    });
  });

  it('does nothing without an org, and starts over on an org switch', () => {
    const { store, api, org } = setup(null);
    expect(api.list).not.toHaveBeenCalled();
    expect(store.count()).toBeNull();
    org.set('org-2');
    TestBed.tick();
    expect(api.list).toHaveBeenCalledWith('org-2', 'all', 'nb', { limit: 1 });
  });
});
