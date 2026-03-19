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
