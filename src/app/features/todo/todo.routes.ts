import { Routes } from '@angular/router';
import { provideTranslocoScope } from '@jsverse/transloco';

/**
 * Å gjøre (`/todo`): open to every member; every source in the feed is permission-filtered by
 * the backend. `?filter=all|mine|waiting|overdue|week|messages`. Strings: scope `todo` (+ `tasks`
 * for work-item reasons and `home` for suggestion texts).
 */
const routes: Routes = [
  {
    path: '',
    providers: [provideTranslocoScope('todo', 'tasks', 'home')],
    loadComponent: () => import('./todo-page').then((m) => m.TodoPage),
  },
];

export default routes;
