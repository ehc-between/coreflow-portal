import { Component, inject, provideZonelessChangeDetection, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, RouterLink, RouterOutlet, provideRouter } from '@angular/router';
import { TranslocoService, TranslocoTestingModule } from '@jsverse/transloco';
import en from '../../../assets/i18n/en.json';
import nb from '../../../assets/i18n/nb.json';
import { AreaTrail, linksTo } from '../../layout/area-trail';
import { AREAS } from '../../layout/areas';
import { installRouteFocus } from '../../layout/route-focus';
import { buttonClasses } from './button/button';
import { Breadcrumb, PageHeader } from './page-header/page-header';
import { TaskItem } from './task-item/task-item';
import { TaskMeta } from './task-meta/task-meta';

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
const frames = (n = 3) =>
  new Promise<void>((resolve) => {
    const step = (left: number) => (left ? requestAnimationFrame(() => step(left - 1)) : resolve());
    step(n);
  });

@Component({ template: '<h1>Target</h1>' })
class Blank {}

function configure(imports: unknown[], lang = 'nb') {
  TestBed.configureTestingModule({
    imports: [
      ...(imports as never[]),
      TranslocoTestingModule.forRoot({
        langs: { en, nb },
        translocoConfig: { availableLangs: ['en', 'nb'], defaultLang: lang },
        preloadLangs: true,
      }),
    ],
    providers: [
      provideZonelessChangeDetection(),
      provideRouter([
        { path: 'risk', component: Blank },
        { path: 'risk/risks/:id', component: Blank },
        { path: 'company', component: Blank },
        { path: 'cases', component: Blank },
        { path: 'settings', component: Blank },
        // Like `policiesToDocuments`: a guard that redirects (cancel + new navigation).
        {
          path: 'context/policies',
          component: Blank,
          canActivate: [() => inject(Router).createUrlTree(['/documents/all'])],
        },
        { path: 'documents/all', component: Blank },
        { path: 'assets/changes', component: Blank },
      ]),
    ],
  });
  TestBed.inject(TranslocoService).setActiveLang(lang);
}

@Component({
  imports: [PageHeader],
  template: `<app-page-header
    [titleKey]="titleKey()"
    [breadcrumbs]="crumbs()"
    [backLink]="back()"
    [areaCrumb]="area()"
  />`,
})
class HeaderHost {
  readonly titleKey = signal('modules.names.risk');
  readonly crumbs = signal<Breadcrumb[]>([]);
  readonly back = signal<string | null>(null);
  readonly area = signal(true);
}

async function header(url: string, setup?: (host: HeaderHost) => void) {
  configure([HeaderHost]);
  // The shell creates the trail at startup, before the first navigation.
  TestBed.inject(AreaTrail);
  await TestBed.inject(Router).navigateByUrl(url);
  const fixture = TestBed.createComponent(HeaderHost);
  setup?.(fixture.componentInstance);
  await fixture.whenStable();
  await tick();
  const el = fixture.nativeElement as HTMLElement;
  const trail = Array.from(el.querySelectorAll('nav ol li')).map((li) =>
    li.textContent?.replace('›', '').trim(),
  );
  const back = el.querySelector('[data-testid="page-header-back"]');
  return { el, trail, back, fixture };
}

describe('AreaTrail', () => {
  it('derives the area crumb from areas.ts, none on the overview itself or outside areas', async () => {
    configure([]);
    const router = TestBed.inject(Router);
    const trail = TestBed.inject(AreaTrail);
    await router.navigateByUrl('/risk');
    expect(trail.crumb()).toEqual({ labelKey: 'nav.areas.company.label', link: '/company' });
    await router.navigateByUrl('/company');
    expect(trail.crumb()).toBeNull();
    await router.navigateByUrl('/settings');
    expect(trail.crumb()).toBeNull();
  });

  it('follows the visible menu handed in by the shell', async () => {
    configure([]);
    const router = TestBed.inject(Router);
    const trail = TestBed.inject(AreaTrail);
    trail.useAreas(signal(AREAS.filter((a) => a.key !== 'company')));
    await router.navigateByUrl('/risk');
    expect(trail.crumb()).toBeNull();
  });

  it('compares links by path', () => {
    expect(linksTo('/company?x=1', '/company')).toBe(true);
    expect(linksTo(['/risk', 'risks', '1'], '/risk/risks/1')).toBe(true);
    expect(linksTo(undefined, '/company')).toBe(false);
  });
});

