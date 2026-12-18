import { makeSuggestion, makeTodoItem } from '../../core/todo/todo.testing';
import {
  TodoFormatContext,
  isLearning,
  splitLearning,
  splitSuggestions,
  todoDue,
  todoRow,
  todoScopes,
} from './todo-format';

/** Echo translator: `key|{"param":…}` so the specs see which key and params were used. */
const t = (key: string, params?: Record<string, unknown>) =>
  params && Object.keys(params).length ? `${key}|${JSON.stringify(params)}` : key;
const ctx: TodoFormatContext = { t, has: () => true, lang: 'nb', orgId: 'org-1' };

describe('todo-format', () => {
  it('labels the deadline: overdue in red, today and tomorrow in amber, then weekday', () => {
    const due = (days: number, iso = '2026-12-18') =>
      todoDue(makeTodoItem({ days, due: iso }), ctx);
    expect(due(-3)).toEqual({ text: 'todo.due.overdue|{"days":3}', tone: 'fail' });
    expect(due(-1)).toEqual({ text: 'todo.due.overdueOne', tone: 'fail' });
    expect(due(0)).toEqual({ text: 'todo.due.today', tone: 'warn' });
    expect(due(1)).toEqual({ text: 'todo.due.tomorrow', tone: 'warn' });
    expect(due(4)?.text).toBe('todo.due.weekday|{"day":"fredag"}');
    expect(due(20, '2027-01-03')?.text).toContain('todo.due.date');
    expect(todoDue(makeTodoItem({ days: null }), ctx)).toEqual({
      text: 'todo.due.none',
      tone: 'muted',
    });
    expect(todoDue(makeTodoItem({ days: null, type: 'melding' }), ctx)).toBeNull();
  });

  it('does not repeat the deadline in the why line', () => {
    const row = todoRow(
      makeTodoItem({
        why_key: 'tasks:work.why.overdue',
        why_params: { days: 4 },
        days: -4,
        due: '2026-12-10',
      }),
      ctx,
    );
    expect(row.why).toBe('tasks.work.why.assigned|{"days":4}');
    expect(row.due?.tone).toBe('fail');
  });

  it('makes the button primary when overdue or waiting on me', () => {
    expect(todoRow(makeTodoItem(), ctx).action.primary).toBe(false);
    expect(todoRow(makeTodoItem({ overdue: true }), ctx).action.primary).toBe(true);
    expect(todoRow(makeTodoItem({ waiting_on_me: true }), ctx).action.primary).toBe(true);
  });

  it('runs Fullfør as a command but opens the document for Les og bekreft', () => {
    const complete = todoRow(makeTodoItem(), ctx).action;
    expect(complete.command).toBe('complete');
    expect(complete.labelKey).toBe('todo.actions.complete');

    const ack = todoRow(
      makeTodoItem({
        id: 'document_ack:d-1',
        source: 'document_ack',
        type: 'lesebekreftelse',
        action: {
          key: 'acknowledge',
          label_key: 'todo:actions.acknowledge',
          kind: 'command',
          command: 'acknowledge',
          method: 'POST',
          href: '/documents/d-1',
        },
      }),
      ctx,
    ).action;
    expect(ack.command).toBeNull();
    expect(ack.link).toEqual({ path: '/documents/d-1', query: {} });
    expect(ack.labelKey).toBe('todo.actions.acknowledge');
  });

  it('offers Angre for a task done today', () => {
    const row = todoRow(
      makeTodoItem({
        done: true,
        done_at: '2026-12-14T10:00:00',
        action: {
          key: 'reopen',
          label_key: 'todo:actions.reopen',
          kind: 'command',
          command: 'reopen',
          method: 'POST',
          href: '/tasks/t-1',
        },
      }),
      ctx,
    );
    expect(row.action).toMatchObject({
      command: 'reopen',
      labelKey: 'todo.actions.undo',
      primary: false,
    });
  });

  it('names who asked and translates role assignees', () => {
    const from = todoRow(
      makeTodoItem({ who: { type: 'user', id: 'u', relation: 'requester', name: 'Ola Hansen' } }),
      ctx,
    );
    expect(from.who).toBe('todo.who.from|{"name":"Ola Hansen"}');
    const role = todoRow(
      makeTodoItem({ who: { type: 'role', id: 'admin', relation: 'assignee', name: null } }),
      ctx,
    );
    expect(role.who).toBe('todo.who.via|{"name":"roles.admin"}');
    // Every row names its owner: the caller, or nobody yet for a suggestion.
    expect(todoRow(makeTodoItem(), ctx).who).toBe('todo.who.you');
    expect(todoRow(makeSuggestion('gap.x'), ctx).who).toBe('todo.who.none');
    expect(todoRow(makeTodoItem({ type: 'melding', mine: false }), ctx).who).toBeNull();
  });

  it('keeps learning rows apart from the work', () => {
    const course = makeTodoItem({ id: 'training_due:1', source: 'training_due', lane: 'training' });
    const { work, learning } = splitLearning([makeTodoItem(), course]);
    expect(work.map((i) => i.id)).toEqual(['task:t-1']);
    expect(learning.map((i) => i.id)).toEqual(['training_due:1']);
    expect(isLearning(makeTodoItem({ lane: 'training' }))).toBe(true);
  });

  it('localises the workflow transition and the deadline entity', () => {
    const wf = todoRow(
      makeTodoItem({
        why_key: 'todo:why.workflow_approval',
        why_params: {
          transition: { en: 'Request approval', nb: 'Be om godkjenning' },
          to: 'approved',
        },
      }),
      ctx,
    );
    expect(wf.why).toBe('todo.why.workflow_approval|{"transition":"Be om godkjenning"}');
    const due = todoRow(
      makeTodoItem({
        why_key: 'todo:why.deadline',
        why_params: { entity_type: 'management_review' },
      }),
      ctx,
    );
    expect(due.why).toBe('todo.why.deadline|{"entity":"modules.entities.management_review"}');
  });

  it('translates scoped titles and titles of messages', () => {
    const intake = todoRow(
      makeTodoItem({ title: null, title_key: 'todo:titles.intake.whistleblowing' }),
      ctx,
    );
    expect(intake.title).toBe('todo.titles.intake.whistleblowing');
    const message = todoRow(
      makeTodoItem({
        id: 'notification:n-1',
        source: 'notification',
        type: 'melding',
        title: null,
        title_key: 'context:notifications.policySubmitted',
        title_params: { title: 'Policy' },
        lane: 'messages',
        link: null,
        entity: { type: 'document', id: 'd-9' },
        action: {
          key: 'mark_read',
          label_key: 'todo:actions.mark_read',
          kind: 'command',
          command: 'mark_read',
          method: 'POST',
          href: null,
        },
      }),
      ctx,
    );
    expect(message.title).toContain('context.notifications.policySubmitted');
    expect(message.link?.path).toBe('/documents/d-9');
    expect(message.action.command).toBe('mark_read');
  });

  it('keeps suggestions apart, dismissable by their next-action key', () => {
    const items = [makeTodoItem(), makeSuggestion('gap.iso27001.5.9')];
    const { main, suggestions } = splitSuggestions(items);
    expect(main.map((i) => i.id)).toEqual(['task:t-1']);
    const row = todoRow(suggestions[0], ctx);
    expect(row.suggestion).toBe(true);
    expect(row.dismissKey).toBe('gap.iso27001.5.9');
    expect(row.title).toContain('home.next.gap.title');
  });

  it('lists the module scopes the rows need', () => {
    const items = [
      makeSuggestion('a', { title_key: 'risk:next.x.title', why_key: 'risk:next.x.why' }),
      makeTodoItem({ title_key: 'todo:titles.intake.anonymous' }),
      makeTodoItem({ title_params: { entity_label_key: 'privacy:entities.dsr' } }),
    ];
    expect(todoScopes(items).sort()).toEqual(['privacy', 'risk']);
  });
});
