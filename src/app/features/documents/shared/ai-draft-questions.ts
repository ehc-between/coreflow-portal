import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  input,
  output,
  signal,
} from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { DraftNeedsInfo, DraftQuestion } from '../../../core/ai/ai.models';
import { Badge } from '../../../shared/ui/badge/badge';
import { Button } from '../../../shared/ui/button/button';
import { FormField } from '../../../shared/ui/form-field/form-field';
import { Icon } from '../../../shared/ui/icon/icon';

let nextId = 0;

/** The field value after picking a suggestion chip. */
export function pickSuggestion(current: string, suggestion: string, prefilled: string): string {
  const value = current.trim();
  if (!value || value === prefilled.trim()) {
    return suggestion;
  }
  if (value.toLowerCase().includes(suggestion.toLowerCase())) {
    return current;
  }
  return `${value}, ${suggestion}`;
}

/**
 * The `needs_info` interview of "Draft with AI": the facts a complete draft
 * needs that the organisation's data does not give. One field per question
 * (the `why` as help text, the backend's `default` pre-filled as a suggestion,
 * `suggestions` as chips that fill the answer, critical ones marked) and three
 * ways on: create the draft with the answers, draft anyway, or continue the
 * interview in the chat.
 */
@Component({
  selector: 'app-documents-ai-draft-questions',
  imports: [TranslocoPipe, Badge, Button, FormField, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let info = needsInfo();
    <section
      class="flex flex-col gap-3 rounded-tile border border-border bg-surface p-4"
      [attr.aria-labelledby]="formId + '-title'"
      data-testid="ai-draft-questions"
    >
      <div class="flex items-start gap-2.5">
        <span
          class="flex h-7 w-7 flex-none items-center justify-center rounded-md bg-accent-soft text-accent"
        >
          <app-icon name="help" [size]="15" />
        </span>
        <div class="min-w-0 flex-1">
          <h3 [id]="formId + '-title'" class="text-body font-semibold text-fg">
            {{ 'documents.control.draft.questions.title' | transloco }}
          </h3>
          <p class="mt-0.5 text-meta text-fg-muted">
            {{ 'documents.control.draft.questions.intro' | transloco: { title: info.title } }}
          </p>
        </div>
      </div>

      <form class="flex flex-col gap-4" (submit)="$event.preventDefault(); submit()">
        @for (q of info.questions; track q.id; let i = $index) {
          <div class="flex flex-col gap-1.5" [attr.data-testid]="'ai-draft-question-' + q.id">
            <app-form-field
              [inputId]="formId + '-' + i"
              [label]="q.question"
              [hint]="
                q.why ? ('documents.control.draft.questions.why' | transloco: { why: q.why }) : ''
              "
            >
              @if (q.critical) {
                <app-badge label-suffix tone="warn">{{
                  'documents.control.draft.questions.critical' | transloco
                }}</app-badge>
              }
              <textarea
                [id]="formId + '-' + i"
                rows="2"
                maxlength="2000"
                class="!min-h-[64px]"
                [value]="values()[q.id] ?? ''"
                (input)="set(q.id, $any($event.target).value)"
              ></textarea>
            </app-form-field>
            @if (q.default && (values()[q.id] ?? '').trim() === q.default.trim()) {
              <p class="text-micro text-fg-subtle">
                {{ 'documents.control.draft.questions.defaultNote' | transloco }}
              </p>
            }
            @if (q.suggestions.length) {
              <div
                class="flex flex-wrap gap-1.5"
                role="group"
                [attr.aria-label]="'documents.control.draft.questions.suggestions' | transloco"
              >
                @for (s of q.suggestions; track s) {
                  <button
                    type="button"
                    class="rounded-full border border-border bg-bg px-2.5 py-1 text-meta font-medium text-fg-muted hover:border-accent hover:bg-accent-soft hover:text-accent"
                    (click)="pick(q, s)"
                    [attr.aria-label]="
                      'documents.control.draft.questions.useSuggestion' | transloco: { value: s }
                    "
                  >
                    + {{ s }}
                  </button>
                }
              </div>
            }
          </div>
        }

        <p class="text-meta text-fg-subtle">
          {{ 'documents.control.draft.questions.note' | transloco }}
        </p>

        <div class="flex flex-wrap items-center gap-2 border-t border-border pt-3">
          <app-button
            type="submit"
            size="sm"
            [disabled]="!answered()"
            data-testid="ai-draft-answer"
          >
            <app-icon name="spark" [size]="15" />
            {{ 'documents.control.draft.questions.create' | transloco }}
          </app-button>
          <app-button
            size="sm"
            variant="secondary"
            (click)="proceed.emit()"
            data-testid="ai-draft-proceed"
          >
            {{ 'documents.control.draft.questions.anyway' | transloco }}
          </app-button>
          <app-button
            size="sm"
            variant="ghost"
            (click)="chat.emit(info.chat_seed)"
            data-testid="ai-draft-chat"
          >
            <app-icon name="comment" [size]="15" />
            {{ 'documents.control.draft.questions.chat' | transloco }}
          </app-button>
        </div>
        @if (!answered()) {
          <p class="-mt-2 text-micro text-fg-subtle">
            {{ 'documents.control.draft.questions.answerOne' | transloco }}
          </p>
        }
      </form>
    </section>
  `,
})
export class DocumentsAiDraftQuestions {
  readonly needsInfo = input.required<DraftNeedsInfo>();
  /** Create the draft with these answers (`{question id: answer}`, may hold empty ones). */
  readonly answer = output<Record<string, string>>();
  /** Draft without answers. */
  readonly proceed = output<void>();
  /** Continue in the chat: the seed is the first user message. */
  readonly chat = output<string>();

  protected readonly formId = `cf-ai-q-${++nextId}`;
  protected readonly values = signal<Record<string, string>>({});
  protected readonly answered = computed(() =>
    Object.values(this.values()).some((v) => v.trim().length > 0),
  );

  constructor() {
    // New questions: pre-fill each field with the backend's suggested default.
    effect(() => {
      const prefilled: Record<string, string> = {};
      for (const q of this.needsInfo().questions) {
        prefilled[q.id] = q.default ?? '';
      }
      this.values.set(prefilled);
    });
  }

  protected set(id: string, value: string): void {
    this.values.update((v) => ({ ...v, [id]: value }));
  }

  protected pick(q: DraftQuestion, suggestion: string): void {
    this.set(q.id, pickSuggestion(this.values()[q.id] ?? '', suggestion, q.default ?? ''));
  }

  protected submit(): void {
    if (this.answered()) {
      this.answer.emit({ ...this.values() });
    }
  }
}
