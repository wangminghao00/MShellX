import type { ComponentType } from "react";
import { AlarmClock, FolderTree, Terminal } from "lucide-react";

export type HomeCardDefinition = {
  path: string;
  icon: ComponentType<{ className?: string }>;
  title: {
    en: string;
    zh: string;
  };
  desc: {
    en: string;
    zh: string;
  };
};

export const HOME_CARD_DEFINITIONS: HomeCardDefinition[] = [
  {
    path: "/workspace",
    icon: Terminal,
    title: { en: "Workspace", zh: "工作空间" },
    desc: { en: "Remote terminals, files and monitoring", zh: "远程终端、文件与监控" },
  },
  {
    path: "/connections",
    icon: FolderTree,
    title: { en: "Connections", zh: "连接管理" },
    desc: { en: "Organize and manage remote endpoints", zh: "组织和管理远程连接" },
  },
  {
    path: "/tasks",
    icon: AlarmClock,
    title: { en: "Tasks", zh: "定时任务" },
    desc: { en: "Schedule scripts with conditions", zh: "按条件编排并执行定时脚本" },
  },
];

export const HOME_HERO_TEXT = {
  title: "MShellX",
  subtitle: {
    en: "Modern cross-platform remote operations management tool",
    zh: "现代化跨平台远程运维管理工具",
  },
} as const;
