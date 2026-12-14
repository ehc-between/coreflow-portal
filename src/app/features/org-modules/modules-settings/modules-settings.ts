import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { LanguageService } from '../../../core/i18n/language.service';
import { ModuleService } from '../../../core/modules/module.service';
import { FRAMEWORK_KEYS, OrgModule, PackagesResponse } from '../../../core/modules/module.models';
import { ModulesApi, moduleErrorDetail } from '../../../core/modules/modules-api';
import { NotificationService } from '../../../core/notifications/notification.service';
import { SelectedOrgService } from '../../../core/org/selected-org.service';
import { Alert } from '../../../shared/ui/alert/alert';
import { Badge } from '../../../shared/ui/badge/badge';
import { Button } from '../../../shared/ui/button/button';
import { Card } from '../../../shared/ui/card/card';
import { ConfirmDialog } from '../../../shared/ui/confirm-dialog/confirm-dialog';
import { Icon } from '../../../shared/ui/icon/icon';
import { Switch } from '../../../shared/ui/switch/switch';
import { AskPanelService } from '../../ask/ask-panel.service';
import { frameworkShortKey } from '../frameworks';
import { WhyItMatters } from '../../../shared/guidance/why-it-matters';
import { HelpStrip } from '../../../shared/ui/help-strip/help-strip';
import { PageHeader } from '../../../shared/ui/page-header/page-header';
import { ModuleNav } from '../../../shared/ui/module-nav/module-nav';
import { STANDARDS_NAV } from '../../org-settings/standards/standards-nav';
import { providePageContext } from '../../../core/ai/page-context';
import { moduleDescriptionKey, moduleNameKey, moduleNameList } from '../module-names';

export type ModuleStatusFilter = 'all' | 'enabled' | 'disabled';

/** Filters the module list by status, framework and a free-text query (on the translated texts). */
export function filterModules(
  modules: readonly OrgModule[],
  options: {
    readonly status: ModuleStatusFilter;
    readonly framework: string;
    readonly query: string;
    readonly text: (module: OrgModule) => string;
  },
): OrgModule[] {
  const q = options.query.trim().toLocaleLowerCase();
  return modules.filter(
    (m) =>
      (options.status === 'all' || (options.status === 'enabled') === m.enabled) &&
      (!options.framework || m.frameworks.includes(options.framework)) &&
      (!q || options.text(m).toLocaleLowerCase().includes(q)),
  );
}

/**
 * The module that carries most of a framework's day-to-day work: when the
 * framework is in scope but this module is off, the page says so.
 */
export const FRAMEWORK_KEY_MODULE: Readonly<Record<string, string>> = {
  iso9001: 'deviations',
  iso27001: 'risk',
  iso14001: 'environment',
  iso45001: 'hse',
  iso42001: 'ai_governance',
  eu_ai_act: 'ai_governance',
  gdpr: 'privacy',
  nis2: 'continuity',
};

/** Frameworks in scope whose key module exists but is switched off. */
export function scopeGaps(
  frameworks: readonly string[],
  modules: readonly OrgModule[],
): { framework: string; module: OrgModule }[] {
  const out: { framework: string; module: OrgModule }[] = [];
  for (const framework of frameworks) {
    const key = FRAMEWORK_KEY_MODULE[framework];
    const module = modules.find((m) => m.key === key);
    if (module && !module.enabled && !out.some((g) => g.module.key === module.key)) {
      out.push({ framework, module });
    }
  }
  return out;
}

/**
 * Settings → Modules (`org:manage`): every module of the platform as a card
 * with an on/off switch, its frameworks and dependency hints. Turning a module
 * off asks first (data is kept; members lose access until it's back on). The
 * backend owns the dependency rules; its 409s are explained in place. Changes
 * reload the shared {@link ModuleService}, so the nav follows immediately.
 */
