export function getVncStandaloneSessionText(isEnglish: boolean) {
  return isEnglish
    ? {
        reconnect: "Reconnect",
        disconnect: "Disconnect",
        refresh: "Refresh",
        fullRefresh: "Full Refresh",
        pause: "Pause",
        resume: "Resume",
        fullscreen: "Fullscreen",
        screenshot: "Screenshot",
        record: "Record",
        stop: "Stop",
        copy: "Push Clipboard",
        waiting: "Viewer attached, waiting for frames...",
        fit: "Fit",
        fill: "Fill",
        actual: "1:1",
        custom: "Custom",
      }
    : {
        reconnect: "重连",
        disconnect: "断开",
        refresh: "刷新",
        fullRefresh: "全量刷新",
        pause: "暂停",
        resume: "恢复",
        fullscreen: "全屏",
        screenshot: "截图",
        record: "录制",
        stop: "停止",
        copy: "推送剪贴板",
        waiting: "查看器已附着，等待帧流...",
        fit: "适应",
        fill: "铺满",
        actual: "1:1",
        custom: "自定义",
      };
}
