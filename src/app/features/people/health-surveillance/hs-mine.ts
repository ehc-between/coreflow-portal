import {
  ChangeDetectionStrategy,
  Component,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { SelectedOrgService } from '../../../core/org/selected-org.service';
import { LocalDayPipe } from '../../../shared/locale/locale-pipes';
import { Card } from '../../../shared/ui/card/card';
import { EmptyState } from '../../../shared/ui/empty-state/empty-state';
import { ErrorState } from '../../../shared/ui/error-state/error-state';
import { LoadingState } from '../../../shared/ui/loading-state/loading-state';
import { ModuleNav } from '../../../shared/ui/module-nav/module-nav';
import { PageHeader } from '../../../shared/ui/page-header/page-header';
import { StatusBadge } from '../../../shared/ui/status-badge/status-badge';
import { HealthSurveillanceApi } from './data/health-surveillance-api';
import { dueBadge } from './data/health-surveillance-format';
import { HealthRecord } from './data/health-surveillance.models';
import {
  HS_NAV,
  HS_NAV_MINE_ONLY,
  HS_PEOPLE_CRUMB,
  HsExposureName,
  HsPrivacyNote,
  injectHsPermissions,
} from './hs-shared';

/**
 * `/people/health-surveillance/mine` ("Mine helsekontroller"): the signed-in
 * employee's own schedule, open to every member. Exposure, interval, last and next
 * examination and the provider; never a note.
 */
@Component({
  selector: 'app-hs-mine',
  imports: [
    TranslocoPipe,
    LocalDayPipe,
    Card,
    EmptyState,
    ErrorState,
    HsExposureName,
    HsPrivacyNote,
    LoadingState,
    ModuleNav,
    PageHeader,
    StatusBadge,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mx-auto max-w-[1180px] px-4 pt-6 pb-12 sm:px-8 sm:pt-7">
      <app-page-header
        titleKey="healthSurveillance.mine.title"
        descriptionKey="healthSurveillance.mine.description"
        [breadcrumbs]="crumbs"
      />
      <app-module-nav
        class="mb-4 block"
        [items]="perms.read() ? nav : navMine"
        labelKey="healthSurveillance.title"
      />
      <app-hs-privacy-note class="mb-4" />

      @switch (state()) {
        @case ('loading') {
          <app-loading-state [rows]="3" />
        }
        @case ('error') {
          <app-error-state (retry)="reload()" />
        }
        @default {
          @if (items().length) {
            <ul class="flex flex-col gap-3" data-testid="hs-mine-rows">
              @for (r of items(); track r.id) {
                @let due = dueOf(r);
                <li>
                  <app-card>
                    <div class="flex flex-wrap items-start justify-between gap-3">
                      <div class="min-w-0">
                        <h2 class="font-display text-card font-bold text-fg">
                          <app-hs-exposure-name [exposure]="r.exposure_type" />
                        </h2>
                        <p class="mt-0.5 text-ui text-fg-muted">
                          {{
                            'healthSurveillance.detail.interval'
                              | transloco: { count: r.interval_months }
                          }}
                          @if (r.provider?.title) {
                            · {{ r.provider?.title }}
                          }
                        </p>
                      </div>
                      <app-status-badge
                        meaning="lifecycle"
                        [value]="due.value"
                        [labelKey]="due.labelKey"
                        [labelParams]="due.params"
                      />
                    </div>
                    <dl class="mt-3 grid gap-3 text-ui sm:grid-cols-2">
                      <div>
                        <dt class="text-meta text-fg-muted">
                          {{ 'healthSurveillance.fields.due' | transloco }}
                        </dt>
                        <dd class="text-fg">
                          {{
                            r.due_on
                              ? (r.due_on | localDay)
                              : ('healthSurveillance.mine.notScheduled' | transloco)
                          }}
                        </dd>
                      </div>
                      <div>
                        <dt class="text-meta text-fg-muted">
                          {{ 'healthSurveillance.fields.last_examined_on' | transloco }}
                        </dt>
                        <dd class="text-fg">
                          {{
                            r.last_examined_on
                              ? (r.last_examined_on | localDay)
                              : ('healthSurveillance.mine.never' | transloco)
                          }}
                        </dd>
                      </div>
                    </dl>
                  </app-card>
                </li>
              }
            </ul>
          } @else {
            <app-card>
              <app-empty-state
                icon="shield"
                titleKey="healthSurveillance.mine.emptyTitle"
                bodyKey="healthSurveillance.mine.emptyBody"
                [compact]="true"
                data-testid="hs-mine-empty"
              />
            </app-card>
          }
        }
      }
    </div>
  `,
})
export class HsMine {
  private readonly api = inject(HealthSurveillanceApi);
  private readonly selectedOrg = inject(SelectedOrgService);

  protected readonly perms = injectHsPermissions();
  protected readonly nav = HS_NAV;
  protected readonly navMine = HS_NAV_MINE_ONLY;
  protected readonly crumbs = [HS_PEOPLE_CRUMB, { labelKey: 'healthSurveillance.mine.title' }];
  protected readonly dueOf = dueBadge;

  protected readonly items = signal<readonly HealthRecord[]>([]);
  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');

  constructor() {
    effect(() => {
      const orgId = this.selectedOrg.currentOrgId();
      untracked(() => this.load(orgId));
    });
  }

  private load(orgId: string | null): void {
    if (!orgId) {
      return;
    }
    this.state.set('loading');
    this.api.mine(orgId).subscribe({
      next: (res) => {
        this.items.set(res.items);
        this.state.set('ready');
      },
      error: () => this.state.set('error'),
    });
  }

  protected reload(): void {
    this.load(this.selectedOrg.currentOrgId());
  }
}
