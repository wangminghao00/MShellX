import type { TranslateFn } from "@i18n/messages";

export type TaskPageLabels = {
  title: string;
  subtitle: string;
  newTask: string;
  editTask: string;
  searchPlaceholder: string;
  selectedCount: (count: number) => string;
  tasksBadge: (count: number) => string;
  enabledBadge: (count: number) => string;
  listTitle: string;
  listDesc: string;
  selectVisible: string;
  unselectVisible: string;
  deleteSelected: string;
  runNow: string;
  runtimeEvents: string;
  refresh: string;
  toggledOn: string;
  toggledOff: string;
  enableAction: string;
  disableAction: string;
  noTask: string;
  noTaskHint: string;
  nameCol: string;
  connectionCol: string;
  stepsCol: string;
  scheduleCol: string;
  statusCol: string;
  lastRunCol: string;
  updatedCol: string;
  actionsCol: string;
  statusOn: string;
  statusOff: string;
  unknownConnection: string;
  taskName: string;
  taskNamePlaceholder: string;
  connection: string;
  schedule: string;
  scheduleHint: string;
  scheduleMode: string;
  scheduleModeMinutes: string;
  scheduleModeHours: string;
  scheduleModeDaily: string;
  scheduleInterval: string;
  scheduleMinuteOfHour: string;
  scheduleTime: string;
  scheduleSummaryMinutes: (count: number) => string;
  scheduleSummaryHours: (count: number, minute: string) => string;
  scheduleSummaryDaily: (time: string) => string;
  maxRetries: string;
  retryDelaySeconds: string;
  enabled: string;
  scriptFlow: string;
  scriptFlowHint: string;
  stepScript: string;
  stepCondition: string;
  addStep: string;
  removeStep: string;
  moveUp: string;
  moveDown: string;
  conditionAlways: string;
  conditionSuccess: string;
  conditionFailure: string;
  firstConditionFixed: string;
  saveCreate: string;
  saveUpdate: string;
  cancel: string;
  validateName: string;
  validateConnection: string;
  validateSchedulableConnection: string;
  validateSchedule: string;
  validateScheduleMinutesRange: string;
  validateScheduleHoursRange: string;
  validateScheduleMinuteOfHourRange: string;
  validateScheduleDailyHourRange: string;
  validateScheduleDailyMinuteRange: string;
  validateScheduleResolveNextRun: string;
  schedulePreviewNextRun: (time: string) => string;
  validateScripts: string;
  noScriptAvailable: string;
  noConnectionAvailable: string;
  noSchedulableConnectionAvailable: string;
  created: string;
  updated: string;
  deleted: string;
  batchDeleted: (count: number) => string;
  deleteConfirm: (name: string) => string;
  deleteSelectedConfirm: (count: number) => string;
  deleteDialogTitle: string;
  deleteSelectedDialogTitle: string;
  pagePrev: string;
  pageNext: string;
  pageIndicator: (current: number, total: number) => string;
};

