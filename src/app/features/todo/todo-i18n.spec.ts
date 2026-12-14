import en from '../../../assets/i18n/todo/en.json';
import nb from '../../../assets/i18n/todo/nb.json';
import homeEn from '../../../assets/i18n/home/en.json';
import homeNb from '../../../assets/i18n/home/nb.json';
import { TODO_FILTERS } from '../../core/todo/todo.models';

type Tree = Record<string, unknown>;

function shape(value: unknown, path = ''): string[] {
  if (value && typeof value === 'object') {
    return Object.entries(value as Tree).flatMap(([k, v]) => shape(v, path ? `${path}.${k}` : k));
  }
  return [path];
}

function lookup(tree: unknown, key: string): unknown {
  return key.split('.').reduce<unknown>((node, part) => (node as Tree | undefined)?.[part], tree);
}

function strings(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  if (value && typeof value === 'object') return Object.values(value as Tree).flatMap(strings);
  return [];
}

/** Keys the backend sends in scope `todo` (coreflow-core docs/todo-api.md). */
const BACKEND_KEYS = [
  ...[
    'complete',
    'acknowledge',
    'approve',
    'review',
    'follow_up',
    'open',
    'triage',
    'prepare',
    'plan',
    'mark_read',
    'reopen',
    'undo',
  ].map((k) => `actions.${k}`),
  ...[
    'workflow_approval',
    'intake_new',
    'intake_feedback',
    'deadline',
    'annual_recurrence',
    'annual_gap',
    'mentioned',
    'notification',
    'workflow_approved',
    'workflow_rejected',
  ].map((k) => `why.${k}`),
  'titles.intake.anonymous',
  'titles.intake.whistleblowing',
];

const TYPES = [
  'oppgave',
  'godkjenning',
  'lesebekreftelse',
  'oppfolging',
  'frist',
  'arshjul',
  'melding',
];

describe('todo i18n', () => {
  it('has the same keys in en and nb', () => {
    expect(shape(nb).sort()).toEqual(shape(en).sort());
    expect(shape(homeNb).sort()).toEqual(shape(homeEn).sort());
  });

  it('translates every key the API sends, every type and every filter', () => {
    for (const lang of [en, nb]) {
      for (const key of [
        ...BACKEND_KEYS,
        ...TYPES.map((t) => `types.${t}`),
        ...TODO_FILTERS.map((f) => `filters.${f}`),
        ...TODO_FILTERS.map((f) => `empty.${f}.title`),
      ]) {
        expect(typeof lookup(lang, key), key).toBe('string');
      }
    }
  });

  it('names no vendor or model', () => {
    for (const text of [...strings(en), ...strings(nb)]) {
      expect(text).not.toMatch(/claude|anthropic|gpt|openai/i);
    }
  });
});
