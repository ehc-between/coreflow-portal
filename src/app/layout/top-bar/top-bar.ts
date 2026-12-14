import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  HostListener,
  afterNextRender,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { provideSharedScope } from '../../core/i18n/shared-scope';
import { NotificationService } from '../../core/notifications/notification.service';
import { RequirementsVisibilityService } from '../../core/shell/requirements-visibility.service';
import { CommandPaletteService } from '../../features/command-palette/command-palette.service';
import { Icon } from '../../shared/ui/icon/icon';
import { AccountMenu } from '../account-menu/account-menu';
import { ChatButton } from '../todo-badge/chat-button';
import { TodoBadge } from '../todo-badge/todo-badge';
import { TopMenu } from '../top-menu/top-menu';

/**
 * The top bar: ✦ CoreFlow (to Oversikt; the company name lives in the account menu), the
 * top menu (areas that follow the org's standards), and on the right the "Vis krav"
 * switch, search (Ctrl/Cmd K), "Å gjøre N" (to /todo), the chat icon and the account menu.
 *
 * One row while the menu fits beside the logo (below 420px the wordmark hides so the logo,
 * the icons, the badge and the avatar never wrap into a second row). When it does not, the menu moves to its
 * own row under the logo (`stacked`), never into an overflow menu; with the menu on the
 * first row "Vis krav" shows as an icon + switch (label as tooltip).
 */
@Component({
  selector: 'app-top-bar',
  imports: [RouterLink, TranslocoPipe, Icon, AccountMenu, ChatButton, TodoBadge, TopMenu],
  viewProviders: [provideSharedScope('shell')],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block flex-none' },
  template: `
    <header class="sticky top-0 z-[6] border-b border-border bg-surface" data-testid="top-bar">
      <div
        #bar
        class="mx-auto flex max-w-[1240px] flex-wrap items-center gap-x-2 gap-y-1 py-2 pr-[max(16px,env(safe-area-inset-right))] pl-[max(16px,env(safe-area-inset-left))] sm:gap-x-4 lg:py-2.5"
      >
        <a
          #brand
          routerLink="/home"
          data-testid="brand"
          class="flex flex-none items-center gap-2 rounded-tile py-1 focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
          [attr.aria-label]="'ui.shell.home' | transloco"
        >
          <span
            class="grid h-7 w-7 flex-none place-items-center rounded-lg bg-accent text-[15px] text-white"
            aria-hidden="true"
            >✦</span
          >
          <!-- Below 420px only the mark: logo, search, Å gjøre, chat and avatar stay on one row. -->
          <span
            class="hidden font-display text-[18px] leading-tight font-bold whitespace-nowrap text-fg min-[420px]:inline"
            >CoreFlow</span
          >
        </a>

        <app-top-menu
          [stacked]="stacked()"
          [class]="stacked() ? 'order-last -mx-2 basis-full pb-0.5' : 'min-w-0 flex-1'"
          (rendered)="measure()"
        />

        <div #right class="ml-auto flex flex-none flex-nowrap items-center gap-1 sm:gap-2.5">
          <span
            class="flex items-center gap-1.5 text-meta whitespace-nowrap text-fg-muted"
            [title]="'shell.showRequirements.label' | transloco"
          >
            <span [class]="stacked() ? 'hidden sm:inline' : 'hidden'" id="show-req-label">{{
              'shell.showRequirements.label' | transloco
            }}</span>
            @if (!stacked()) {
              <app-icon name="iso" [size]="17" aria-hidden="true" />
            }
            <button
              type="button"
              role="switch"
              data-testid="show-req-switch"
              [attr.aria-checked]="req.on()"
              [attr.aria-label]="'shell.showRequirements.aria' | transloco"
              (click)="toggleRequirements()"
              class="relative h-5 w-[34px] flex-none rounded-full transition-colors focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:outline-none motion-reduce:transition-none"
              [class]="req.on() ? 'bg-accent' : 'bg-border-strong'"
            >
              <span
                class="absolute top-0.5 left-0.5 h-4 w-4 rounded-full bg-white shadow-sm transition-transform motion-reduce:transition-none"
                [class.translate-x-[14px]]="req.on()"
              ></span>
            </button>
          </span>

          <button
            type="button"
            (click)="palette.show()"
            data-testid="search-icon"
            [attr.aria-label]="'ui.shell.searchShortcut' | transloco: { shortcut: shortcutLabel }"
            [title]="'ui.shell.searchShortcut' | transloco: { shortcut: shortcutLabel }"
            aria-keyshortcuts="Control+K Meta+K"
            class="flex h-10 w-10 items-center justify-center rounded-tile text-fg-muted hover:bg-surface-2 hover:text-fg focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
          >
            <app-icon name="search" [size]="19" />
          </button>

          <!-- Slot for "Å gjøre" (badge N, docs/prototype/simple-start-spec.md "Header"). -->
          <app-todo-badge />

          <app-chat-button />
          <app-account-menu />
        </div>
      </div>
    </header>
  `,
})
export class TopBar {
  protected readonly palette = inject(CommandPaletteService);
  private readonly bar = viewChild.required<ElementRef<HTMLElement>>('bar');
  private readonly brand = viewChild.required<ElementRef<HTMLElement>>('brand');
  private readonly right = viewChild.required<ElementRef<HTMLElement>>('right');
  private readonly menu = viewChild.required(TopMenu);

  /** The menu does not fit beside the logo: it sits on its own row under it. */
  protected readonly stacked = signal(false);
  protected readonly req = inject(RequirementsVisibilityService);
  private readonly toasts = inject(NotificationService);

  private readonly apple = isApplePlatform();
  protected readonly shortcutLabel = this.apple ? '⌘K' : 'Ctrl+K';

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      if (typeof ResizeObserver !== 'function') return;
      const observer = new ResizeObserver(() => this.measure());
      observer.observe(this.bar().nativeElement);
      // The right cluster grows when the Å gjøre count arrives: measure again then too.
      observer.observe(this.right().nativeElement);
      destroyRef.onDestroy(() => observer.disconnect());
    });
  }

  /** Whether the area row fits on the first row, beside the logo and the right cluster. */
  protected measure(): void {
    const bar = this.bar().nativeElement;
    const needed = this.menu().naturalWidth();
    if (!bar.clientWidth || !needed) return;
    const style = getComputedStyle(bar);
    const pad = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight);
    const gap = parseFloat(style.columnGap) || 0;
    const available =
      bar.clientWidth -
      pad -
      this.brand().nativeElement.offsetWidth -
      this.right().nativeElement.offsetWidth -
      2 * gap;
    this.stacked.set(needed > available);
  }

  protected toggleRequirements(): void {
    this.req.toggle();
    this.toasts.info(this.req.on() ? 'ui.showRequirements.on' : 'ui.showRequirements.off');
  }

  @HostListener('document:keydown', ['$event'])
  protected onKeydown(event: KeyboardEvent): void {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      this.palette.toggle();
    }
  }
}

function isApplePlatform(): boolean {
  const nav = globalThis.navigator as
    | (Navigator & { userAgentData?: { platform?: string } })
    | undefined;
  const platform = nav?.userAgentData?.platform ?? nav?.platform ?? '';
  return /mac|iphone|ipad/i.test(platform);
}
