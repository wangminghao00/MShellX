export const systemSettingsLocaleOverrides = {
  "en-US": {
    "systemSettings": {
      "manageDefaults": "Manage app language, AI entry, and default download location.",
      "enableFloatingAiEntry": "Enable floating AI entry",
      "enableFloatingAiEntryDesc": "Show the global AI assistant entry on every page.",
      "defaultDownloadPath": "Default Download Path",
      "defaultDownloadPathDesc": "When set, workspace downloads save directly into this folder.",
      "defaultDownloadPlaceholder": "e.g. {path}",
      "defaultDownloadEmpty": "When empty, the app asks for a path at download time.",
      "runtimeConfig": "Runtime Config",
      "runtimeConfigDesc": "Quickly tune monitoring refresh and runtime load behavior.",
      "lowPerformanceMode": "Performance Mode",
      "lowPerformanceModeDesc": "Keep full effects and standard monitoring cadence. Turn it off to enter a reduced-load mode.",
      "monitorInterval": "Monitor Interval",
      "higherRefreshCost": "Higher refresh cost",
      "recommendedBaseline": "Recommended baseline",
      "lowestMonitoringCost": "Lowest monitoring cost"
    }
  },
  "zh-CN": {
    "systemSettings": {
      "manageDefaults": "管理应用语言、AI 入口与默认下载位置。",
      "enableFloatingAiEntry": "启用 AI 浮动入口",
      "enableFloatingAiEntryDesc": "在所有页面显示全局 AI 助手入口。",
      "defaultDownloadPath": "默认下载路径",
      "defaultDownloadPathDesc": "设置后，工作区下载会直接保存到这个目录。",
      "defaultDownloadPlaceholder": "例如：{path}",
      "defaultDownloadEmpty": "留空时，下载文件会在下载时询问路径。",
      "runtimeConfig": "运行配置",
      "runtimeConfigDesc": "快速调整监控刷新与运行负载行为。",
      "lowPerformanceMode": "性能模式",
      "lowPerformanceModeDesc": "保持完整特效与标准监控节奏；关闭后进入低负载模式。",
      "monitorInterval": "监控刷新",
      "higherRefreshCost": "刷新更快，负载更高",
      "recommendedBaseline": "推荐基线",
      "lowestMonitoringCost": "监控成本最低"
    }
  },
  "zh-TW": {
    "systemSettings": {
      "manageDefaults": "管理應用語言、AI 入口與預設下載位置。",
      "enableFloatingAiEntry": "啟用 AI 浮動入口",
      "enableFloatingAiEntryDesc": "在所有頁面顯示全域 AI 助手入口。",
      "defaultDownloadPath": "預設下載路徑",
      "defaultDownloadPathDesc": "設定後，工作區下載會直接儲存到這個目錄。",
      "defaultDownloadPlaceholder": "例如：{path}",
      "defaultDownloadEmpty": "留空時，下載檔案會在下載時詢問路徑。",
      "runtimeConfig": "執行配置",
      "runtimeConfigDesc": "快速調整監控刷新與執行負載行為。",
      "lowPerformanceMode": "效能模式",
      "lowPerformanceModeDesc": "保持完整特效與標準監控節奏；關閉後進入低負載模式。",
      "monitorInterval": "監控刷新",
      "higherRefreshCost": "刷新更快，負載更高",
      "recommendedBaseline": "建議基線",
      "lowestMonitoringCost": "監控成本最低"
    }
  }
} as const;
