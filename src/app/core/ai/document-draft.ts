import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { SelectedOrgService } from '../org/selected-org.service';
import { AiAssistApi } from './ai-assist-api';
import { AiAvailability } from './ai-availability';
import { AskSource, AssistRequestBody, DocumentDraftInput, DraftNeedsInfo } from './ai.models';
import { SseStream } from './sse-client';

/** The assist key of "Draft with AI" for a document or template body. */
export const DOCUMENT_DRAFT_ASSIST = 'documents.draft';

/**
 * Where a draft run stands:
 * - `idle`: nothing asked yet (or reset);
 * - `running`: waiting for the stream (40-150 s, up to ~2x with a redraft);
 * - `questions`: the backend needs facts first (`needs_info`);
 * - `done`: the draft HTML arrived;
 * - `error` / `not-configured`: the run failed / AI is not set up.
 */
export type DraftPhase = 'idle' | 'running' | 'questions' | 'done' | 'error' | 'not-configured';

/** What the current run asked for (it shapes the progress copy). */
export type DraftRunKind = 'first' | 'answers' | 'proceed';

/**
 * The progress stage shown while a draft runs. The assist stream sends no
 * status events (only keepalives, then the whole draft), so the stage follows
 * the elapsed time and the backend's known pipeline: read the organisation's
 * data, check what the document needs, write, review (and maybe redraft).
 */
export type DraftStage = 'reading' | 'checking' | 'writing' | 'reviewing' | 'long';

export function draftStage(elapsedSeconds: number, kind: DraftRunKind): DraftStage {
  if (elapsedSeconds < 6) {
    return 'reading';
  }
  if (kind === 'first' && elapsedSeconds < 15) {
    return 'checking';
  }
  if (elapsedSeconds < 75) {
    return 'writing';
  }
  if (elapsedSeconds < 160) {
    return 'reviewing';
  }
  return 'long';
}

/** The answers to send: trimmed, empty ones left out (backend limits: 20 keys, 2000 chars). */
export function draftAnswers(
  values: Readonly<Record<string, string | null | undefined>>,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [id, value] of Object.entries(values)) {
    const v = (value ?? '').trim();
    if (id && v && Object.keys(out).length < 20) {
      out[id] = v.slice(0, 2000);
    }
  }
  return out;
}

/**
 * One "Draft with AI" conversation for a document (`documents.draft` assist,
 * docs/ai-document-drafting.md in coreflow-core). Provide it on the component
 * that shows the panel; its signals drive the view:
 *
 *   start(input, entity)  → `ask_first: true`: a complete draft (`done`) or questions;
 *   answer({id: value})   → the same request with `answers` (never asks again);
 *   proceed()             → the same request with `proceed: true` ("Draft anyway");
 *   cancel() / reset().
 *
 * The request of the first run is kept, so answering resends exactly what was
 * asked (plus the blueprint the backend picked). An elapsed-seconds signal
 * ticks while running, for the progress view.
 */
@Injectable()
export class DocumentDraftSession {
  private readonly api = inject(AiAssistApi);
  private readonly selectedOrg = inject(SelectedOrgService);
  private readonly availability = inject(AiAvailability);

  private readonly _phase = signal<DraftPhase>('idle');
  private readonly _kind = signal<DraftRunKind>('first');
  private readonly _html = signal('');
  private readonly _needsInfo = signal<DraftNeedsInfo | null>(null);
  private readonly _missingFacts = signal<readonly string[]>([]);
  private readonly _sources = signal<readonly AskSource[]>([]);
  private readonly _elapsed = signal(0);

  readonly phase = this._phase.asReadonly();
  readonly kind = this._kind.asReadonly();
  /** The draft HTML (raw, as streamed). */
  readonly html = this._html.asReadonly();
  /** The interview, while `phase` is `questions` (kept after a handoff to the chat). */
  readonly needsInfo = this._needsInfo.asReadonly();
  readonly missingFacts = this._missingFacts.asReadonly();
  readonly sources = this._sources.asReadonly();
  /** Seconds since the current run started. */
  readonly elapsed = this._elapsed.asReadonly();
  readonly running = computed(() => this._phase() === 'running');
  readonly stage = computed(() => draftStage(this._elapsed(), this._kind()));

