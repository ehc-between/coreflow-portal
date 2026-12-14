import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/**
 * A GHS pictogram as a small red diamond with its code ("GHS02"); no external
 * images. `label` (the pictogram's name) is the accessible name and the tooltip.
 */
@Component({
  selector: 'app-ghs-badge',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'inline-flex' },
  template: `
    <span
      class="relative inline-flex items-center justify-center"
      [style.width.px]="box()"
      [style.height.px]="box()"
      role="img"
      [attr.aria-label]="label() || code()"
      [attr.title]="label() || code()"
      data-testid="ghs-badge"
    >
      <span
        class="absolute inset-[15%] rotate-45 rounded-[2px] border-2 border-fail bg-white"
        aria-hidden="true"
      ></span>
      <span
        class="relative font-mono leading-none font-bold text-fail"
        [style.font-size.px]="size() === 'lg' ? 10 : 7"
        aria-hidden="true"
        >{{ code() }}</span
      >
    </span>
  `,
})
export class GhsBadge {
  /** `GHS01` … `GHS09`. */
  readonly code = input.required<string>();
  readonly label = input<string | null | undefined>(null);
  readonly size = input<'sm' | 'lg'>('sm');

  protected readonly box = computed(() => (this.size() === 'lg' ? 48 : 30));
}
