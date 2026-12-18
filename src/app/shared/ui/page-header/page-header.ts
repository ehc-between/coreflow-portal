import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { LanguageService } from '../../../core/i18n/language.service';
import { AreaTrail, linksTo } from '../../../layout/area-trail';
import { OutputsLink } from '../../outputs/outputs-link';
import { Icon } from '../icon/icon';
import { OverflowMenu } from '../overflow-menu/overflow-menu';
import { TitleService } from '../title/title.service';

/** One breadcrumb. `labelKey` is an i18n key; `label` is literal text (a record title). */
export interface Breadcrumb {
  readonly labelKey?: string;
  readonly label?: string;
  readonly params?: Record<string, unknown>;
  /** Router link; the last crumb (the current page) usually has none. */
  readonly link?: string | readonly unknown[];
}

/**
 * The header of every page (docs/ux-guide.md, "Page anatomy"):
 *
 *   breadcrumbs (Module › Sub-area › Record)
 *   [lead] (legacy custom heading block), h1 + optional [meta] line (code · type · status on detail pages) + description
 *   actions on the right: [secondary] (≤ 2) · [primary] (one) · "Mer ⋯" ([overflow]) · ⚙
 *   ("Dokumenter og rapporter" leads the actions when `outputsModule` / `outputsStandard` is set)
 *   [page-help] (the record page's "?", U29)
 *
 *   <app-page-header titleKey="modules.names.risk" descriptionKey="risk.list.description"
 *       [breadcrumbs]="[{ labelKey: 'modules.names.risk' }]" settingsLink="/settings/modules/risk">
 *     <app-button primary (click)="create()">Ny risiko</app-button>
 *     <app-button secondary variant="secondary">Eksporter</app-button>
 *     <button appMenuItem overflow [danger]="true">Slett</button>
 *   </app-page-header>
 *
 * The h1 also becomes the document title ("<h1> · CoreFlow"). On phones the
 * breadcrumb trail collapses to one "‹ parent" link.
 *
 * Wayfinding (§2.8): the trail always starts at the top-menu area the URL belongs to
 * (`AreaTrail`, from areas.ts), linked to the area's overview, unless the page's own
 * first crumbs already link there or `[areaCrumb]="false"`. A page with no breadcrumbs
 * of its own gets "Area › <h1>", so every page has the same way back to its overview.
 * An explicit `backLink` still wins as the "‹" link.
 *
 * Task pages (§2.8) put status, owner and the next date in the meta line:
 *
 *   <app-page-header titleKey="…" descriptionKey="… (one line: what this is for)">
 *     <app-task-meta meta status="in_progress" [owner]="owner" [due]="due" [overdue]="late" />
 *     <app-button primary>…</app-button>
 *     <app-button secondary variant="secondary">…</app-button>
 *   </app-page-header>
 */
