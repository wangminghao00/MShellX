"use client";

import { TerminalView } from "./terminal-view";
import type { TerminalHandle, TerminalViewProps } from "./terminal-view-types";

type TerminalViewLazyProps = TerminalViewProps & {
  onHandleChange?: (handle: TerminalHandle | null) => void;
};

export function TerminalViewLazy({
  onHandleChange,
  ...props
}: TerminalViewLazyProps) {
  return <TerminalView {...props} ref={onHandleChange} />;
}

