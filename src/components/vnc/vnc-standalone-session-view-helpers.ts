import type { DesktopViewerControlEventV2 } from "@services/api/desktop-sessions";

export type ScaleMode = "fit" | "fill" | "actual" | "custom";
export type ViewerCursorState = NonNullable<DesktopViewerControlEventV2["cursor"]>;

export function getVncStandaloneText(isEnglish: boolean) {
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
        reconnect: "閲嶈繛",
        disconnect: "鏂紑",
        refresh: "鍒锋柊",
        fullRefresh: "鍏ㄩ噺鍒锋柊",
        pause: "鏆傚仠",
        resume: "鎭㈠",
        fullscreen: "鍏ㄥ睆",
        screenshot: "鎴浘",
        record: "褰曞埗",
        stop: "鍋滄",
        copy: "鎺ㄩ€佸壀璐存澘",
        waiting: "鏌ョ湅鍣ㄥ凡闄勭潃锛岀瓑寰呭抚娴?..",
        fit: "閫傚簲",
        fill: "閾烘弧",
        actual: "1:1",
        custom: "鑷畾涔? ",
      };
}
