export type TaskPageLabels = {
  title: string;
  subtitle: string;
  newTask: string;
  editTask: string;
  searchPlaceholder: string;
  selectedCount: (count: number) => string;
  selectVisible: string;
  unselectVisible: string;
  deleteSelected: string;
  runNow: string;
  runtimeEvents: string;
  refresh: string;
  toggledOn: string;
  toggledOff: string;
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
  validateSchedule: string;
  validateScripts: string;
  noScriptAvailable: string;
  noConnectionAvailable: string;
  created: string;
  updated: string;
  deleted: string;
  batchDeleted: (count: number) => string;
  deleteConfirm: (name: string) => string;
  deleteSelectedConfirm: (count: number) => string;
};

export function getTaskPageLabels(isEnglish: boolean): TaskPageLabels {
  return {
    title: isEnglish ? "Task Scheduler" : "定时任务",
    subtitle: isEnglish
      ? "List-based task orchestration with connection and script conditions"
      : "列表化任务编排，支持连接、脚本和条件执行",
    newTask: isEnglish ? "New Task" : "新增任务",
    editTask: isEnglish ? "Edit Task" : "编辑任务",
    searchPlaceholder: isEnglish ? "Search by task / connection / script" : "按任务/连接/脚本搜索",
    selectedCount: (count: number) => (isEnglish ? `${count} selected` : `已选 ${count} 项`),
    selectVisible: isEnglish ? "Select Visible" : "勾选可见项",
    unselectVisible: isEnglish ? "Unselect Visible" : "取消可见项",
    deleteSelected: isEnglish ? "Delete Selected" : "批量删除",
    runNow: isEnglish ? "Run Now" : "立即执行",
    runtimeEvents: isEnglish ? "Runtime Events" : "运行事件",
    refresh: isEnglish ? "Refresh" : "刷新",
    toggledOn: isEnglish ? "Task enabled." : "任务已启用。",
    toggledOff: isEnglish ? "Task disabled." : "任务已停用。",
    noTask: isEnglish ? "No tasks yet" : "暂无任务",
    noTaskHint: isEnglish ? "Create one from the top-right button" : "从右上角“新增任务”开始创建",
    nameCol: isEnglish ? "Name" : "名称",
    connectionCol: isEnglish ? "Connection" : "连接",
    stepsCol: isEnglish ? "Script Flow" : "脚本流程",
    scheduleCol: isEnglish ? "Schedule" : "调度",
    statusCol: isEnglish ? "Status" : "状态",
    lastRunCol: isEnglish ? "Last Run" : "最近执行",
    updatedCol: isEnglish ? "Updated" : "更新时间",
    actionsCol: isEnglish ? "Actions" : "操作",
    statusOn: isEnglish ? "Enabled" : "启用",
    statusOff: isEnglish ? "Disabled" : "停用",
    unknownConnection: isEnglish ? "Unknown Connection" : "未知连接",
    taskName: isEnglish ? "Task Name" : "任务名称",
    taskNamePlaceholder: isEnglish ? "e.g. nightly-maintenance" : "例如：nightly-maintenance",
    connection: isEnglish ? "Target Connection" : "目标连接",
    schedule: isEnglish ? "Cron Expression" : "Cron 表达式",
    scheduleHint: isEnglish ? "Example: 0 */2 * * * (every 2 hours)" : "示例：0 */2 * * *（每 2 小时）",
    enabled: isEnglish ? "Enable Task" : "启用任务",
    scriptFlow: isEnglish ? "Script Execution Flow" : "脚本执行流程",
    scriptFlowHint: isEnglish
      ? "Each step picks a script and an optional condition based on previous step result."
      : "每一步选择一个脚本，并可基于前一步结果设置执行条件。",
    stepScript: isEnglish ? "Script" : "脚本",
    stepCondition: isEnglish ? "Condition" : "条件",
    addStep: isEnglish ? "Add Step" : "添加步骤",
    removeStep: isEnglish ? "Remove Step" : "删除步骤",
    moveUp: isEnglish ? "Move Up" : "上移",
    moveDown: isEnglish ? "Move Down" : "下移",
    conditionAlways: isEnglish ? "Always" : "总是执行",
    conditionSuccess: isEnglish ? "If Previous Success" : "前一步成功时执行",
    conditionFailure: isEnglish ? "If Previous Failed" : "前一步失败时执行",
    firstConditionFixed: isEnglish ? "First step is always executed." : "第一步默认总是执行。",
    saveCreate: isEnglish ? "Create Task" : "创建任务",
    saveUpdate: isEnglish ? "Save Changes" : "保存修改",
    cancel: isEnglish ? "Cancel" : "取消",
    validateName: isEnglish ? "Task name is required." : "任务名称不能为空。",
    validateConnection: isEnglish ? "Please select a connection." : "请选择连接。",
    validateSchedule: isEnglish ? "Cron expression is required." : "请填写 Cron 表达式。",
    validateScripts: isEnglish ? "Please add at least one script step." : "请至少添加一个脚本步骤。",
    noScriptAvailable: isEnglish ? "No scripts available. Create scripts first." : "暂无脚本，请先创建脚本。",
    noConnectionAvailable: isEnglish ? "No connections available. Create connections first." : "暂无连接，请先创建连接。",
    created: isEnglish ? "Task created." : "任务已创建。",
    updated: isEnglish ? "Task updated." : "任务已更新。",
    deleted: isEnglish ? "Task deleted." : "任务已删除。",
    batchDeleted: (count: number) => (isEnglish ? `${count} tasks deleted.` : `已删除 ${count} 个任务。`),
    deleteConfirm: (name: string) => (isEnglish ? `Delete task \"${name}\"?` : `确认删除任务“${name}”？`),
    deleteSelectedConfirm: (count: number) =>
      isEnglish ? `Delete ${count} selected task(s)?` : `确认删除选中的 ${count} 个任务吗？`,
  };
}

