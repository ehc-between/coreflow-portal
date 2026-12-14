import { NgTemplateOutlet } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { hasAnyPermission } from '../../../core/auth/permission';
import { NotificationService } from '../../../core/notifications/notification.service';
import { SelectedOrgService } from '../../../core/org/selected-org.service';
import {
  PACKAGE_GROUPS,
  PackageCatalogueEntry,
  PackageGroup,
  PackagesStore,
  isAddonKey,
  isStandardKey,
  ownMenu,
  sharedStandardMenu,
} from '../../../core/packages';
import { LocalNumberPipe } from '../../../shared/locale/locale-pipes';
import {
  Alert,
  Badge,
  Button,
  Card,
  ConfirmDialog,
  ErrorState,
  Icon,
  LoadingState,
  ModuleNav,
  PageHeader,
} from '../../../shared/ui';
import { STANDARDS_NAV } from './standards-nav';

/** What the page says after a removal: the removed package and the areas kept for their data. */
interface RemovalNotice {
  readonly name: string;
  readonly kept: readonly string[];
}

/**
 * Innstillinger › Standarder og tillegg (WP-P4, docs/prototype/simple-start-spec.md):
 * the always-on Grunnpakke, the seven standards by group and the add-ons as a compact grid of
 * cards (name, area, status, "Typisk for", "Legg til" / "Fjern"); "Hva følger med?" opens what a
 * package includes and its own menu items. The items every standard adds are listed once above
 * the standards. Plus the example price and what the next standard costs. Reads and writes through the shared {@link PackagesStore}, so the menu
 * follows a change at once. Any member may look; only `org:manage` sees the buttons.
 * Removing asks in-page first (nothing is deleted; areas with data stay as "Beholdt").
 */
