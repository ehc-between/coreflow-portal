import { ConnectionGroup, ConnectionItem } from '../../core/kit/connections.models';
import { groupRelationText } from './connection-group-label';
import {
  compactGroups,
  connectionViews,
  relationHeaderKey,
  sharedRelationKey,
} from './connection-groups';

function item(type: string, id: string, overrides: Partial<ConnectionItem> = {}): ConnectionItem {
  return {
    link_id: `l-${id}`,
    origin: 'user',
    link_type: 'relates_to',
    direction: 'outgoing',
    flow_key: null,
    created_at: null,
    other: { entity_type: type, entity_id: id, title: id, code: null, url: null, status: null },
    ...overrides,
  } as ConnectionItem;
}

function group(type: string, count: number, kind: 'record' | 'task' = 'record'): ConnectionGroup {
  return {
    module: '',
    entity_type: type,
    label_key: null,
    kind,
    count,
    items: Array.from({ length: Math.min(count, 50) }, (_, i) => item(type, `${type}${i}`)),
  };
}

describe('connection groups', () => {
  it('names the relation a group shares, and only a meaningful one', () => {
    expect(relationHeaderKey(item('risk', 'r', { link_type: 'relates_to' }))).toBeNull();
    expect(relationHeaderKey(item('asset', 'a', { origin: 'structural' }))).toBe(
      'kit.connections.relation.concerns',
    );
    expect(
      relationHeaderKey(item('deviation', 'd', { link_type: 'implements', direction: 'outgoing' })),
    ).toBe('kit.connections.relation.implements.outgoing');
    expect(
      relationHeaderKey(item('deviation', 'd', { origin: 'flow', flow_key: 'deviation.to_risk' })),
    ).toBe('kit.connections.relation.createdFrom');
    expect(relationHeaderKey(item('x', 'x', { link_type: 'brand_new' }))).toBeNull();

    const caused = item('risk', 'a', { link_type: 'caused_by' });
    expect(sharedRelationKey([caused, { ...caused, link_id: 'b' }])).toBe(
      'kit.connections.relation.caused_by.outgoing',
    );
    expect(sharedRelationKey([caused, item('risk', 'c')])).toBeNull();
    expect(sharedRelationKey([])).toBeNull();
  });

  it('leaves out a relation that only repeats the group name', () => {
    const language = { translate: (key: string) => (key.endsWith('incoming') ? 'Actions' : key) };
    const view = connectionViews([
      {
        ...group('deviation_action', 1),
        items: [item('deviation_action', 'a', { link_type: 'implements', direction: 'incoming' })],
      },
    ])[0];
    expect(groupRelationText(view, 'Actions', language)).toBeNull();
    expect(groupRelationText(view, 'Tasks', language)).toBe('Actions');
  });

  it('orders records before tasks with last types after the other records', () => {
    const views = connectionViews([group('task', 1, 'task'), group('kpi', 2), group('risk', 1)], {
      lastTypes: ['kpi'],
    });
    expect(views.map((v) => v.key)).toEqual(['risk', 'kpi', 'task']);
  });

  it('keeps the server total and filters by link type', () => {
    const views = connectionViews([group('document', 80)]);
    expect(views[0].count).toBe(80);
    expect(views[0].items).toHaveLength(50);
    expect(connectionViews([group('document', 3)], { linkTypes: ['caused_by'] })).toEqual([]);
  });

  it('spreads at most five rows over the groups, first rows first', () => {
    const views = connectionViews([group('document', 4), group('risk', 3), group('asset', 1)]);
    const shown = compactGroups(views, 5).groups;
    expect(shown.map((g) => g.rows.length)).toEqual([2, 2, 1]);
    expect(shown.reduce((n, g) => n + g.rows.length, 0)).toBe(5);
    // More groups than rows: the rest fold into one line that keeps their count.
    const many = compactGroups(
      connectionViews(['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((t) => group(t, 2))),
      5,
    );
    expect(many.groups.map((g) => g.rows.length)).toEqual([1, 1, 1, 1, 1]);
    expect(many.more.map((g) => g.key)).toEqual(['f', 'g']);
    expect(many.moreCount).toBe(4);
  });

  it('de-duplicates the types the page already shows', () => {
    const views = connectionViews([group('deviation_action', 2), group('asset', 1)], {
      inBody: { deviation_action: 'dev-actions' },
    });
    expect(views[0].inBody).toBe('dev-actions');
    const shown = compactGroups(views, 5).groups;
    expect(shown[0].rows).toEqual([]);
    expect(shown[0].group.count).toBe(2);
    expect(shown[1].rows).toHaveLength(1);
  });
});
