import type { TranslateFn } from "@i18n/messages";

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
  treeTitle: string;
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
  deleteDialogTitle: string;
  importDialogTitle: string;
  replaceImport: string;
  copySuffix: string;
  loadDetailFail: string;
  invalidNodeEdit: string;
  standaloneVncOpenSuccess: (name: string) => string;
  standaloneVncOpenFail: string;
  detachedWorkspaceOpenFail: string;
}

export function getConnectionPageText(t: TranslateFn): ConnectionPageText {
  return {
    title: t("connectionPage.title"),
    subtitle: t("connectionPage.subtitle"),
    searchPlaceholder: t("connectionPage.searchPlaceholder"),
    addNode: t("connectionPage.addNode"),
    addConfig: t("connectionPage.addConfig"),
    import: t("connectionPage.import"),
    export: t("connectionPage.export"),
    deleteSelected: t("connectionPage.deleteSelected"),
    selectedCount: (count: number) =>
      t("connectionPage.selectedCount", { count }),
    stats: (folders: number, connections: number) =>
      t("connectionPage.stats", { folders, connections }),
    treeTitle: t("connectionPage.treeTitle"),
    selectNodeFirst: t("connectionPage.selectNodeFirst"),
    invalidImport: t("connectionPage.invalidImport"),
    importSuccess: (count: number) =>
      t("connectionPage.importSuccess", { count }),
    exportSuccess: t("connectionPage.exportSuccess"),
    created: t("connectionPage.created"),
    updated: t("connectionPage.updated"),
    deleted: (count: number) => t("connectionPage.deleted", { count }),
    copyOk: t("connectionPage.copyOk"),
    pasteOk: t("connectionPage.pasteOk"),
    noClipboard: t("connectionPage.noClipboard"),
    confirmDelete: (count: number) =>
      t("connectionPage.confirmDelete", { count }),
    confirmImportReplace: t("connectionPage.confirmImportReplace"),
    connectTo: (name: string) => t("connectionPage.connectingTo", { name }),
    importFailedRead: t("connectionPage.importFailedRead"),
    deleteDialogTitle: t("connectionPage.deleteDialogTitle"),
    importDialogTitle: t("connectionPage.importDialogTitle"),
    replaceImport: t("connectionPage.replaceImport"),
    copySuffix: t("connectionPage.copySuffix"),
    loadDetailFail: t("connectionPage.loadDetailFail"),
    invalidNodeEdit: t("connectionPage.invalidNodeEdit"),
    standaloneVncOpenSuccess: (name: string) =>
      t("connectionPage.standaloneVncOpenSuccess", { name }),
    standaloneVncOpenFail: t("connectionPage.standaloneVncOpenFail"),
    detachedWorkspaceOpenFail: t("connectionPage.detachedWorkspaceOpenFail"),
  };
}
