import { Injectable, inject } from '@angular/core';
import {
  Observable,
  catchError,
  concatMap,
  forkJoin,
  from,
  map,
  of,
  switchMap,
  toArray,
} from 'rxjs';
import { DeviationIntakeApi } from '../../../core/deviations/intake-api';
import { LanguageService } from '../../../core/i18n/language.service';
import { StarterKindKey, StartersResponse } from '../../../core/modules/module.models';
import { ModulesApi } from '../../../core/modules/modules-api';
import { StarterSetupApi } from '../../../shared/starter-setup/starter-setup-api';
import { StarterResult } from '../../../shared/starter-setup/starter-setup.models';
import { AnnualCycleApi } from '../../annual-cycle/data/annual-cycle-api';
import { SetupOutcome, StarterCounts } from './onboarding';

const STARTER_KINDS: readonly StarterKindKey[] = ['policies', 'risks', 'ropa'];
export const NO_STARTERS: StarterCounts = { policies: 0, risks: 0, ropa: 0 };
export const NO_OUTCOME: SetupOutcome = {
  counts: NO_STARTERS,
  laws: 0,
  annual: [],
  whistleblowing: false,
  failed: false,
};

/** The law list starter (`obligations.laws`, starter-setup provider). */
export const LAWS_PROVIDER = 'obligations.laws';

interface Part<T> {
  readonly value: T;
  readonly failed: boolean;
}

const ok = <T>(value: T): Part<T> => ({ value, failed: false });

/**
 * What a first onboarding sets up beyond `PUT /packages`, each part on its own (a failure
 * only marks `failed`, the rest still runs), so "Klar!" lists only what really happened:
 *
 * - the U09 starter templates (policies, risks, processing activities): `GET /setup/starters`
 *   and their create endpoints;
 * - the law list: the `obligations.laws` starter (standard templates, no assistant), all
 *   proposed laws accepted (obligations module on);
 * - the Årshjul: `POST /annual-cycle/propose`, the proposed duties that are not planned yet
 *   accepted;
 * - the whistleblowing channel: the deviation intake link switched on in `whistleblowing`
 *   mode (deviations module + `deviations:admin`; already on counts as set up).
 */
@Injectable({ providedIn: 'root' })
export class OnboardingStarters {
  private readonly modulesApi = inject(ModulesApi);
  private readonly starterSetup = inject(StarterSetupApi);
  private readonly annual = inject(AnnualCycleApi);
  private readonly intake = inject(DeviationIntakeApi);
  private readonly language = inject(LanguageService);

  run(
    orgId: string,
    modules: ReadonlySet<string>,
    permissions: readonly string[],
  ): Observable<SetupOutcome> {
    const can = (p: string) => permissions.includes(p);
    return forkJoin({
      counts: this.templates(orgId),
      laws: modules.has('obligations') ? this.laws(orgId) : of(ok(0)),
      annual: this.annualCycle(orgId),
      whistleblowing:
        modules.has('deviations') && can('deviations:admin')
          ? this.whistleblowing(orgId)
          : of(ok(false)),
    }).pipe(
      map((r) => ({
        counts: r.counts.value,
        laws: r.laws.value,
        annual: r.annual.value,
        whistleblowing: r.whistleblowing.value,
        failed: r.counts.failed || r.laws.failed || r.annual.failed || r.whistleblowing.failed,
      })),
    );
  }

  /** The U09 starter templates: create every proposal that does not exist yet. */
  private templates(orgId: string): Observable<Part<StarterCounts>> {
    return this.modulesApi.starters(orgId, this.language.active()).pipe(
      catchError(() => of(null as StartersResponse | null)),
      switchMap((data) => {
        const jobs = STARTER_KINDS.flatMap((kind) =>
          data && data[kind].module_enabled
            ? data[kind].items.filter((i) => !i.exists).map((item) => ({ kind, item }))
            : [],
        );
        if (!jobs.length) {
          return of(ok(NO_STARTERS));
        }
        return from(jobs).pipe(
          concatMap(({ kind, item }) =>
            this.modulesApi.createStarter(orgId, kind, item.payload).pipe(
              map(() => ({ kind, ok: true })),
              catchError(() => of({ kind, ok: false })),
            ),
          ),
          toArray(),
          map((results) => {
            const counts = { ...NO_STARTERS };
            results.filter((r) => r.ok).forEach((r) => (counts[r.kind] += 1));
            return { value: counts, failed: results.some((r) => !r.ok) };
          }),
        );
      }),
    );
  }

  /** The law list: the provider's standard templates, all accepted. Created count. */
  private laws(orgId: string): Observable<Part<number>> {
    return this.proposeTemplates(orgId, LAWS_PROVIDER).pipe(
      switchMap((result) => {
        if (!result) return of({ value: 0, failed: true });
        if (!result.items.length) return of(ok(0));
        return this.starterSetup
          .accept(orgId, LAWS_PROVIDER, {
            source: result.source,
            header: result.header,
            items: result.items.map((i) => ({ fields: { ...i.fields } })),
          })
          .pipe(
            map((res) => ok(res.created.length)),
            catchError(() => of({ value: 0, failed: true })),
          );
      }),
    );
  }

  /** The starter's review list without the assistant (`mode: template`); null on failure. */
  private proposeTemplates(orgId: string, provider: string): Observable<StarterResult | null> {
    return new Observable<StarterResult | null>((subscriber) => {
      let result: StarterResult | null = null;
      const stream = this.starterSetup.propose(orgId, provider, { mode: 'template' }, (event) => {
        if (event.type === 'result') {
          result = event.data;
        } else if (
          event.type === 'done' ||
          event.type === 'error' ||
          event.type === 'not-configured'
        ) {
          subscriber.next(event.type === 'done' ? result : null);
          subscriber.complete();
        }
      });
      return () => stream.cancel();
    });
  }

  /** The Årshjul proposal: accept the default-selected duties that are not planned yet. */
  private annualCycle(orgId: string): Observable<Part<readonly string[]>> {
    return this.annual.propose(orgId).pipe(
      switchMap((proposal) => {
        const items = proposal.items
          .filter((i) => i.selected && !i.planned)
          .map((i) => ({
            key: i.key,
            month: i.month,
            recurrence: i.recurrence,
            owner_user_id: i.owner_user_id,
          }));
        if (!items.length) return of(ok<readonly string[]>([]));
        return this.annual
          .accept(orgId, items)
          .pipe(map((res) => ok<readonly string[]>(res.created.map((c) => c.key))));
      }),
      catchError(() => of({ value: [] as readonly string[], failed: true })),
    );
  }

  /** Switch the whistleblowing channel on (kept as it is when it already is). */
  private whistleblowing(orgId: string): Observable<Part<boolean>> {
    return this.intake.getSettings(orgId).pipe(
      switchMap((s) =>
        s.enabled
          ? of(s)
          : this.intake.saveSettings(orgId, {
              enabled: true,
              mode: 'whistleblowing',
              default_type_id: s.default_type_id,
              instructions: s.instructions,
              allow_contact: true,
            }),
      ),
      map((s) => ok(s.enabled)),
      catchError(() => of({ value: false, failed: true })),
    );
  }
}
