import { Injectable, Signal, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  NavigationCancel,
  NavigationCancellationCode,
  NavigationEnd,
  Router,
} from '@angular/router';
import { filter, map, scan } from 'rxjs';
import { AREAS, AreaDef, activeAreaKey, cleanPath } from './areas';

/** The area crumb of the current page: the area's label and its overview route. */
export interface AreaCrumb {
  readonly labelKey: string;
  readonly link: string;
}

/**
 * Wayfinding (docs/ux-guide.md §2.8 and §8): which top-menu area the current URL belongs
 * to, derived from area membership in `areas.ts` (longest prefix wins, like the menu's
 * highlight). `app-page-header` puts it in front of the page's own breadcrumbs, so every
 * page below an area has the same way back to the area's overview ("Bedriften ›
 * Risikovurderinger", "‹ Bedriften" on phones) without each page declaring it.
 *
 * The shell hands in the menu as the user sees it (`useAreas`, package rules applied), so
 * a hidden area never claims a URL; until then (and in unit tests) the static `AREAS` are
 * used. No crumb on an area's own overview page, nor outside the areas (settings, account).
 */
@Injectable({ providedIn: 'root' })
export class AreaTrail {
  private readonly router = inject(Router);
  private readonly source = signal<Signal<readonly AreaDef[]> | null>(null);

  /**
   * The last navigation: the URL asked for and the URL shown (after redirects). A guard
   * that redirects (`policiesToDocuments`) cancels the first navigation and starts a new
   * one, so the URL asked for is remembered from that cancel.
   */
  private readonly nav = toSignal(
    this.router.events.pipe(
      scan(
        (state, event) => {
          if (event instanceof NavigationCancel) {
            // Redirect: keep the first URL asked for; any other cancel forgets it.
            const redirect = event.code === NavigationCancellationCode.Redirect;
            return { from: redirect ? (state.from ?? event.url) : null, done: null };
          }
          if (event instanceof NavigationEnd) {
            const asked = state.from ?? event.url;
            return { from: null, done: { asked, url: event.urlAfterRedirects } };
          }
          return { from: state.from, done: null };
        },
        { from: null as string | null, done: null as { asked: string; url: string } | null },
      ),
      map((state) => state.done),
      filter((done): done is { asked: string; url: string } => done !== null),
    ),
    { initialValue: { asked: this.router.url, url: this.router.url } },
  );

  /** The current URL (after redirects). */
  readonly url = computed(() => this.nav().url);

  private readonly areas = computed(() => this.source()?.() ?? AREAS);

  /** The area of the current URL, or null. */
  readonly area = computed<AreaDef | null>(() => this.areaOf(this.url()));

  /**
   * The area the user came from when a link redirected into another area (Bedriften's
   * "Policyer" opens the policy list in Dokumenter): the header shows "‹ Tilbake til
   * Bedriften" so the jump of the highlighted area is explained. Null otherwise.
   */
  readonly redirectedFrom = computed<AreaCrumb | null>(() => {
    const { asked, url } = this.nav();
    if (cleanPath(asked) === cleanPath(url)) {
      return null;
    }
    const from = this.areaOf(asked);
    const to = this.area();
    if (!from || !to || from.key === to.key) {
      return null;
    }
    return { labelKey: from.labelKey, link: from.path };
  });

  private areaOf(url: string): AreaDef | null {
    const areas = this.areas();
    const key = activeAreaKey(url, areas);
    return key ? (areas.find((a) => a.key === key) ?? null) : null;
  }

  /** The crumb that leads back to the area's overview; null on the overview itself. */
  readonly crumb = computed<AreaCrumb | null>(() => {
    const area = this.area();
    if (!area || cleanPath(this.url()) === cleanPath(area.path)) {
      return null;
    }
    return { labelKey: area.labelKey, link: area.path };
  });

  /** Called once by the shell with the visible menu (`MenuAreas.areas`). */
  useAreas(areas: Signal<readonly AreaDef[]>): void {
    this.source.set(areas);
  }
}

/** Whether a breadcrumb link points at `path` (string or router commands). */
export function linksTo(link: string | readonly unknown[] | undefined, path: string): boolean {
  if (!link) {
    return false;
  }
  const text = typeof link === 'string' ? link : link.map(String).join('/').replace(/\/+/g, '/');
  return cleanPath(text) === cleanPath(path);
}
