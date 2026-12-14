import { ChangeDetectionStrategy, Component, computed } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { provideSharedScope } from '../../core/i18n/shared-scope';
import { lazyChatStore } from '../../shared/chat/chat-access';
import { Icon } from '../../shared/ui/icon/icon';
import { todoBadge } from './todo-badge';

/**
 * The small chat icon beside "Å gjøre" (the inbox's Meldinger tab moved here): opens `/chat`,
 * with the unread count from `ChatStore` (client-side; not part of the to-do feed). Hidden
 * while chat is off or not usable for the caller.
 */
@Component({
  selector: 'app-chat-button',
  imports: [RouterLink, TranslocoPipe, Icon],
  viewProviders: [provideSharedScope('todo')],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'contents' },
  template: `
    @if (on()) {
      <a
        routerLink="/chat"
        data-testid="chat-button"
        [attr.aria-label]="
          unread() > 0
            ? ('todo.badge.chatCount' | transloco: { count: unread() })
            : ('todo.badge.chat' | transloco)
        "
        class="relative flex h-10 w-10 items-center justify-center rounded-tile text-fg-muted hover:bg-surface-2 hover:text-fg focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
      >
        <app-icon name="comment" [size]="19" />
        @if (text()) {
          <span
            data-testid="chat-badge"
            aria-hidden="true"
            class="absolute top-1 right-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full border-2 border-surface bg-accent px-1 text-[10px] leading-none font-bold text-white"
            >{{ text() }}</span
          >
        }
      </a>
    }
  `,
})
export class ChatButton {
  private readonly chat = lazyChatStore();

  protected readonly on = computed(() => this.chat()?.available() ?? false);
  protected readonly unread = computed(() => (this.on() ? (this.chat()?.unreadBadge() ?? 0) : 0));
  protected readonly text = computed(() => todoBadge(this.unread()));
}
