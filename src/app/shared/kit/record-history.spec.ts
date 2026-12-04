import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpTestingController } from '@angular/common/http/testing';
import { Router } from '@angular/router';
import { RevisionSummary, TimelineItem } from '../../core/kit/kit.models';
import { configureKit, flushEntityTypes, kitUrl, tick } from './kit.testing';
import { RecordDetailLayout, RecordTab } from './record-detail-layout';
import { HistoryEntry, HistoryEvent, mergeHistory } from './timeline';

function rev(no: number, overrides: Partial<RevisionSummary> = {}): RevisionSummary {
  return {
    id: `r${no}`,
    entity_type: 'document',
    entity_id: 'doc1',
    revision_no: no,
    changed_fields: no === 1 ? ['title'] : ['status'],
    change_reason: null,
    actor: { user_id: 'u1', name: 'Ada', kind: 'user' },
    created_at: `2026-11-0${no}T10:00:05`,
    ...overrides,
  };
}

function event(id: string, kind: string, createdAt: string, labelKey: string | null = null) {
  return {
    id,
    source: 'event',
    kind,
    label_key: labelKey,
    created_at: createdAt,
    actor: { user_id: 'u1', name: 'Ada', kind: 'user' },
    params: { actor_name: 'Ada' },
    summary: null,
    changes: null,
  } satisfies TimelineItem;
}

const entry = (key: string, createdAt: string, actorId: string | null = 'u1'): HistoryEntry => ({
  key,
  source: 'event',
  createdAt,
  text: key,
  lines: [],
  byline: null,
  actorId,
  revision: null,
});

describe('mergeHistory', () => {
  const own = (r: RevisionSummary) => ({
    ...entry(`rev-${r.revision_no}`, r.created_at),
    source: 'revision' as const,
    revision: r,
  });

  it('attaches a revision to the change event of the same save', () => {
    const merged = mergeHistory(
      [entry('edit', '2026-11-02T10:00:00'), entry('link', '2026-11-01T12:00:00')],
      [rev(2)],
      own,
    );
    expect(merged.map((e) => [e.key, e.revision?.revision_no ?? null])).toEqual([
      ['edit', 2],
      ['link', null],
    ]);
  });

  it('keeps a revision of its own when no event matches (other actor or time)', () => {
    const merged = mergeHistory(
      [entry('edit', '2026-11-02T10:00:00', 'u2'), entry('old', '2026-10-01T10:00:00')],
      [rev(2), rev(1)],
      own,
    );
    expect(merged.map((e) => e.key)).toEqual(['rev-2', 'edit', 'rev-1', 'old']);
    // Not loaded that far back yet: older revisions wait for older events.
    const paged = mergeHistory(
      [entry('edit', '2026-11-02T10:00:00', 'u2')],
      [rev(2), rev(1)],
      own,
      '2026-11-02T10:00:00',
    );
    expect(paged.map((e) => e.key)).toEqual(['rev-2', 'edit']);
  });
});

@Component({
  imports: [RecordDetailLayout],
  template: `
    <app-record-detail-layout
      entityType="document"
      entityId="doc1"
      title="Procedure"
      [tabs]="tabs"
      [connectionsPanel]="false"
      [createFlows]="false"
      [watch]="false"
      [fieldLabels]="{ status: 'kit.revisions.value' }"
      [historyEvents]="events()"
    >
      <p>The details</p>
    </app-record-detail-layout>
  `,
})
class Host {
  readonly tabs: readonly RecordTab[] = ['details', 'activity', 'comments', 'revisions'];
  readonly events = signal<readonly HistoryEvent[] | null>(null);
}

async function render(fixture: ComponentFixture<unknown>) {
  fixture.detectChanges();
  await fixture.whenStable();
  await tick();
  fixture.detectChanges();
}

async function open(url: string, events: readonly HistoryEvent[] | null = null) {
  const { http } = configureKit(Host);
  await TestBed.inject(Router).navigateByUrl(url);
  const fixture = TestBed.createComponent(Host);
  fixture.componentInstance.events.set(events);
  await render(fixture);
  flushEntityTypes(http);
  return { fixture, http, el: fixture.nativeElement as HTMLElement };
}

