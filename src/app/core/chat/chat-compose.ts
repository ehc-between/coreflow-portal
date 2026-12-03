import { EntityLinkRef } from './chat.models';

/**
 * Composer ↔ stored body. The textarea shows readable text (`@Kari Nordmann`);
 * chosen mentions and record links are kept beside it and turned into the
 * platform tokens of docs/chat-design.md §1.4 on send:
 *
 *   `@Kari Nordmann` → `[@Kari Nordmann](cf:user/<id>)`
 *   `@HMS`           → `[@HMS](cf:team/<id>)`
 *   record chips     → `[](cf:record/<type>/<id>)` (a final paragraph of cards)
 *   `/` references   → the readable text ("AVV-1 Totalstasjon …") becomes, in place,
 *                      `[](cf:record/<type>/<id>)` (an inline chip) or, for a page,
 *                      `[Risikoregister](cf:page/risks)` (an in-app link chip)
 */

export interface ChosenMention {
  readonly type: 'user' | 'team';
  readonly id: string;
  readonly name: string;
}

/** A `/` reference picked inline: its readable text in the textarea and what it sends. */
export type InlineReference =
  | { readonly kind: 'record'; readonly text: string; readonly ref: EntityLinkRef }
  | { readonly kind: 'page'; readonly text: string; readonly url: string };

export interface ComposerDraft {
  readonly text: string;
  readonly mentions: readonly ChosenMention[];
  readonly records: readonly EntityLinkRef[];
  /** `/` references; each one still present in the text is sent as a token in place. */
  readonly inline?: readonly InlineReference[];
}

const UUID = '[0-9a-fA-F-]{8,36}';

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Label characters the server strips from mention labels. */
function cleanLabel(name: string): string {
  return name.replace(/[[\]]/g, '').trim();
}

/** Build the body to send from the composer state. */
export function encodeBody(draft: ComposerDraft): string {
  // `/` references first, as placeholders the mention pass cannot touch.
  const placed = placeInline(draft.text, draft.inline ?? []);
  let text = placed.text;
  const mentions = [...draft.mentions]
    .filter((m, i, all) => all.findIndex((o) => o.id === m.id) === i)
    .sort((a, b) => b.name.length - a.name.length);
  if (mentions.length) {
    // One pass over the text so a replaced token is never matched again.
    const byName = new Map(mentions.map((m) => [`@${m.name}`, m]));
    const pattern = new RegExp(
      `(\`[^\`]*\`)|(${mentions.map((m) => escapeRegExp(`@${m.name}`)).join('|')})(?![\\p{L}\\p{N}_])`,
      'gu',
    );
    text = text.replace(pattern, (whole, code: string | undefined, name: string | undefined) => {
      if (code || !name) {
        return whole;
      }
      const mention = byName.get(name);
      if (!mention) {
        return whole;
      }
      const label = cleanLabel(mention.name);
      return `[@${label}](cf:${mention.type}/${mention.id})`;
    });
  }
  text = text.replace(/\uE000(\d+)\uE000/g, (_whole, index: string) => placed.tokens[+index]);
  const inlineKeys = new Set(placed.records.map((r) => `${r.entity_type}:${r.entity_id}`));
  const refs = uniqueRefs(draft.records).filter(
    (r) => !inlineKeys.has(`${r.entity_type}:${r.entity_id}`),
  );
  if (refs.length) {
    const cards = refs.map((r) => `[](cf:record/${r.entity_type}/${r.entity_id})`).join(' ');
    text = text.trim() ? `${text.trimEnd()}\n\n${cards}` : cards;
  }
  return text.trim();
}

/**
 * Swap the readable text of each `/` reference still in the text (first unused
 * occurrence, longest first) for a numbered placeholder; returns the tokens.
 */
