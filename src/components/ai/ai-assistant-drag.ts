"use client";

import { useCallback, useEffect, useRef } from "react";
import type { AIAssistantPosition } from "@stores/assistant/use-ai-assistant-store";

type UseAIAssistantDragArgs = {
  position: AIAssistantPosition;
  size: {
    width: number;
    height: number;
  };
  onPositionChange: (position: AIAssistantPosition) => void;
};

const EDGE_MARGIN = 12;

function normalizeSize(value: number) {
  return Math.max(1, Math.round(value));
}

export function clampAIAssistantPosition(
  position: AIAssistantPosition,
  size: { width: number; height: number },
) {
  const width = typeof window !== "undefined" ? window.innerWidth : 1920;
  const height = typeof window !== "undefined" ? window.innerHeight : 1080;

  const boxWidth = normalizeSize(size.width);
  const boxHeight = normalizeSize(size.height);

  return {
    x: Math.min(
      Math.max(position.x, EDGE_MARGIN),
      Math.max(EDGE_MARGIN, width - boxWidth - EDGE_MARGIN),
    ),
    y: Math.min(
      Math.max(position.y, EDGE_MARGIN),
      Math.max(EDGE_MARGIN, height - boxHeight - EDGE_MARGIN),
    ),
  };
}

export function useAIAssistantDrag({ position, size, onPositionChange }: UseAIAssistantDragArgs) {
  const dragStateRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    offsetX: number;
    offsetY: number;
    moved: boolean;
  } | null>(null);
  const suppressClickRef = useRef(false);

  const onPointerDown = useCallback(
    (event: React.PointerEvent<HTMLElement>) => {
      dragStateRef.current = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        offsetX: event.clientX - position.x,
        offsetY: event.clientY - position.y,
        moved: false,
      };
      suppressClickRef.current = false;
      event.currentTarget.setPointerCapture(event.pointerId);
    },
    [position.x, position.y]
  );

  useEffect(() => {
    const onPointerMove = (event: PointerEvent) => {
      const drag = dragStateRef.current;
      if (!drag || drag.pointerId !== event.pointerId) return;
      const rawX = event.clientX - drag.offsetX;
      const rawY = event.clientY - drag.offsetY;
      const next = clampAIAssistantPosition({ x: rawX, y: rawY }, size);
      drag.moved =
        drag.moved ||
        Math.abs(event.clientX - drag.startX) > 3 ||
        Math.abs(event.clientY - drag.startY) > 3;
      onPositionChange(next);
    };

    const onPointerUp = (event: PointerEvent) => {
      const drag = dragStateRef.current;
      if (!drag || drag.pointerId !== event.pointerId) return;
      suppressClickRef.current = drag.moved;
      dragStateRef.current = null;
    };

    const onResize = () => {
      onPositionChange(clampAIAssistantPosition(position, size));
    };

    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerUp);
    window.addEventListener("resize", onResize);

    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerUp);
      window.removeEventListener("resize", onResize);
    };
  }, [onPositionChange, position, size]);

  const consumeSuppressClick = useCallback(() => {
    if (!suppressClickRef.current) return false;
    suppressClickRef.current = false;
    return true;
  }, []);

  return {
    onPointerDown,
    consumeSuppressClick,
  };
}

