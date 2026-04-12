export const systemSettingsLocaleOverrides = {
  "en-US": {
    systemSettings: {
      manageDefaults:
        "Manage app language, AI entry, and default download location.",
      enableFloatingAiEntry: "Enable floating AI entry",
      enableFloatingAiEntryDesc:
        "Show the global AI assistant entry on every page.",
      defaultDownloadPath: "Default Download Path",
      defaultDownloadPathDesc:
        "When set, workspace downloads save directly into this folder.",
      defaultDownloadPlaceholder: "e.g. {path}",
      defaultDownloadEmpty:
        "When empty, the app asks for a path at download time.",
      runtimeConfig: "Runtime Config",
      runtimeConfigDesc:
        "Quickly tune monitoring refresh and runtime load behavior.",
      lowPerformanceMode: "Performance Mode",
      lowPerformanceModeDesc:
        "Keep full effects and standard monitoring cadence. Turn it off to enter a reduced-load mode.",
      monitorInterval: "Monitor Interval",
      higherRefreshCost: "Higher refresh cost",
      recommendedBaseline: "Recommended baseline",
      lowestMonitoringCost: "Lowest monitoring cost",
      cacheMaintenance: "Frontend Cache",
      cacheMaintenanceDesc: "Clear temporary webview data and reload the app shell.",
      clearFrontendCache: "Clear Frontend Cache",
      clearFrontendCacheDesc:
        "This removes WebView browsing data and local browser storage, then reloads the page.",
      clearFrontendCacheHint:
        "This only resets frontend temporary state and does not delete backend data such as connections or tasks.",
      clearFrontendCacheConfirmTitle: "Clear frontend cache?",
      clearFrontendCacheConfirmMessage:
        "This will clear local frontend cache and reload the current window. Temporary UI state will be reset.",
      clearFrontendCacheConfirmAction: "Clear and Reload",
      clearingFrontendCache: "Clearing...",
      clearFrontendCacheSuccess: "Frontend cache cleared. Reloading...",
      clearFrontendCacheFailed:
        "Frontend cache could not be fully cleared. Please fully exit the app and try again.",
    },
  },
  "zh-CN": {
    systemSettings: {
      manageDefaults: "管理应用语言、AI 入口与默认下载位置。",
      enableFloatingAiEntry: "启用 AI 浮动入口",
      enableFloatingAiEntryDesc: "在所有页面显示全局 AI 助手入口。",
      defaultDownloadPath: "默认下载路径",
      defaultDownloadPathDesc: "设置后，工作区下载会直接保存到这个文件夹。",
      defaultDownloadPlaceholder: "例如：{path}",
      defaultDownloadEmpty: "留空时，应用会在下载时询问保存位置。",
      runtimeConfig: "运行配置",
      runtimeConfigDesc: "快速调整监控刷新频率与运行负载行为。",
      lowPerformanceMode: "性能模式",
      lowPerformanceModeDesc:
        "保持完整特效和标准监控节奏；关闭后会进入低负载模式。",
      monitorInterval: "监控刷新",
      higherRefreshCost: "刷新更快，负载更高",
      recommendedBaseline: "推荐基线",
      lowestMonitoringCost: "监控成本最低",
      cacheMaintenance: "前端缓存",
      cacheMaintenanceDesc: "清理临时 WebView 数据并重新加载应用壳层。",
      clearFrontendCache: "清理前端缓存",
      clearFrontendCacheDesc:
        "这会移除 WebView 浏览数据和本地浏览器存储，然后重新加载当前页面。",
      clearFrontendCacheHint:
        "该操作只会重置前端临时状态，不会删除连接、任务等后端数据。",
      clearFrontendCacheConfirmTitle: "确定清理前端缓存吗？",
      clearFrontendCacheConfirmMessage:
        "这会清理本地前端缓存并重新加载当前窗口，临时 UI 状态会被重置。",
      clearFrontendCacheConfirmAction: "清理并重载",
      clearingFrontendCache: "正在清理...",
      clearFrontendCacheSuccess: "前端缓存已清理，正在重新加载...",
      clearFrontendCacheFailed:
        "前端缓存未能完整清理，请完全退出应用后重试。",
    },
  },
  "zh-TW": {
    systemSettings: {
      manageDefaults: "管理應用語言、AI 入口與預設下載位置。",
      enableFloatingAiEntry: "啟用 AI 浮動入口",
      enableFloatingAiEntryDesc: "在所有頁面顯示全域 AI 助手入口。",
      defaultDownloadPath: "預設下載路徑",
      defaultDownloadPathDesc: "設定後，工作區下載會直接儲存到這個資料夾。",
      defaultDownloadPlaceholder: "例如：{path}",
      defaultDownloadEmpty: "留空時，應用會在下載時詢問儲存位置。",
      runtimeConfig: "執行設定",
      runtimeConfigDesc: "快速調整監控刷新頻率與執行負載行為。",
      lowPerformanceMode: "效能模式",
      lowPerformanceModeDesc:
        "保持完整特效和標準監控節奏；關閉後會進入低負載模式。",
      monitorInterval: "監控刷新",
      higherRefreshCost: "刷新更快，負載更高",
      recommendedBaseline: "建議基線",
      lowestMonitoringCost: "監控成本最低",
      cacheMaintenance: "前端快取",
      cacheMaintenanceDesc: "清理暫時 WebView 資料並重新載入應用殼層。",
      clearFrontendCache: "清理前端快取",
      clearFrontendCacheDesc:
        "這會移除 WebView 瀏覽資料與本地瀏覽器儲存，然後重新載入目前頁面。",
      clearFrontendCacheHint:
        "此操作只會重置前端暫時狀態，不會刪除連線、任務等後端資料。",
      clearFrontendCacheConfirmTitle: "確定清理前端快取嗎？",
      clearFrontendCacheConfirmMessage:
        "這會清理本地前端快取並重新載入目前視窗，暫時 UI 狀態會被重置。",
      clearFrontendCacheConfirmAction: "清理並重載",
      clearingFrontendCache: "正在清理...",
      clearFrontendCacheSuccess: "前端快取已清理，正在重新載入...",
      clearFrontendCacheFailed:
        "前端快取未能完整清理，請完整退出應用後再試一次。",
    },
  },
} as const;
