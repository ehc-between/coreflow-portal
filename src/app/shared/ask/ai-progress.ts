import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { provideSharedScope } from '../../core/i18n/shared-scope';
import { Button } from '../ui/button/button';
import { Icon } from '../ui/icon/icon';

/** `m:ss` for an elapsed number of seconds. */
export function formatElapsed(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/**
 * Progress for a long AI run (a document draft takes 40-150 s): what is happening
 * now (`stageKey`, an `ask` scope key), the elapsed time, what to expect and a
 * Cancel button. Never a bare spinner.
 *
 *   <app-ai-progress [stageKey]="'ask.progress.stage.' + session.stage()"
 *     [elapsed]="session.elapsed()" (stop)="session.cancel()" />
 */
@Component({
  selector: 'app-ai-progress',
  imports: [TranslocoPipe, Button, Icon],
  viewProviders: [provideSharedScope('ask')],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="flex flex-col gap-2.5 rounded-tile border border-accent/25 bg-surface px-3.5 py-3"
      data-testid="ai-progress"
    >
      <div class="flex items-start gap-2.5">
        <span class="mt-0.5 flex flex-none text-accent">
          <app-icon name="spark" [size]="16" class="animate-cf-pulse" />
        </span>
        <div class="min-w-0 flex-1" role="status" aria-live="polite">
          <p class="text-ui font-semibold text-fg" data-testid="ai-progress-stage">
            {{ stageKey() | transloco }}
          </p>
          <p class="mt-0.5 text-meta text-fg-subtle">
            {{ expectKey() | transloco }}
          </p>
        </div>
        <span
          class="flex-none font-mono text-meta text-fg-muted tabular-nums"
          [attr.aria-label]="'ask.progress.elapsed' | transloco: { time: time() }"
          data-testid="ai-progress-elapsed"
          >{{ time() }}</span
        >
      </div>
      <div class="h-1 overflow-hidden rounded-full bg-surface-2" aria-hidden="true">
        <div class="cf-ai-progress-bar h-full w-1/3 rounded-full bg-accent"></div>
      </div>
      <div class="flex flex-wrap items-center justify-between gap-2">
        <p class="text-micro text-fg-subtle">{{ 'ask.progress.keepOpen' | transloco }}</p>
        <app-button
          size="sm"
          variant="ghost"
          (click)="stop.emit()"
          data-testid="ai-progress-cancel"
        >
          {{ 'ask.progress.cancel' | transloco }}
        </app-button>
      </div>
    </div>
  `,
  styles: `
    .cf-ai-progress-bar {
      animation: cf-ai-progress 1.8s ease-in-out infinite;
    }
    @keyframes cf-ai-progress {
      0% {
        transform: translateX(-100%);
      }
      100% {
        transform: translateX(300%);
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .cf-ai-progress-bar {
        animation: none;
        width: 100%;
        opacity: 0.35;
      }
    }
  `,
})
export class AiProgress {
  /** `ask` scope key of what is happening now (e.g. `ask.progress.stage.writing`). */
  readonly stageKey = input.required<string>();
  /** Seconds since the run started. */
  readonly elapsed = input(0);
  /** Cancel the run. */
  readonly stop = output<void>();

  protected readonly time = computed(() => formatElapsed(this.elapsed()));
  /** What to expect: the usual duration, or reassurance once it runs long. */
  protected readonly expectKey = computed(() =>
    this.elapsed() >= 150 ? 'ask.progress.expectLong' : 'ask.progress.expect',
  );
}
