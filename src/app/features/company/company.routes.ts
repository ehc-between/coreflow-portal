import { inject } from '@angular/core';
import { CanActivateFn, Router, Routes } from '@angular/router';
import { map } from 'rxjs';
import { PackagesStore } from '../../core/packages/packages.store';
import { MenuAreas } from '../../layout/menu-areas';

/**
 * `/company/topics` (the old Fagområder page) moved into the standard areas
 * (docs/packages-plan.md §6): the first visible of Sikkerhet, Personvern, Miljø, then the
 * KI systems, else Bedriften itself. Waits for the org's packages so the choice is right.
 */
export const topicsRedirect: CanActivateFn = () => {
  const router = inject(Router);
  const menu = inject(MenuAreas);
  return inject(PackagesStore)
    .ensureLoaded()
    .pipe(
      map(() => {
        const area = (['security', 'privacy', 'environment'] as const).find((k) => menu.area(k));
        if (area) return router.parseUrl(menu.area(area)!.path);
        const ai = menu.area('company')?.items.find((i) => i.key === 'aiSystems');
        return router.parseUrl(ai ? ai.path : '/company');
      }),
    );
};

/**
 * Bedriften (`/company`, docs/ia-v2.md §5.4 / §9.2): the area overview. Not
 * module-guarded: each card hides when its module is off. `app.routes.ts` (SHELL) mounts
 * this file and sets the area title.
 */
export default [
  {
    path: '',
    pathMatch: 'full',
    loadComponent: () => import('./company-page').then((m) => m.CompanyPage),
  },
  { path: 'topics', canActivate: [topicsRedirect], children: [] },
] satisfies Routes;
