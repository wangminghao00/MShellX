import { getFilePanelLabels } from "./remote-files-shared";

export function buildWorkspaceFilePanelLabels(isEnglish: boolean, maxEditableFileSize: number) {
  return {
    ...getFilePanelLabels(isEnglish),
    filesTab: isEnglish ? "Files" : "文件",
    scriptsTab: isEnglish ? "Scripts" : "脚本",
    forward: isEnglish ? "Forward" : "转发",
    transfers: isEnglish ? "Transfers" : "传输记录",
    disconnect: isEnglish ? "Disconnect" : "断开连接",
    focusSearch: isEnglish ? "Focus File Search" : "聚焦文件搜索",
    deleteSelected: isEnglish ? "Delete Selected" : "删除所选",
    copyTerminalSelection: isEnglish ? "Copy Terminal Selection" : "复制终端选中",
    pasteToTerminal: isEnglish ? "Paste To Terminal" : "粘贴到终端",
    terminalHistory: isEnglish ? "Command History" : "命令历史",
    historyEmpty: isEnglish ? "No command history yet." : "还没有命令历史。",
    pasteCommand: isEnglish ? "Paste" : "回填",
    runCommand: isEnglish ? "Run" : "发送",
    collapsePanel: isEnglish ? "Collapse Bottom Panel" : "收起底部面板",
    expandPanel: isEnglish ? "Expand Bottom Panel" : "展开底部面板",
    editorTitle: isEnglish ? "Remote Editor" : "远程编辑器",
    editorSave: isEnglish ? "Save (Ctrl+S)" : "保存 (Ctrl+S)",
    editorClose: isEnglish ? "Close Editor" : "关闭编辑器",
    editorOpenSuccess: isEnglish ? "File opened in editor." : "文件已在编辑器中打开。",
    editorSaveSuccess: isEnglish ? "File saved." : "文件已保存。",
    editorTooLarge: isEnglish
      ? `Only files up to ${Math.round(maxEditableFileSize / 1024)}KB can be edited here.`
      : `仅支持编辑不超过 ${Math.round(maxEditableFileSize / 1024)}KB 的文件。`,
  };
}