describe('PageHeader wayfinding (§2.8)', () => {
  it('leads with the area and gives a page without crumbs "Area › h1" and a way back', async () => {
    const { trail, back } = await header('/risk');
    expect(trail).toEqual(['Bedriften', 'Risiko og muligheter']);
    expect(back?.textContent?.trim()).toBe('Bedriften');
    expect(back?.getAttribute('href')).toBe('/company');
  });

  it("prepends the area to the page's own crumbs, once", async () => {
    const { trail, back } = await header('/risk/risks/1', (h) =>
      h.crumbs.set([{ labelKey: 'modules.names.risk', link: '/risk' }, { label: 'R-1 Backup' }]),
    );
    expect(trail).toEqual(['Bedriften', 'Risiko og muligheter', 'R-1 Backup']);
    // The phone "‹" link is the nearest parent of the page, not the area.
    expect(back?.getAttribute('href')).toBe('/risk');
  });

  it('appends the h1 when the only crumb the page passes is its (linked) parent', async () => {
    const { el, trail, back } = await header('/assets/changes', (h) =>
      h.crumbs.set([{ labelKey: 'modules.names.assets', link: '/assets' }]),
    );
    expect(trail).toEqual(['Sikkerhet', 'Eiendeler og endringer', 'Risiko og muligheter']);
    const links = Array.from(el.querySelectorAll('nav ol a')).map((a) => a.getAttribute('href'));
    expect(links).toEqual(['/security', '/assets']);
    expect(el.querySelector('nav [aria-current="page"]')?.textContent?.trim()).toBe(
      'Risiko og muligheter',
    );
    // The "‹" link is the parent; the trail shows it from 640 px, so it hides there.
    expect(back?.getAttribute('href')).toBe('/assets');
    expect(back?.classList.contains('sm:hidden')).toBe(true);
  });

  it('does not repeat the area name as the current page', async () => {
    const { trail, back } = await header('/documents/all', (h) =>
      h.titleKey.set('modules.names.documents'),
    );
    // Only "Dokumenter" would be left: no trail, but the way back to the overview stays.
    expect(trail).toEqual([]);
    expect(back?.textContent?.trim()).toBe('Dokumenter');
    expect(back?.getAttribute('href')).toBe('/documents');
    expect(back?.classList.contains('sm:hidden')).toBe(false);
  });

  it('does not repeat the area when the page already links its overview', async () => {
    const { trail } = await header('/risk', (h) =>
      h.crumbs.set([{ label: 'Bedriften', link: '/company' }, { label: 'Risiko' }]),
    );
    expect(trail).toEqual(['Bedriften', 'Risiko']);
  });

  it('keeps an explicit backLink as the back link, at every width', async () => {
    const { back } = await header('/risk', (h) => h.back.set('/home'));
    expect(back?.getAttribute('href')).toBe('/home');
    expect(back?.classList.contains('sm:hidden')).toBe(false);
  });

  it('explains a redirect into another area with "Tilbake til <area>"', async () => {
    const { trail, back } = await header('/context/policies');
    expect(trail[0]).toBe('Dokumenter');
    expect(back?.textContent?.trim()).toBe('Tilbake til Bedriften');
    expect(back?.getAttribute('href')).toBe('/company');
    expect(back?.classList.contains('sm:hidden')).toBe(false);
    // The next plain navigation drops the note.
    await TestBed.inject(Router).navigateByUrl('/risk');
    expect(TestBed.inject(AreaTrail).redirectedFrom()).toBeNull();
  });

  it('can be turned off', async () => {
    const off = await header('/risk', (h) => h.area.set(false));
    expect(off.trail).toEqual([]);
    expect(off.back).toBeNull();
  });

  it('adds nothing outside the areas', async () => {
    const outside = await header('/settings');
    expect(outside.trail).toEqual([]);
  });
});

@Component({
  imports: [TaskItem, TaskMeta],
  template: `
    <app-task-meta
      data-id="meta"
      status="in_progress"
      owner="Kari Nordmann"
      due="2027-01-12"
      [overdue]="true"
    />
    <div role="list">
      <app-task-item
        data-id="open"
        title="Gjennomfør vernerunde"
        link="/risk"
        why="Loven krever det"
        owner="Kari Nordmann"
        due="2027-01-12"
        actionLabelKey="ui.task.done"
        actionLink="/risk"
      />
      <app-task-item
        data-id="incomplete"
        title="Uten ansvarlig"
        actionLabelKey="ui.task.done"
        (action)="acted = acted + 1"
      />
      <app-task-item data-id="overdue" title="Sent" owner="Ola" due="2020-01-01" [overdue]="true" />
      <app-task-item
        data-id="done"
        title="Ferdig"
        owner="Ola"
        [done]="true"
        actionLabelKey="ui.task.done"
      />
    </div>
  `,
})
class TaskHost {
  acted = 0;
}

