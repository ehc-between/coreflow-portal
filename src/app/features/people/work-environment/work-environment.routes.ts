import { Routes } from '@angular/router';
import { provideTranslocoScope } from '@jsverse/transloco';
import { permissionGuard } from '../../../core/auth/permission.guard';
import { unsavedChangesGuard } from '../../../core/forms/unsaved-changes.guard';

const read = permissionGuard('hse:read', { redirectTo: '/people' });
const write = permissionGuard('hse:write', { redirectTo: '/people/work-environment' });

/**
 * Arbeidsmiljøkartlegging at `/people/work-environment` (Folk, ISO 45001 6.1.2). It
 * belongs to the HSE module: `app.routes.ts` gates the `hse` module, reading needs
 * `hse:read`, creating and editing `hse:write`. Scopes: its own (`workEnvironment.*`)
 * plus `hse` for the shared HSE pickers and messages.
 */
export default [
  {
    path: '',
    providers: [provideTranslocoScope('work-environment', 'hse')],
    children: [
      {
        path: '',
        canActivate: [read],
        loadComponent: () => import('./we-list').then((m) => m.WeList),
      },
      {
        path: 'new',
        canActivate: [read, write],
        canDeactivate: [unsavedChangesGuard],
        loadComponent: () => import('./we-form').then((m) => m.WeForm),
      },
      {
        path: ':id',
        canActivate: [read],
        loadComponent: () => import('./we-detail').then((m) => m.WeDetail),
      },
      {
        path: ':id/edit',
        canActivate: [read, write],
        canDeactivate: [unsavedChangesGuard],
        loadComponent: () => import('./we-form').then((m) => m.WeForm),
      },
    ],
  },
] satisfies Routes;