@Component({
  selector: 'app-page-header',
  imports: [RouterLink, TranslocoPipe, Icon, OverflowMenu, OutputsLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <header class="mb-5" data-testid="page-header">
      @if (crumbs().length > 1) {
        <nav
          [attr.aria-label]="'ui.pageHeader.breadcrumbs' | transloco"
          class="mb-2 hidden sm:block"
        >
          <ol class="flex flex-wrap items-center gap-1 text-meta text-fg-muted">
            @for (crumb of crumbs(); track $index; let last = $last) {
              <li class="flex min-w-0 items-center gap-1">
                @if (crumb.link && !last) {
                  <a
                    [routerLink]="crumb.link"
                    class="max-w-[28ch] truncate font-semibold hover:text-fg hover:underline"
                    >{{ crumb.text }}</a
                  >
                } @else {
                  <span class="max-w-[40ch] truncate" [attr.aria-current]="last ? 'page' : null">{{
                    crumb.text
                  }}</span>
                }
                @if (!last) {
                  <span aria-hidden="true" class="text-fg-subtle">›</span>
                }
              </li>
            }
          </ol>
        </nav>
      }
      @if (parent(); as up) {
        <a
          [routerLink]="up.link"
          data-testid="page-header-back"
          class="mb-2 inline-flex min-h-6 items-center gap-1 rounded-tile text-meta font-semibold text-fg-muted hover:text-fg"
          [class.sm:hidden]="crumbs().length > 1 && up.inTrail"
        >
          <app-icon name="back" [size]="15" />
          {{ up.text }}
        </a>
      }

      <div class="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
        <div class="min-w-0 flex-1 basis-[min(100%,420px)]">
          <ng-content select="[lead]" />
          @if (heading()) {
            <h1
              class="font-display text-page font-bold text-fg [overflow-wrap:anywhere]"
              [attr.data-testid]="titleTestId()"
            >
              {{ heading() }}
            </h1>
          }
          <div
            class="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-meta text-fg-muted empty:hidden"
          >
            <ng-content select="[meta]" />
          </div>
          @if (description(); as text) {
            <p class="mt-1.5 max-w-[72ch] text-body text-fg-muted">{{ text }}</p>
          }
          <ng-content select="[intro]" />
        </div>
        <div class="flex flex-wrap items-center gap-2 empty:hidden" data-testid="page-actions">
          @if (outputsModule() || outputsStandard()) {
            <app-outputs-link
              [module]="outputsModule() ?? null"
              [standard]="outputsStandard() ?? null"
            />
          }
          <ng-content select="[secondary]" />
          <ng-content select="[primary]" />
          <app-overflow-menu>
            <ng-content select="[overflow]" />
          </app-overflow-menu>
          @if (settingsLink(); as link) {
            <a
              [routerLink]="link"
              data-testid="page-settings"
              [attr.aria-label]="'ui.pageHeader.settings' | transloco"
              [title]="'ui.pageHeader.settings' | transloco"
              class="inline-flex h-9 w-9 items-center justify-center rounded-tile border border-border bg-surface text-fg-muted hover:border-border-strong hover:bg-surface-2 hover:text-fg focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
            >
              <app-icon name="gear" [size]="17" />
            </a>
          }
          <ng-content select="[page-help]" />
        </div>
      </div>
    </header>
  `,
})
export class PageHeader {
  private readonly language = inject(LanguageService);
  private readonly titles = inject(TitleService);

  /** i18n key of the h1. On module roots: `modules.names.<key>` (= the nav label). */
  readonly titleKey = input<string | null | undefined>(null);
  readonly titleParams = input<Record<string, unknown> | undefined>(undefined);
  /** Literal h1 text (a record title); wins over `titleKey`. */
  readonly title = input<string | null | undefined>(null);
  readonly descriptionKey = input<string | null | undefined>(null);
  readonly descriptionParams = input<Record<string, unknown> | undefined>(undefined);
  readonly breadcrumbs = input<readonly Breadcrumb[]>([]);
  /** Gear link to the module's settings (types, templates, matrices…). */
  readonly settingsLink = input<string | readonly unknown[] | null | undefined>(null);
  /** "Back" link, used when there are no breadcrumbs (and on phones). */
  readonly backLink = input<string | readonly unknown[] | null | undefined>(null);
  readonly backLabelKey = input<string | null | undefined>(null);
  /** Module whose outputs the "Dokumenter og rapporter" action opens (the library, filtered; U11). */
  readonly outputsModule = input<string | null | undefined>(null);
  /** Standard whose outputs the "Dokumenter og rapporter" action opens. */
  readonly outputsStandard = input<string | null | undefined>(null);
  /** `data-testid` of the h1 (kept stable for the kit frames' tests). */
  readonly titleTestId = input('page-title');
  /** Set the document title from the h1 (default on). */
  readonly setDocumentTitle = input(true);
  /**
   * Lead the trail with the top-menu area of the URL, linked to its overview (default on;
   * §2.8 wayfinding). Turn off on pages that are not inside an area's flow (wizards).
   */
  readonly areaCrumb = input(true);

  private readonly trail = inject(AreaTrail);

  protected readonly heading = computed(() => {
    const literal = this.title();
    if (literal) {
      return literal;
    }
    const key = this.titleKey();
    return key ? this.language.translate(key, this.titleParams()) : '';
  });

  protected readonly description = computed(() => {
    const key = this.descriptionKey();
    return key ? this.language.translate(key, this.descriptionParams()) : '';
  });

  /** The page's own crumbs, translated. */
  private readonly ownCrumbs = computed(() =>
    this.breadcrumbs().map((crumb) => ({
      link: crumb.link,
      text:
        crumb.label ??
        (crumb.labelKey ? this.language.translate(crumb.labelKey, crumb.params) : ''),
    })),
  );

  /** The area crumb to lead with, or null (off, outside an area, or already in the trail). */
  private readonly areaLead = computed(() => {
    const area = this.areaCrumb() ? this.trail.crumb() : null;
    if (!area || this.breadcrumbs().some((crumb) => linksTo(crumb.link, area.link))) {
      return null;
    }
    return { link: area.link, text: this.language.translate(area.labelKey) };
  });

  /**
   * The page's crumbs ending in the current page: when the last one the page passed has a
   * link (it is the parent, e.g. `[{ labelKey: 'modules.names.assets', link: '/assets' }]`),
   * the h1 is appended as the current page.
   */
  private readonly pageTrail = computed<{ link?: string | readonly unknown[]; text: string }[]>(
    () => {
      const own = this.ownCrumbs();
      const heading = this.heading();
      if (own.length && own[own.length - 1].link && heading) {
        return [...own, { text: heading }];
      }
      return own;
    },
  );

  /**
   * The trail shown: area › the page's crumbs (or the h1 when it has none). The h1 is not
   * repeated when it is the area's own name ("Dokumenter › Dokumenter").
   */
  protected readonly crumbs = computed<{ link?: string | readonly unknown[]; text: string }[]>(
    () => {
      const own = this.pageTrail();
      const area = this.areaLead();
      if (!area) {
        return own;
      }
      const heading = this.heading();
      const rest = own.length ? own : heading && heading !== area.text ? [{ text: heading }] : [];
      return [area, ...rest];
    },
  );

  /** Whether the visible trail (from 640 px) already links to `link`. */
  private inTrail(link: string | readonly unknown[]): boolean {
    const crumbs = this.crumbs();
    const target = typeof link === 'string' ? link : link.map(String).join('/');
    return (
      crumbs.length > 1 &&
      crumbs.slice(0, -1).some((crumb) => crumb.link !== undefined && linksTo(crumb.link, target))
    );
  }

  /**
   * The one "back" link for phones: the nearest linked crumb of the page, else
   * `backLink`, else the area's overview. `inTrail`: the trail shows the same target (so
   * the link is hidden from 640 px, where the trail shows).
   */
  protected readonly parent = computed<{
    link: string | readonly unknown[];
    text: string;
    inTrail: boolean;
  } | null>(() => {
    // A link that redirected into another area: say where the user came from, at every
    // width, so the jump of the highlighted area is explained (§2.8).
    const from = this.areaCrumb() ? this.trail.redirectedFrom() : null;
    if (from) {
      const area = this.language.translate(from.labelKey);
      return {
        link: from.link,
        text: this.language.translate('ui.pageHeader.backTo', { area }),
        inTrail: this.inTrail(from.link),
      };
    }
    const own = this.pageTrail();
    for (let i = own.length - 2; i >= 0; i--) {
      const link = own[i].link;
      if (link) {
        return { link, text: own[i].text, inTrail: this.inTrail(link) };
      }
    }
    const back = this.backLink();
    if (back) {
      return {
        link: back,
        text: this.language.translate(this.backLabelKey() || 'ui.pageHeader.back'),
        inTrail: this.inTrail(back),
      };
    }
    const area = this.areaLead();
    return area ? { link: area.link, text: area.text, inTrail: this.inTrail(area.link) } : null;
  });

  constructor() {
    effect(() => {
      if (this.setDocumentTitle()) {
        this.titles.set(this, this.heading());
      } else {
        this.titles.clear(this);
      }
    });
    inject(DestroyRef).onDestroy(() => this.titles.clear(this));
  }
}
