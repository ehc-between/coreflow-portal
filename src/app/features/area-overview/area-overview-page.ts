import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { Router } from '@angular/router';
import { AreaDef, AreaKey, cleanPath } from '../../layout/areas';
import { MenuAreas } from '../../layout/menu-areas';
import { EmptyState } from '../../shared/ui/empty-state/empty-state';
import { PageHeader } from '../../shared/ui/page-header/page-header';
import { HubTile } from '../company/hub-kit/hub-data';
import { PAGE } from '../company/hub-kit/hub-styles';
import { HubTiles } from '../company/hub-kit/hub-tiles';

/** An area's dropdown items as hub cards; a kept item says "Beholdt" on its card. */
export function areaTiles(
  area: AreaDef | null,
  parse: (url: string) => URLSearchParams,
): HubTile[] {
  return (area?.items ?? []).map((i) => {
    const query = Object.fromEntries(parse(i.path));
    return {
      key: i.key,
      labelKey: i.labelKey,
      hintKey: i.hintKey,
      count: null,
      link: cleanPath(i.path),
      query: Object.keys(query).length ? query : undefined,
      status: i.kept ? { tone: 'info' as const, key: 'nav.areas.keptHint' } : undefined,
    };
  });
}

/**
 * The overview page of an area without a hub of its own (Sikkerhet, `/security`): the
 * area's menu items as cards, from the same `MenuAreas` as the top menu, so the page and
 * the dropdown always show the same doors. The route passes the area key as data.
 */
@Component({
  selector: 'app-area-overview-page',
  imports: [EmptyState, HubTiles, PageHeader],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div [class]="page" data-testid="area-overview" [attr.data-area]="area()">
      <app-page-header [titleKey]="titleKey()" [descriptionKey]="introKey()" />
      @if (tiles().length) {
        <app-hub-tiles [tiles]="tiles()" />
      } @else {
        <app-empty-state icon="grid" titleKey="nav.areas.empty" />
      }
    </div>
  `,
})
export class AreaOverviewPage {
  private readonly menu = inject(MenuAreas);
  private readonly router = inject(Router);
  protected readonly page = PAGE;

  /** Route data `area`. */
  readonly area = input.required<AreaKey>();

  protected readonly titleKey = computed(() => `nav.areas.${this.area()}.label`);
  protected readonly introKey = computed(() => `nav.areas.${this.area()}.intro`);
  protected readonly tiles = computed(() =>
    areaTiles(this.menu.area(this.area()), (url) => {
      const tree = this.router.parseUrl(url);
      return new URLSearchParams(tree.queryParams as Record<string, string>);
    }),
  );
}
