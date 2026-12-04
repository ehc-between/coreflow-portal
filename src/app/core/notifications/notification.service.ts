import { Injectable, signal } from '@angular/core';

export type NotificationLevel = 'success' | 'info' | 'warning' | 'error';

export interface AppNotification {
  readonly id: number;
  readonly level: NotificationLevel;
  /** i18n key (preferred) or literal text to display. */
  readonly message: string;
  /** Optional interpolation params for the i18n key. */
  readonly params?: Record<string, unknown>;
  /** Optional next step shown as a link in the toast ("Åpne oppgaven"). */
  readonly action?: NotificationAction;
}

/**
 * A toast's next step: a router link with an i18n label. Use it when the thing the
 * user just made or finished is not on screen (e.g. a task created into another tab)
 * or when there is an obvious next item ("Neste å bekrefte").
 */
export interface NotificationAction {
  /** i18n key of the link text. */
  readonly label: string;
  /** Router URL (may carry a query string), e.g. `/tasks/<id>` or `/my-work?tab=review`. */
  readonly link?: string;
  /**
   * Instead of a link: run this when the user picks the action (e.g. "Angre" after
   * completing a task). The toast closes first.
   */
  readonly run?: () => void;
}

/**
 * Tiny signal-based notification store. Components (e.g. a toast container in
 * the layout) read `notifications()` and render them; anything in the app can
 * push messages. Messages are i18n keys by convention so the UI translates them.
 */
@Injectable({ providedIn: 'root' })
export class NotificationService {
  private readonly _notifications = signal<readonly AppNotification[]>([]);
  /** Read-only view of the current notifications. */
  readonly notifications = this._notifications.asReadonly();

  private nextId = 1;

  success(message: string, params?: Record<string, unknown>, action?: NotificationAction): void {
    this.push('success', message, params, action);
  }

  info(message: string, params?: Record<string, unknown>, action?: NotificationAction): void {
    this.push('info', message, params, action);
  }

  warning(message: string, params?: Record<string, unknown>, action?: NotificationAction): void {
    this.push('warning', message, params, action);
  }

  error(message: string, params?: Record<string, unknown>, action?: NotificationAction): void {
    this.push('error', message, params, action);
  }

  dismiss(id: number): void {
    this._notifications.update((list) => list.filter((n) => n.id !== id));
  }

  clear(): void {
    this._notifications.set([]);
  }

  private push(
    level: NotificationLevel,
    message: string,
    params?: Record<string, unknown>,
    action?: NotificationAction,
  ): void {
    const notification: AppNotification = {
      id: this.nextId++,
      level,
      message,
      params,
      ...(action ? { action } : {}),
    };
    this._notifications.update((list) => [...list, notification]);
  }
}
