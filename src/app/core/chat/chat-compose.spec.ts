import { bodyToPlain, parseBody } from './chat-body';
import {
  activeSlash,
  codeVariants,
  decodeBody,
  encodeBody,
  pageToken,
  referenceText,
} from './chat-compose';

const R = '33333333-3333-4333-8333-333333333333';

describe('activeSlash (the "/" reference trigger)', () => {
  it('triggers on "/" at the start of the text or of a word', () => {
    expect(activeSlash('/', 1)).toEqual({ start: 0, query: '' });
    expect(activeSlash('/totals', 7)).toEqual({ start: 0, query: 'totals' });
    expect(activeSlash('Se /totals', 10)).toEqual({ start: 3, query: 'totals' });
    expect(activeSlash('Linje\n/avv', 10)).toEqual({ start: 6, query: 'avv' });
  });

  it('allows spaces inside the query while it is being typed', () => {
    expect(activeSlash('Se /totalstasjon leica', 22)).toEqual({
      start: 3,
      query: 'totalstasjon leica',
    });
  });

  it('never triggers inside a URL, a path or a word', () => {
    expect(activeSlash('https://x.no/risks', 18)).toBeNull();
    expect(activeSlash('se /usr/bin', 11)).toBeNull();
    expect(activeSlash('og/eller', 8)).toBeNull();
    expect(activeSlash('1/2', 3)).toBeNull();
  });

  it('closes on "/ ", a line break or a double space', () => {
    expect(activeSlash('/ ', 2)).toBeNull();
    expect(activeSlash('/avv\nok', 7)).toBeNull();
    expect(activeSlash('/avv  x', 7)).toBeNull();
  });
});

describe('codeVariants', () => {
  it('pads loosely typed codes to the four-digit form', () => {
    expect(codeVariants('AST-12')).toEqual(['AST-0012']);
    expect(codeVariants('ast12')).toEqual(['AST-0012', 'AST-12']);
    expect(codeVariants('AST-0012')).toEqual(['AST-12']);
    expect(codeVariants('totalstasjon')).toEqual([]);
  });
});

describe('inline "/" references', () => {
  it('sends a picked record as a token in place of its readable text', () => {
    const text = referenceText('Totalstasjon [Leica]', 'AST-0012');
    expect(text).toBe('AST-0012 Totalstasjon Leica');
    const body = encodeBody({
      text: `Sjekk ${text} i dag`,
      mentions: [],
      records: [],
      inline: [{ kind: 'record', text, ref: { entity_type: 'asset', entity_id: R } }],
    });
    expect(body).toBe(`Sjekk [](cf:record/asset/${R}) i dag`);
    // Inline in running text: a chip, not a trailing card.
    const blocks = parseBody(body);
    expect(blocks[0].kind).toBe('paragraph');
  });

  it('drops a reference whose text was deleted and does not repeat it as a card', () => {
    const ref = { entity_type: 'asset', entity_id: R };
    expect(
      encodeBody({
        text: 'Hei',
        mentions: [],
        records: [],
        inline: [{ kind: 'record', text: 'AST-0012 X', ref }],
      }),
    ).toBe('Hei');
    expect(
      encodeBody({
        text: 'Se AST-0012 X',
        mentions: [],
        records: [ref],
        inline: [{ kind: 'record', text: 'AST-0012 X', ref }],
      }),
    ).toBe(`Se [](cf:record/asset/${R})`);
  });

  it('sends pages as cf:page links that render as in-app links and decode for editing', () => {
    const body = encodeBody({
      text: 'Se Risikoregister nå',
      mentions: [],
      records: [],
      inline: [{ kind: 'page', text: 'Risikoregister', url: '/risks?tab=list' }],
    });
    expect(body).toBe('Se [Risikoregister](cf:page/risks?tab=list) nå');
    const para = parseBody(body)[0];
    expect(para.kind === 'paragraph' && para.inline[1]).toEqual({
      kind: 'page',
      path: '/risks',
      queryParams: { tab: 'list' },
      label: 'Risikoregister',
    });
    expect(bodyToPlain(body)).toBe('Se Risikoregister nå');
    const draft = decodeBody(body);
    expect(draft.text).toBe('Se Risikoregister nå');
    expect(draft.inline).toEqual([
      { kind: 'page', text: 'Risikoregister', url: '/risks?tab=list' },
    ]);
  });

  it('refuses unsafe page targets and renders them as text only', () => {
    expect(pageToken('X', '//evil.no')).toBe('[X](cf:page/evil.no)');
    expect(pageToken('X', '/a/../b')).toBeNull();
    expect(pageToken('X', 'javascript:alert(1)')).toBeNull();
    const para = parseBody('[X](cf:page/a/../b)')[0];
    expect(para.kind === 'paragraph' && para.inline).toEqual([{ kind: 'text', text: 'X' }]);
  });
});