@Component({
  selector: 'app-standards-page',
  imports: [
    NgTemplateOutlet,
    RouterLink,
    TranslocoPipe,
    LocalNumberPipe,
    Alert,
    Badge,
    Button,
    Card,
    ConfirmDialog,
    ErrorState,
    Icon,
    LoadingState,
    ModuleNav,
    PageHeader,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mx-auto max-w-[1180px] px-4 pt-6 pb-12 sm:px-8 sm:pt-7">
      <app-page-header
        titleKey="standardsSettings.title"
        descriptionKey="standardsSettings.description"
        [breadcrumbs]="[
          { labelKey: 'settings.hub.title', link: '/settings' },
          { labelKey: 'standardsSettings.title' },
        ]"
      >
        @if ((state()?.standards ?? []).length > 0) {
          <a
            secondary
            routerLink="/standards"
            data-testid="standards-open-requirements"
            class="inline-flex h-9 items-center gap-2 rounded-tile border border-border bg-surface px-3 text-ui font-semibold text-fg hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
          >
            {{ 'standardsSettings.actions.openRequirements' | transloco }}
          </a>
        }
      </app-page-header>

      @if (canManage()) {
        <app-module-nav [items]="nav" labelKey="standardsSettings.tabs.label" />
      }

      @let s = state();
      @if (!store.loaded()) {
        <app-loading-state [rows]="4" />
      } @else if (!s) {
        <app-error-state
          data-testid="standards-load-error"
          bodyKey="standardsSettings.errors.load"
          (retry)="store.reload()"
        />
      } @else {
        <div class="flex flex-col gap-6">
          @if (!canManage()) {
            <app-alert tone="info" data-testid="standards-read-only">
              {{ 'standardsSettings.readOnly' | transloco }}
            </app-alert>
          }
          @if (error(); as key) {
            <app-alert data-testid="standards-error">{{ key | transloco }}</app-alert>
          }
          @if (removal(); as r) {
            <app-alert tone="success" data-testid="standards-removed">
              @if (r.kept.length > 0) {
                {{
                  'standardsSettings.kept.afterRemove'
                    | transloco: { name: r.name, modules: moduleNames(r.kept) }
                }}
              } @else {
                {{ 'standardsSettings.kept.afterRemoveNone' | transloco: { name: r.name } }}
              }
            </app-alert>
          }

          <!-- Price and level -->
          <app-card [padded]="false">
            <section
              class="flex flex-wrap items-end justify-between gap-4 p-5"
              aria-labelledby="standards-price-heading"
              data-testid="standards-price"
            >
              <div class="min-w-0">
                <h2
                  id="standards-price-heading"
                  class="flex flex-wrap items-center gap-2 text-meta font-semibold text-fg-muted"
                >
                  {{ 'standardsSettings.price.label' | transloco }}
                  <app-badge tone="info" size="sm">{{
                    'standardsSettings.price.estimate' | transloco
                  }}</app-badge>
                </h2>
                <p
                  class="mt-1 font-display text-page font-bold text-fg"
                  data-testid="standards-price-total"
                >
                  {{
                    'standardsSettings.price.total'
                      | transloco: { amount: s.price.total | localNumber }
                  }}
                </p>
                <p class="mt-1 text-ui text-fg-muted" data-testid="standards-level">
                  {{ levelKey() | transloco: { count: s.price.standards } }}
                  @if (s.price.addons > 0) {
                    · {{ 'standardsSettings.price.addons' | transloco: { count: s.price.addons } }}
                  }
                  · {{ 'standardsSettings.price.band' | transloco: { band: bandLabel() } }}
                </p>
                <p class="mt-1 text-meta text-fg-subtle">
                  {{ 'standardsSettings.price.estimateNote' | transloco }}
                </p>
              </div>
              <p
                class="rounded-tile bg-surface-2 px-3 py-2 text-ui font-medium text-fg"
                data-testid="standards-next"
              >
                @if (s.price.next_standard_total > s.price.total) {
                  {{
                    'standardsSettings.price.nextStandard'
                      | transloco: { amount: s.price.next_standard_total | localNumber }
                  }}
                } @else {
                  {{ 'standardsSettings.price.noMore' | transloco }}
                }
              </p>
            </section>
          </app-card>

          <!-- Grunnpakke -->
          @if (base(); as b) {
            <app-card [padded]="false">
              <section
                class="flex flex-col gap-2 p-4"
                aria-labelledby="standards-base-heading"
                data-testid="standards-base"
              >
                <div class="flex flex-wrap items-center gap-2">
                  <h2 id="standards-base-heading" class="font-display text-card font-bold text-fg">
                    {{ 'standardsSettings.base.title' | transloco }}
                  </h2>
                  <app-badge tone="pass" size="sm">{{
                    'standardsSettings.base.always' | transloco
                  }}</app-badge>
                </div>
                <p class="text-ui text-fg-muted">
                  {{ 'standardsSettings.base.summary' | transloco }}
                </p>
                <ng-container
                  [ngTemplateOutlet]="details"
                  [ngTemplateOutletContext]="{
                    $implicit: b,
                    name: ('standardsSettings.base.title' | transloco),
                  }"
                />
              </section>
            </app-card>
          }

          <!-- Standards -->
          <section aria-labelledby="standards-list-heading" class="flex flex-col gap-3">
            <div>
              <h2 id="standards-list-heading" class="font-display text-section font-bold text-fg">
                {{ 'standardsSettings.standards.title' | transloco }}
              </h2>
              <p class="mt-1 text-body text-fg-muted">
                {{ 'standardsSettings.standards.lead' | transloco }}
              </p>
              @if (sharedMenu().length > 0) {
                <p class="mt-1 text-meta text-fg-subtle" data-testid="standards-shared-menu">
                  {{
                    'standardsSettings.sharedMenu' | transloco: { items: sharedMenu().join(', ') }
                  }}
                </p>
              }
            </div>
            @for (group of groups(); track group.key) {
              <h3 class="mt-2 text-meta font-semibold tracking-wide text-fg-muted uppercase">
                {{ 'standardsSettings.groups.' + group.key | transloco }}
              </h3>
              <ul class="grid grid-cols-1 items-start gap-3 sm:grid-cols-2 lg:grid-cols-3">
                @for (entry of group.entries; track entry.key) {
                  <li>
                    <ng-container
                      [ngTemplateOutlet]="row"
                      [ngTemplateOutletContext]="{ $implicit: entry }"
                    />
                  </li>
                }
              </ul>
            }
          </section>

          <!-- Add-ons -->
          @if (addons().length > 0) {
            <section aria-labelledby="standards-addons-heading" class="flex flex-col gap-3">
              <div>
                <h2
                  id="standards-addons-heading"
                  class="font-display text-section font-bold text-fg"
                >
                  {{ 'standardsSettings.addons.title' | transloco }}
                </h2>
                <p class="mt-1 text-body text-fg-muted">
                  {{ 'standardsSettings.addons.lead' | transloco }}
                </p>
              </div>
              <ul class="grid grid-cols-1 items-start gap-3 sm:grid-cols-2 lg:grid-cols-3">
                @for (entry of addons(); track entry.key) {
                  <li>
                    <ng-container
                      [ngTemplateOutlet]="row"
                      [ngTemplateOutletContext]="{ $implicit: entry }"
                    />
                  </li>
                }
              </ul>
            </section>
          }

          <!-- Kept areas -->
          @if (s.kept_modules.length > 0) {
            <app-card [padded]="false">
              <section
                class="p-5"
                aria-labelledby="standards-kept-heading"
                data-testid="standards-kept"
              >
                <h2 id="standards-kept-heading" class="font-display text-card font-bold text-fg">
                  {{ 'standardsSettings.kept.title' | transloco }}
                </h2>
                <p class="mt-1 text-ui text-fg-muted">
                  {{ 'standardsSettings.kept.lead' | transloco }}
                </p>
                <ul class="mt-3 flex flex-wrap gap-2">
                  @for (key of s.kept_modules; track key) {
                    <li>
                      <app-badge tone="warn">
                        {{ 'modules.names.' + key | transloco }} ·
                        {{ 'standardsSettings.status.kept' | transloco }}
                      </app-badge>
                    </li>
                  }
                </ul>
              </section>
            </app-card>
          }
        </div>
      }
    </div>

    <ng-template #row let-entry>
      @let on = entry.selected;
      <app-card [padded]="false">
        <div class="flex flex-col gap-2 p-4" [attr.data-testid]="'standards-row-' + entry.key">
          <div class="flex items-start justify-between gap-2">
            <div class="min-w-0">
              <h4 class="font-display text-card font-bold text-fg">
                {{ 'standardsSettings.packages.' + entry.key + '.name' | transloco }}
              </h4>
              <p class="text-meta text-fg-muted">
                {{ 'standardsSettings.packages.' + entry.key + '.area' | transloco }}
              </p>
            </div>
            <app-badge
              class="shrink-0"
              [tone]="on ? 'pass' : 'neutral'"
              size="sm"
              [attr.data-testid]="'standards-status-' + entry.key"
            >
              @if (on) {
                <app-icon name="check" [size]="12" />
              }
              {{
                (on ? 'standardsSettings.status.active' : 'standardsSettings.status.inactive')
                  | transloco
              }}
            </app-badge>
          </div>
          @if (entry.typical_for) {
            <p class="truncate text-meta text-fg-subtle" [title]="entry.typical_for">
              {{ 'standardsSettings.typicalFor' | transloco: { text: entry.typical_for } }}
            </p>
          } @else if (entry.price) {
            <p class="text-meta text-fg-subtle">
              {{
                'standardsSettings.addons.price' | transloco: { amount: entry.price | localNumber }
              }}
            </p>
          }
          <div class="mt-1 flex flex-wrap items-center justify-between gap-2">
            <ng-container
              [ngTemplateOutlet]="detailsToggle"
              [ngTemplateOutletContext]="{ $implicit: entry, name: entry.name }"
            />
            @if (canManage()) {
              @if (on) {
                <app-button
                  variant="secondary"
                  size="sm"
                  [disabled]="busy() !== null"
                  [loading]="busy() === entry.key"
                  [attr.aria-label]="
                    'standardsSettings.actions.removeNamed' | transloco: { name: entry.name }
                  "
                  [attr.data-testid]="'standards-remove-' + entry.key"
                  (click)="askRemove(entry)"
                >
                  {{ 'standardsSettings.actions.remove' | transloco }}
                </app-button>
              } @else {
                <app-button
                  size="sm"
                  [disabled]="busy() !== null"
                  [loading]="busy() === entry.key"
                  [attr.aria-label]="
                    'standardsSettings.actions.addNamed' | transloco: { name: entry.name }
                  "
                  [attr.data-testid]="'standards-add-' + entry.key"
                  (click)="add(entry)"
                >
                  <app-icon name="plus" [size]="15" />
                  {{ 'standardsSettings.actions.add' | transloco }}
                </app-button>
              }
            }
          </div>
          <ng-container
            [ngTemplateOutlet]="detailsBody"
            [ngTemplateOutletContext]="{ $implicit: entry }"
          />
        </div>
      </app-card>
    </ng-template>

    <!-- Base card: toggle + body together. -->
    <ng-template #details let-entry let-name="name">
      <div>
        <ng-container
          [ngTemplateOutlet]="detailsToggle"
          [ngTemplateOutletContext]="{ $implicit: entry, name: name }"
        />
      </div>
      <ng-container
        [ngTemplateOutlet]="detailsBody"
        [ngTemplateOutletContext]="{ $implicit: entry }"
      />
    </ng-template>

    <!-- "Hva følger med?" -->
    <ng-template #detailsToggle let-entry let-name="name">
      @let open = isOpen(entry.key);
      <button
        type="button"
        class="-ml-1 inline-flex items-center gap-1 rounded-tile px-1 py-0.5 text-ui font-medium text-accent hover:underline focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
        [attr.aria-expanded]="open"
        [attr.aria-controls]="'standards-details-' + entry.key"
        [attr.aria-label]="'standardsSettings.details.showNamed' | transloco: { name }"
        [attr.data-testid]="'standards-details-toggle-' + entry.key"
        (click)="toggle(entry.key)"
      >
        {{
          (open ? 'standardsSettings.details.hide' : 'standardsSettings.details.show') | transloco
        }}
        <app-icon
          name="chevron"
          [size]="14"
          class="transition-transform"
          [class.rotate-180]="open"
        />
      </button>
    </ng-template>

    <ng-template #detailsBody let-entry>
      @if (isOpen(entry.key)) {
        @let own = ownMenuOf(entry);
        <div
          [id]="'standards-details-' + entry.key"
          class="flex flex-col gap-2 border-t border-border pt-3"
          [attr.data-testid]="'standards-details-' + entry.key"
        >
          @if (entry.includes.length > 0) {
            <div>
              <p class="text-meta font-semibold text-fg-muted">
                {{ 'standardsSettings.base.includes' | transloco }}
              </p>
              <ul class="mt-0.5 flex flex-col gap-0.5">
                @for (item of entry.includes; track item) {
                  <li class="flex gap-1.5 text-ui text-fg">
                    <span class="text-accent" aria-hidden="true">•</span>{{ item }}
                  </li>
                }
              </ul>
            </div>
          }
          @if (own.length > 0) {
            <p class="text-meta text-fg-muted" [attr.data-testid]="'standards-menu-' + entry.key">
              {{ 'standardsSettings.inMenu' | transloco: { items: own.join(', ') } }}
            </p>
          }
        </div>
      }
    </ng-template>

    @let pending = pendingRemove();
    <app-confirm-dialog
      [open]="pending !== null"
      [title]="'standardsSettings.confirm.title' | transloco: { name: pending?.name }"
      [message]="'standardsSettings.confirm.body' | transloco: { name: pending?.name }"
      [confirmLabel]="'standardsSettings.confirm.confirm' | transloco"
      [cancelLabel]="'common.cancel' | transloco"
      confirmVariant="danger"
      [busy]="busy() !== null"
      (confirmed)="remove()"
      (cancelled)="pendingRemove.set(null)"
    />
  `,
})
export class StandardsPage {
  protected readonly store = inject(PackagesStore);
  private readonly selectedOrg = inject(SelectedOrgService);
  private readonly notifications = inject(NotificationService);
  private readonly transloco = inject(TranslocoService);

  protected readonly nav = STANDARDS_NAV;
  protected readonly state = this.store.state;

  protected readonly canManage = computed(() =>
    hasAnyPermission(this.selectedOrg.currentOrg()?.permissions, 'org:manage'),
  );

  /** The package being saved (one at a time). */
  protected readonly busy = signal<string | null>(null);
  protected readonly pendingRemove = signal<PackageCatalogueEntry | null>(null);
  /** i18n key of the last save error, shown in place. */
  protected readonly error = signal<string | null>(null);
  protected readonly removal = signal<RemovalNotice | null>(null);

  protected readonly base = computed(
    () => this.store.catalogue().find((e) => e.kind === 'base') ?? null,
  );
  protected readonly groups = computed(() => {
    const standards = this.store.catalogue().filter((e) => isStandardKey(e.key));
    return PACKAGE_GROUPS.map((key: PackageGroup) => ({
      key,
      entries: standards.filter((e) => e.group === key),
    })).filter((g) => g.entries.length > 0);
  });
  protected readonly addons = computed(() =>
    this.store.catalogue().filter((e) => isAddonKey(e.key)),
  );
  /** Menu items every standard adds: shown once above the standards, not on each card. */
  protected readonly sharedMenu = computed(() => sharedStandardMenu(this.store.catalogue()));
  /** Cards whose "Hva følger med?" is open. */
  private readonly expanded = signal<ReadonlySet<string>>(new Set());

  protected isOpen(key: string): boolean {
    return this.expanded().has(key);
  }

  protected toggle(key: string): void {
    this.expanded.update((prev) => {
      const next = new Set(prev);
      if (!next.delete(key)) {
        next.add(key);
      }
      return next;
    });
  }

  /** The package's own menu items (the base keeps its full list). */
  protected ownMenuOf(entry: PackageCatalogueEntry): string[] {
    return entry.kind === 'base' ? [...entry.menu] : ownMenu(entry, this.sharedMenu());
  }

  protected readonly levelKey = computed(() => {
    const tier = this.state()?.price.tier ?? 0;
    return `standardsSettings.price.level${Math.min(Math.max(tier, 0), 2)}`;
  });
  /** "1–10" with an en dash for display. */
  protected readonly bandLabel = computed(() =>
    (this.state()?.price.band ?? '1-10').replace('-', '–'),
  );

  protected moduleNames(keys: readonly string[]): string {
    return keys.map((k) => this.transloco.translate(`modules.names.${k}`)).join(', ');
  }

  protected add(entry: PackageCatalogueEntry): void {
    const orgId = this.selectedOrg.currentOrgId();
    if (!orgId || this.busy() || !(isStandardKey(entry.key) || isAddonKey(entry.key))) {
      return;
    }
    this.busy.set(entry.key);
    this.error.set(null);
    this.removal.set(null);
    this.store.change(orgId, { add: [entry.key], source: 'settings' }).subscribe({
      next: (res) => {
        this.busy.set(null);
        const added = res.catalogue.find((e) => e.key === entry.key) ?? entry;
        if (added.menu.length > 0) {
          this.notifications.success('standardsSettings.toast.added', {
            name: added.name,
            items: added.menu.join(', '),
          });
        } else {
          this.notifications.success('standardsSettings.toast.addedPlain', { name: added.name });
        }
      },
      error: (err: unknown) => this.failed(err),
    });
  }

  protected askRemove(entry: PackageCatalogueEntry): void {
    this.error.set(null);
    this.pendingRemove.set(entry);
  }

  protected remove(): void {
    const entry = this.pendingRemove();
    const orgId = this.selectedOrg.currentOrgId();
    if (!entry || !orgId || this.busy() || !(isStandardKey(entry.key) || isAddonKey(entry.key))) {
      return;
    }
    this.busy.set(entry.key);
    this.removal.set(null);
    this.store.change(orgId, { remove: [entry.key], source: 'settings' }).subscribe({
      next: (res) => {
        this.busy.set(null);
        this.pendingRemove.set(null);
        // The removed package's modules that stay on because they hold data.
        const own = new Set(entry.modules);
        const kept = res.kept_modules.filter((m) => own.has(m));
        this.removal.set({ name: entry.name, kept });
        this.notifications.success('standardsSettings.toast.removed', { name: entry.name });
      },
      error: (err: unknown) => {
        this.pendingRemove.set(null);
        this.failed(err);
      },
    });
  }

  private failed(err: unknown): void {
    this.busy.set(null);
    this.error.set(
      err instanceof HttpErrorResponse && err.status === 403
        ? 'standardsSettings.errors.forbidden'
        : 'standardsSettings.errors.save',
    );
  }
}
