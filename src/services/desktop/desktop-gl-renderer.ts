"use client";

import type { DesktopFrameRecordV2 } from "@services/api/desktop-sessions";

const DESKTOP_FRAME_RECORD_VERSION = 3;
const MAX_PENDING_RECORDS = 12;
const FALLBACK_KEEP_RECORDS = 4;

export type DesktopCursorShapeRecordV2 = Extract<
  DesktopFrameRecordV2,
  { kind: "cursor-shape" }
>;

function readU16(view: DataView, offset: number) {
  return view.getUint16(offset, true);
}

function readU32(view: DataView, offset: number) {
  return view.getUint32(offset, true);
}

function readU64(view: DataView, offset: number) {
  return Number(view.getBigUint64(offset, true));
}

export function parseDesktopFrameRecordV2(buffer: ArrayBuffer): DesktopFrameRecordV2 {
  const view = new DataView(buffer);
  const version = view.getUint8(0);
  if (version !== DESKTOP_FRAME_RECORD_VERSION) {
    throw new Error(`Unsupported desktop frame record version: ${version}`);
  }

  const sequence = readU64(view, 1);
  const surfaceGeneration = readU64(view, 9);
  const kind = view.getUint8(17);
  const payloadLength = readU32(view, 18);
  if (kind === 1) {
    return {
      version: 3,
      sequence,
      surfaceGeneration,
      kind: "surface-reset",
      width: readU16(view, 22),
      height: readU16(view, 24),
    };
  }

  if (kind === 2) {
    const width = readU16(view, 22);
    const height = readU16(view, 24);
    const byteLength = readU32(view, 26);
    return {
      version: 3,
      sequence,
      surfaceGeneration,
      kind: "full-frame",
      width,
      height,
      rgba: new Uint8Array(buffer, 30, byteLength),
    };
  }

  if (kind === 3) {
    const surfaceWidth = readU16(view, 22);
    const surfaceHeight = readU16(view, 24);
    const patchCount = readU16(view, 26);
    let offset = 28;
    const patches: Array<{
      x: number;
      y: number;
      width: number;
      height: number;
      rgba: Uint8Array;
    }> = [];
    for (let index = 0; index < patchCount; index += 1) {
      const x = readU16(view, offset);
      const y = readU16(view, offset + 2);
      const width = readU16(view, offset + 4);
      const height = readU16(view, offset + 6);
      const byteLength = readU32(view, offset + 8);
      offset += 12;
      patches.push({
        x,
        y,
        width,
        height,
        rgba: new Uint8Array(buffer, offset, byteLength),
      });
      offset += byteLength;
    }
    if (offset !== 22 + payloadLength) {
      throw new Error(`Desktop patch record payload length mismatch: ${offset - 22} !== ${payloadLength}`);
    }
    return {
      version: 3,
      sequence,
      surfaceGeneration,
      kind: "patch-batch",
      surfaceWidth,
      surfaceHeight,
      patches,
    };
  }

  if (kind === 4) {
    const x = readU16(view, 22);
    const y = readU16(view, 24);
    const hotspotX = readU16(view, 26);
    const hotspotY = readU16(view, 28);
    const width = readU16(view, 30);
    const height = readU16(view, 32);
    const visible = view.getUint8(34) === 1;
    const byteLength = readU32(view, 35);
    return {
      version: 3,
      sequence,
      surfaceGeneration,
      kind: "cursor-shape",
      x,
      y,
      hotspotX,
      hotspotY,
      width,
      height,
      visible,
      rgba: new Uint8Array(buffer, 39, byteLength),
    };
  }

  throw new Error(`Unsupported desktop frame record kind: ${kind}`);
}

const VERTEX_SHADER_SOURCE = `#version 300 es
in vec2 a_position;
in vec2 a_texcoord;
out vec2 v_texcoord;
void main() {
  v_texcoord = a_texcoord;
  gl_Position = vec4(a_position, 0.0, 1.0);
}
`;

const FRAGMENT_SHADER_SOURCE = `#version 300 es
precision mediump float;
in vec2 v_texcoord;
uniform sampler2D u_texture;
out vec4 out_color;
void main() {
  out_color = texture(u_texture, v_texcoord);
}
`;

function compileShader(
  gl: WebGL2RenderingContext,
  type: number,
  source: string
) {
  const shader = gl.createShader(type);
  if (!shader) {
    throw new Error("Unable to create WebGL shader");
  }
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const message = gl.getShaderInfoLog(shader) ?? "Unknown WebGL shader error";
    gl.deleteShader(shader);
    throw new Error(message);
  }
  return shader;
}

