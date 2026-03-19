export interface ConnectionPageText {
  title: string;
  subtitle: string;
  searchPlaceholder: string;
  addNode: string;
  addConfig: string;
  import: string;
  export: string;
  deleteSelected: string;
  selectedCount: (count: number) => string;
  stats: (folders: number, connections: number) => string;
  selectNodeFirst: string;
  invalidImport: string;
  importSuccess: (count: number) => string;
  exportSuccess: string;
  created: string;
  updated: string;
  deleted: (count: number) => string;
  copyOk: string;
  pasteOk: string;
  noClipboard: string;
  confirmDelete: (count: number) => string;
  confirmImportReplace: string;
  connectTo: (name: string) => string;
  importFailedRead: string;
}

export function getConnectionPageText(isEnglish: boolean): ConnectionPageText {
  return {
    title: isEnglish ? "Connection Manager" : "连接管理",
    subtitle: isEnglish
      ? "Multi-level tree configuration management (double click to connect)"
      : "多级树形连接配置管理（双击快速连接）",
    searchPlaceholder: isEnglish ? "Search node / host / protocol..." : "搜索节点 / 主机 / 协议...",
    addNode: isEnglish ? "Add Node" : "添加节点",
    addConfig: isEnglish ? "Add Config" : "添加配置",
    import: isEnglish ? "Import" : "导入",
    export: isEnglish ? "Export" : "导出",
    deleteSelected: isEnglish ? "Delete Selected" : "批量删除",
    selectedCount: (count: number) => (isEnglish ? `${count} selected` : `已选 ${count} 项`),
    stats: (folders: number, connections: number) =>
      isEnglish ? `${folders} nodes · ${connections} configs` : `${folders} 个节点 · ${connections} 条配置`,
    selectNodeFirst: isEnglish ? "Select a node first, then add a connection config." : "请先选择节点，再添加连接配置。",
    invalidImport: isEnglish ? "Import failed. Invalid file format." : "导入失败，文件格式无效。",
    importSuccess: (count: number) => (isEnglish ? `Imported ${count} items.` : `已导入 ${count} 项配置。`),
    exportSuccess: isEnglish ? "Export completed." : "导出成功。",
    created: isEnglish ? "Created successfully." : "创建成功。",
    updated: isEnglish ? "Updated successfully." : "更新成功。",
    deleted: (count: number) => (isEnglish ? `Deleted ${count} items.` : `已删除 ${count} 项。`),
    copyOk: isEnglish ? "Configuration copied." : "配置已复制。",
    pasteOk: isEnglish ? "Configuration pasted." : "配置已粘贴。",
    noClipboard: isEnglish ? "No copied configuration." : "暂无可粘贴的配置。",
    confirmDelete: (count: number) =>
      isEnglish ? `Delete ${count} selected item(s)?` : `确认删除选中的 ${count} 项吗？`,
    confirmImportReplace: isEnglish
      ? "Import will replace the current list. Continue?"
      : "导入将覆盖当前列表，是否继续？",
    connectTo: (name: string) => (isEnglish ? `Connecting to ${name}...` : `正在连接 ${name}...`),
    importFailedRead: isEnglish ? "Failed to read import file." : "读取导入文件失败。",
  };
}
