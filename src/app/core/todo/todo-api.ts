import { HttpContext } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiService } from '../http/api.service';
import { SKIP_ERROR_TOAST } from '../http/error.interceptor';
import { TodoActResult, TodoCommand, TodoCount, TodoFilter, TodoList } from './todo.models';

/** The Å gjøre feed (`coreflow-core/docs/todo-api.md`). */
@Injectable({ providedIn: 'root' })
export class TodoApi {
  private readonly api = inject(ApiService);

  private base(orgId: string): string {
    return `v1/orgs/${encodeURIComponent(orgId)}/todo`;
  }

  list(
    orgId: string,
    filter: TodoFilter,
    lang: string,
    opts: { limit?: number; cursor?: string | null } = {},
  ): Observable<TodoList> {
    return this.api.get<TodoList>(this.base(orgId), {
      params: {
        filter,
        lang,
        limit: opts.limit ?? 200,
        ...(opts.cursor ? { cursor: opts.cursor } : {}),
      },
    });
  }

  /** The badge count; a failure keeps the last count (no toast). */
  count(orgId: string): Observable<TodoCount> {
    return this.api.get<TodoCount>(`${this.base(orgId)}/count`, {
      context: new HttpContext().set(SKIP_ERROR_TOAST, true),
    });
  }

  /** Run the row's command (or `command` when given). The caller shows the error. */
  act(orgId: string, itemId: string, command?: TodoCommand): Observable<TodoActResult> {
    return this.api.post<TodoActResult>(
      `${this.base(orgId)}/${encodeURIComponent(itemId)}/act`,
      command ? { command } : {},
      { context: new HttpContext().set(SKIP_ERROR_TOAST, true) },
    );
  }
}
