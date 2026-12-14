import { Routes } from '@angular/router';
import { provideTranslocoScope } from '@jsverse/transloco';

/**
 * `/setup`: onboarding ("CoreFlow enkel start", guarded with `org:manage` in app.routes).
 * The old module-picking wizard's step links (`/setup/profile`, `/setup/modules`, ...)
 * redirect to the start.
 */
export default [
  {
    path: '',
    pathMatch: 'full',
    providers: [provideTranslocoScope('modules', 'onboarding')],
    loadComponent: () => import('./setup/onboarding-wizard').then((m) => m.OnboardingWizard),
  },
  { path: '**', redirectTo: '' },
] satisfies Routes;
