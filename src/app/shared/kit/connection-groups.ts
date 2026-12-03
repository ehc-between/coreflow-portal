import { ConnectionGroup, ConnectionItem } from '../../core/kit/connections.models';
import { LINK_TYPES } from '../../core/kit/kit.models';
import { flowSourceType } from './kit-format';

/**
 * How a record page's connections are grouped (aside "Koblet til" and the Related
 * tab share this, docs/ux-guide.md §2.7): one group per record type, with a plain
 * group name ("Tiltak", "Dokumenter"), its count and, when every connection in the
 * group has the same meaningful relation, that relation in the header
 * ("Opprettet fra", "Gjelder") instead of on each row.
 */
export interface ConnectionView {
  readonly key: string;
  readonly entityType: string;
  readonly labelKey: string | null;
  readonly kind: 'record' | 'task';
  /** All connections of this type (the server total, not only the items loaded). */
  readonly count: number;
  readonly items: readonly ConnectionItem[];
  /** `kit` key of the group's shared relation ("Opprettet fra"), or null. */
  readonly relationKey: string | null;
  /** Element id of the page section that already lists these (de-duplicated in the aside). */
  readonly inBody: string | null;
}

/** One row of the compact aside list. */
export interface CompactGroup {
  readonly group: ConnectionView;
  /** The first rows of the group shown in the aside (may be empty: header line only). */
  readonly rows: readonly ConnectionItem[];
}

/**
 * Entity types a page already lists in its own body, as `entity_type → section id`
 * (e.g. `{ deviation_action: 'deviation-actions' }`). The aside then shows those
 * groups as one line, "Tiltak (2) · vises over", linking to the section.
 */
export type ConnectionsInBody = Readonly<Record<string, string>>;

/** `kit` key of a relation as a group header, or null when it says nothing new. */
export function relationHeaderKey(item: ConnectionItem): string | null {
  if (item.origin === 'flow') {
    // Seen from the new record, the other side is where it was created from.
    return flowSourceType(item.flow_key) === item.other.entity_type
      ? 'kit.connections.relation.createdFrom'
      : 'kit.connections.relation.createdHere';
  }
  if (item.link_type === 'relates_to') {
    // A field on this record points at the other one: "Gjelder" (the deviation's asset).
    return item.origin === 'structural' && item.direction === 'outgoing'
      ? 'kit.connections.relation.concerns'
      : null;
  }
  const known = (LINK_TYPES as readonly string[]).includes(item.link_type);
  return known ? `kit.connections.relation.${item.link_type}.${item.direction}` : null;
}

/** The relation every item of a group shares, or null (mixed, or nothing meaningful). */
export function sharedRelationKey(items: readonly ConnectionItem[]): string | null {
  if (items.length === 0) {
    return null;
  }
  const first = relationHeaderKey(items[0]);
  return first && items.every((i) => relationHeaderKey(i) === first) ? first : null;
}

/**
 * The server's groups in display order: records before tasks, `lastTypes` after the
 * other records, otherwise as the server sorted them (biggest first). `linkTypes`
 * limits the items to some relationships (the server totals then no longer apply).
 */
export function connectionViews(
  groups: readonly ConnectionGroup[],
  options: {
    readonly lastTypes?: readonly string[];
    readonly inBody?: ConnectionsInBody;
    readonly linkTypes?: readonly string[];
  } = {},
): ConnectionView[] {
  const last = options.lastTypes ?? [];
  const only = options.linkTypes && options.linkTypes.length > 0 ? options.linkTypes : null;
  const rank = (g: ConnectionGroup) =>
    g.kind === 'task' ? 2 : last.includes(g.entity_type) ? 1 : 0;
  return [...groups]
    .map((g, index) => ({ g, index }))
    .sort((a, b) => rank(a.g) - rank(b.g) || a.index - b.index)
    .map(({ g }) => {
      const items = only ? g.items.filter((i) => only.includes(i.link_type)) : g.items;
      return {
        key: g.entity_type,
        entityType: g.entity_type,
        labelKey: g.label_key,
        kind: g.kind,
        count: only ? items.length : Math.max(g.count, items.length),
        items,
        relationKey: sharedRelationKey(items),
        inBody: options.inBody?.[g.entity_type] ?? null,
      };
    })
    .filter((g) => g.items.length > 0 || (!only && g.count > 0));
}

/** The compact aside: the groups it lists and the rest folded into one line. */
export interface CompactList {
  readonly groups: readonly CompactGroup[];
  /** Groups past the row budget, folded into "+ N more types (M)". */
  readonly more: readonly ConnectionView[];
  /** Connections in the folded groups. */
  readonly moreCount: number;
}

/**
 * The compact aside list: at most `limit` rows in all, spread over the groups (every
 * group gets its first row before any group gets a second). Groups the page already
 * shows get no rows (a single "shown above" line); groups past the budget fold into
 * one "+ N more types" line, so the aside stays short and every count stays known.
 */
export function compactGroups(views: readonly ConnectionView[], limit: number): CompactList {
  const shown = new Map<string, number>();
  let budget = Math.max(0, limit);
  let progressed = true;
  for (let round = 0; budget > 0 && progressed; round++) {
    progressed = false;
    for (const view of views) {
      if (budget === 0) {
        break;
      }
      if (view.inBody || view.items.length <= round) {
        continue;
      }
      shown.set(view.key, round + 1);
      budget--;
      progressed = true;
    }
  }
  const groups: CompactGroup[] = [];
  const more: ConnectionView[] = [];
  for (const group of views) {
    if (group.inBody) {
      groups.push({ group, rows: [] });
    } else if (shown.has(group.key)) {
      groups.push({ group, rows: group.items.slice(0, shown.get(group.key)) });
    } else {
      more.push(group);
    }
  }
  return { groups, more, moreCount: more.reduce((n, g) => n + g.count, 0) };
}
