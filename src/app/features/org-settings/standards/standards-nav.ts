import { ModuleNavItem } from '../../../shared/ui/module-nav/module-nav';

/** Tabs of Innstillinger › Standarder og tillegg (the raw module list is "Avansert"). */
export const STANDARDS_NAV: readonly ModuleNavItem[] = [
  {
    labelKey: 'standardsSettings.tabs.packages',
    link: '/settings/standards',
    exact: true,
    testId: 'standards-tab-packages',
  },
  {
    labelKey: 'standardsSettings.tabs.advanced',
    link: '/settings/standards/advanced',
    testId: 'standards-tab-advanced',
  },
];
