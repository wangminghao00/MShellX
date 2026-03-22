"use client";

import { Suspense } from "react";
import { WorkspacePageContent } from "./workspace-page-content";

type WorkspaceScreenProps = {
  active?: boolean;
  preloaded?: boolean;
};

export default function WorkspacePage({
  active = true,
  preloaded = false,
}: WorkspaceScreenProps) {
  if (preloaded && !active) {
    return <div className="h-full min-h-0 bg-transparent" data-workspace-screen="preloaded" />;
  }

  return (
    <Suspense fallback={null}>
      <WorkspacePageContent active={active} preloaded={preloaded} />
    </Suspense>
  );
}
