import { DOCUMENT, DestroyRef, Injectable, effect, inject, signal, untracked } from '@angular/core';
import { Subscription } from 'rxjs';
import { AuthService } from '../auth/auth.service';
import { LanguageService } from '../i18n/language.service';
import { SelectedOrgService } from '../org/selected-org.service';
import { TodoApi } from './todo-api';
import { TodoCount, TodoCounts, openTodoCount } from './todo.models';

/** How often the badge count refreshes while the tab is visible (the inbox's poll). */
export const TODO_POLL_INTERVAL_MS = 60_000;

/**
 * The header badge's count for the selected org: the counts of a one-row read of the feed
 * (`GET /todo?limit=1`, the same cached feed as `/todo/count`, but with the suggestions
 * count, so the badge shows `all - suggestions` like the greeting, the "Alle" chip and
 * "Se alle N"). Polls every minute
 * while signed in and the tab is visible, refreshes when the window gets focus again or
 * the tab becomes visible, on org switch, and whenever someone calls `refresh()` (after
 * an action on the Å gjøre page or Oversikt). A failed read keeps the last count.
 */
@Injectable({ providedIn: 'root' })
export class TodoCountStore {
  private readonly api = inject(TodoApi);
  private readonly auth = inject(AuthService);
  private readonly selectedOrg = inject(SelectedOrgService);
  private readonly document = inject(DOCUMENT);
  private readonly language = inject(LanguageService);

  private readonly _count = signal<TodoCount | null>(null);
  /** The last count for the selected org (null until loaded). */
  readonly count = this._count.asReadonly();

  private orgId: string | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private sub: Subscription | null = null;

  constructor() {
    effect(() => {
      const orgId = this.auth.isAuthenticated() ? this.selectedOrg.currentOrgId() : null;
      untracked(() => this.activate(orgId));
    });
    const onVisible = (): void => {
      if (this.document.hidden) {
        this.stopTimer();
      } else if (this.orgId) {
        this.refresh();
        this.startTimer();
      }
    };
    const onFocus = (): void => this.refresh();
    this.document.addEventListener('visibilitychange', onVisible);
    this.document.defaultView?.addEventListener('focus', onFocus);
    inject(DestroyRef).onDestroy(() => {
      this.document.removeEventListener('visibilitychange', onVisible);
      this.document.defaultView?.removeEventListener('focus', onFocus);
      this.activate(null);
    });
  }

  /** Re-read the count now (no-op without an org). */
  refresh(): void {
    const orgId = this.orgId;
    if (!orgId) return;
    this.sub?.unsubscribe();
    this.sub = this.api.list(orgId, 'all', this.language.active(), { limit: 1 }).subscribe({
      next: (list) => {
        if (this.orgId === orgId) this.setFromList(list.counts);
      },
      error: () => undefined,
    });
  }

  /** Take the fresher counts of a list response (same cached feed) without another request. */
  setFromList(counts: TodoCounts): void {
    if (!this.orgId) return;
    this._count.set({
      mine_open: counts.mine,
      overdue: counts.overdue,
      waiting: counts.waiting,
      messages: counts.messages,
      total: counts.all,
      open: openTodoCount(counts),
    });
  }

  private activate(orgId: string | null): void {
    if (orgId === this.orgId) return;
    this.stopTimer();
    this.sub?.unsubscribe();
    this.orgId = orgId;
    this._count.set(null);
    if (orgId && !this.document.hidden) {
      this.refresh();
      this.startTimer();
    }
  }

  private startTimer(): void {
    this.stopTimer();
    this.timer = setInterval(() => this.refresh(), TODO_POLL_INTERVAL_MS);
  }

  private stopTimer(): void {
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }
}
