import { DocumentSummary } from '../../core/documents/document.models';
import { WorkItem } from '../../core/tasks/task.models';
import { BadgeTone } from '../../shared/ui/badge/badge';
import { daysUntil } from '../company/hub-kit/hub-data';

/**
 * Pure helpers of Dokumenter (`/documents`, docs/ia-v2.md §5.6): "everything that
 * isn't a work procedure". Procedures live in Håndbok (decision D9).
 */

/**
 * Document types that are work procedures by default (the cf230 backfill, §6.4).
 * Used only when the backend does not send a type's own `handbook` flag yet.
 */
export const HANDBOOK_TYPE_KEYS: readonly string[] = [
  'procedure',
  'instruction',
  'work_instruction',
  'checklist',
  'routine',
  'form',
  // A process's own description document (no org type): shown with its process in Håndbok.
  'process',
];

/** A document type as far as the split needs it (`handbook` from cf230 on). */
export interface TypeFlag {
  readonly key: string;
  readonly handbook?: boolean | null;
}

/** Whether documents of type `key` belong in Håndbok rather than Dokumenter. */
export function isHandbookType(key: string, types: readonly TypeFlag[]): boolean {
  const type = types.find((t) => t.key === key);
  if (type && typeof type.handbook === 'boolean') {
    return type.handbook;
  }
  return HANDBOOK_TYPE_KEYS.includes(key);
}

/** Dokumenter's documents: every document whose type is not a work procedure. */
export function nonHandbookDocuments(
  documents: readonly DocumentSummary[],
  types: readonly TypeFlag[],
): DocumentSummary[] {
  return documents.filter((d) => !isHandbookType(d.type, types));
}

/** Whether a type key matches a `?kind=` (plan also matches `plan_*` keys). */
export function kindMatches(typeKey: string, kind: string): boolean {
  return typeKey === kind || (kind === 'plan' && typeKey.startsWith('plan'));
}

/** Documents made from a record (no org document type), named in the hubs scope. */
export const SYSTEM_TYPES = ['process', 'scope', 'context_analysis'] as const;

const STATUS_ORDER: Readonly<Record<string, number>> = {
  in_review: 0,
  draft: 1,
  approved: 2,
  obsolete: 3,
};

/** Waiting for approval first, then drafts, approved, obsolete; then the soonest review. */
export function sortDocuments(documents: readonly DocumentSummary[]): DocumentSummary[] {
  return [...documents].sort((a, b) => {
    const status = (STATUS_ORDER[a.status] ?? 9) - (STATUS_ORDER[b.status] ?? 9);
    if (status) {
      return status;
    }
    const ra = a.next_review_at ?? '9999';
    const rb = b.next_review_at ?? '9999';
    return ra.localeCompare(rb) || a.title.localeCompare(b.title);
  });
}

export const STATUS_TONE: Readonly<Record<string, BadgeTone>> = {
  draft: 'neutral',
  in_review: 'warn',
  approved: 'pass',
  obsolete: 'neutral',
};

/** "Neste gjennomgang": a pill when overdue or within 30 days, else the month (muted). */
export type ReviewCell =
  | {
      readonly kind: 'pill';
      readonly tone: BadgeTone;
      readonly key: string;
      readonly count?: number;
    }
  | { readonly kind: 'month'; readonly iso: string }
  | { readonly kind: 'none' };

export function reviewCell(
  nextReview: string | null | undefined,
  now: Date = new Date(),
): ReviewCell {
  if (!nextReview) {
    return { kind: 'none' };
  }
  const days = daysUntil(nextReview, now);
  if (days < 0) {
    return { kind: 'pill', tone: 'fail', key: 'hubs.documents.review.overdue' };
  }
  if (days <= 13) {
    return { kind: 'pill', tone: 'warn', key: 'hubs.documents.review.inDays', count: days };
  }
  if (days <= 30) {
    return {
      kind: 'pill',
      tone: 'warn',
      key: 'hubs.documents.review.inWeeks',
      count: Math.round(days / 7),
    };
  }
  return { kind: 'month', iso: nextReview };
}

