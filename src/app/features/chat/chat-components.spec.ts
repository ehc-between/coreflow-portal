import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { computed, provideZonelessChangeDetection, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { delay, of } from 'rxjs';
import en from '../../../assets/i18n/en.json';
import nb from '../../../assets/i18n/nb.json';
import chatEn from '../../../assets/i18n/chat/en.json';
import chatNb from '../../../assets/i18n/chat/nb.json';
import shellEn from '../../../assets/i18n/shell/en.json';
import shellNb from '../../../assets/i18n/shell/nb.json';
import { expectKeyParity } from '../../../testing/i18n-parity';
import { AuthService } from '../../core/auth/auth.service';
import { ChatApi } from '../../core/chat/chat-api';
import { ChatStore } from '../../core/chat/chat-store';
import { FakeChatApi, KARI, ME, fakeConversation, fakeMessage } from '../../core/chat/chat.testing';
import { APP_CONFIG } from '../../core/config/app-config';
import { ModuleService } from '../../core/modules/module.service';
import { SelectedOrgService } from '../../core/org/selected-org.service';
import { FakeSocketHub, provideFakeRealtime } from '../../core/realtime/realtime.testing';
import { SearchApi } from '../../core/search/search-api';
import { SearchItem } from '../../core/search/search.models';
import { Place, PlaceIndexService } from '../command-palette/place-index';
import { snippetParts } from './chat-search';
import { chatMatcher } from './chat.routes';
import { Composer } from './composer';
import { MessageBody } from './message-body';
import { MessageItem } from './message-item';
import { pickerPosition } from './reaction-bar';

const ORG = 'org-1';
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function configure(api = new FakeChatApi()) {
  const token = signal<string | null>('tok');
  TestBed.configureTestingModule({
    imports: [
      TranslocoTestingModule.forRoot({
        langs: { en, 'chat/en': chatEn },
        translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
        preloadLangs: true,
      }),
    ],
    providers: [
      provideZonelessChangeDetection(),
      provideHttpClient(),
      provideHttpClientTesting(),
      provideRouter([]),
      { provide: APP_CONFIG, useValue: { apiBaseUrl: 'http://api.test/api' } },
      {
        provide: AuthService,
        useValue: {
          accessToken: () => token(),
          isAuthenticated: computed(() => token() !== null),
          user: signal({ id: ME.id, email: 'me@x.no', full_name: ME.name }),
          refresh: () => of(true),
        },
      },
      {
        provide: SelectedOrgService,
        useValue: {
          currentOrgId: signal(ORG).asReadonly(),
          currentOrg: signal({
            id: ORG,
            name: 'Org',
            roles: [],
            permissions: ['chat:use'],
          }).asReadonly(),
        },
      },
      { provide: ModuleService, useValue: { isEnabled: () => true } },
      { provide: ChatApi, useValue: api },
      ...provideFakeRealtime(new FakeSocketHub()),
    ],
  });
  return api;
}

describe('chat i18n', () => {
  it('keeps the chat scope at en/nb parity', () => expectKeyParity(chatEn, chatNb));

  it('has the global and shell keys of the design (§4.4)', () => {
    for (const dict of [en, nb]) {
      const modules = dict.modules as unknown as Record<string, Record<string, unknown>>;
      expect(typeof modules['names']['chat']).toBe('string');
      expect(typeof modules['descriptions']['chat']).toBe('string');
      expect(typeof modules['entities']['chat_conversation']).toBe('string');
      expect(typeof modules['entities']['chat_message']).toBe('string');
    }
    expect(shellEn.inbox.tabs.messages).toBe('Messages');
    expect(shellNb.inbox.tabs.messages).toBe('Meldinger');
    expect((nb.modules.names as Record<string, string>)['chat']).toBe('Meldinger');
  });

  it('has a title for every chat notification kind and no vendor names', () => {
    for (const key of ['mentioned', 'direct', 'added'] as const) {
      expect(chatEn.notifications[key]).toContain('{{sender_name}}');
      expect(chatNb.notifications[key]).toContain('{{sender_name}}');
    }
    const all = JSON.stringify([chatEn, chatNb]);
    expect(all).not.toMatch(/claude|anthropic|gpt|openai/i);
  });
});

describe('chat routes', () => {
  const seg = (path: string) => ({ path, parameters: {} }) as never;
  it('matches /chat, /chat/browse and /chat/:id with one route', () => {
    expect(chatMatcher([])).toEqual({ consumed: [] });
    expect(chatMatcher([seg('browse')])?.posParams?.['view']).toEqual(seg('browse'));
    expect(chatMatcher([seg('abc')])?.posParams?.['conversationId']).toEqual(seg('abc'));
    expect(chatMatcher([seg('a'), seg('b')])).toBeNull();
  });

  it('splits search snippets on <mark> without HTML', () => {
    expect(snippetParts('a <mark>b</mark> <b>c</b>')).toEqual([
      { text: 'a ', mark: false },
      { text: 'b', mark: true },
      { text: ' <b>c</b>', mark: false },
    ]);
  });
});

describe('MessageBody', () => {
  it('renders hostile input as text and tokens as pills, never as HTML', async () => {
    configure();
    const fixture = TestBed.createComponent(MessageBody);
    fixture.componentRef.setInput(
      'body',
      `<img src=x onerror="alert(1)"> [x](javascript:alert(1)) [@Kari](cf:user/${KARI.id}) #hms **fet**`,
    );
    fixture.componentRef.setInput('meId', ME.id);
    fixture.detectChanges();
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('img')).toBeNull();
    expect(el.querySelector('a[href^="javascript"]')).toBeNull();
    expect(el.textContent).toContain('<img src=x onerror="alert(1)">');
    expect(el.textContent).toContain('@Kari');
    expect(el.querySelector('strong')?.textContent).toBe('fet');
    expect(el.querySelector('a[href="/chat?tag=hms"]')?.textContent?.trim()).toBe('#hms');
  });

  it('renders cf:page links as in-app router links', async () => {
    configure();
    const fixture = TestBed.createComponent(MessageBody);
    fixture.componentRef.setInput(
      'body',
      'Se [Risikoregister](cf:page/risks?tab=list) og [x](cf:page/a/../b)',
    );
    fixture.detectChanges();
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const links = el.querySelectorAll('[data-testid="chat-page-link"]');
    expect(links.length).toBe(1);
    expect(links[0].getAttribute('href')).toBe('/risks?tab=list');
    expect(links[0].textContent?.trim()).toBe('Risikoregister');
    expect(el.textContent).toContain('og x');
  });
});

