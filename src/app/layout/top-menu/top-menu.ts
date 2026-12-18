import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  afterRenderEffect,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { NavigationEnd, Router, RouterLink, UrlTree } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { filter } from 'rxjs';
import { Icon } from '../../shared/ui/icon/icon';
import { AreaDef, AreaKey, activeAreaKey, dropdownItems } from '../areas';
import { MenuAreas } from '../menu-areas';
import { HandbookMenu } from './handbook-menu';

/** One row of an open dropdown: a translated item or a process (plain title). */
export interface DropdownRow {
  readonly key: string;
  readonly link: UrlTree;
  readonly labelKey?: string;
  readonly label?: string;
  readonly hintKey: string;
  /** Shown only because the org has data here, outside its chosen standards ("Beholdt"). */
  readonly kept: boolean;
}

/** Delay before a hover-opened dropdown closes once the pointer leaves (prototype: 180 ms). */
const HOVER_CLOSE_MS = 180;
/** A click on ▾ this soon after hover opened the dropdown is the same intent: keep it open. */
const HOVER_GRACE_MS = 600;
/** Gap between the menu item and its dropdown, and the viewport margin. */
const GAP = 6;
const MARGIN = 16;

/**
 * The top menu: the areas that follow the org's chosen standards (`MenuAreas`, from
 * `layout/areas.ts`), every one of them always visible: no "Mer" menu, no hidden items.
 * When the row does not fit beside the logo the top bar sets `stacked` and the menu moves
 * to its own row under the logo, wrapping onto more lines on narrow screens.
 *
 * Clicking a label opens the area's overview; the ▾ button (click, tap, Enter, Space,
 * ArrowDown, and hover with a fine pointer) opens its dropdown, whose rows go straight to
 * the sub-areas (a "Beholdt" chip marks kept data outside the standards), Bedriften ends
 * with a discreet "Legg til mer →", and every dropdown with "Se hele oversikten →". The
 * dropdown is fixed under its item and clamped to the viewport. Escape closes it and
 * returns focus to ▾; arrow keys move between rows; resizing or clicking outside closes it.
 */