// --- Venter på deg -------------------------------------------------------------------

/** My-work sources that ask the user to approve a document. */
const APPROVE_SOURCES = ['document_review', 'proposal'];

/** A document approval or read confirmation of the user (`GET /my-work`, module documents). */
export function isWaitingDocument(item: WorkItem): boolean {
  return (
    item.module === 'documents' &&
    (item.lane === 'acknowledge' ||
      item.lane === 'review' ||
      item.group === 'awaiting_review' ||
      APPROVE_SOURCES.includes(item.source) ||
      item.source === 'document_ack')
  );
}

/** What the user must do: approve, or read and confirm. */
export function waitingKind(item: WorkItem): 'approve' | 'acknowledge' {
  return item.lane === 'acknowledge' || item.source === 'document_ack' ? 'acknowledge' : 'approve';
}

/** Approvals first, then read confirmations; overdue and soonest first within each. */
export function sortWaiting(items: readonly WorkItem[]): WorkItem[] {
  return [...items].sort((a, b) => {
    const kind = (waitingKind(a) === 'approve' ? 0 : 1) - (waitingKind(b) === 'approve' ? 0 : 1);
    if (kind) {
      return kind;
    }
    return (a.due_at ?? '9999').localeCompare(b.due_at ?? '9999');
  });
}

// --- Trenger handling (S4, #149) ------------------------------------------------------

/** Days ahead a periodic review counts as "due soon" in Trenger handling. */
export const REVIEW_SOON_DAYS = 30;

/** Why an item is in Trenger handling. */
export type NeedKind = 'reviewOverdue' | 'missingPolicy' | 'awaitingApproval' | 'reviewSoon';

/** One item of "Trenger handling": what, why, who, when and one action. */
export interface NeedItem {
  readonly id: string;
  readonly kind: NeedKind;
  /** The document title, or null when `titleKey` names it (a missing policy). */
  readonly title: string | null;
  readonly titleKey: string | null;
  readonly owner: string | null;
  /** ISO date the item is due, when it has one. */
  readonly due: string | null;
  readonly overdue: boolean;
  readonly tone: BadgeTone;
  /** `hubs.documents.needs.action.<action>`. */
  readonly action: 'review' | 'approve' | 'open' | 'draft' | 'seePolicies';
  readonly link: string | readonly string[];
  readonly query?: Readonly<Record<string, string>>;
  /** A work procedure (Håndbok), listed here so its review is not missed. */
  readonly handbook?: boolean;
}

/** What the user may do, as far as Trenger handling needs it. */
export interface NeedPermissions {
  readonly draft: boolean;
  readonly approve: boolean;
  /** May draft a policy from Bedriften's policy form (`context:write`). */
  readonly writePolicies: boolean;
}

const NEED_ORDER: Readonly<Record<NeedKind, number>> = {
  reviewOverdue: 0,
  missingPolicy: 1,
  awaitingApproval: 2,
  reviewSoon: 3,
};

/**
 * Trenger handling: approved documents whose review is overdue or due within 30 days,
 * documents waiting for approval, and policies the standards expect that the
 * organisation does not have yet. Overdue first, then missing, waiting, due soon.
 * `procedures` (Håndbok documents) add their overdue and due-soon reviews only, marked
 * `handbook`; one already among `documents` is not listed twice.
 */