describe('MessageItem', () => {
  it('shows edited and deleted states', async () => {
    configure();
    const fixture = TestBed.createComponent(MessageItem);
    fixture.componentRef.setInput(
      'message',
      fakeMessage({ body: 'Hei', edited_at: '2026-11-19T10:00:00' }),
    );
    fixture.detectChanges();
    await fixture.whenStable();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('(edited)');
    fixture.componentRef.setInput(
      'message',
      fakeMessage({ body: '', deleted_at: '2026-11-19T10:00:00' }),
    );
    fixture.detectChanges();
    await fixture.whenStable();
    expect(
      (fixture.nativeElement as HTMLElement).querySelector('[data-testid="chat-tombstone"]'),
    ).not.toBeNull();
  });
});

const ASSET = '55555555-5555-4555-8555-555555555555';
const DEVIATION = '66666666-6666-4666-8666-666666666666';

function hit(over: Partial<SearchItem>): SearchItem {
  return {
    entity_type: 'asset',
    entity_id: ASSET,
    title: 'Totalstasjon Leica',
    code: 'AST-0012',
    snippet: null,
    url: null,
    rank: 1,
    updated_at: null,
    module: 'assets',
    label_key: null as unknown as string,
    ...over,
  };
}

const RISK_PAGE: Place = {
  url: '/risks',
  kind: 'register',
  title: 'Risikoregister',
  area: null,
  icon: 'risk',
  path: '/risks',
  queryParams: null,
  search: ['risikoregister', 'risiko', ''],
};