function createProgram(gl: WebGL2RenderingContext) {
  const vertexShader = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER_SOURCE);
  const fragmentShader = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER_SOURCE);
  const program = gl.createProgram();
  if (!program) {
    throw new Error("Unable to create WebGL program");
  }
  gl.attachShader(program, vertexShader);
  gl.attachShader(program, fragmentShader);
  gl.linkProgram(program);
  gl.deleteShader(vertexShader);
  gl.deleteShader(fragmentShader);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const message = gl.getProgramInfoLog(program) ?? "Unknown WebGL program link error";
    gl.deleteProgram(program);
    throw new Error(message);
  }
  return program;
}

export class DesktopGlRenderer {
  private readonly gl: WebGL2RenderingContext;
  private readonly program: WebGLProgram;
  private readonly texture: WebGLTexture;
  private readonly vertexArray: WebGLVertexArrayObject;
  private readonly positionBuffer: WebGLBuffer;
  private readonly texcoordBuffer: WebGLBuffer;
  private smoothing = true;
  private width = 0;
  private height = 0;

  constructor(private readonly canvas: HTMLCanvasElement) {
    const gl = canvas.getContext("webgl2", {
      alpha: false,
      antialias: false,
      depth: false,
      desynchronized: true,
      powerPreference: "low-power",
      preserveDrawingBuffer: false,
      premultipliedAlpha: false,
      stencil: false,
    });
    if (!gl) {
      throw new Error("WebGL2 is required for DesktopViewerV2");
    }
    this.gl = gl;
    this.program = createProgram(gl);
    const texture = gl.createTexture();
    const vertexArray = gl.createVertexArray();
    const positionBuffer = gl.createBuffer();
    const texcoordBuffer = gl.createBuffer();
    if (!texture || !vertexArray || !positionBuffer || !texcoordBuffer) {
      throw new Error("Unable to create WebGL2 resources");
    }
    this.texture = texture;
    this.vertexArray = vertexArray;
    this.positionBuffer = positionBuffer;
    this.texcoordBuffer = texcoordBuffer;
    this.initialize();
  }

  private initialize() {
    const gl = this.gl;
    gl.useProgram(this.program);
    gl.bindVertexArray(this.vertexArray);

    const positionLocation = gl.getAttribLocation(this.program, "a_position");
    const texcoordLocation = gl.getAttribLocation(this.program, "a_texcoord");
    const samplerLocation = gl.getUniformLocation(this.program, "u_texture");

    gl.bindBuffer(gl.ARRAY_BUFFER, this.positionBuffer);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([
        -1, -1,
        1, -1,
        -1, 1,
        -1, 1,
        1, -1,
        1, 1,
      ]),
      gl.STATIC_DRAW
    );
    gl.enableVertexAttribArray(positionLocation);
    gl.vertexAttribPointer(positionLocation, 2, gl.FLOAT, false, 0, 0);

