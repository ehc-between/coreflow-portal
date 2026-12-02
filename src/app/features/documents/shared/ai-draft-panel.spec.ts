import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import nb from '../../../../assets/i18n/nb.json';
import askNb from '../../../../assets/i18n/ask/nb.json';
import documentsNb from '../../../../assets/i18n/documents/nb.json';
import searchNb from '../../../../assets/i18n/search/nb.json';
import { AiAssistApi } from '../../../core/ai/ai-assist-api';
import { AssistEvent, AssistRequestBody, DraftNeedsInfo } from '../../../core/ai/ai.models';
import { APP_CONFIG } from '../../../core/config/app-config';
import { SelectedOrgService } from '../../../core/org/selected-org.service';
import { AskPanelService } from '../../ask/ask-panel.service';
import { DocumentsAiDraft } from './ai-draft-panel';
import { DocumentsAiDraftQuestions, pickSuggestion } from './ai-draft-questions';

const NEEDS_INFO: DraftNeedsInfo = {
  status: 'needs_info',
  document_kind: 'emergency_plan',
  title: 'Beredskapsplan',
  questions: [
    {
      id: 'emergency_contacts',
      question: 'Hvem leder håndteringen ved en krise?',
      why: 'En beredskapsplan virker ikke uten en riktig varslingsliste.',
      suggestions: ['Kari Nordmann', 'Ola Hansen'],
      default: null,
      critical: true,
    },
    {
      id: 'assembly',
      question: 'Hvor er møteplassen ved evakuering?',
      why: 'Alle må vite hvor de skal møte.',
      suggestions: [],
      default: 'Parkeringsplassen',
      critical: false,
    },
  ],
  chat_seed: 'Jeg vil lage et komplett utkast til «Beredskapsplan».',
};

function transloco() {
  return TranslocoTestingModule.forRoot({
    langs: {
      nb,
      'documents/nb': documentsNb,
      'ask/nb': askNb,
      'search/nb': searchNb,
    },
    translocoConfig: { availableLangs: ['nb'], defaultLang: 'nb' },
    preloadLangs: true,
  });
}

describe('pickSuggestion', () => {
  it('replaces an empty or pre-filled answer, else appends once', () => {
    expect(pickSuggestion('', 'Kari', '')).toBe('Kari');
    expect(pickSuggestion('Parkeringsplassen', 'Kantina', 'Parkeringsplassen')).toBe('Kantina');
    expect(pickSuggestion('Ola', 'Kari', '')).toBe('Ola, Kari');
    expect(pickSuggestion('Ola, Kari', 'kari', '')).toBe('Ola, Kari');
  });
});

describe('DocumentsAiDraftQuestions', () => {
  async function setup() {
    TestBed.configureTestingModule({
      imports: [DocumentsAiDraftQuestions, transloco()],
      providers: [provideZonelessChangeDetection()],
    });
    const fixture = TestBed.createComponent(DocumentsAiDraftQuestions);
    fixture.componentRef.setInput('needsInfo', NEEDS_INFO);
    await fixture.whenStable();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }

  it('shows each question with why, marks critical ones and pre-fills the default', async () => {
    const { el } = await setup();
    const q1 = el.querySelector('[data-testid="ai-draft-question-emergency_contacts"]')!;
    expect(q1.textContent).toContain('Hvem leder håndteringen ved en krise?');
    expect(q1.textContent).toContain('En beredskapsplan virker ikke');
    expect(q1.textContent).toContain(documentsNb.control.draft.questions.critical);
    const q2 = el.querySelector('[data-testid="ai-draft-question-assembly"]')!;
    expect(q2.textContent).not.toContain(documentsNb.control.draft.questions.critical);
    expect((q2.querySelector('textarea') as HTMLTextAreaElement).value).toBe('Parkeringsplassen');
    expect(q2.textContent).toContain(documentsNb.control.draft.questions.defaultNote);
  });

  it('fills the answer from a suggestion chip and sends the answers', async () => {
    const { fixture, el } = await setup();
    const answers: Record<string, string>[] = [];
    fixture.componentInstance.answer.subscribe((a) => answers.push(a));
    const q1 = el.querySelector('[data-testid="ai-draft-question-emergency_contacts"]')!;
    const chip = [...q1.querySelectorAll('button')].find((b) =>
      b.textContent?.includes('Kari Nordmann'),
    )!;
    chip.click();
    await fixture.whenStable();
    expect((q1.querySelector('textarea') as HTMLTextAreaElement).value).toBe('Kari Nordmann');

    (el.querySelector('[data-testid="ai-draft-answer"] button') as HTMLButtonElement).click();
    await fixture.whenStable();
    expect(answers).toEqual([
      { emergency_contacts: 'Kari Nordmann', assembly: 'Parkeringsplassen' },
    ]);
  });

  it('emits draft anyway and continue in chat (with the seed)', async () => {
    const { fixture, el } = await setup();
    const proceed = vi.fn();
    const chat = vi.fn();
    fixture.componentInstance.proceed.subscribe(proceed);
    fixture.componentInstance.chat.subscribe(chat);
    (el.querySelector('[data-testid="ai-draft-proceed"] button') as HTMLButtonElement).click();
    (el.querySelector('[data-testid="ai-draft-chat"] button') as HTMLButtonElement).click();
    expect(proceed).toHaveBeenCalled();
    expect(chat).toHaveBeenCalledWith(NEEDS_INFO.chat_seed);
  });
});

