import { Routes } from '@angular/router';
import { provideTranslocoScope } from '@jsverse/transloco';
import { permissionGuard } from '../../../core/auth/permission.guard';
import { unsavedChangesGuard } from '../../../core/forms/unsaved-changes.guard';

/** Without `hse:health_read` a member lands on their own schedule. */
const read = permissionGuard('hse:health_read', {
  redirectTo: '/people/health-surveillance/mine',
});
const write = permissionGuard('hse:health_write', { redirectTo: '/people/health-surveillance' });

/**
 * Health surveillance (helseovervåking, kap. 14) at `/people/health-surveillance`.
 * `app.routes.ts` gates it on the `hse` module only (not `people:read`), so access is
 * decided here: the register needs `hse:health_read`, changes `hse:health_write`, and
 * `/mine` (the member's own schedule) needs membership only. Scopes: its own
 * (`healthSurveillance.*`) plus `hse` for the shared HSE pickers.
 */
export default [
  {
    path: '',
    providers: [provideTranslocoScope('health-surveillance', 'hse')],
    children: [
      {
        path: '',
        canActivate: [read],
        loadComponent: () => import('./hs-list').then((m) => m.HsList),
      },
      {
        path: 'mine',
        loadComponent: () => import('./hs-mine').then((m) => m.HsMine),
      },
      {
        path: 'exposures',
        canActivate: [read],
        loadComponent: () => import('./hs-exposures').then((m) => m.HsExposures),
      },
      {
        path: 'new',
        canActivate: [read, write],
        canDeactivate: [unsavedChangesGuard],
        loadComponent: () => import('./hs-form').then((m) => m.HsForm),
      },
      {
        path: ':id',
        canActivate: [read],
        loadComponent: () => import('./hs-detail').then((m) => m.HsDetail),
      },
      {
        path: ':id/edit',
        canActivate: [read, write],
        canDeactivate: [unsavedChangesGuard],
        loadComponent: () => import('./hs-form').then((m) => m.HsForm),
      },
    ],
  },
] satisfies Routes;