  private base: AssistRequestBody | null = null;
  private stream: SseStream | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.cancel());
  }

  /** First run: interview mode, so missing facts become questions, not a thin draft. */
  start(input: DocumentDraftInput, entity?: { type: string | null; id: string | null }): void {
    const body: AssistRequestBody =
      entity?.type && entity.id
        ? { input: { ...input }, entity_type: entity.type, entity_id: entity.id }
        : { input: { ...input } };
    this.base = body;
    this._needsInfo.set(null);
    this.run({ ...body, input: { ...body.input, ask_first: true } }, 'first');
  }

  /** Resend the first request with the answers (empty ones left out). */
  answer(values: Readonly<Record<string, string | null | undefined>>): void {
    const answers = draftAnswers(values);
    if (!Object.keys(answers).length) {
      return;
    }
    this.followUp({ answers }, 'answers');
  }

  /** Draft now without answers ("Draft anyway"). */
  proceed(): void {
    this.followUp({ proceed: true }, 'proceed');
  }

  /** Stop the run; back to the questions when there were any, else to idle. */
  cancel(): void {
    const wasRunning = this._phase() === 'running';
    this.stream?.cancel();
    this.stream = null;
    this.stopTimer();
    if (wasRunning) {
      this._phase.set(this._needsInfo() ? 'questions' : 'idle');
    }
  }

  /** Forget the run (discard the draft or the questions). */
  reset(): void {
    this.cancel();
    this.base = null;
    this._phase.set('idle');
    this._html.set('');
    this._needsInfo.set(null);
    this._missingFacts.set([]);
    this._sources.set([]);
    this._elapsed.set(0);
  }

  private followUp(extra: Partial<DocumentDraftInput>, kind: DraftRunKind): void {
    const base = this.base;
    if (!base) {
      return;
    }
    const documentKind = this._needsInfo()?.document_kind;
    const input: Record<string, unknown> = { ...base.input, ask_first: true, ...extra };
    if (documentKind && !input['document_kind']) {
      input['document_kind'] = documentKind;
    }
    this.run({ ...base, input }, kind);
  }

  private run(body: AssistRequestBody, kind: DraftRunKind): void {
    const orgId = this.selectedOrg.currentOrgId();
    if (!orgId) {
      return;
    }
    this.stream?.cancel();
    this.stopTimer();
    this._kind.set(kind);
    this._phase.set('running');
    this._html.set('');
    this._missingFacts.set([]);
    this._sources.set([]);
    this._elapsed.set(0);
    const startedAt = Date.now();
    this.timer = setInterval(
      () => this._elapsed.set(Math.floor((Date.now() - startedAt) / 1000)),
      1000,
    );

    let accumulated = '';
    let asked = false;
    this.stream = this.api.run(orgId, DOCUMENT_DRAFT_ASSIST, body, (event) => {
      switch (event.type) {
        case 'delta':
          accumulated += event.text;
          this._html.set(accumulated);
          break;
        case 'needs_info':
          asked = true;
          this._needsInfo.set({
            status: 'needs_info',
            document_kind: event.document_kind,
            title: event.title,
            questions: event.questions ?? [],
            chat_seed: event.chat_seed,
          });
          break;
        case 'missing_facts':
          this._missingFacts.set(event.facts);
          break;
        case 'sources':
          this._sources.set(event.sources);
          break;
        case 'done':
          this.finish(asked && !accumulated ? 'questions' : accumulated ? 'done' : 'error');
          break;
        case 'error':
          this.finish('error');
          break;
        case 'not-configured':
          this.availability.markUnavailable();
          this.finish('not-configured');
          break;
      }
    });
  }

  private finish(phase: DraftPhase): void {
    this.stream = null;
    this.stopTimer();
    this._phase.set(phase);
  }

  private stopTimer(): void {
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }
}