describe('DocumentsAiDraft (interview mode)', () => {
  let calls: AssistRequestBody[];
  let emit: (event: AssistEvent) => void;
  let continueInChat: ReturnType<typeof vi.fn>;

  async function setup() {
    calls = [];
    continueInChat = vi.fn();
    TestBed.configureTestingModule({
      imports: [DocumentsAiDraft, transloco()],
      providers: [
        provideZonelessChangeDetection(),
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: APP_CONFIG, useValue: { apiBaseUrl: '/api' } },
        {
          provide: SelectedOrgService,
          useValue: { currentOrgId: () => 'org-1', currentOrg: () => null },
        },
        { provide: AskPanelService, useValue: { continueInChat } },
        {
          provide: AiAssistApi,
          useValue: {
            run: (
              _org: string,
              _key: string,
              body: AssistRequestBody,
              onEvent: (e: AssistEvent) => void,
            ) => {
              calls.push(body);
              emit = onEvent;
              return { cancel: vi.fn() };
            },
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(DocumentsAiDraft);
    fixture.componentRef.setInput('title', 'Beredskapsplan');
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    (el.querySelector('[data-testid="ai-draft-toggle"]') as HTMLButtonElement).click();
    await fixture.whenStable();
    return { fixture, el };
  }

  it('asks first, shows progress, then the questions; answering redrafts', async () => {
    const { fixture, el } = await setup();
    (el.querySelector('[data-testid="ai-draft-run"] button') as HTMLButtonElement).click();
    await fixture.whenStable();
    expect(calls[0].input).toEqual({ title: 'Beredskapsplan', ask_first: true });
    expect(el.querySelector('[data-testid="ai-progress"]')).not.toBeNull();
    expect(el.textContent).toContain(askNb.progress.stage.reading);

    emit({ type: 'needs_info', ...NEEDS_INFO });
    emit({ type: 'done' });
    await fixture.whenStable();
    expect(el.querySelector('[data-testid="ai-progress"]')).toBeNull();
    expect(el.querySelector('[data-testid="ai-draft-questions"]')).not.toBeNull();

    (el.querySelector('[data-testid="ai-draft-answer"] button') as HTMLButtonElement).click();
    await fixture.whenStable();
    expect(calls[1].input).toEqual({
      title: 'Beredskapsplan',
      ask_first: true,
      answers: { assembly: 'Parkeringsplassen' },
      document_kind: 'emergency_plan',
    });

    emit({ type: 'delta', text: '<h2>Varsling</h2><p>Ring 112.</p>' });
    emit({ type: 'done' });
    await fixture.whenStable();
    const preview = el.querySelector('[data-testid="ai-draft-preview"]')!;
    expect(preview.textContent).toContain('Ring 112.');
    const applied: string[] = [];
    fixture.componentInstance.apply.subscribe((h) => applied.push(h));
    (el.querySelector('[data-testid="ai-draft-use"] button') as HTMLButtonElement).click();
    expect(applied).toEqual(['<h2>Varsling</h2><p>Ring 112.</p>']);
  });

  it('hands the interview over to the chat', async () => {
    const { fixture, el } = await setup();
    (el.querySelector('[data-testid="ai-draft-run"] button') as HTMLButtonElement).click();
    emit({ type: 'needs_info', ...NEEDS_INFO });
    emit({ type: 'done' });
    await fixture.whenStable();
    (el.querySelector('[data-testid="ai-draft-chat"] button') as HTMLButtonElement).click();
    await fixture.whenStable();
    expect(continueInChat).toHaveBeenCalledWith(NEEDS_INFO.chat_seed);
    expect(el.querySelector('[data-testid="ai-draft-questions"]')).toBeNull();
    expect(el.textContent).toContain(documentsNb.control.draft.questions.handedOff);
  });
});
