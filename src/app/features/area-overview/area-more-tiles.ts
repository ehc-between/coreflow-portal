import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { Router } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { AreaKey } from '../../layout/areas';
import { MenuAreas } from '../../layout/menu-areas';
import { HubTiles } from '../company/hub-kit/hub-tiles';
import { areaTiles } from './area-overview-page';

/**
 * "Flere sider" on an area's own hub page: the area's items (from `layout/areas.ts`, with
 * the same package rules and "Beholdt" as the menu) that the hub has no card of its own
 * for, typically the overview-only items the dropdown leaves out. Hidden when none of the
 * given keys is visible to the user.
 */
@Component({
  selector: 'app-area-more-tiles',
  imports: [HubTiles, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    @if (tiles().length) {
      <section class="mt-[22px]" data-testid="area-more" [attr.data-area]="area()">
        <h2 class="mb-3.5 font-display text-section font-semibold text-fg">
          {{ 'nav.areas.moreHeading' | transloco }}
        </h2>
        <app-hub-tiles [tiles]="tiles()" />
      </section>
    }
  `,
})
export class AreaMoreTiles {
  private readonly menu = inject(MenuAreas);
  private readonly router = inject(Router);

  readonly area = input.required<AreaKey>();
  /** The item keys to show (in this order), when visible. */
  readonly keys = input.required<readonly string[]>();

  protected readonly tiles = computed(() => {
    const area = this.menu.area(this.area());
    const items = this.keys()
      .map((k) => area?.items.find((i) => i.key === k))
      .filter((i) => !!i);
    return areaTiles(area ? { ...area, items } : null, (url) => {
      const tree = this.router.parseUrl(url);
      return new URLSearchParams(tree.queryParams as Record<string, string>);
    });
  });
}