@Component({
  selector: 'app-modules-settings',
  imports: [
    RouterLink,
    TranslocoPipe,
    Alert,
    Badge,
    Button,
    Card,
    ConfirmDialog,
    Icon,
    Switch,
    HelpStrip,
    WhyItMatters,
    PageHeader,
    ModuleNav,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mx-auto max-w-[1180px] px-4 pt-6 pb-12 sm:px-8 sm:pt-7">
      <app-page-header
        titleKey="modules.settings.title"
        descriptionKey="modules.settings.subtitle"
        [breadcrumbs]="[
          { labelKey: 'settings.hub.title', link: '/settings' },
          { labelKey: 'standardsSettings.title', link: '/settings/standards' },
          { labelKey: 'modules.settings.title' },
        ]"
      />
      <app-module-nav [items]="standardsNav" labelKey="standardsSettings.tabs.label" />
      <div class="mb-[18px] -mt-2 flex flex-wrap items-start justify-end gap-3">
        <div class="flex flex-wrap gap-2">
          <app-button variant="secondary" size="sm" (click)="askFit()">
            <app-icon name="spark" [size]="15" />
            {{ 'modules.settings.askFit' | transloco }}
          </app-button>
          <a
            routerLink="/setup"
            class="inline-flex h-8 items-center gap-2 rounded-tile border border-border bg-surface px-3 text-ui font-semibold text-fg hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-accent"
          >
            <app-icon name="sliders" [size]="15" />
            {{ 'modules.settings.runWizard' | transloco }}
          </a>
        </div>
      </div>

      <app-help-strip scope="settings" page="modules" lesson="modules-basics" />

      @for (gap of gaps(); track gap.module.key) {
        <p
          class="mb-3 flex flex-wrap items-center gap-2 rounded-tile border border-warn/30 bg-warn-soft px-3 py-2 text-ui text-warn-ink"
          role="status"
          data-testid="scope-gap"
        >
          <app-icon name="alert" [size]="15" />
          <span class="min-w-0 flex-1">{{
            'modules.settings.scopeGap'
              | transloco
                : {
                    framework: (frameworkShortKey(gap.framework) | transloco),
                    module: (nameKey(gap.module) | transloco),
                  }
          }}</span>
          <app-button size="sm" variant="secondary" (click)="request(gap.module, true)">
            {{
              'modules.settings.turnOn' | transloco: { module: (nameKey(gap.module) | transloco) }
            }}
          </app-button>
        </p>
      }

      @if (!orgId()) {
        <app-card>
          <p class="py-8 text-center text-body text-fg-muted">
            {{ 'modules.common.noOrg' | transloco }}
          </p>
        </app-card>
      } @else {
        <!-- U09: whole packages first; the module list below is the fine-tuning -->
        @if (packages(); as p) {
          <section class="mb-5" aria-labelledby="packages-title" data-testid="module-packages">
            <h2 id="packages-title" class="text-section font-bold text-fg">
              {{ 'modules.packages.sectionTitle' | transloco }}
            </h2>
            <p class="mb-3 text-ui text-fg-muted">
              {{ 'modules.packages.coverage' | transloco: { on: p.enabled, total: p.total } }}
              {{ 'modules.packages.sectionBody' | transloco }}
            </p>
            <ul class="grid gap-2 sm:grid-cols-2">
              @for (pkg of p.items; track pkg.key) {
                <li
                  class="flex items-start justify-between gap-3 rounded-tile border border-border bg-surface px-3 py-2.5"
                >
                  <span class="min-w-0">
                    <span class="block text-ui font-semibold text-fg">{{
                      'modules.packages.items.' + pkg.key + '.name' | transloco
                    }}</span>
                    <span class="block text-meta text-fg-muted">{{
                      'modules.packages.items.' + pkg.key + '.description' | transloco
                    }}</span>
                  </span>
                  @if (pkg.covered) {
                    <app-badge tone="pass">{{ 'modules.packages.covered' | transloco }}</app-badge>
                  } @else {
                    <app-button
                      size="sm"
                      variant="secondary"
                      [loading]="applyingPackage() === pkg.key"
                      [disabled]="applyingPackage() !== null"
                      (click)="applyPackage(pkg.key)"
                    >
                      {{ 'modules.packages.apply' | transloco }}
                    </app-button>
                  }
                </li>
              }
            </ul>
          </section>
        }
        <div class="mb-4 flex flex-col gap-2 sm:flex-row sm:items-end" role="search">
          <label class="flex flex-1 flex-col gap-1 text-meta font-semibold text-fg-muted">
            {{ 'modules.settings.search' | transloco }}
            <input
              type="search"
              class="h-9 rounded-tile border border-border bg-bg px-3 text-ui font-normal text-fg outline-none focus:border-accent"
              [value]="query()"
              (input)="query.set($any($event.target).value)"
              [placeholder]="'modules.settings.searchPlaceholder' | transloco"
            />
          </label>
          <label class="flex flex-col gap-1 text-meta font-semibold text-fg-muted">
            {{ 'modules.settings.statusFilter' | transloco }}
            <select
              class="h-9 rounded-tile border border-border bg-bg px-2 text-ui font-normal text-fg outline-none focus:border-accent"
              [value]="status()"
              (change)="status.set($any($event.target).value)"
            >
              @for (option of statusOptions; track option) {
                <option [value]="option">
                  {{ 'modules.settings.status.' + option | transloco }}
                </option>
              }
            </select>
          </label>
          <label class="flex flex-col gap-1 text-meta font-semibold text-fg-muted">
            {{ 'modules.settings.frameworkFilter' | transloco }}
            <select
              class="h-9 rounded-tile border border-border bg-bg px-2 text-ui font-normal text-fg outline-none focus:border-accent"
              [value]="framework()"
              (change)="framework.set($any($event.target).value)"
            >
              <option value="">{{ 'modules.settings.allFrameworks' | transloco }}</option>
              @for (fw of frameworks; track fw) {
                <option [value]="fw">{{ frameworkShortKey(fw) | transloco }}</option>
              }
            </select>
          </label>
        </div>

        @if (error(); as message) {
          <app-alert class="mb-4 block">{{ message }}</app-alert>
        }

        @if (loading()) {
          <app-card>
            <p class="py-10 text-center text-body text-fg-muted">
              {{ 'common.loading' | transloco }}
            </p>
          </app-card>
        } @else if (loadFailed()) {
          <app-card>
            <div class="flex flex-col items-center gap-3 py-10 text-center">
              <p class="text-body text-fg-muted">{{ 'modules.common.loadFailed' | transloco }}</p>
              <app-button size="sm" variant="secondary" (click)="load()">
                {{ 'modules.common.retry' | transloco }}
              </app-button>
            </div>
          </app-card>
        } @else if (modules().length === 0) {
          <app-card>
            <div class="flex flex-col items-center gap-2 py-10 text-center">
              <p class="text-card font-bold text-fg">
                {{ 'modules.settings.empty.title' | transloco }}
              </p>
              <p class="max-w-md text-ui text-fg-muted">
                {{ 'modules.settings.empty.body' | transloco }}
              </p>
            </div>
          </app-card>
        } @else {
          <p class="mb-2 text-ui text-fg-muted" role="status">
            {{
              'modules.settings.count'
                | transloco
                  : { shown: visible().length, enabled: enabledCount(), total: modules().length }
            }}
          </p>
          @if (visible().length === 0) {
            <app-card>
              <p class="py-8 text-center text-body text-fg-muted">
                {{ 'modules.settings.noMatches' | transloco }}
              </p>
            </app-card>
          } @else {
            <ul class="grid gap-3 md:grid-cols-2" data-testid="module-list">
              @for (m of visible(); track m.key) {
                <li
                  class="flex flex-col gap-2.5 rounded-card border bg-surface p-4 shadow-card"
                  [class]="m.enabled ? 'border-accent-border' : 'border-border'"
                  [attr.data-module]="m.key"
                >
                  <div class="flex items-start gap-3">
                    <div class="min-w-0 flex-1">
                      <h2 class="text-card font-bold text-fg" [id]="'module-' + m.key">
                        {{ nameKey(m) | transloco }}
                      </h2>
                      <p class="mt-0.5 text-ui text-fg-muted">
                        {{ descriptionKey(m) | transloco }}
                      </p>
                    </div>
                    @if (m.always_on) {
                      <app-badge tone="accent">{{
                        'modules.settings.alwaysOn' | transloco
                      }}</app-badge>
                    } @else {
                      <div class="w-auto flex-none" [attr.aria-describedby]="'module-' + m.key">
                        <app-switch
                          [checked]="m.enabled"
                          [class.pointer-events-none]="saving() === m.key"
                          [class.opacity-60]="saving() === m.key"
                          (checkedChange)="request(m, $event)"
                        >
                          <span class="sr-only">{{ nameKey(m) | transloco }}</span>
                          {{
                            (m.enabled ? 'modules.settings.on' : 'modules.settings.off') | transloco
                          }}
                        </app-switch>
                      </div>
                    }
                  </div>

                  @if (m.frameworks.length) {
                    <div class="flex flex-wrap gap-1">
                      @for (fw of m.frameworks; track fw) {
                        <button
                          type="button"
                          class="rounded-full focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
                          [attr.aria-label]="
                            'modules.settings.filterByFramework'
                              | transloco: { framework: (frameworkShortKey(fw) | transloco) }
                          "
                          (click)="framework.set(fw)"
                        >
                          <app-badge>{{ frameworkShortKey(fw) | transloco }}</app-badge>
                        </button>
                      }
                    </div>
                  }
                  @if (m.depends_on.length) {
                    <p class="text-meta text-fg-subtle">
                      {{
                        'modules.settings.dependsOn' | transloco: { modules: names(m.depends_on) }
                      }}
                    </p>
                  }
                  @if (m.required_by.length) {
                    <p class="text-meta text-fg-subtle">
                      {{
                        'modules.settings.requiredBy' | transloco: { modules: names(m.required_by) }
                      }}
                    </p>
                  }
                  @if (m.enabled && m.portal_path) {
                    <a
                      [routerLink]="'/' + m.portal_path"
                      class="self-start text-ui font-semibold text-accent hover:underline"
                    >
                      {{ 'modules.settings.open' | transloco }}
                    </a>
                  }
                </li>
              }
            </ul>
          }
        }
      }

      <app-confirm-dialog
        [open]="pendingDisable() !== null"
        [title]="'modules.settings.disableTitle' | transloco: { module: pendingName() }"
        [message]="'modules.settings.disableBody' | transloco: { module: pendingName() }"
        [confirmLabel]="'modules.settings.disableConfirm' | transloco"
        [cancelLabel]="'common.cancel' | transloco"
        [busy]="saving() !== null"
        confirmVariant="danger"
        (confirmed)="confirmDisable()"
        (cancelled)="pendingDisable.set(null)"
      />

      <app-why-it-matters class="mt-6 block" scope="settings" page="modules" />
    </div>
  `,
})
export class ModulesSettings {
  protected readonly standardsNav = STANDARDS_NAV;
  private readonly api = inject(ModulesApi);
  private readonly moduleService = inject(ModuleService);
  private readonly selectedOrg = inject(SelectedOrgService);
  private readonly notifications = inject(NotificationService);
  private readonly transloco = inject(TranslocoService);
  private readonly ask = inject(AskPanelService);
  private readonly language = inject(LanguageService);

  protected readonly frameworks = FRAMEWORK_KEYS;
  protected readonly statusOptions: readonly ModuleStatusFilter[] = ['all', 'enabled', 'disabled'];
  protected readonly frameworkShortKey = frameworkShortKey;

  protected readonly orgId = this.selectedOrg.currentOrgId;
  protected readonly modules = signal<readonly OrgModule[]>([]);
  protected readonly loading = signal(false);
  protected readonly loadFailed = signal(false);
  protected readonly saving = signal<string | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly pendingDisable = signal<OrgModule | null>(null);
  /** U09: the module packages (null when they could not be loaded). */
  protected readonly packages = signal<PackagesResponse | null>(null);
  protected readonly applyingPackage = signal<string | null>(null);

  protected readonly query = signal('');
  protected readonly status = signal<ModuleStatusFilter>('all');
  protected readonly framework = signal('');

  /** Frameworks in the organisation profile (for the scope-gap hints). */
  protected readonly profileFrameworks = signal<readonly string[]>([]);
  protected readonly gaps = computed(() => scopeGaps(this.profileFrameworks(), this.modules()));

  protected readonly visible = computed(() => {
    const collator = new Intl.Collator(this.language.active() === 'nb' ? 'nb' : 'en');
    return filterModules(this.modules(), {
      status: this.status(),
      framework: this.framework(),
      query: this.query(),
      text: (m) =>
        `${this.language.translate(moduleNameKey(m.key))} ${this.language.translate(moduleDescriptionKey(m.key))} ${m.key}`,
    }).sort((a, b) =>
      collator.compare(
        this.language.translate(moduleNameKey(a.key)),
        this.language.translate(moduleNameKey(b.key)),
      ),
    );
  });
  protected readonly enabledCount = computed(() => this.modules().filter((m) => m.enabled).length);
  protected readonly pendingName = computed(() => {
    const m = this.pendingDisable();
    return m ? this.names([m.key]) : '';
  });

  constructor() {
    providePageContext(() => ({
      module: null,
      entityType: 'org_module',
      view: 'settings',
      title: this.language.translate('modules.settings.title'),
    }));

    effect(() => {
      const orgId = this.orgId();
      untracked(() => {
        this.modules.set([]);
        this.profileFrameworks.set([]);
        this.error.set(null);
        if (orgId) {
          this.load();
          this.api.getProfile(orgId).subscribe({
            next: (profile) => {
              if (this.orgId() === orgId) this.profileFrameworks.set(profile.frameworks ?? []);
            },
            error: () => undefined,
          });
        }
      });
    });
  }

  protected nameKey(m: OrgModule): string {
    return m.name_key || moduleNameKey(m.key);
  }

  protected descriptionKey(m: OrgModule): string {
    return m.description_key || moduleDescriptionKey(m.key);
  }

  protected names(keys: readonly string[]): string {
    return moduleNameList((key) => this.language.translate(key), this.language.active(), keys);
  }

  load(): void {
    const orgId = this.orgId();
    if (!orgId) {
      return;
    }
    this.loading.set(true);
    this.loadFailed.set(false);
    this.api.packages(orgId).subscribe({
      next: (packages) => {
        if (this.orgId() === orgId) this.packages.set(packages);
      },
      error: () => this.packages.set(null),
    });
    this.api.list(orgId).subscribe({
      next: (modules) => {
        if (this.orgId() === orgId) {
          this.modules.set(modules);
          this.loading.set(false);
        }
      },
      error: () => {
        this.loading.set(false);
        this.loadFailed.set(true);
      },
    });
  }

  /** U09: switch a whole package on (never switches anything off). */
  protected applyPackage(key: string): void {
    const orgId = this.orgId();
    if (!orgId || this.applyingPackage()) {
      return;
    }
    this.applyingPackage.set(key);
    this.api.applyPackage(orgId, key).subscribe({
      next: () => {
        this.applyingPackage.set(null);
        this.notifications.success('modules.packages.appliedToast');
        this.moduleService.reload();
        this.load();
      },
      error: () => {
        this.applyingPackage.set(null);
        this.notifications.error('modules.packages.applyFailed');
      },
    });
  }

  /** Switch flipped: turning on applies directly, turning off asks first. */
  protected request(m: OrgModule, enabled: boolean): void {
    if (this.saving()) {
      return;
    }
    if (enabled) {
      this.apply(m, true);
    } else {
      this.pendingDisable.set(m);
    }
  }

  protected confirmDisable(): void {
    const m = this.pendingDisable();
    if (m) {
      this.apply(m, false);
    }
  }

  protected askFit(): void {
    const enabled = this.modules()
      .filter((m) => m.enabled)
      .map((m) => m.key);
    this.ask.showWith(
      this.transloco.translate('modules.settings.askFitPrompt', {
        modules: enabled.length ? this.names(enabled) : '-',
      }),
    );
  }

  private apply(m: OrgModule, enabled: boolean): void {
    const orgId = this.orgId();
    if (!orgId) {
      return;
    }
    this.saving.set(m.key);
    this.error.set(null);
    this.api.setEnabled(orgId, m.key, enabled).subscribe({
      next: () => {
        this.saving.set(null);
        this.pendingDisable.set(null);
        this.notifications.success(
          enabled ? 'modules.settings.enabledToast' : 'modules.settings.disabledToast',
        );
        this.load();
        this.moduleService.reload();
      },
      error: (err: unknown) => {
        this.saving.set(null);
        this.pendingDisable.set(null);
        this.error.set(this.errorMessage(err));
      },
    });
  }

  private errorMessage(err: unknown): string {
    const detail = moduleErrorDetail(err);
    switch (detail?.code) {
      case 'module_dependency_disabled':
        return this.transloco.translate('modules.settings.errors.dependencyDisabled', {
          module: this.names([detail.module]),
          modules: this.names(detail.missing),
        });
      case 'module_required_by':
        return this.transloco.translate('modules.settings.errors.requiredBy', {
          module: this.names([detail.module]),
          modules: this.names(detail.modules),
        });
      case 'module_always_on':
        return this.transloco.translate('modules.settings.errors.alwaysOn', {
          module: this.names([detail.module]),
        });
      case 'unknown_module':
        return this.transloco.translate('modules.settings.errors.unknown');
      default:
        return this.transloco.translate('modules.common.saveFailed');
    }
  }
}
