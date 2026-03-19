"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
} from "react";
import {
  clamp,
  getAdaptiveWidth,
  getBounds,
  INNER_FORCE_AUTO_BREAKPOINT,
  INNER_LEFT_DEFAULT,
  INNER_LEFT_MAX,
  INNER_LEFT_MIN,
  INNER_LEFT_RATIO,
  INNER_LEFT_RATIO_NARROW,
  INNER_LEFT_WIDTH_OFFSET,
  INNER_RIGHT_MIN,
  OUTER_FORCE_AUTO_BREAKPOINT,
  OUTER_LEFT_DEFAULT,
  OUTER_LEFT_MAX,
  OUTER_LEFT_MIN,
  OUTER_LEFT_RATIO,
  OUTER_LEFT_RATIO_NARROW,
  OUTER_RIGHT_MIN,
  type ResizeState,
  type ResizeTarget,
} from "@models/workspace/workspace-page-model";

export function useWorkspaceLayoutResize() {
  const [outerLeftWidth, setOuterLeftWidth] = useState(OUTER_LEFT_DEFAULT);
  const [innerLeftWidth, setInnerLeftWidth] = useState(
    INNER_LEFT_DEFAULT + INNER_LEFT_WIDTH_OFFSET,
  );
  const [resizeState, setResizeState] = useState<ResizeState | null>(null);
  const outerContainerRef = useRef<HTMLDivElement | null>(null);
  const innerContainerRef = useRef<HTMLDivElement | null>(null);
  const hasManualOuterResizeRef = useRef(false);
  const hasManualInnerResizeRef = useRef(false);

  useEffect(() => {
    const updateOuterWidth = () => {
      const width = outerContainerRef.current?.clientWidth;
      if (!width) return;
      const bounds = getBounds(
        width,
        OUTER_LEFT_MIN,
        OUTER_LEFT_MAX,
        OUTER_RIGHT_MIN,
      );
      const adaptiveWidth = getAdaptiveWidth(
        width,
        bounds,
        OUTER_LEFT_RATIO,
        OUTER_LEFT_RATIO_NARROW,
        OUTER_FORCE_AUTO_BREAKPOINT,
      );
      const forceAuto = width <= OUTER_FORCE_AUTO_BREAKPOINT;
      setOuterLeftWidth((prev) => {
        if (forceAuto || !hasManualOuterResizeRef.current) {
          return adaptiveWidth;
        }
        return clamp(prev, bounds.min, bounds.max);
      });
    };

    const updateInnerWidth = () => {
      const width = innerContainerRef.current?.clientWidth;
      if (!width) return;
      const bounds = getBounds(
        width,
        INNER_LEFT_MIN,
        INNER_LEFT_MAX,
        INNER_RIGHT_MIN,
      );
      const adaptiveWidth = getAdaptiveWidth(
        width,
        bounds,
        INNER_LEFT_RATIO,
        INNER_LEFT_RATIO_NARROW,
        INNER_FORCE_AUTO_BREAKPOINT,
      );
      const targetWidth = clamp(
        adaptiveWidth + INNER_LEFT_WIDTH_OFFSET,
        bounds.min,
        bounds.max,
      );
      const forceAuto = width <= INNER_FORCE_AUTO_BREAKPOINT;
      setInnerLeftWidth((prev) => {
        if (forceAuto || !hasManualInnerResizeRef.current) {
          return targetWidth;
        }
        return clamp(prev, bounds.min, bounds.max);
      });
    };

    const observer = new ResizeObserver(() => {
      updateOuterWidth();
      updateInnerWidth();
    });

    if (outerContainerRef.current) observer.observe(outerContainerRef.current);
    if (innerContainerRef.current) observer.observe(innerContainerRef.current);
    updateOuterWidth();
    updateInnerWidth();

    return () => observer.disconnect();
  }, []);

  const startResize = useCallback(
    (target: ResizeTarget) => (event: ReactMouseEvent<HTMLDivElement>) => {
      event.preventDefault();
      if (target === "outer") {
        hasManualOuterResizeRef.current = true;
      } else {
        hasManualInnerResizeRef.current = true;
      }
      setResizeState({
        target,
        startX: event.clientX,
        startWidth: target === "outer" ? outerLeftWidth : innerLeftWidth,
      });
    },
    [innerLeftWidth, outerLeftWidth],
  );

  useEffect(() => {
    if (!resizeState) return;

    const onMouseMove = (event: MouseEvent) => {
      const deltaX = event.clientX - resizeState.startX;
      if (resizeState.target === "outer") {
        const total = outerContainerRef.current?.clientWidth;
        if (!total) return;
        const bounds = getBounds(
          total,
          OUTER_LEFT_MIN,
          OUTER_LEFT_MAX,
          OUTER_RIGHT_MIN,
        );
        setOuterLeftWidth(
          clamp(resizeState.startWidth + deltaX, bounds.min, bounds.max),
        );
        return;
      }

      const total = innerContainerRef.current?.clientWidth;
      if (!total) return;
      const bounds = getBounds(
        total,
        INNER_LEFT_MIN,
        INNER_LEFT_MAX,
        INNER_RIGHT_MIN,
      );
      setInnerLeftWidth(
        clamp(resizeState.startWidth + deltaX, bounds.min, bounds.max),
      );
    };

    const onMouseUp = () => {
      setResizeState(null);
    };

    document.body.style.userSelect = "none";
    document.body.style.cursor = "col-resize";
    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);

    return () => {
      document.body.style.userSelect = "";
      document.body.style.cursor = "";
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
    };
  }, [resizeState]);

  return {
    innerContainerRef,
    innerLeftWidth,
    outerContainerRef,
    outerLeftWidth,
    resizeState,
    startResize,
  };
}
