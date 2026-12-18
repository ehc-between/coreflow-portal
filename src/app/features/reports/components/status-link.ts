import { ChangeDetectionStrategy, Component, Injector, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { provideSharedScope } from '../../../core/i18n/shared-scope';
import { ModuleService } from '../../../core/modules/module.service';
import { SelectedOrgService } from '../../../core/org/selected-org.service';
import { TEXT_LINK } from '../../../shared/requirement-locations/location-links';
import { REPORTS_MODULE, REPORTS_PERMISSIONS } from '../data/reports.models';

/**
 * The one "Status" view (S5, #150): `/reports/status` (Status og nøkkeltall) is where the
 * whole readiness picture lives. Other readiness views (Rapporter › Klar for revisjon,
 * Standarder › Kravdekning, Start) link to it with this line. Renders nothing without the
 * reports module or `reports:read`. Brings its own `reports` scope.
 */
@Component({
  selector: 'app-reports-status-link',
  imports: [RouterLink, TranslocoPipe],
  viewProviders: [provideSharedScope('reports')],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block empty:hidden' },
  template: `
    @if (open()) {
      <p class="text-meta text-fg-muted" data-testid="reports-status-link">
        {{ 'reports.statusLink.body' | transloco }}
        <a routerLink="/reports/status" [class]="textLink">{{
          'reports.statusLink.link' | transloco
        }}</a>
      </p>
    }
  `,
})
export class ReportsStatusLink {
  private readonly injector = inject(Injector);
  private readonly org = inject(SelectedOrgService);

  protected readonly textLink = TEXT_LINK;
  /** Permission first: ModuleService is only asked (and loaded) for readers of reports. */
  protected readonly open = computed(
    () =>
      (this.org.currentOrg()?.permissions.includes(REPORTS_PERMISSIONS.read) ?? false) &&
      this.injector.get(ModuleService).isEnabled(REPORTS_MODULE),
  );
}
