import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { Icon } from '../icon/icon';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

/** The base classes of every button (and of a link that looks like one). */
export const BUTTON_BASE =
  'inline-flex items-center justify-center gap-2 rounded-tile border font-sans font-semibold whitespace-nowrap transition-colors';

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'h-8 px-3 text-ui',
  md: 'h-9 px-4 text-ui',
  lg: 'h-11 px-5 text-card',
};

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary: 'border-transparent bg-accent text-on-accent hover:bg-accent-2',
  secondary: 'border-border bg-surface text-fg hover:border-border-strong hover:bg-surface-2',
  ghost: 'border-transparent bg-transparent text-fg-muted hover:bg-surface-2 hover:text-fg',
  danger: 'border-transparent bg-fail text-on-fail hover:opacity-90',
};

/**
 * The classes of a button look, for an `<a routerLink>` that must look like a button
 * (a task item's one action, "Åpne"): one source for the hierarchy primary › secondary ›
 * ghost (docs/ux-guide.md §2.8).
 */
export function buttonClasses(
  variant: ButtonVariant = 'secondary',
  size: ButtonSize = 'md',
): string {
  return `${BUTTON_BASE} ${SIZE_CLASSES[size]} ${VARIANT_CLASSES[variant]}`;
}

/**
 * Design-system button. Renders a native <button>; consumers project label/icon
 * content. `loading` disables the button and swaps in a pulsing spark glyph.
 */
@Component({
  selector: 'app-button',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button
      [type]="type()"
      [disabled]="disabled() || loading()"
      class="inline-flex items-center justify-center gap-2 rounded-tile border font-sans font-semibold whitespace-nowrap transition-colors disabled:cursor-not-allowed disabled:opacity-60"
      [class]="classes()"
      [class.w-full]="full()"
    >
      @if (loading()) {
        <span class="animate-cf-pulse inline-flex"
          ><app-icon name="spark" [size]="iconSize()"
        /></span>
      }
      <ng-content />
    </button>
  `,
})
export class Button {
  readonly variant = input<ButtonVariant>('primary');
  readonly size = input<ButtonSize>('md');
  readonly type = input<'button' | 'submit' | 'reset'>('button');
  readonly disabled = input(false);
  readonly loading = input(false);
  readonly full = input(false);

  protected readonly classes = computed(
    () => `${SIZE_CLASSES[this.size()]} ${VARIANT_CLASSES[this.variant()]}`,
  );

  protected readonly iconSize = computed(() => (this.size() === 'lg' ? 18 : 15));
}
