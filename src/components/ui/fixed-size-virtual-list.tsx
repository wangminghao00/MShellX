"use client";

import type { ReactNode, UIEvent } from "react";
import { useEffect, useMemo, useRef, useState } from "react";
import { cn } from "@utils/cn";

type FixedSizeVirtualListProps<T> = {
  items: T[];
  rowHeight: number;
  overscan?: number;
  className?: string;
  contentClassName?: string;
  emptyState?: ReactNode;
  onContextMenu?: (event: React.MouseEvent<HTMLDivElement>) => void;
  keyExtractor: (item: T, index: number) => string | number;
  renderItem: (item: T, index: number) => ReactNode;
};

export function FixedSizeVirtualList<T>({
  items,
  rowHeight,
  overscan = 6,
  className,
  contentClassName,
  emptyState = null,
  onContextMenu,
  keyExtractor,
  renderItem,
}: FixedSizeVirtualListProps<T>) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(0);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) {
      return;
    }

    const updateViewportHeight = () => {
      setViewportHeight(container.clientHeight);
    };

    updateViewportHeight();
    const observer = new ResizeObserver(updateViewportHeight);
    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  const { startIndex, endIndex, offsetTop, totalHeight } = useMemo(() => {
    const safeViewportHeight = viewportHeight || rowHeight * 8;
    const visibleStart = Math.max(0, Math.floor(scrollTop / rowHeight) - overscan);
    const visibleEnd = Math.min(
      items.length,
      Math.ceil((scrollTop + safeViewportHeight) / rowHeight) + overscan,
    );
    return {
      startIndex: visibleStart,
      endIndex: visibleEnd,
      offsetTop: visibleStart * rowHeight,
      totalHeight: items.length * rowHeight,
    };
  }, [items.length, overscan, rowHeight, scrollTop, viewportHeight]);

  const visibleItems = items.slice(startIndex, endIndex);

  const handleScroll = (event: UIEvent<HTMLDivElement>) => {
    setScrollTop(event.currentTarget.scrollTop);
  };

  if (items.length === 0) {
    return <div className={cn("min-h-0 flex-1", className)}>{emptyState}</div>;
  }

  return (
    <div
      ref={containerRef}
      className={cn("min-h-0 flex-1 overflow-auto", className)}
      onScroll={handleScroll}
      onContextMenu={onContextMenu}
    >
      <div style={{ height: `${totalHeight}px`, position: "relative" }}>
        <div
          className={contentClassName}
          style={{
            position: "absolute",
            insetInline: 0,
            top: 0,
            transform: `translateY(${offsetTop}px)`,
          }}
        >
          {visibleItems.map((item, index) => {
            const actualIndex = startIndex + index;
            return (
              <div key={keyExtractor(item, actualIndex)} style={{ height: `${rowHeight}px` }}>
                {renderItem(item, actualIndex)}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