function placeInline(
  text: string,
  inline: readonly InlineReference[],
): { text: string; tokens: string[]; records: EntityLinkRef[] } {
  const tokens: string[] = [];
  const records: EntityLinkRef[] = [];
  const sorted = [...inline].filter((r) => r.text).sort((a, b) => b.text.length - a.text.length);
  for (const item of sorted) {
    const at = text.indexOf(item.text);
    if (at < 0) {
      continue; // Deleted from the text: not sent.
    }
    const token =
      item.kind === 'record'
        ? `[](cf:record/${item.ref.entity_type}/${item.ref.entity_id})`
        : pageToken(item.text, item.url);
    if (!token) {
      continue;
    }
    if (item.kind === 'record') {
      records.push(item.ref);
    }
    text = `${text.slice(0, at)}\uE000${tokens.length}\uE000${text.slice(at + item.text.length)}`;
    tokens.push(token);
  }
  return { text, tokens, records };
}

/** In-app path (+ query) a `cf:page/` link may carry: no `..`, no scheme, no spaces. */
const PAGE_TARGET = /^[A-Za-z0-9][A-Za-z0-9/_.~-]*(?:\?[A-Za-z0-9_.~%=&+-]*)?$/;

/** `[Label](cf:page/<path>)` for an in-app url like `/risks?x=1`, or null when unsafe. */
export function pageToken(label: string, url: string): string | null {
  const target = url.replace(/^\/+/, '');
  if (!PAGE_TARGET.test(target) || /(^|\/)\.\.(\/|$|\?)/.test(target)) {
    return null;
  }
  const clean = label.replace(/[[\]\n\r]/g, ' ').trim();
  return `[${clean || target}](cf:page/${target})`;
}

/** Split a stored body back into composer state (for editing). */
export function decodeBody(body: string): ComposerDraft {
  const mentions: ChosenMention[] = [];
  const records: EntityLinkRef[] = [];
  let text = body.replace(
    new RegExp(`\\[@?([^\\]]*)\\]\\(cf:(user|team)/(${UUID})\\)`, 'g'),
    (_whole, label: string, type: 'user' | 'team', id: string) => {
      if (!mentions.some((m) => m.id === id)) {
        mentions.push({ type, id, name: label });
      }
      return `@${label}`;
    },
  );
  const inline: InlineReference[] = [];
  text = text.replace(
    /\[([^\]\n]*)\]\(cf:page\/([^)\s]+)\)/g,
    (_whole, label: string, target: string) => {
      inline.push({ kind: 'page', text: label, url: `/${target}` });
      return label;
    },
  );
  text = text.replace(
    new RegExp(`\\[[^\\]]*\\]\\(cf:record/([a-z][a-z0-9_]{0,31})/(${UUID})\\)`, 'g'),
    (_whole, type: string, id: string) => {
      records.push({ entity_type: type, entity_id: id });
      return '';
    },
  );
  text = text
    .replace(/[ \t]+$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return { text, mentions, records: uniqueRefs(records), inline };
}

export function uniqueRefs(refs: readonly EntityLinkRef[]): EntityLinkRef[] {
  const seen = new Set<string>();
  return refs.filter((r) => {
    const key = `${r.entity_type}:${r.entity_id}`;
    if (seen.has(key)) {
      return false;
    }
    seen.add(key);
    return true;
  });
}

