import { DestroyRef, inject } from '@angular/core';
import { NavigationEnd, NavigationStart, Router } from '@angular/router';
import { cleanPath } from './areas';

/** How many animation frames to wait for the new page's h1 before falling back to <main>. */
const MAX_FRAMES = 30;

/** A module's tab bar (sub-pages as tabs): moving between its tabs keeps focus on the tab. */
const TAB_BAR = 'app-module-nav, [role="tablist"]';
const TAB_LINKS = 'app-module-nav a, [role="tablist"] a, [role="tablist"] [role="tab"]';

/**
 * Focus and scroll on route change (WCAG 2.4.3, docs/simplify/a11y-review.md):
 *
 * - The content scrolls in `<main>` (not the window), so the router's own scroll
 *   restoration never resets it: a new page would open scrolled half-way down. On a path
 *   change `<main>` goes back to the top (not for `#fragment` links).
 * - Focus moves to the new page's h1 (made focusable with `tabindex="-1"`), so a screen
 *   reader announces the page and Tab continues from the top of the content instead of
 *   from the link that was clicked in the menu. Falls back to `<main>`.
 *
 * Only for path changes: tabs and filters that change the query string keep focus and
 * scroll. Focus that the page placed itself (an autofocused field, a tab inside a page
 * that stays) and focus inside a dialog or the assistant panel are left alone; focus is
 * moved only when it is lost (on `<body>`) or still in the top bar. A navigation started
 * from a module's tab bar (`app-module-nav`, `[role=tablist]`) keeps focus on the tab
 * (the new page's tab for the URL when the bar was re-rendered) and keeps the scroll.
 * The first navigation (page load) is skipped. Call once from the shell (`MainLayout`).
 */
export function installRouteFocus(mainId = 'main-content'): void {
  const router = inject(Router);
  let previous: string | null = null;
  let fromTabs = false;
  const subscription = router.events.subscribe((event) => {
    if (event instanceof NavigationStart) {
      fromTabs = typeof document !== 'undefined' && !!document.activeElement?.closest(TAB_BAR);
      return;
    }
    if (!(event instanceof NavigationEnd)) {
      return;
    }
    const url = event.urlAfterRedirects;
    const path = cleanPath(url);
    const first = previous === null;
    const changed = previous !== path;
    previous = path;
    if (first || !changed || typeof document === 'undefined') {
      return;
    }
    const main = document.getElementById(mainId);
    if (!main) {
      return;
    }
    if (fromTabs) {
      fromTabs = false;
      keepTabFocus(main, path);
      return;
    }
    if (!url.includes('#')) {
      main.scrollTop = 0;
    }
    focusHeading(main);
  });
  inject(DestroyRef).onDestroy(() => subscription.unsubscribe());
}

/** After a tab switch: if the tab bar was re-rendered, focus the new page's tab for `path`. */
function keepTabFocus(main: HTMLElement, path: string): void {
  const run = () => {
    const active = document.activeElement;
    if (active && active !== document.body && active.isConnected) {
      return;
    }
    const tabs = Array.from(main.querySelectorAll<HTMLElement>(TAB_LINKS));
    const tab =
      tabs.find((a) => a.getAttribute('aria-current') === 'page') ??
      tabs.find((a) => cleanPath(a.getAttribute('href') ?? '') === path);
    tab?.focus({ preventScroll: true });
  };
  if (typeof requestAnimationFrame === 'function') {
    requestAnimationFrame(run);
  } else {
    setTimeout(run, 16);
  }
}

/** Whether focus is lost or in the shell's top bar (so moving it is safe). */
function focusIsFree(main: HTMLElement): boolean {
  const active = document.activeElement as HTMLElement | null;
  if (!active || active === document.body || active === main) {
    return true;
  }
  return !!active.closest('[data-testid="top-bar"]');
}

function focusHeading(main: HTMLElement, frame = 0): void {
  const run = () => {
    if (!focusIsFree(main)) {
      return;
    }
    const heading = main.querySelector<HTMLElement>('h1');
    if (!heading && frame < MAX_FRAMES) {
      focusHeading(main, frame + 1);
      return;
    }
    const target = heading ?? main;
    if (heading && !heading.hasAttribute('tabindex')) {
      heading.setAttribute('tabindex', '-1');
      heading.classList.add('outline-none');
    }
    target.focus({ preventScroll: true });
  };
  if (typeof requestAnimationFrame === 'function') {
    requestAnimationFrame(run);
  } else {
    setTimeout(run, 16);
  }
}