describe('Task meta and task item (§2.8)', () => {
  async function render() {
    configure([TaskHost]);
    const fixture = TestBed.createComponent(TaskHost);
    await fixture.whenStable();
    await tick();
    const el = fixture.nativeElement as HTMLElement;
    const get = (id: string) => el.querySelector<HTMLElement>(`[data-id="${id}"]`)!;
    return { fixture, el, get };
  }

  it('shows status, owner and the date; overdue says so in words, not only colour', async () => {
    const { get } = await render();
    const meta = get('meta');
    expect(meta.querySelector('[data-testid="task-meta-status"]')?.textContent?.trim()).toBe(
      'Pågår',
    );
    expect(meta.querySelector('[data-testid="task-meta-owner"]')?.textContent?.trim()).toBe(
      'Ansvarlig: Kari Nordmann',
    );
    const due = meta.querySelector('[data-testid="task-meta-due"]')!;
    expect(due.textContent?.trim()).toMatch(/^Forfalt 12\. jan\.? 2027$/);
    expect(due.className).toContain('text-warn-ink');
  });

  it('gives each task what / why / owner / due and one action', async () => {
    const { get } = await render();
    const open = get('open');
    expect(open.getAttribute('role')).toBe('listitem');
    expect(open.querySelector('[data-testid="task-item"]')?.getAttribute('data-state')).toBe(
      'open',
    );
    expect(open.querySelector('[data-testid="task-item-title"]')?.getAttribute('href')).toBe(
      '/risk',
    );
    expect(open.querySelector('[data-testid="task-item-why"]')?.textContent).toContain(
      'Loven krever det',
    );
    const actions = open.querySelectorAll(
      '[data-testid="task-item-action"] a, [data-testid="task-item-action"] button',
    );
    expect(actions).toHaveLength(1);
    expect(actions[0].className).toContain(buttonClasses('secondary', 'sm').split(' ').at(-1)!);
  });

  it('marks incomplete, overdue and done items, and done has no action', async () => {
    const { get, fixture } = await render();
    const state = (id: string) =>
      get(id).querySelector('[data-testid="task-item"]')?.getAttribute('data-state');
    expect(state('incomplete')).toBe('incomplete');
    expect(get('incomplete').textContent).toContain('Mangler ansvarlig');
    expect(state('overdue')).toBe('overdue');
    expect(state('done')).toBe('done');
    expect(get('done').querySelector('[data-testid="task-item-action"]')).toBeNull();
    expect(get('done').textContent).toContain('Fullført');

    get('incomplete')
      .querySelector<HTMLButtonElement>('[data-testid="task-item-action"] button')!
      .click();
    expect(fixture.componentInstance.acted).toBe(1);
  });
});

@Component({
  imports: [RouterOutlet],
  template: `<main id="route-main" tabindex="-1"><router-outlet /></main>`,
})
class ShellHost {
  constructor() {
    installRouteFocus('route-main');
  }
}

@Component({
  imports: [RouterLink],
  template: `<nav role="tablist">
      <a routerLink="/a" [attr.aria-current]="here('/a')">A</a>
      <a routerLink="/b" [attr.aria-current]="here('/b')">B</a>
    </nav>
    <h1>Tab page</h1>`,
})
class TabPage {
  private readonly router = inject(Router);
  here(path: string) {
    return this.router.url === path ? 'page' : null;
  }
}

describe('installRouteFocus', () => {
  it('keeps focus on the tab when moving between tabs of a tab bar', async () => {
    TestBed.configureTestingModule({
      imports: [ShellHost],
      providers: [
        provideZonelessChangeDetection(),
        provideRouter([
          { path: 'a', component: TabPage },
          { path: 'b', component: TabPage },
        ]),
      ],
    });
    const fixture = TestBed.createComponent(ShellHost);
    document.body.appendChild(fixture.nativeElement);
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/a');
    await fixture.whenStable();
    await frames();
    const main = document.getElementById('route-main')!;
    main.querySelector<HTMLElement>('a[href="/b"]')!.focus();
    main.querySelector<HTMLElement>('a[href="/b"]')!.click();
    await fixture.whenStable();
    await frames(5);
    expect(router.url).toBe('/b');
    // The bar was re-rendered with the new page: focus is on its "B" tab, not the h1.
    expect(document.activeElement?.getAttribute('href')).toBe('/b');
    expect(document.activeElement?.tagName).toBe('A');
    fixture.nativeElement.remove();
  });

  it('scrolls <main> to the top and focuses the new h1 on a path change, not on query changes', async () => {
    TestBed.configureTestingModule({
      imports: [ShellHost],
      providers: [
        provideZonelessChangeDetection(),
        provideRouter([
          { path: 'a', component: Blank },
          { path: 'b', component: Blank },
        ]),
      ],
    });
    const fixture = TestBed.createComponent(ShellHost);
    document.body.appendChild(fixture.nativeElement);
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/a');
    await fixture.whenStable();
    await frames();
    // The first navigation (page load) leaves focus alone.
    expect(document.activeElement).toBe(document.body);

    const main = document.getElementById('route-main')!;
    main.scrollTop = 200;
    await router.navigateByUrl('/b');
    await fixture.whenStable();
    await frames();
    const h1 = main.querySelector('h1')!;
    expect(document.activeElement).toBe(h1);
    expect(h1.getAttribute('tabindex')).toBe('-1');
    expect(main.scrollTop).toBe(0);

    (document.activeElement as HTMLElement).blur();
    await router.navigateByUrl('/b?tab=2');
    await frames();
    expect(document.activeElement).toBe(document.body);
    fixture.nativeElement.remove();
  });
});
