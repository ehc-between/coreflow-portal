import { Injectable, Signal, computed, inject } from '@angular/core';
import { AuthService } from '../core/auth/auth.service';
import { ModuleService } from '../core/modules/module.service';
import { SelectedOrgService } from '../core/org/selected-org.service';
import { PackagesStore } from '../core/packages/packages.store';
import { AREAS, AreaContext, AreaDef, AreaKey, visibleAreas } from './areas';

/**
 * The menu as the current user sees it: `AREAS` filtered by the org's packages
 * (`PackagesStore`, `GET /orgs/{org}/packages`), its enabled modules and the user's
 * permissions. Read by the top menu and the area overview pages, so both always agree.
 */
@Injectable({ providedIn: 'root' })
export class MenuAreas {
  private readonly modules = inject(ModuleService);
  private readonly selectedOrg = inject(SelectedOrgService);
  private readonly auth = inject(AuthService);
  private readonly packages = inject(PackagesStore);

  /** The visibility context; `packages` is undefined until the org's packages answered. */
  readonly context: Signal<AreaContext> = computed(() => ({
    isEnabled: (m: string) => this.modules.isEnabled(m),
    permissions: this.selectedOrg.currentOrg()?.permissions ?? [],
    superuser: this.auth.isSuperuser(),
    packages: this.packages.loaded() ? this.packages.state() : undefined,
  }));

  readonly areas: Signal<AreaDef[]> = computed(() => visibleAreas(AREAS, this.context()));

  /** Whether the user may change the org's standards ("Legg til mer →"). */
  readonly canManage = computed(
    () => this.selectedOrg.currentOrg()?.permissions?.includes('org:manage') ?? false,
  );

  /** One visible area (null when the user cannot see it). */
  area(key: AreaKey): AreaDef | null {
    return this.areas().find((a) => a.key === key) ?? null;
  }
}