@Component({
  selector: 'app-top-menu',
  imports: [RouterLink, TranslocoPipe, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'block min-w-0',
    '(document:click)': 'onDocumentClick($event)',
    '(window:resize)': 'onResize()',
    '(document:keydown.escape)': 'onEscape()',
  },
  template: `
    <nav
      data-testid="top-menu"
      [attr.aria-label]="'nav.areas.mainMenu' | transloco"
      [attr.data-stacked]="stacked() ? 'true' : null"
      class="flex min-w-0 gap-px"
      [class]="stacked() ? 'flex-wrap gap-y-0.5' : 'flex-nowrap overflow-hidden'"
    >
      @for (area of areas(); track area.key) {
        @let on = active() === area.key;
        @let isOpen = openKey() === area.key;
        <div
          class="flex flex-none items-center rounded-lg"
          [class]="on ? 'bg-accent-soft' : isOpen ? 'bg-surface-2' : 'hover:bg-surface-2'"
          [attr.data-area]="area.key"
          (mouseenter)="onHover(area)"
          (mouseleave)="scheduleClose()"
        >
          <a
            [routerLink]="area.path"
            [attr.aria-current]="on ? 'page' : null"
            [attr.data-testid]="'area-' + area.key"
            class="inline-flex items-center rounded-lg py-2 text-ui font-medium whitespace-nowrap focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
            [class]="
              (hasDropdown(area) ? 'rounded-r-none pr-0.5 pl-2' : 'px-2') +
              (on ? ' text-accent' : isOpen ? ' text-fg' : ' text-fg-muted hover:text-fg')
            "
            (click)="close(false)"
            >{{ area.labelKey | transloco }}</a
          >
          @if (hasDropdown(area)) {
            <button
              type="button"
              [id]="'dd-btn-' + area.key"
              [attr.data-testid]="'area-toggle-' + area.key"
              aria-haspopup="menu"
              [attr.aria-expanded]="isOpen"
              [attr.aria-controls]="isOpen ? 'area-dropdown' : null"
              [attr.aria-label]="
                'nav.areas.openMenu' | transloco: { area: (area.labelKey | transloco) }
              "
              class="grid min-w-6 place-items-center rounded-lg rounded-l-none py-2 pr-1.5 pl-0.5 focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
              [class]="on ? 'text-accent' : 'text-fg-muted hover:text-fg'"
              (click)="onToggleClick($event, area)"
              (keydown)="onToggleKeydown($event, area)"
            >
              <span
                class="flex transition-transform duration-150 motion-reduce:transition-none"
                [class.rotate-180]="isOpen"
                ><app-icon name="chevron" [size]="14"
              /></span>
            </button>
          }
        </div>
      }
    </nav>

    @if (openArea(); as area) {
      <div
        #dropdown
        id="area-dropdown"
        role="menu"
        tabindex="-1"
        data-testid="area-dropdown"
        [attr.aria-labelledby]="'dd-btn-' + area.key"
        class="fixed z-40 max-h-[calc(100vh-120px)] w-max max-w-[calc(100vw-32px)] min-w-[260px] overflow-y-auto rounded-card border border-border bg-surface p-1.5 shadow-pop"
        [style.top.px]="pos().top"
        [style.left.px]="pos().left"
        [style.visibility]="pos().measured ? 'visible' : 'hidden'"
        (mouseenter)="cancelClose()"
        (mouseleave)="scheduleClose()"
        (keydown)="onMenuKeydown($event)"
      >
        @for (row of rows(); track row.key) {
          <a
            role="menuitem"
            tabindex="-1"
            data-dd-item
            [attr.data-testid]="'dd-' + area.key + '-' + row.key"
            [routerLink]="row.link"
            (click)="close(false)"
            class="flex flex-col rounded-lg px-2.5 py-2 text-fg hover:bg-surface-2 focus:bg-surface-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-inset"
          >
            <span class="flex items-center gap-2 text-ui font-medium"
              >{{ row.labelKey ? (row.labelKey | transloco) : row.label }}
              @if (row.kept) {
                <span
                  class="rounded-full bg-surface-2 px-1.5 py-px text-meta font-normal text-fg-muted"
                  data-testid="dd-kept"
                  [title]="'nav.areas.keptHint' | transloco"
                  >{{ 'nav.areas.kept' | transloco }}</span
                >
              }
            </span>
            <span class="text-meta text-fg-muted">{{ row.hintKey | transloco }}</span>
          </a>
        }
        @if (area.addMore && menu.canManage()) {
          <a
            role="menuitem"
            tabindex="-1"
            data-dd-item
            data-testid="dd-add-more"
            [routerLink]="area.addMore"
            (click)="close(false)"
            class="mt-1 flex rounded-lg px-2.5 py-1.5 text-meta text-fg-muted hover:bg-surface-2 hover:text-fg focus:bg-surface-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-inset"
            >{{ 'nav.areas.addMore' | transloco }}</a
          >
        }
        <a
          role="menuitem"
          tabindex="-1"
          data-dd-item
          [attr.data-testid]="'dd-' + area.key + '-all'"
          [routerLink]="area.path"
          (click)="close(false)"
          class="mt-1 flex rounded-lg border-t border-border px-2.5 pt-2.5 pb-2 text-ui font-medium text-accent hover:bg-surface-2 focus:bg-surface-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-inset"
          >{{ 'nav.areas.seeAll' | transloco }}</a
        >
      </div>
    }
  `,
})
export class TopMenu {
  private readonly router = inject(Router);
  protected readonly menu = inject(MenuAreas);
  private readonly handbook = inject(HandbookMenu);
  private readonly host = inject(ElementRef<HTMLElement>);
  private readonly injector = inject(Injector);

  /** On its own row under the logo (set by the top bar when the row does not fit). */
  readonly stacked = input(false);
  /** After every render of the area list (the top bar re-measures the fit). */
  readonly rendered = output<void>();

  /** Hover opens dropdowns only with a mouse-like pointer (touch taps the ▾ instead). */
  private readonly finePointer =
    typeof matchMedia === 'function' && matchMedia('(hover: hover) and (pointer: fine)').matches;
  private closeTimer: ReturnType<typeof setTimeout> | null = null;
  /** When hover last opened a dropdown: a click on ▾ right after keeps it open instead of closing it. */
  private hoverOpenedAt = 0;

  protected readonly areas = this.menu.areas;

  private readonly url = signal(this.router.url);
  protected readonly active = computed<AreaKey | null>(() =>
    activeAreaKey(this.url(), this.areas()),
  );
  protected readonly openKey = signal<AreaKey | null>(null);
  protected readonly openArea = computed(
    () => this.areas().find((a) => a.key === this.openKey()) ?? null,
  );
  protected readonly pos = signal({ top: 0, left: 0, measured: false });

  /** The open dropdown's rows; Håndbok adds one row per process after "Prosesskart". */
  protected readonly rows = computed<DropdownRow[]>(() => {
    const area = this.openArea();
    return area ? this.rowsFor(area) : [];
  });

  protected hasDropdown(area: AreaDef): boolean {
    return dropdownItems(area).length > 0;
  }

  private rowsFor(area: AreaDef): DropdownRow[] {
    const rows: DropdownRow[] = dropdownItems(area).map((i) => ({
      key: i.key,
      link: this.router.parseUrl(i.path),
      labelKey: i.labelKey,
      hintKey: i.hintKey,
      kept: !!i.kept,
    }));
    const at = rows.findIndex((r) => r.key === 'map');
    if (area.dynamicItems === 'processes' && at >= 0) {
      const processes: DropdownRow[] = this.handbook.items().map((p) => ({
        key: `process-${p.id}`,
        link: this.router.parseUrl(p.path),
        label: p.title,
        hintKey: p.hintKey,
        kept: false,
      }));
      rows.splice(at + 1, 0, ...processes);
    }
    return rows;
  }