export function getTaskPageLabels(t: TranslateFn): TaskPageLabels {
  return {
    title: t("taskPage.title"),
    subtitle: t("taskPage.subtitle"),
    newTask: t("taskPage.newTask"),
    editTask: t("taskPage.editTask"),
    searchPlaceholder: t("taskPage.searchPlaceholder"),
    selectedCount: (count: number) => t("taskPage.selectedCount", { count }),
    tasksBadge: (count: number) => t("taskPage.tasksBadge", { count }),
    enabledBadge: (count: number) => t("taskPage.enabledBadge", { count }),
    listTitle: t("taskPage.listTitle"),
    listDesc: t("taskPage.listDesc"),
    selectVisible: t("taskPage.selectVisible"),
    unselectVisible: t("taskPage.unselectVisible"),
    deleteSelected: t("taskPage.deleteSelected"),
    runNow: t("taskPage.runNow"),
    runtimeEvents: t("taskPage.runtimeEvents"),
    refresh: t("taskPage.refresh"),
    toggledOn: t("taskPage.toggledOn"),
    toggledOff: t("taskPage.toggledOff"),
    enableAction: t("taskPage.enableAction"),
    disableAction: t("taskPage.disableAction"),
    noTask: t("taskPage.noTask"),
    noTaskHint: t("taskPage.noTaskHint"),
    nameCol: t("taskPage.nameCol"),
    connectionCol: t("taskPage.connectionCol"),
    stepsCol: t("taskPage.stepsCol"),
    scheduleCol: t("taskPage.scheduleCol"),
    statusCol: t("taskPage.statusCol"),
    lastRunCol: t("taskPage.lastRunCol"),
    updatedCol: t("taskPage.updatedCol"),
    actionsCol: t("taskPage.actionsCol"),
    statusOn: t("taskPage.statusOn"),
    statusOff: t("taskPage.statusOff"),
    unknownConnection: t("taskPage.unknownConnection"),
    taskName: t("taskPage.taskName"),
    taskNamePlaceholder: t("taskPage.taskNamePlaceholder"),
    connection: t("taskPage.connection"),
    schedule: t("taskPage.schedule"),
    scheduleHint: t("taskPage.scheduleHint"),
    scheduleMode: t("taskPage.scheduleMode"),
    scheduleModeMinutes: t("taskPage.scheduleModeMinutes"),
    scheduleModeHours: t("taskPage.scheduleModeHours"),
    scheduleModeDaily: t("taskPage.scheduleModeDaily"),
    scheduleInterval: t("taskPage.scheduleInterval"),
    scheduleMinuteOfHour: t("taskPage.scheduleMinuteOfHour"),
    scheduleTime: t("taskPage.scheduleTime"),
    scheduleSummaryMinutes: (count: number) =>
      t("taskPage.scheduleSummaryMinutes", { count }),
    scheduleSummaryHours: (count: number, minute: string) =>
      t("taskPage.scheduleSummaryHours", { count, minute }),
    scheduleSummaryDaily: (time: string) =>
      t("taskPage.scheduleSummaryDaily", { time }),
    maxRetries: t("taskPage.maxRetries"),
    retryDelaySeconds: t("taskPage.retryDelaySeconds"),
    enabled: t("taskPage.enabled"),
    scriptFlow: t("taskPage.scriptFlow"),
    scriptFlowHint: t("taskPage.scriptFlowHint"),
    stepScript: t("taskPage.stepScript"),
    stepCondition: t("taskPage.stepCondition"),
    addStep: t("taskPage.addStep"),
    removeStep: t("taskPage.removeStep"),
    moveUp: t("taskPage.moveUp"),
    moveDown: t("taskPage.moveDown"),
    conditionAlways: t("taskPage.conditionAlways"),
    conditionSuccess: t("taskPage.conditionSuccess"),
    conditionFailure: t("taskPage.conditionFailure"),
    firstConditionFixed: t("taskPage.firstConditionFixed"),
    saveCreate: t("taskPage.saveCreate"),
    saveUpdate: t("taskPage.saveUpdate"),
    cancel: t("taskPage.cancel"),
    validateName: t("taskPage.validateName"),
    validateConnection: t("taskPage.validateConnection"),
    validateSchedulableConnection: t("taskPage.validateSchedulableConnection"),
    validateSchedule: t("taskPage.validateSchedule"),
    validateScheduleMinutesRange: t("taskPage.validateScheduleMinutesRange"),
    validateScheduleHoursRange: t("taskPage.validateScheduleHoursRange"),
    validateScheduleMinuteOfHourRange: t("taskPage.validateScheduleMinuteOfHourRange"),
    validateScheduleDailyHourRange: t("taskPage.validateScheduleDailyHourRange"),
    validateScheduleDailyMinuteRange: t("taskPage.validateScheduleDailyMinuteRange"),
    validateScheduleResolveNextRun: t("taskPage.validateScheduleResolveNextRun"),
    schedulePreviewNextRun: (time: string) => t("taskPage.schedulePreviewNextRun", { time }),
    validateScripts: t("taskPage.validateScripts"),
    noScriptAvailable: t("taskPage.noScriptAvailable"),
    noConnectionAvailable: t("taskPage.noConnectionAvailable"),
    noSchedulableConnectionAvailable: t("taskPage.noSchedulableConnectionAvailable"),
    created: t("taskPage.created"),
    updated: t("taskPage.updated"),
    deleted: t("taskPage.deleted"),
    batchDeleted: (count: number) => t("taskPage.batchDeleted", { count }),
    deleteConfirm: (name: string) => t("taskPage.deleteConfirm", { name }),
    deleteSelectedConfirm: (count: number) =>
      t("taskPage.deleteSelectedConfirm", { count }),
    deleteDialogTitle: t("taskPage.deleteDialogTitle"),
    deleteSelectedDialogTitle: t("taskPage.deleteSelectedDialogTitle"),
    pagePrev: t("taskPage.pagePrev"),
    pageNext: t("taskPage.pageNext"),
    pageIndicator: (current: number, total: number) =>
      t("taskPage.pageIndicator", { current, total }),
  };
}
