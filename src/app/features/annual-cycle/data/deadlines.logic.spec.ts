import { YearItem } from './annual-cycle.models';
import { dueDay, endOfWeek, icsWindow, nextDeadlines, whyKey } from './deadlines.logic';

function item(overrides: Partial<YearItem>): YearItem {
  return {
    id: 'due:x:1',
    source: 'due',
    entity_type: 'x',
    entity_id: '1',
    title: 'Item',
    code: null,
    area: 'company',
    module: 'risk',
    kind: 'due',
    month: '2026-12',
    due_at: '2026-12-20T00:00:00',
    days: 2,
    recurrence: null,
    owner_name: null,
    status: 'soon',
    detail: null,
    action: { kind: 'open', label_key: 'annual.actions.open', url: '/risk/1' },
    requirement_refs: [],
    ...overrides,
  };
}

// Friday 18 December 2026: the week ends before Monday 21, the month before 1 January.
const TODAY = new Date(2026, 11, 18, 14, 30);

describe('deadlines logic', () => {
  it('parses due dates as local days', () => {
    expect(dueDay('2026-12-20T00:00:00')).toEqual(new Date(2026, 11, 20));
    expect(dueDay('2026-12-20')).toEqual(new Date(2026, 11, 20));
    expect(dueDay('nope')).toBeNull();
  });

  it('puts an instant with a timezone on the local day it falls on', () => {
    const at = new Date('2026-12-20T23:30:00Z');
    const local = new Date(at.getFullYear(), at.getMonth(), at.getDate());
    expect(dueDay('2026-12-20T23:30:00Z')).toEqual(local);
    expect(dueDay('2026-12-20T23:30:00+00:00')).toEqual(local);
    expect(dueDay('2026-12-20T99:99:00Z')).toBeNull();
  });

  it('ends the week on the next Monday, also on a Monday or Sunday', () => {
    expect(endOfWeek(TODAY)).toEqual(new Date(2026, 11, 21));
    expect(endOfWeek(new Date(2026, 11, 14))).toEqual(new Date(2026, 11, 21));
    expect(endOfWeek(new Date(2026, 11, 20))).toEqual(new Date(2026, 11, 21));
  });

  it('buckets overdue, this week and this month, and counts the rest', () => {
    const result = nextDeadlines(
      [
        item({ id: 'b', title: 'B', due_at: '2026-12-20T00:00:00' }),
        item({ id: 'a', title: 'A', due_at: '2026-12-19T00:00:00' }),
        item({ id: 'o', status: 'overdue', due_at: '2026-11-01T00:00:00', days: -47 }),
        item({ id: 'm', status: 'planned', due_at: '2026-12-28T00:00:00', days: 10 }),
        item({ id: 'l', status: 'planned', due_at: '2027-02-01T00:00:00', days: 45 }),
        item({ id: 'gap:audit', source: 'gap', status: 'not_planned' }),
      ],
      TODAY,
    );
    expect(result.groups.map((g) => [g.bucket, g.items.map((i) => i.id)])).toEqual([
      ['overdue', ['o']],
      ['week', ['a', 'b']],
      ['month', ['m']],
    ]);
    expect(result.overdue).toBe(1);
    expect(result.later).toBe(1);
    expect(result.unplanned).toBe(1);
  });

  it('leaves out empty groups', () => {
    const result = nextDeadlines([item({ status: 'planned', due_at: '2027-03-01' })], TODAY);
    expect(result.groups).toEqual([]);
    expect(result.later).toBe(1);
  });

  it('says why by kind and source', () => {
    expect(whyKey(item({}))).toBe('annual.why.due');
    expect(whyKey(item({ kind: 'review' }))).toBe('annual.why.review');
    expect(whyKey(item({ kind: 'action' }))).toBe('annual.why.action');
    expect(whyKey(item({ source: 'recurrence', kind: 'recurring' }))).toBe('annual.why.recurring');
  });

  it('asks the calendar file for the next 12 months', () => {
    expect(icsWindow(TODAY)).toEqual({ from: '2026-12-18T00:00:00', to: '2027-12-18T00:00:00' });
  });
});
