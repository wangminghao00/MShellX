"use client";

import {
  DesktopGlRenderer,
  parseDesktopFrameRecordV2,
  type DesktopCursorShapeRecordV2,
} from "@services/desktop/desktop-gl-renderer";
import type { DesktopFrameRecordV2 } from "@services/api/desktop-sessions";

const MAX_PENDING_RECORDS = 48;
const CANVAS_2D_CONTEXT_OPTIONS: CanvasRenderingContext2DSettings = {
  alpha: false,
  desynchronized: true,
};

export type VncRendererBackendPreference = "auto" | "webgl1" | "canvas2d";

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

export class VncRendererInitializationError extends Error {
  readonly preferredBackend: VncRendererBackendPreference;
  readonly retryWithFreshCanvas: boolean;

  constructor(
    message: string,
    options?: {
      preferredBackend?: VncRendererBackendPreference;
      retryWithFreshCanvas?: boolean;
    },
  ) {
    super(message);
    this.name = "VncRendererInitializationError";
    this.preferredBackend = options?.preferredBackend ?? "auto";
    this.retryWithFreshCanvas = options?.retryWithFreshCanvas ?? false;
  }
}

function getRendererErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

function getCanvas2dContext(canvas: HTMLCanvasElement) {
  return canvas.getContext("2d", CANVAS_2D_CONTEXT_OPTIONS);
}

function createCanvas2dBackend(canvas: HTMLCanvasElement): Extract<RenderBackend, { kind: "canvas2d" }> | null {
  const context = getCanvas2dContext(canvas);
  if (!context) {
    return null;
  }
  return {
    kind: "canvas2d",
    context,
    width: 0,
    height: 0,
    imageSmoothing: true,
  };
}

function probeWebglRendererSupport() {
  if (typeof document === "undefined") {
    return {
      supported: false as const,
      error: new Error("Document is unavailable for WebGL probing."),
    };
  }

  const probeCanvas = document.createElement("canvas");
  try {
    const renderer = new DesktopGlRenderer(probeCanvas);
    renderer.destroy();
    return { supported: true as const };
  } catch (error) {
    return { supported: false as const, error };
  }
}

