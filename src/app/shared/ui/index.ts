export { Icon } from './icon/icon';
export {
  Button,
  type ButtonVariant,
  type ButtonSize,
  buttonClasses,
  BUTTON_BASE,
} from './button/button';
export { Badge, type BadgeTone } from './badge/badge';
export { Avatar, type AvatarSize } from './avatar/avatar';
export { Card } from './card/card';
export { FormField, type FormFieldSpan } from './form-field/form-field';
export { FormSection } from './form-section/form-section';
export { FormActions } from './form-actions/form-actions';
export { PresetPicker, type PresetOption } from './preset-picker/preset-picker';
export { SectionLabel } from './section-label/section-label';
export { KpiBand } from './kpi-band/kpi-band';
export { KpiTile, type KpiNoLinkReason, type KpiTone } from './kpi-tile/kpi-tile';
export { AgentBanner } from './agent-banner/agent-banner';
export { Alert, type AlertTone } from './alert/alert';
export { ConfirmDialog } from './confirm-dialog/confirm-dialog';
export { PromptDialog } from './prompt-dialog/prompt-dialog';
export { Pager } from './pager/pager';
export { ProgressRing } from './progress-ring/progress-ring';
export { ProgressBar } from './progress-bar/progress-bar';
export { SlideOver } from './slide-over/slide-over';
export { Switch } from './switch/switch';

// Design system (P3): page anatomy, tones and states. See docs/ux-guide.md.
export {
  type Tone,
  type ToneMeaning,
  toneFor,
  toneLabelKey,
  humaniseValue,
  normaliseToneValue,
  plainStatus,
  plainStatusKey,
  type PlainStatus,
} from './tones';
export { StatusBadge } from './status-badge/status-badge';
export { PageHeader, type Breadcrumb } from './page-header/page-header';
export { ModuleNav, type ModuleNavItem } from './module-nav/module-nav';
export { HelpStrip } from './help-strip/help-strip';
export {
  RecordRow,
  RecordRowHeader,
  RECORD_ROW_COLUMNS,
  type RecordRowDateKind,
} from './record-row/record-row';
export { FieldList, FieldItem, type EmptyWord } from './field-list/field-list';
export { OverflowMenu, MenuItem } from './overflow-menu/overflow-menu';
export { EmptyState, type EmptyStateKind } from './empty-state/empty-state';
export { DateInput, parseTypedDate, formatTypedDate } from './date-input/date-input';
export { DateTimeInput, parseTypedTime, splitLocalDateTime } from './datetime-input/datetime-input';
export { LoadingState } from './loading-state/loading-state';
export { ErrorState } from './error-state/error-state';
export { TitleService, CoreflowTitleStrategy } from './title/title.service';
// Task-page pattern (§2.8): status · owner · next date, and one task with one action.
export { TaskMeta, type TaskDateKind } from './task-meta/task-meta';
export { TaskItem } from './task-item/task-item';
