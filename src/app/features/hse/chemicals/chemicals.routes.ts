import { Routes } from '@angular/router';
import { provideTranslocoScope } from '@jsverse/transloco';
import { permissionGuard } from '../../../core/auth/permission.guard';
import { unsavedChangesGuard } from '../../../core/forms/unsaved-changes.guard';

const write = permissionGuard('hse:write', { redirectTo: '/hse/chemicals' });

/**
 * The chemical register (stoffkartotek) under `/hse/chemicals`. The HSE parent
 * already gates `hse` + `hse:read`; creating and editing need `hse:write`.
 * Detail URL = the backend's `url` (`/hse/chemicals/{id}`).
 */
export default [
  {
    path: '',
    providers: [provideTranslocoScope('chemicals', 'hse')],
    children: [
      {
        path: '',
        loadComponent: () => import('./chemicals-list').then((m) => m.ChemicalsList),
      },
      {
        path: 'new',
        canActivate: [write],
        canDeactivate: [unsavedChangesGuard],
        loadComponent: () => import('./chemical-editor').then((m) => m.ChemicalEditor),
      },
      {
        path: ':id',
        loadComponent: () => import('./chemical-detail').then((m) => m.ChemicalDetail),
      },
      {
        path: ':id/edit',
        canActivate: [write],
        canDeactivate: [unsavedChangesGuard],
        loadComponent: () => import('./chemical-editor').then((m) => m.ChemicalEditor),
      },
    ],
  },
] satisfies Routes;
