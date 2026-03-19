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
  return (
    <Suspense fallback={null}>
      <WorkspacePageContent active={active} preloaded={preloaded} />
    </Suspense>
  );
}