describe('Composer', () => {
  async function render() {
    const api = configure();
    const searches: string[] = [];
    TestBed.overrideProvider(SearchApi, {
      useValue: {
        search: (_org: string, q: string) => {
          searches.push(q);
          const all = [
            hit({}),
            hit({
              entity_type: 'deviation',
              entity_id: DEVIATION,
              title: 'Totalstasjon brukt etter kalibreringsfrist',
              code: 'AVV-1',
              module: 'deviations',
            }),
          ];
          const query = q.toLowerCase();
          if (query === 'slow') {
            return of({ items: [], counts: {} }).pipe(delay(2000));
          }
          return of({
            items: all.filter(
              (i) => i.title.toLowerCase().includes(query) || i.code?.toLowerCase() === query,
            ),
            counts: {},
          });
        },
      },
    });
    TestBed.overrideProvider(PlaceIndexService, {
      useValue: { places: signal([RISK_PAGE]).asReadonly(), ensure: () => undefined },
    });
    api.directoryEntries = [
      { type: 'user', id: KARI.id, name: KARI.name, detail: 'kari@x.no' },
      { type: 'team', id: '44444444-4444-4444-8444-444444444444', name: 'HMS', detail: '4' },
    ];
    api.tagList = [{ name: 'hms-runde', display: 'hms-runde', use_count: 3 }];
    const conv = fakeConversation();
    api.conversations = [conv];
    TestBed.inject(ChatStore);
    TestBed.tick();
    const fixture = TestBed.createComponent(Composer);
    fixture.componentRef.setInput('conversation', conv);
    fixture.componentRef.setInput('label', 'Test');
    fixture.detectChanges();
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const textarea = el.querySelector('textarea')!;
    const type = async (value: string) => {
      textarea.value = value;
      textarea.setSelectionRange(value.length, value.length);
      textarea.dispatchEvent(new Event('input'));
      await sleep(value.includes('/') ? 260 : 160);
      fixture.detectChanges();
      await fixture.whenStable();
    };
    const key = async (k: string) => {
      textarea.dispatchEvent(
        new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }),
      );
      fixture.detectChanges();
      await fixture.whenStable();
    };
    return { api, conv, fixture, el, textarea, type, key, searches };
  }

  it('offers @mentions as an ARIA combobox and sends them as tokens', async () => {
    const { api, el, textarea, type, key } = await render();
    expect(textarea.getAttribute('role')).toBe('combobox');
    await type('Hei @Ka');
    const options = el.querySelectorAll('[role="option"]');
    expect(options.length).toBe(1);
    expect(textarea.getAttribute('aria-expanded')).toBe('true');
    expect(textarea.getAttribute('aria-activedescendant')).toBe(options[0].id);
    await key('Enter');
    expect(textarea.value).toBe(`Hei @${KARI.name} `);
    await key('Enter');
    const sent = api.callsOf('send')[0].args[2] as { body: string };
    expect(sent.body).toBe(`Hei [@${KARI.name}](cf:user/${KARI.id})`);
  });

  it('autocompletes #tags', async () => {
    const { el, textarea, type, key } = await render();
    await type('Se #hm');
    expect(el.querySelectorAll('[role="option"]').length).toBe(1);
    await key('Tab');
    expect(textarea.value).toBe('Se #hms-runde ');
  });

  it('opens the "/" menu with a hint, then grouped records and pages as an ARIA listbox', async () => {
    const { el, textarea, type, searches } = await render();
    await type('Se /');
    expect(textarea.getAttribute('aria-expanded')).toBe('true');
    expect(el.querySelector('[role="listbox"]')?.textContent).toContain('search everything');
    expect(searches).toEqual([]);

    await type('Se /totals');
    expect(searches).toEqual(['totals']);
    const options = el.querySelectorAll('[data-testid="chat-slash-option"]');
    // Asset + deviation + "show all".
    expect(options.length).toBe(3);
    expect(options[0].textContent).toContain('AST-0012');
    expect(options[2].textContent).toContain('Show all matches');
    expect(textarea.getAttribute('aria-activedescendant')).toBe(options[0].id);
    expect(options[0].getAttribute('aria-label')).toContain('Totalstasjon Leica');

    await type('Se /risiko');
    const page = el.querySelector('[data-testid="chat-slash-option"]')!;
    expect(page.textContent).toContain('Risikoregister');
  });

  it('inserts a picked record inline and sends it as a record token in place', async () => {
    const { api, textarea, type, key } = await render();
    await type('Sjekk /totals');
    await key('Enter');
    expect(textarea.value).toBe('Sjekk AST-0012 Totalstasjon Leica ');
    await type('Sjekk AST-0012 Totalstasjon Leica i dag');
    await key('Enter');
    const sent = api.callsOf('send')[0].args[2] as { body: string };
    expect(sent.body).toBe(`Sjekk [](cf:record/asset/${ASSET}) i dag`);
  });

  it('inserts a page as an in-app link token', async () => {
    const { api, textarea, type, key } = await render();
    await type('Se /risiko');
    await key('Tab');
    expect(textarea.value).toBe('Se Risikoregister ');
    await key('Enter');
    const sent = api.callsOf('send')[0].args[2] as { body: string };
    expect(sent.body).toBe('Se [Risikoregister](cf:page/risks)');
  });

  it('finds loosely typed codes (AST-12 → AST-0012)', async () => {
    const { el, type, searches } = await render();
    await type('/AST-12');
    expect(searches).toEqual(['AST-12', 'AST-0012']);
    expect(el.querySelector('[data-testid="chat-slash-option"]')?.textContent).toContain(
      'AST-0012',
    );
  });

  it('leaves "/" text alone after Esc, and after a space with no matches', async () => {
    const { api, el, textarea, type, key } = await render();
    await type('Se /totals');
    await key('Escape');
    expect(textarea.getAttribute('aria-expanded')).toBe('false');
    await type('Se /totalsx');
    expect(textarea.getAttribute('aria-expanded')).toBe('false');
    expect(textarea.value).toBe('Se /totalsx');

    await type('');
    await type('/home');
    expect(el.querySelector('[data-testid="chat-slash-empty"]')?.textContent).toContain(
      'No matches',
    );
    await type('/home ');
    expect(textarea.getAttribute('aria-expanded')).toBe('false');
    await type('/home er en mappe');
    expect(textarea.getAttribute('aria-expanded')).toBe('false');
    await key('Enter');
    const sent = api.callsOf('send')[0].args[2] as { body: string };
    expect(sent.body).toBe('/home er en mappe');
  });

  it('shows pages at once and never sends while a "/" search is still running', async () => {
    const { api, el, textarea, type, key } = await render();
    await type('Se /slow');
    expect(el.querySelector('[data-testid="chat-slash-loading"]')).not.toBeNull();
    await key('Enter');
    expect(api.callsOf('send').length).toBe(0);
    expect(textarea.value).toBe('Se /slow');
  });

  it('does not open the "/" menu inside URLs', async () => {
    const { textarea, type, searches } = await render();
    await type('https://example.com/risks');
    expect(textarea.getAttribute('aria-expanded')).toBe('false');
    expect(searches).toEqual([]);
  });

  it('keeps Shift+Enter for new lines and does not send empty messages', async () => {
    const { api, textarea, key, type } = await render();
    await key('Enter');
    expect(api.callsOf('send').length).toBe(0);
    await type('linje');
    textarea.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Enter',
        shiftKey: true,
        bubbles: true,
        cancelable: true,
      }),
    );
    expect(api.callsOf('send').length).toBe(0);
  });
});

describe('pickerPosition', () => {
  const viewport = { width: 1000, height: 800 };

  it('opens above the bar when there is room, kept inside the viewport', () => {
    expect(pickerPosition({ left: 900, top: 500, bottom: 530 }, viewport)).toEqual({
      left: 1000 - 288 - 8,
      top: 500 - 330 - 4,
    });
  });

  it('opens below the bar near the top of the screen', () => {
    expect(pickerPosition({ left: 40, top: 100, bottom: 130 }, viewport)).toEqual({
      left: 40,
      top: 134,
    });
  });
});
