import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { SelectedOrgService } from '../org/selected-org.service';
import { AiAssistApi } from './ai-assist-api';
import { AiAvailability } from './ai-availability';
import { AssistEvent, AssistRequestBody, DraftNeedsInfo } from './ai.models';
import { DocumentDraftSession, draftAnswers, draftStage } from './document-draft';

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
      default: 'Parkeringsplassen foran hovedinngangen',
      critical: false,
    },
  ],
  chat_seed: 'Jeg vil lage et komplett utkast til «Beredskapsplan».',
};

describe('DocumentDraftSession', () => {
  let calls: { key: string; body: AssistRequestBody }[];
  let emit: (event: AssistEvent) => void;
  let cancel: ReturnType<typeof vi.fn>;
  let availability: AiAvailability;

  function setup(): DocumentDraftSession {
    calls = [];
    cancel = vi.fn();
    const api = {
      run: (
        _orgId: string,
        key: string,
        body: AssistRequestBody,
        onEvent: (event: AssistEvent) => void,
      ) => {
        calls.push({ key, body });
        emit = onEvent;
        return { cancel };
      },
    };
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        DocumentDraftSession,
        { provide: AiAssistApi, useValue: api },
        { provide: SelectedOrgService, useValue: { currentOrgId: () => 'org-1' } },
      ],
    });
    availability = TestBed.inject(AiAvailability);
    return TestBed.inject(DocumentDraftSession);
  }

  afterEach(() => vi.useRealTimers());

  it('always drafts in interview mode (ask_first) with the record', () => {
    const session = setup();
    session.start({ title: 'Beredskapsplan' }, { type: 'process', id: 'p1' });
    expect(calls[0].key).toBe('documents.draft');
    expect(calls[0].body).toEqual({
      input: { title: 'Beredskapsplan', ask_first: true },
      entity_type: 'process',
      entity_id: 'p1',
    });
    expect(session.phase()).toBe('running');
  });

  it('a complete draft ends in done with the HTML', () => {
    const session = setup();
    session.start({ title: 'Kvalitetspolicy' });
    emit({ type: 'delta', text: '<h2>Formål</h2><p>…</p>' });
    emit({ type: 'missing_facts', facts: ['org_number'] });
    emit({ type: 'sources', sources: [] });
    emit({ type: 'done' });
    expect(session.phase()).toBe('done');
    expect(session.html()).toBe('<h2>Formål</h2><p>…</p>');
    expect(session.missingFacts()).toEqual(['org_number']);
  });

  it('needs_info ends in questions without a draft', () => {
    const session = setup();
    session.start({ title: 'Beredskapsplan' });
    emit({ type: 'needs_info', ...NEEDS_INFO });
    emit({ type: 'sources', sources: [] });
    emit({ type: 'done' });
    expect(session.phase()).toBe('questions');
    expect(session.needsInfo()?.questions.map((q) => q.id)).toEqual([
      'emergency_contacts',
      'assembly',
    ]);
    expect(session.needsInfo()?.chat_seed).toContain('Beredskapsplan');
    expect(session.html()).toBe('');
  });

  it('answers resend the first request with the answers and the blueprint', () => {
    const session = setup();
    session.start({ title: 'Beredskapsplan', instructions: 'Kort' });
    emit({ type: 'needs_info', ...NEEDS_INFO });
    emit({ type: 'done' });

    session.answer({ emergency_contacts: ' Kari Hansen, 900 00 000 ', assembly: '  ' });
    expect(calls[1].body.input).toEqual({
      title: 'Beredskapsplan',
      instructions: 'Kort',
      ask_first: true,
      answers: { emergency_contacts: 'Kari Hansen, 900 00 000' },
      document_kind: 'emergency_plan',
    });
    expect(session.phase()).toBe('running');
    expect(session.kind()).toBe('answers');

    emit({ type: 'delta', text: '<h2>Varsling</h2>' });
    emit({ type: 'done' });
    expect(session.phase()).toBe('done');
  });

  it('sends nothing when every answer is empty', () => {
    const session = setup();
    session.start({ title: 'Beredskapsplan' });
    emit({ type: 'needs_info', ...NEEDS_INFO });
    emit({ type: 'done' });
    session.answer({ emergency_contacts: ' ' });
    expect(calls.length).toBe(1);
    expect(session.phase()).toBe('questions');
  });

  it('"Draft anyway" resends with proceed', () => {
    const session = setup();
    session.start({ title: 'Beredskapsplan' });
    emit({ type: 'needs_info', ...NEEDS_INFO });
    emit({ type: 'done' });
    session.proceed();
    expect(calls[1].body.input).toEqual({
      title: 'Beredskapsplan',
      ask_first: true,
      proceed: true,
      document_kind: 'emergency_plan',
    });
  });

  it('cancelling a follow-up returns to the questions', () => {
    const session = setup();
    session.start({ title: 'Beredskapsplan' });
    emit({ type: 'needs_info', ...NEEDS_INFO });
    emit({ type: 'done' });
    session.proceed();
    session.cancel();
    expect(cancel).toHaveBeenCalled();
    expect(session.phase()).toBe('questions');
  });

  it('cancelling the first run returns to idle', () => {
    const session = setup();
    session.start({ title: 'X' });
    session.cancel();
    expect(session.phase()).toBe('idle');
  });

  it('an error keeps the questions so the author can retry', () => {
    const session = setup();
    session.start({ title: 'Beredskapsplan' });
    emit({ type: 'needs_info', ...NEEDS_INFO });
    emit({ type: 'done' });
    session.proceed();
    emit({ type: 'error', message: '' });
    expect(session.phase()).toBe('error');
    expect(session.needsInfo()).not.toBeNull();
  });

  it('a stream that ends without a draft or questions is an error', () => {
    const session = setup();
    session.start({ title: 'X' });
    emit({ type: 'done' });
    expect(session.phase()).toBe('error');
  });

  it('not configured hides AI for the session', () => {
    const session = setup();
    session.start({ title: 'X' });
    emit({ type: 'not-configured' });
    expect(session.phase()).toBe('not-configured');
    expect(availability.unavailable()).toBe(true);
  });

  it('counts the elapsed seconds while running', () => {
    vi.useFakeTimers();
    const session = setup();
    session.start({ title: 'X' });
    vi.advanceTimersByTime(5_000);
    expect(session.elapsed()).toBe(5);
    expect(session.stage()).toBe('reading');
    vi.advanceTimersByTime(20_000);
    expect(session.stage()).toBe('writing');
    emit({ type: 'delta', text: '<p>x</p>' });
    emit({ type: 'done' });
    vi.advanceTimersByTime(5_000);
    expect(session.elapsed()).toBe(25);
  });
});

describe('draftStage', () => {
  it('follows the backend pipeline over time', () => {
    expect(draftStage(2, 'first')).toBe('reading');
    expect(draftStage(10, 'first')).toBe('checking');
    expect(draftStage(10, 'answers')).toBe('writing');
    expect(draftStage(60, 'first')).toBe('writing');
    expect(draftStage(100, 'first')).toBe('reviewing');
    expect(draftStage(200, 'proceed')).toBe('long');
  });
});

describe('draftAnswers', () => {
  it('trims, drops empty answers and caps the length', () => {
    expect(draftAnswers({ a: ' x ', b: '', c: null, d: 'y'.repeat(2100) })).toEqual({
      a: 'x',
      d: 'y'.repeat(2000),
    });
  });
});