function flushHistory(http: HttpTestingController) {
  http
    .expectOne((r) => r.url === kitUrl('timeline'))
    .flush({
      items: [
        event('c', 'comment.created', '2026-11-03T09:00:00', 'kit:timeline.commentCreated'),
        event('u', 'document.updated', '2026-11-02T10:00:00'),
        event('l', 'link.created', '2026-11-01T12:00:00'),
      ],
      next_before: null,
    });
  http.expectOne((r) => r.url === kitUrl('revisions')).flush({ items: [rev(1), rev(2)] });
}

describe('Record page "Historikk" (activity + revisions in one tab)', () => {
  it('opens from ?tab=activity: one timeline without comments, versions expandable', async () => {
    const { fixture, http, el } = await open('/?tab=activity');
    const tabs = [...el.querySelectorAll('[role="tab"]')].map((t) => t.getAttribute('data-testid'));
    expect(tabs).toEqual(['tab-details', 'tab-comments', 'tab-history']);
    expect(el.querySelector('[data-testid="tab-history"]')?.getAttribute('aria-selected')).toBe(
      'true',
    );
    flushHistory(http);
    await render(fixture);

    const items = [...el.querySelectorAll<HTMLElement>('[data-testid="timeline-item"]')];
    // The comment is left out; the edit carries version 2; version 1 has no event.
    expect(items.map((i) => [i.dataset['source'], i.dataset['revision'] ?? null])).toEqual([
      ['event', '2'],
      ['event', null],
      ['revision', '1'],
    ]);
    expect(el.querySelector('[data-testid="tab-count-history"]')?.textContent?.trim()).toBe('3');

    const expand = items[0].querySelector<HTMLElement>('[data-testid="history-expand"]')!;
    expect(expand.textContent?.trim()).toBe('Version 1 → 2');
    expand.click();
    await render(fixture);
    const req = http.expectOne((r) => r.url === kitUrl('revisions/compare'));
    expect(req.request.params.get('from_id')).toBe('r1');
    expect(req.request.params.get('to_id')).toBe('r2');
    req.flush({
      from: rev(1),
      to: rev(2),
      changes: [{ field: 'status', before: 'draft', after: 'approved' }],
    });
    await render(fixture);
    expect(items[0].querySelector('[data-testid="revision-view-title"]')?.textContent?.trim()).toBe(
      'Version 1 → 2',
    );
    expect(items[0].querySelectorAll('[data-testid="revision-row"]')).toHaveLength(1);
  });

  it('opens from ?tab=revisions and compares any two versions', async () => {
    const { fixture, http, el } = await open('/?tab=revisions');
    flushHistory(http);
    await render(fixture);
    expect(el.querySelector('[data-testid="tab-history"]')?.getAttribute('aria-selected')).toBe(
      'true',
    );
    el.querySelector<HTMLElement>('[data-testid="history-compare"] button')!.click();
    await render(fixture);
    el.querySelector<HTMLElement>('[data-testid="history-compare-run"] button')!.click();
    await render(fixture);
    const req = http.expectOne((r) => r.url === kitUrl('revisions/compare'));
    expect(req.request.params.get('from_id')).toBe('r1');
    expect(req.request.params.get('to_id')).toBe('r2');
    req.flush({ from: rev(1), to: rev(2), changes: [] });
    await render(fixture);
    expect(
      el.querySelector('[data-testid="history-compare-panel"] [data-testid="revision-view"]'),
    ).not.toBeNull();
  });

  it('shows a module’s own events instead of the timeline API', async () => {
    const { fixture, http, el } = await open('/?tab=history', [
      {
        id: 'e1',
        created_at: '2026-11-02T10:00:00',
        summary: 'Status changed to Closed',
        actor_user_id: 'u1',
        byline: 'Ada · 2 Nov',
      },
    ]);
    http.expectNone((r) => r.url === kitUrl('timeline'));
    http.expectOne((r) => r.url === kitUrl('revisions')).flush({ items: [rev(2)] });
    await render(fixture);
    const items = [...el.querySelectorAll<HTMLElement>('[data-testid="timeline-item"]')];
    expect(items).toHaveLength(1);
    expect(items[0].textContent).toContain('Status changed to Closed');
    expect(items[0].textContent).toContain('Ada · 2 Nov');
    expect(items[0].dataset['revision']).toBe('2');
  });
});
