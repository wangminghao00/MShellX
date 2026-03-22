"use client";

import {
  DesktopGlRenderer,
  parseDesktopFrameRecordV2,
  type DesktopCursorShapeRecordV2,
} from "@services/runtime/desktop-viewer";
import type { DesktopFrameRecordV2 } from "@services/api/desktop-sessions";

const MAX_PENDING_RECORDS = 16;
const FALLBACK_KEEP_RECORDS = 5;

type RenderBackend =
  | {
      kind: "webgl";
      renderer: DesktopGlRenderer;
    }
  | {
      kind: "canvas2d";
      context: CanvasRenderingContext2D;
      width: number;
      height: number;
      imageSmoothing: boolean;
    };

export type VncRendererBackendMode = "auto" | "webgl" | "canvas2d";

export class VncStandaloneRenderer {
  private backend: RenderBackend;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    backendMode: VncRendererBackendMode = "auto",
  ) {
    if (backendMode !== "canvas2d") {
      try {
        this.backend = {
          kind: "webgl",
          renderer: new DesktopGlRenderer(canvas),
        };
        return;
      } catch {
        if (backendMode === "webgl") {
          throw new Error("WebGL2 is not available for VNC viewer.");
        }
      }
    }

    {
      const context = canvas.getContext("2d", {
        alpha: false,
        desynchronized: true,
      });
      if (!context) {
        throw new Error("Neither WebGL2 nor Canvas2D is available for VNC viewer.");
      }
      this.backend = {
        kind: "canvas2d",
        context,
        width: 0,
        height: 0,
        imageSmoothing: true,
      };
      this.clearCanvas2d();
    }
  }

  setImageSmoothing(enabled: boolean) {
    if (this.backend.kind === "webgl") {
      this.backend.renderer.setImageSmoothing(enabled);
      return;
    }
    this.backend.imageSmoothing = enabled;
    this.backend.context.imageSmoothingEnabled = enabled;
  }

  getSurfaceSize() {
    if (this.backend.kind === "webgl") {
      return this.backend.renderer.getSurfaceSize();
    }
    return {
      width: this.backend.width,
      height: this.backend.height,
    };
  }

  applyRecord(record: DesktopFrameRecordV2, shouldDraw = true) {
    if (this.backend.kind === "webgl") {
      this.backend.renderer.applyRecord(record, shouldDraw);
      return;
    }

    if (record.kind === "surface-reset") {
      this.ensureCanvas2dSurface(record.width, record.height);
      this.clearCanvas2d();
      return;
    }

    if (record.kind === "full-frame") {
      this.ensureCanvas2dSurface(record.width, record.height);
      const imageData = new ImageData(
        new Uint8ClampedArray(record.rgba),
        record.width,
        record.height,
      );
      this.backend.context.putImageData(imageData, 0, 0);
      return;
    }

    if (record.kind === "patch-batch") {
      this.ensureCanvas2dSurface(record.surfaceWidth, record.surfaceHeight);
      for (const patch of record.patches) {
        const patchData = new ImageData(
          new Uint8ClampedArray(patch.rgba),
          patch.width,
          patch.height,
        );
        this.backend.context.putImageData(patchData, patch.x, patch.y);
      }
      return;
    }
  }

  draw() {
    if (this.backend.kind === "webgl") {
      this.backend.renderer.draw();
    }
  }

  destroy() {
    if (this.backend.kind === "webgl") {
      this.backend.renderer.destroy();
      return;
    }
    this.backend.context.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }

  private ensureCanvas2dSurface(width: number, height: number) {
    if (this.backend.kind !== "canvas2d") {
      return;
    }
    const safeWidth = Math.max(1, width);
    const safeHeight = Math.max(1, height);
    if (this.backend.width === safeWidth && this.backend.height === safeHeight) {
      return;
    }
    this.backend.width = safeWidth;
    this.backend.height = safeHeight;
    this.canvas.width = safeWidth;
    this.canvas.height = safeHeight;
    this.backend.context.imageSmoothingEnabled = this.backend.imageSmoothing;
  }

  private clearCanvas2d() {
    if (this.backend.kind !== "canvas2d") {
      return;
    }
    this.backend.context.save();
    this.backend.context.fillStyle = "#101421";
    this.backend.context.fillRect(0, 0, this.canvas.width || 1, this.canvas.height || 1);
    this.backend.context.restore();
  }
}

export class VncStandaloneRenderCoordinator {
  private queue: DesktopFrameRecordV2[] = [];
  private animationFrame: number | null = null;
  private droppedRecords = 0;
  private cursorListener: ((cursor: DesktopCursorShapeRecordV2) => void) | null = null;

  constructor(private readonly renderer: VncStandaloneRenderer) {}

  enqueueBytes(buffer: ArrayBuffer) {
    const record = parseDesktopFrameRecordV2(buffer);
    if (record.kind === "cursor-shape") {
      this.queue = this.queue.filter((queued) => queued.kind !== "cursor-shape");
      this.queue.push(record);
    } else {
      this.queue.push(record);
      this.trimQueue();
    }

    if (this.animationFrame === null) {
      this.animationFrame = window.requestAnimationFrame(() => {
        this.animationFrame = null;
        this.flush();
      });
    }
  }

  setCursorListener(listener: ((cursor: DesktopCursorShapeRecordV2) => void) | null) {
    this.cursorListener = listener;
  }

  setImageSmoothing(enabled: boolean) {
    this.renderer.setImageSmoothing(enabled);
  }

  getStats() {
    return {
      droppedRecords: this.droppedRecords,
      queuedRecords: this.queue.length,
      surface: this.renderer.getSurfaceSize(),
    };
  }

  destroy() {
    if (this.animationFrame !== null) {
      window.cancelAnimationFrame(this.animationFrame);
      this.animationFrame = null;
    }
    this.queue = [];
    this.renderer.destroy();
  }

  private trimQueue() {
    if (this.queue.length < MAX_PENDING_RECORDS) {
      return;
    }

    let keepFrom = 0;
    for (let index = this.queue.length - 1; index >= 0; index -= 1) {
      const kind = this.queue[index]?.kind;
      if (kind === "full-frame" || kind === "surface-reset") {
        keepFrom = index;
        break;
      }
    }
    if (keepFrom > 0) {
      this.droppedRecords += keepFrom;
      this.queue = this.queue.slice(keepFrom);
      return;
    }

    const keepCount = Math.min(FALLBACK_KEEP_RECORDS, this.queue.length);
    this.droppedRecords += this.queue.length - keepCount;
    this.queue = this.queue.slice(-keepCount);
  }

  private flush() {
    const records = this.queue.splice(0, this.queue.length);
    let hasRenderableRecord = false;
    for (const record of records) {
      if (record.kind === "cursor-shape") {
        this.cursorListener?.(record);
        continue;
      }
      hasRenderableRecord = true;
      this.renderer.applyRecord(record, false);
    }
    if (hasRenderableRecord) {
      this.renderer.draw();
    }

    if (this.queue.length > 0 && this.animationFrame === null) {
      this.animationFrame = window.requestAnimationFrame(() => {
        this.animationFrame = null;
        this.flush();
      });
    }
  }
}