export class VncStandaloneRenderer {
  private backend: RenderBackend;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    options?: { backendPreference?: VncRendererBackendPreference },
  ) {
    const backendPreference = options?.backendPreference ?? "auto";
    if (backendPreference === "webgl1") {
      try {
        this.backend = {
          kind: "webgl",
          renderer: new DesktopGlRenderer(canvas, { preferWebgl1: true }),
        };
        return;
      } catch (error) {
        const canvas2dBackend = createCanvas2dBackend(canvas);
        if (canvas2dBackend) {
          this.backend = canvas2dBackend;
          this.clearCanvas2d();
          return;
        }

        throw new VncRendererInitializationError(
          `WebGL1 initialization failed for desktop viewer: ${getRendererErrorMessage(error)}`,
          {
            preferredBackend: "canvas2d",
            retryWithFreshCanvas: true,
          },
        );
      }
    }

    if (backendPreference === "canvas2d") {
      const canvas2dBackend = createCanvas2dBackend(canvas);
      if (!canvas2dBackend) {
        throw new VncRendererInitializationError(
          "Canvas2D initialization failed for desktop viewer.",
          { preferredBackend: "canvas2d" },
        );
      }
      this.backend = canvas2dBackend;
      this.clearCanvas2d();
      return;
    }

    const webglProbe = probeWebglRendererSupport();
    if (webglProbe.supported) {
      try {
        this.backend = {
          kind: "webgl",
          renderer: new DesktopGlRenderer(canvas),
        };
        return;
      } catch (error) {
        const canvas2dBackend = createCanvas2dBackend(canvas);
        if (canvas2dBackend) {
          this.backend = canvas2dBackend;
          this.clearCanvas2d();
          return;
        }

        throw new VncRendererInitializationError(
          `WebGL2 initialization failed for desktop viewer: ${getRendererErrorMessage(error)}`,
          {
            preferredBackend: "webgl1",
            retryWithFreshCanvas: true,
          },
        );
      }
    }

    const canvas2dBackend = createCanvas2dBackend(canvas);
    if (!canvas2dBackend) {
      const reason = "error" in webglProbe
        ? ` WebGL probe failed: ${getRendererErrorMessage(webglProbe.error)}`
        : "";
      throw new VncRendererInitializationError(
        `Neither WebGL2 nor Canvas2D is available for desktop viewer.${reason}`,
      );
    }

    this.backend = canvas2dBackend;
    this.clearCanvas2d();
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

  getBackendLabel() {
    if (this.backend.kind === "canvas2d") {
      return "canvas2d";
    }
    return this.backend.renderer.getBackendKind();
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

    if (record.kind === "full-frame-chunk" || record.kind === "frame-end") {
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
  private awaitingRecoveryAnchor = false;
  private recoveryNoticeEmitted = false;
  private lastSequence = 0;
  private lastSurfaceGeneration = 0;
  private assemblingFullFrame:
    | {
        width: number;
        height: number;
        totalLength: number;
        buffer: Uint8Array;
        written: number;
      }
    | null = null;

  constructor(
    private readonly renderer: VncStandaloneRenderer,
    private readonly onRecoveryNeeded?: () => void,
  ) {}

  enqueueBytes(buffer: ArrayBuffer) {
    const record = parseDesktopFrameRecordV2(buffer);
    if (record.surfaceGeneration < this.lastSurfaceGeneration) {
      this.droppedRecords += 1;
      return;
    }
    if (record.surfaceGeneration > this.lastSurfaceGeneration) {
      this.queue = this.queue.filter((queued) => queued.kind === "cursor-shape");
      this.lastSurfaceGeneration = record.surfaceGeneration;
      this.lastSequence = 0;
      this.assemblingFullFrame = null;
    }

    const pendingChunkSequence = this.queue.some(
      (queued) =>
        queued.kind === "full-frame-chunk" || queued.kind === "frame-end",
    );
    const hasQueuedPatchBatch = this.queue.some(
      (queued) => queued.kind === "patch-batch",
    );
    const hasQueuedPriorityRenderable = this.queue.some((queued) =>
      queued.kind === "surface-reset" ||
      queued.kind === "full-frame" ||
      queued.kind === "full-frame-chunk" ||
      queued.kind === "frame-end",
    );
    const isRecoveryAnchor =
      record.kind === "full-frame" ||
      record.kind === "full-frame-chunk" ||
      record.kind === "frame-end";
    const hasPendingRenderableRecord = this.queue.some((queued) => {
      if (queued.kind === "cursor-shape") {
        return false;
      }
      if (
        queued.kind === "full-frame-chunk" ||
        queued.kind === "frame-end"
      ) {
        return !pendingChunkSequence;
      }
      return true;
    });
    const hasGap =
      record.kind !== "cursor-shape" &&
      this.lastSequence > 0 &&
      record.sequence > this.lastSequence + 1;

    if (record.kind === "full-frame-chunk") {
      if (!pendingChunkSequence) {
        this.queue = this.queue.filter((queued) => queued.kind === "cursor-shape");
      }
      this.queue.push(record);
      this.lastSequence = Math.max(this.lastSequence, record.sequence);
      this.trimQueue();
      this.scheduleFlush();
      return;
    }

    if (record.kind === "frame-end") {
      if (!pendingChunkSequence && !this.awaitingRecoveryAnchor) {
        this.droppedRecords += 1;
        return;
      }
      this.queue.push(record);
      this.lastSequence = Math.max(this.lastSequence, record.sequence);
      this.scheduleFlush();
      return;
    }

    if (
      record.kind === "patch-batch" &&
      !pendingChunkSequence &&
      !hasQueuedPriorityRenderable &&
      hasQueuedPatchBatch
    ) {
      this.replaceQueuedPatchBatches(record);
      this.lastSequence = Math.max(this.lastSequence, record.sequence);
      this.scheduleFlush();
      return;
    }

    if (record.kind !== "cursor-shape" && hasPendingRenderableRecord) {
      this.dropQueuedRenderableRecords();
      if (!isRecoveryAnchor) {
        this.awaitingRecoveryAnchor = true;
        this.emitRecoveryNotice();
        return;
      }
    }

    if (hasGap && !isRecoveryAnchor) {
      this.droppedRecords += 1;
      this.awaitingRecoveryAnchor = true;
      this.emitRecoveryNotice();
      return;
    }

    if (record.kind === "cursor-shape") {
      this.queue = this.queue.filter((queued) => queued.kind !== "cursor-shape");
      this.queue.push(record);
    } else {
      if (this.awaitingRecoveryAnchor) {
        if (record.kind === "full-frame") {
          this.awaitingRecoveryAnchor = false;
          this.recoveryNoticeEmitted = false;
          this.queue = this.queue.filter((queued) => queued.kind === "cursor-shape");
          this.queue.push(record);
        } else if (record.kind === "surface-reset") {
          this.queue = this.queue.filter((queued) => queued.kind === "cursor-shape");
          this.queue.push(record);
        } else {
          this.droppedRecords += 1;
          return;
        }
      } else {
        this.queue.push(record);
      }
      this.lastSequence = Math.max(this.lastSequence, record.sequence);
      this.trimQueue();
    }

    this.scheduleFlush();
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
    this.assemblingFullFrame = null;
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

    const renderRecords = this.queue.filter((record) => record.kind !== "cursor-shape");
    if (renderRecords.every((record) => record.kind === "patch-batch")) {
      const latestPatch = renderRecords[renderRecords.length - 1] ?? null;
      const keep: DesktopFrameRecordV2[] = this.queue.filter(
        (record) => record.kind === "cursor-shape",
      );
      if (latestPatch) {
        keep.push(latestPatch);
      }
      this.droppedRecords += this.queue.length - keep.length;
      this.queue = keep;
      return;
    }
  }

  private flush() {
    const records = this.queue.splice(0, this.queue.length);
    let hasRenderableRecord = false;
    for (const record of records) {
      if (record.kind === "cursor-shape") {
        this.cursorListener?.(record);
        continue;
      }
      if (record.kind === "full-frame-chunk") {
        this.acceptFullFrameChunk(record);
        continue;
      }
      if (record.kind === "frame-end") {
        if (this.commitAssembledFullFrame()) {
          hasRenderableRecord = true;
          this.awaitingRecoveryAnchor = false;
          this.recoveryNoticeEmitted = false;
        } else {
          this.droppedRecords += 1;
          this.awaitingRecoveryAnchor = true;
          this.emitRecoveryNotice();
        }
        continue;
      }
      hasRenderableRecord = true;
      this.renderer.applyRecord(record, false);
    }
    if (hasRenderableRecord) {
      this.renderer.draw();
    }

    if (this.queue.length > 0 && this.animationFrame === null) {
      this.scheduleFlush();
    }
  }

  private scheduleFlush() {
    if (this.animationFrame !== null) {
      return;
    }
    this.animationFrame = window.requestAnimationFrame(() => {
      this.animationFrame = null;
      this.flush();
    });
  }

  private dropQueuedRenderableRecords() {
    const before = this.queue.length;
    this.queue = this.queue.filter((queued) => queued.kind === "cursor-shape");
    this.droppedRecords += before - this.queue.length;
  }

  private replaceQueuedPatchBatches(record: Extract<DesktopFrameRecordV2, { kind: "patch-batch" }>) {
    const before = this.queue.length;
    this.queue = this.queue.filter((queued) => queued.kind !== "patch-batch");
    this.droppedRecords += before - this.queue.length;
    this.queue.push(record);
  }

  private emitRecoveryNotice() {
    if (this.recoveryNoticeEmitted) {
      return;
    }
    this.recoveryNoticeEmitted = true;
    this.onRecoveryNeeded?.();
  }

  private acceptFullFrameChunk(
    record: Extract<DesktopFrameRecordV2, { kind: "full-frame-chunk" }>,
  ) {
    const nextAssembly =
      this.assemblingFullFrame &&
      this.assemblingFullFrame.width === record.width &&
      this.assemblingFullFrame.height === record.height &&
      this.assemblingFullFrame.totalLength === record.totalLength
        ? this.assemblingFullFrame
        : {
            width: record.width,
            height: record.height,
            totalLength: record.totalLength,
            buffer: new Uint8Array(record.totalLength),
            written: 0,
          };
    const end = record.offset + record.rgba.byteLength;
    if (end > nextAssembly.totalLength) {
      this.assemblingFullFrame = null;
      return;
    }
    nextAssembly.buffer.set(record.rgba, record.offset);
    nextAssembly.written = Math.max(nextAssembly.written, end);
    this.assemblingFullFrame = nextAssembly;
  }

  private commitAssembledFullFrame() {
    const assembly = this.assemblingFullFrame;
    this.assemblingFullFrame = null;
    if (!assembly || assembly.written < assembly.totalLength) {
      return false;
    }
    this.renderer.applyRecord(
      {
        version: 3,
        sequence: 0,
        surfaceGeneration: this.lastSurfaceGeneration,
        kind: "full-frame",
        width: assembly.width,
        height: assembly.height,
        rgba: assembly.buffer,
      },
      false,
    );
    return true;
  }
}
