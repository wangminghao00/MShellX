"use client";

import dynamic from "@utils/dynamic";

const GlobalQuickPanel = dynamic(
  () => import("@components/layout/global-quick-panel").then((mod) => mod.GlobalQuickPanel),
  { ssr: false },
);

const GlobalAIAssistantEntry = dynamic(
  () => import("@components/ai/global-ai-assistant-entry").then((mod) => mod.GlobalAIAssistantEntry),
  { ssr: false },
);

export function RootLayoutClientEntries() {
  return (
    <>
      <GlobalQuickPanel />
      <GlobalAIAssistantEntry />
    </>
  );
}