    gl.bindBuffer(gl.ARRAY_BUFFER, this.texcoordBuffer);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([
        0, 1,
        1, 1,
        0, 0,
        0, 0,
        1, 1,
        1, 0,
      ]),
      gl.STATIC_DRAW
    );
    gl.enableVertexAttribArray(texcoordLocation);
    gl.vertexAttribPointer(texcoordLocation, 2, gl.FLOAT, false, 0, 0);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.applySmoothing();
    if (samplerLocation) {
      gl.uniform1i(samplerLocation, 0);
    }
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  }

  private applySmoothing() {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    const filter = this.smoothing ? gl.LINEAR : gl.NEAREST;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
  }

  setImageSmoothing(enabled: boolean) {
    this.smoothing = enabled;
    this.applySmoothing();
    this.draw();
  }

  getSurfaceSize() {
    return {
      width: this.width,
      height: this.height,
    };
  }

  applyRecord(record: DesktopFrameRecordV2, shouldDraw = true) {
    if (record.kind === "surface-reset") {
      this.ensureSurface(record.width, record.height);
      this.clear();
      if (shouldDraw) {
        this.draw();
      }
      return;
    }

    if (record.kind === "full-frame") {
      this.ensureSurface(record.width, record.height);
      this.gl.bindTexture(this.gl.TEXTURE_2D, this.texture);
      this.gl.texImage2D(
        this.gl.TEXTURE_2D,
        0,
        this.gl.RGBA,
        record.width,
        record.height,
        0,
        this.gl.RGBA,
        this.gl.UNSIGNED_BYTE,
        record.rgba
      );
      if (shouldDraw) {
        this.draw();
      }
      return;
    }

    if (record.kind === "patch-batch") {
      this.ensureSurface(record.surfaceWidth, record.surfaceHeight);
      this.gl.bindTexture(this.gl.TEXTURE_2D, this.texture);
      for (const patch of record.patches) {
        this.gl.texSubImage2D(
          this.gl.TEXTURE_2D,
          0,
          patch.x,
          patch.y,
          patch.width,
          patch.height,
          this.gl.RGBA,
          this.gl.UNSIGNED_BYTE,
          patch.rgba
        );
      }
      if (shouldDraw) {
        this.draw();
      }
      return;
    }
  }

  private ensureSurface(width: number, height: number) {
    if (width === this.width && height === this.height) {
      return;
    }
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.canvas.width = this.width;
    this.canvas.height = this.height;
    this.gl.viewport(0, 0, this.width, this.height);
    this.gl.bindTexture(this.gl.TEXTURE_2D, this.texture);
    this.gl.texImage2D(
      this.gl.TEXTURE_2D,
      0,
      this.gl.RGBA,
      this.width,
      this.height,
      0,
      this.gl.RGBA,
      this.gl.UNSIGNED_BYTE,
      null
    );
  }

  private clear() {
    const gl = this.gl;
    gl.clearColor(0.07, 0.09, 0.14, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
  }

  draw() {
    const gl = this.gl;
    gl.useProgram(this.program);
    gl.bindVertexArray(this.vertexArray);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
  }

  destroy() {
    const gl = this.gl;
    gl.deleteBuffer(this.positionBuffer);
    gl.deleteBuffer(this.texcoordBuffer);
    gl.deleteVertexArray(this.vertexArray);
    gl.deleteTexture(this.texture);
    gl.deleteProgram(this.program);
    gl.getExtension("WEBGL_lose_context")?.loseContext();
  }
}

export class DesktopRenderCoordinator {
  private queue: DesktopFrameRecordV2[] = [];
  private animationFrame: number | null = null;
  private droppedRecords = 0;
  private cursorListener: ((cursor: DesktopCursorShapeRecordV2) => void) | null = null;
  private lastSequence = 0;
  private lastSurfaceGeneration = 0;
  private awaitingRecoveryAnchor = false;

  constructor(private readonly renderer: DesktopGlRenderer) {}

  enqueueBytes(buffer: ArrayBuffer) {
    const record = parseDesktopFrameRecordV2(buffer);
    if (record.surfaceGeneration < this.lastSurfaceGeneration) {
      this.droppedRecords += 1;
      return;
    }
    if (record.surfaceGeneration > this.lastSurfaceGeneration) {
      this.queue = this.queue.filter((queued) => queued.kind === "cursor-shape");
      this.awaitingRecoveryAnchor = false;
      this.lastSurfaceGeneration = record.surfaceGeneration;
      this.lastSequence = 0;
    }
    const isAnchor =
      record.kind === "surface-reset" || record.kind === "full-frame";
    const hasGap =
      record.kind !== "cursor-shape" &&
      this.lastSequence > 0 &&
      record.sequence > this.lastSequence + 1;
    if (hasGap && !isAnchor) {
      this.droppedRecords += 1;
      this.awaitingRecoveryAnchor = true;
      return;
    }
    if (record.kind === "cursor-shape") {
      this.queue = this.queue.filter((queued) => queued.kind !== "cursor-shape");
      this.queue.push(record);
    } else {
      if (this.awaitingRecoveryAnchor && isAnchor) {
        this.queue = this.queue.filter((queued) => queued.kind === "cursor-shape");
        this.awaitingRecoveryAnchor = false;
      }
      if (this.awaitingRecoveryAnchor && !isAnchor) {
        this.droppedRecords += 1;
        return;
      }
      this.queue.push(record);
      this.lastSequence = Math.max(this.lastSequence, record.sequence);
      this.trimQueue();
    }
    if (this.animationFrame === null) {
      this.animationFrame = window.requestAnimationFrame(() => {
        this.animationFrame = null;
        this.flush();
      });
    }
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

  setImageSmoothing(enabled: boolean) {
    this.renderer.setImageSmoothing(enabled);
  }

  setCursorListener(listener: ((cursor: DesktopCursorShapeRecordV2) => void) | null) {
    this.cursorListener = listener;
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
}