  /** The width the area row needs on one line (item widths plus the 1 px gaps). */
  naturalWidth(): number {
    const items = Array.from(this.root().querySelectorAll<HTMLElement>('[data-area]'));
    return items.reduce((sum, el) => sum + el.offsetWidth, 0) + Math.max(0, items.length - 1);
  }

  constructor() {
    const sub = this.router.events
      .pipe(filter((e): e is NavigationEnd => e instanceof NavigationEnd))
      .subscribe((e) => {
        this.url.set(e.urlAfterRedirects);
        this.close(false);
      });
    afterRenderEffect(() => {
      this.areas();
      this.rendered.emit();
    });
    inject(DestroyRef).onDestroy(() => {
      sub.unsubscribe();
      this.cancelClose();
    });
  }

  open(area: AreaDef, focusFirst = false): void {
    this.cancelClose();
    if (area.dynamicItems === 'processes') {
      this.handbook.ensureLoaded();
    }
    this.pos.set({ top: 0, left: 0, measured: false });
    this.openKey.set(area.key);
    afterNextRender(
      () => {
        this.place(area.key);
        if (focusFirst) this.items()[0]?.focus();
      },
      { injector: this.injector },
    );
  }

  close(restoreFocus: boolean): void {
    this.cancelClose();
    const key = this.openKey();
    if (!key) return;
    this.openKey.set(null);
    if (restoreFocus) {
      this.root().querySelector<HTMLElement>(`#dd-btn-${key}`)?.focus();
    }
  }

  protected onResize(): void {
    this.close(false);
  }

  protected onToggleClick(event: MouseEvent, area: AreaDef): void {
    event.stopPropagation();
    if (this.openKey() === area.key) {
      if (Date.now() - this.hoverOpenedAt < HOVER_GRACE_MS) return;
      this.close(false);
    } else {
      this.open(area);
    }
  }

  protected onToggleKeydown(event: KeyboardEvent, area: AreaDef): void {
    if (event.key === 'ArrowDown' || event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      this.open(area, true);
    }
  }

  protected onHover(area: AreaDef): void {
    if (!this.finePointer || !this.hasDropdown(area)) return;
    this.cancelClose();
    if (this.openKey() !== area.key) {
      this.open(area);
      this.hoverOpenedAt = Date.now();
    }
  }

  protected scheduleClose(): void {
    if (!this.finePointer || !this.openKey()) return;
    this.cancelClose();
    this.closeTimer = setTimeout(() => this.close(false), HOVER_CLOSE_MS);
  }

  protected cancelClose(): void {
    if (this.closeTimer) {
      clearTimeout(this.closeTimer);
      this.closeTimer = null;
    }
  }

  protected onMenuKeydown(event: KeyboardEvent): void {
    const items = this.items();
    const at = items.indexOf(document.activeElement as HTMLElement);
    switch (event.key) {
      case 'Escape':
        event.preventDefault();
        event.stopPropagation();
        this.close(true);
        return;
      case 'Tab':
        this.close(false);
        return;
      case 'ArrowDown':
      case 'ArrowUp': {
        event.preventDefault();
        const step = event.key === 'ArrowDown' ? 1 : -1;
        const next = at === -1 ? (step === 1 ? 0 : items.length - 1) : at + step;
        items[(next + items.length) % items.length]?.focus();
        return;
      }
      case 'Home':
        event.preventDefault();
        items[0]?.focus();
        return;
      case 'End':
        event.preventDefault();
        items[items.length - 1]?.focus();
        return;
    }
  }

  protected onDocumentClick(event: MouseEvent): void {
    if (this.openKey() && !this.root().contains(event.target as Node)) {
      this.close(false);
    }
  }

  /** Escape anywhere closes an open dropdown (the menu handler covers focus inside it). */
  onEscape(): void {
    this.close(true);
  }

  private root(): HTMLElement {
    return this.host.nativeElement as HTMLElement;
  }

  private items(): HTMLElement[] {
    return Array.from(this.root().querySelectorAll<HTMLElement>('[data-dd-item]'));
  }

  /** Put the dropdown under its item, clamped to the viewport with a 16 px margin. */
  private place(key: AreaKey): void {
    const item = this.root().querySelector<HTMLElement>(`[data-area="${key}"]`);
    const dropdown = this.root().querySelector<HTMLElement>('#area-dropdown');
    if (!item || !dropdown) return;
    const r = item.getBoundingClientRect();
    const width = dropdown.offsetWidth;
    const viewport = document.documentElement.clientWidth || window.innerWidth;
    const left = Math.max(MARGIN, Math.min(r.left, viewport - width - MARGIN));
    this.pos.set({ top: r.bottom + GAP, left, measured: true });
  }
}