/** A `#tag` being typed at `caret`, if any. */
export function activeTag(
  text: string,
  caret: number,
): { readonly start: number; readonly query: string } | null {
  const before = text.slice(0, caret);
  const match = /(^|[^\p{L}\p{N}_#/])#([\p{L}\p{N}_-]{0,48})$/u.exec(before);
  if (!match) {
    return null;
  }
  return { start: before.length - match[2].length - 1, query: match[2] };
}

/** Longest `/` query the reference menu keeps matching (titles may contain spaces). */
const MAX_SLASH_QUERY = 60;

/**
 * The `/reference` being typed at `caret`, if any: a `/` at the start of the
 * text or after whitespace (never inside a URL or after another `/`), followed
 * by a query that starts with a letter or digit, has no line break, no second
 * `/` (a path like `/usr/bin`) and no double space. `"Se /totals|"` →
 * `{ start: 3, query: 'totals' }`; a bare `/` gives an empty query.
 */
export function activeSlash(
  text: string,
  caret: number,
): { readonly start: number; readonly query: string } | null {
  const before = text.slice(0, caret);
  const at = before.lastIndexOf('/');
  if (at < 0 || (at > 0 && !/\s/.test(before.charAt(at - 1)))) {
    return null;
  }
  const query = before.slice(at + 1);
  if (
    query.length > MAX_SLASH_QUERY ||
    /^\s/.test(query) ||
    /[\n\r]/.test(query) ||
    /\s{2,}/.test(query)
  ) {
    return null;
  }
  return { start: at, query };
}

/** The readable text a picked record leaves in the textarea: "AVV-1 Totalstasjon …". */
export function referenceText(title: string, code?: string | null): string {
  const clean = (value: string) =>
    value
      .replace(/[[\]\n\r]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  return [clean(code ?? ''), clean(title)].filter(Boolean).join(' ');
}

/**
 * Extra search texts for a code typed loosely: `AST-12`, `ast12` → `AST-0012`
 * (codes are zero-padded to four digits). Empty when the query is not a code.
 */
export function codeVariants(query: string): string[] {
  const match = /^([A-Za-z]{2,6})[-\s]?(\d{1,4})$/.exec(query.trim());
  if (!match) {
    return [];
  }
  const padded = `${match[1].toUpperCase()}-${match[2].padStart(4, '0')}`;
  const plain = `${match[1].toUpperCase()}-${match[2].replace(/^0+(?=\d)/, '')}`;
  return [...new Set([padded, plain])].filter((v) => v !== query.trim());
}

/** Replace the active `#query` with `#tag `. */
export function insertTag(
  text: string,
  start: number,
  caret: number,
  tag: string,
): { readonly text: string; readonly caret: number } {
  const inserted = `#${tag} `;
  return {
    text: text.slice(0, start) + inserted + text.slice(caret),
    caret: start + inserted.length,
  };
}

/**
 * Wrap the selection in a markdown marker (`**`, `*`, `` ` ``) or, with
 * nothing selected, insert the pair and put the caret between.
 */
export function wrapSelection(
  text: string,
  start: number,
  end: number,
  marker: string,
): { readonly text: string; readonly start: number; readonly end: number } {
  const selected = text.slice(start, end);
  const next = text.slice(0, start) + marker + selected + marker + text.slice(end);
  return { text: next, start: start + marker.length, end: end + marker.length };
}

/** Prefix every selected line (or the caret's line) with `prefix` (`- `, `> `). */
export function prefixLines(
  text: string,
  start: number,
  end: number,
  prefix: string,
): { readonly text: string; readonly start: number; readonly end: number } {
  const lineStart = text.lastIndexOf('\n', start - 1) + 1;
  const block = text.slice(lineStart, end);
  const prefixed = block
    .split('\n')
    .map((line) => prefix + line)
    .join('\n');
  const next = text.slice(0, lineStart) + prefixed + text.slice(end);
  const added = prefixed.length - block.length;
  return { text: next, start: start + prefix.length, end: end + added };
}

/** Insert `[label](url)` at the selection (the selection becomes the label). */
export function insertLink(
  text: string,
  start: number,
  end: number,
  url: string,
): { readonly text: string; readonly start: number; readonly end: number } {
  const label = text.slice(start, end) || url;
  const inserted = `[${label}](${url})`;
  const next = text.slice(0, start) + inserted + text.slice(end);
  return { text: next, start: start + inserted.length, end: start + inserted.length };
}

/** UUID v4 for `client_id` (idempotent sends). */
export function newClientId(): string {
  const c = globalThis.crypto as Crypto | undefined;
  if (c?.randomUUID) {
    return c.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (c?.getRandomValues) {
    c.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 16; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