export function needsAction(
  documents: readonly DocumentSummary[],
  missingPolicyKinds: readonly string[],
  can: NeedPermissions,
  now: Date = new Date(),
  procedures: readonly DocumentSummary[] = [],
): NeedItem[] {
  const items: NeedItem[] = [];
  const review = (doc: DocumentSummary, handbook: boolean): void => {
    if (doc.status !== 'approved' || !doc.next_review_at) {
      return;
    }
    const days = daysUntil(doc.next_review_at, now);
    const overdue = days < 0 || !!doc.review_overdue;
    if (!overdue && days > REVIEW_SOON_DAYS) {
      return;
    }
    items.push({
      title: doc.title,
      titleKey: null,
      owner: doc.owner_name ?? null,
      id: `review-${doc.id}`,
      kind: overdue ? 'reviewOverdue' : 'reviewSoon',
      due: doc.next_review_at,
      overdue,
      tone: overdue ? 'fail' : 'warn',
      action: can.draft ? 'review' : 'open',
      link: ['/documents', doc.id],
      ...(handbook ? { handbook: true } : {}),
    });
  };
  const listed = new Set(documents.map((d) => d.id));
  for (const doc of documents) {
    const base = { title: doc.title, titleKey: null, owner: doc.owner_name ?? null };
    if (doc.status === 'in_review') {
      items.push({
        ...base,
        id: `approve-${doc.id}`,
        kind: 'awaitingApproval',
        due: null,
        overdue: false,
        tone: 'warn',
        action: can.approve ? 'approve' : 'open',
        link: ['/documents', doc.id],
      });
      continue;
    }
    review(doc, false);
  }
  for (const doc of procedures) {
    if (!listed.has(doc.id)) {
      listed.add(doc.id);
      review(doc, true);
    }
  }
  for (const kind of missingPolicyKinds) {
    items.push({
      id: `missing-${kind}`,
      kind: 'missingPolicy',
      title: null,
      titleKey: `context.policyKinds.${kind}`,
      owner: null,
      due: null,
      overdue: false,
      tone: 'warn',
      action: can.writePolicies ? 'draft' : 'seePolicies',
      link: can.writePolicies ? '/context/policies/new' : '/documents/all',
      query: can.writePolicies ? { kind } : { kind: 'policy' },
    });
  }
  return items.sort(
    (a, b) =>
      NEED_ORDER[a.kind] - NEED_ORDER[b.kind] ||
      (a.due ?? '9999').localeCompare(b.due ?? '9999') ||
      (a.title ?? '').localeCompare(b.title ?? ''),
  );
}

/** The one action of a document row (`hubs.documents.rowAction.<action>`). */
export type RowAction = 'approve' | 'review' | 'continue' | 'open';

export function rowAction(
  doc: DocumentSummary,
  can: Pick<NeedPermissions, 'draft' | 'approve'>,
  now: Date = new Date(),
): RowAction {
  if (doc.status === 'in_review') {
    return can.approve ? 'approve' : 'open';
  }
  if (doc.status === 'draft') {
    return can.draft ? 'continue' : 'open';
  }
  if (
    doc.status === 'approved' &&
    can.draft &&
    doc.next_review_at &&
    (doc.review_overdue || daysUntil(doc.next_review_at, now) <= REVIEW_SOON_DAYS)
  ) {
    return 'review';
  }
  return 'open';
}

/** Search a loaded list by title, number, type or owner (instant, before the server answers). */
export function matchesQuery(
  doc: Pick<DocumentSummary, 'title' | 'doc_code' | 'type_name' | 'owner_name'>,
  query: string,
): boolean {
  const q = query.trim().toLocaleLowerCase();
  if (!q) {
    return true;
  }
  return [doc.title, doc.doc_code, doc.type_name, doc.owner_name].some((v) =>
    (v ?? '').toLocaleLowerCase().includes(q),
  );
}

/** Documents in Håndbok, counted from the types' own counts (null when unknown). */
export function handbookCount(
  types: readonly (TypeFlag & { readonly document_count?: number })[],
): number | null {
  const handbook = types.filter((t) => isHandbookType(t.key, types));
  if (!handbook.length) {
    return null;
  }
  return handbook.reduce((sum, t) => sum + (t.document_count ?? 0), 0);
}

/** Unique readable requirement labels of a row (`iso27001-2022:A.5.15.r1` -> one chip). */
export function requirementLabels(
  refs: readonly string[] | null | undefined,
  label: (ref: string) => string,
): string[] {
  const out: string[] = [];
  for (const ref of refs ?? []) {
    const text = label(ref);
    if (text && !out.includes(text)) {
      out.push(text);
    }
  }
  return out;
}
