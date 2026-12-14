import { Routes } from '@angular/router';
import { provideTranslocoScope } from '@jsverse/transloco';
import { orgManageGuard, settingsGuard } from '../../../core/auth/org-manage.guard';

/**
 * `/settings/standards` (WP-P4): Grunnpakke, standards and add-ons for any member
 * (read-only without `org:manage`), and the raw module list under "Avansert"
 * (`org:manage`, the old `/settings/modules`, which now redirects here).
 */
export default [
  {
    path: '',
    pathMatch: 'full',
    title: 'settings.hub.cards.standards',
    providers: [provideTranslocoScope('standards-settings')],
    loadComponent: () => import('./standards-page').then((m) => m.StandardsPage),
  },
  {
    path: 'advanced',
    title: 'settings.hub.cards.modules',
    canActivate: [settingsGuard, orgManageGuard],
    providers: [provideTranslocoScope('modules', 'standards-settings')],
    loadComponent: () =>
      import('../../org-modules/modules-settings/modules-settings').then((m) => m.ModulesSettings),
  },
] satisfies Routes;
