"use client";

import { useCallback, type MouseEvent as ReactMouseEvent, type MutableRefObject } from "react";
import type { TerminalTab } from "@models/workspace/workspace-right-panel-types";

type UseWorkspaceTabDetachOptions = {
  terminals: TerminalTab[];
  activeTerminalId: number | null;
  onDetachConnection: (connection: {
    id: string;
    name: string;
    ip?: string;
  }) => Promise<boolean>;
  setTerminals: (
    updater: TerminalTab[] | ((prev: TerminalTab[]) => TerminalTab[]),
  ) => void;
  setActiveTerminalId: (id: number | null) => void;
  suppressTabClickRef: MutableRefObject<number | null>;
};

export function useWorkspaceTabDetach({
  terminals,
  activeTerminalId,
  onDetachConnection,
  setTerminals,
  setActiveTerminalId,
  suppressTabClickRef,
}: UseWorkspaceTabDetachOptions) {
  const handleDetachTerminalTab = useCallback(
    async (terminal: TerminalTab) => {
      if (terminal.kind === "launcher") {
        return;
      }

      const opened = await onDetachConnection({
        id: terminal.nodeId,
        name: terminal.nodeName,
        ip: terminal.nodeIp,
      });
      if (!opened) {
        return;
      }

      const remainingTerminals = terminals.filter((item) => item.id !== terminal.id);
      setTerminals(remainingTerminals);
      if (activeTerminalId === terminal.id) {
        setActiveTerminalId(remainingTerminals[0]?.id ?? null);
      }
    },
    [activeTerminalId, onDetachConnection, setActiveTerminalId, setTerminals, terminals],
  );

  const startTabDetachDrag = useCallback(
    (event: ReactMouseEvent<HTMLButtonElement>, terminal: TerminalTab) => {
      if (terminal.kind === "launcher" || event.button !== 0) {
        return;
      }

      const startX = event.clientX;
      const startY = event.clientY;
      let dragged = false;
      let detached = false;

      const restoreBody = () => {
        document.body.style.userSelect = "";
        document.body.style.cursor = "";
      };

      const suppressClick = () => {
        suppressTabClickRef.current = terminal.id;
        window.setTimeout(() => {
          if (suppressTabClickRef.current === terminal.id) {
            suppressTabClickRef.current = null;
          }
        }, 0);
      };

      const cleanup = () => {
        restoreBody();
        window.removeEventListener("mousemove", onMouseMove);
        window.removeEventListener("mouseup", onMouseUp);
      };

      const maybeDetach = (clientX: number, clientY: number) => {
        const insideWindow =
          clientX >= 0 &&
          clientY >= 0 &&
          clientX <= window.innerWidth &&
          clientY <= window.innerHeight;
        if (!insideWindow && !detached) {
          detached = true;
          suppressClick();
          cleanup();
          void handleDetachTerminalTab(terminal);
          return true;
        }
        return false;
      };

      const onMouseMove = (moveEvent: MouseEvent) => {
        const deltaX = moveEvent.clientX - startX;
        const deltaY = moveEvent.clientY - startY;
        if (!dragged && Math.hypot(deltaX, deltaY) >= 8) {
          dragged = true;
          document.body.style.userSelect = "none";
          document.body.style.cursor = "grabbing";
        }
        if (dragged) {
          void maybeDetach(moveEvent.clientX, moveEvent.clientY);
        }
      };

      const onMouseUp = (upEvent: MouseEvent) => {
        if (dragged) {
          suppressClick();
        }
        const handled = dragged && maybeDetach(upEvent.clientX, upEvent.clientY);
        if (!handled) {
          cleanup();
        }
      };

      window.addEventListener("mousemove", onMouseMove);
      window.addEventListener("mouseup", onMouseUp);
    },
    [handleDetachTerminalTab, suppressTabClickRef],
  );

  return {
    startTabDetachDrag,
  };
}
