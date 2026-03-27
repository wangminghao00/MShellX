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

type DesktopGlContext = WebGLRenderingContext | WebGL2RenderingContext;
type DesktopGlContextKind = "webgl2" | "webgl";

const WEBGL_CONTEXT_ATTRIBUTES: WebGLContextAttributes = {
  alpha: false,
  antialias: false,
  depth: false,
  desynchronized: true,
  powerPreference: "high-performance",
  preserveDrawingBuffer: false,
  premultipliedAlpha: false,
  stencil: false,
};

const WEBGL_CONTEXT_FALLBACK_ATTRIBUTES: WebGLContextAttributes = {
  alpha: false,
  antialias: false,
  depth: false,
  preserveDrawingBuffer: false,
  premultipliedAlpha: false,
  stencil: false,
};

const WEBGL2_VERTEX_SHADER_SOURCE = `#version 300 es
in vec2 a_position;
in vec2 a_texcoord;
out vec2 v_texcoord;
void main() {
  v_texcoord = a_texcoord;
  gl_Position = vec4(a_position, 0.0, 1.0);
}
`;

const WEBGL2_FRAGMENT_SHADER_SOURCE = `#version 300 es
precision mediump float;
in vec2 v_texcoord;
uniform sampler2D u_texture;
out vec4 out_color;
void main() {
  out_color = texture(u_texture, v_texcoord);
}
`;

const WEBGL1_VERTEX_SHADER_SOURCE = `
attribute vec2 a_position;
attribute vec2 a_texcoord;
varying vec2 v_texcoord;
void main() {
  v_texcoord = a_texcoord;
  gl_Position = vec4(a_position, 0.0, 1.0);
}
`;

const WEBGL1_FRAGMENT_SHADER_SOURCE = `
precision mediump float;
varying vec2 v_texcoord;
uniform sampler2D u_texture;
void main() {
  gl_FragColor = texture2D(u_texture, v_texcoord);
}
`;

function shaderTypeLabel(gl: DesktopGlContext, type: number) {
  if (type === gl.VERTEX_SHADER) {
    return "vertex";
  }
  if (type === gl.FRAGMENT_SHADER) {
    return "fragment";
  }
  return `type:${type}`;
}

function formatGlError(gl: DesktopGlContext) {
  const code = gl.getError();
  if (code === gl.NO_ERROR) {
    return null;
  }
  const label = (() => {
    switch (code) {
      case 0x0500:
        return "INVALID_ENUM";
      case 0x0501:
        return "INVALID_VALUE";
      case 0x0502:
        return "INVALID_OPERATION";
      case 0x0505:
        return "OUT_OF_MEMORY";
      case 0x0506:
        return "INVALID_FRAMEBUFFER_OPERATION";
      case 0x9242:
        return "CONTEXT_LOST_WEBGL";
      default:
        return "UNKNOWN";
    }
  })();
  return `gl_error=0x${code.toString(16)}(${label})`;
}

function compileShader(
  gl: DesktopGlContext,
  type: number,
  source: string,
  contextKind: DesktopGlContextKind,
) {
  const shader = gl.createShader(type);
  if (!shader) {
    throw new Error("Unable to create WebGL shader");
  }
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const info = gl.getShaderInfoLog(shader)?.trim();
    const glError = formatGlError(gl);
    const message = [
      `${contextKind} ${shaderTypeLabel(gl, type)} shader compile failed`,
      info && info.length > 0 ? info : "driver returned empty shader info log",
      glError,
    ]
      .filter(Boolean)
      .join(": ");
    gl.deleteShader(shader);
    throw new Error(message);
  }
  return shader;
}

function createProgram(gl: DesktopGlContext, kind: DesktopGlContextKind) {
  const vertexShader = compileShader(
    gl,
    gl.VERTEX_SHADER,
    kind === "webgl2" ? WEBGL2_VERTEX_SHADER_SOURCE : WEBGL1_VERTEX_SHADER_SOURCE,
    kind,
  );
  const fragmentShader = compileShader(
    gl,
    gl.FRAGMENT_SHADER,
    kind === "webgl2" ? WEBGL2_FRAGMENT_SHADER_SOURCE : WEBGL1_FRAGMENT_SHADER_SOURCE,
    kind,
  );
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
    const info = gl.getProgramInfoLog(program)?.trim();
    const glError = formatGlError(gl);
    const message = [
      `${kind} shader program link failed`,
      info && info.length > 0 ? info : "driver returned empty program info log",
      glError,
    ]
      .filter(Boolean)
      .join(": ");
    gl.deleteProgram(program);
    throw new Error(message);
  }
  return program;
}

function createDesktopGlContext(canvas: HTMLCanvasElement): {
  gl: DesktopGlContext;
  kind: DesktopGlContextKind;
} & { attempt: "auto" | "webgl1" } {
  const attempts: Array<{
    name: "webgl2" | "webgl" | "experimental-webgl";
    attributes: WebGLContextAttributes;
  }> = [
    { name: "webgl2", attributes: WEBGL_CONTEXT_ATTRIBUTES },
    { name: "webgl2", attributes: WEBGL_CONTEXT_FALLBACK_ATTRIBUTES },
    { name: "webgl", attributes: WEBGL_CONTEXT_ATTRIBUTES },
    { name: "webgl", attributes: WEBGL_CONTEXT_FALLBACK_ATTRIBUTES },
    { name: "experimental-webgl", attributes: WEBGL_CONTEXT_FALLBACK_ATTRIBUTES },
  ];

  for (const attempt of attempts) {
    const context = canvas.getContext(attempt.name, attempt.attributes);
    if (!context) {
      continue;
    }
    if (attempt.name === "webgl2") {
      return {
        gl: context as WebGL2RenderingContext,
        kind: "webgl2",
        attempt: "auto",
      };
    }
    return {
      gl: context as WebGLRenderingContext,
      kind: "webgl",
      attempt: "auto",
    };
  }

  throw new Error(
    "No WebGL context could be created for the desktop viewer. GPU acceleration may be unavailable or disabled in the current WebView/runtime.",
  );
}

function createDesktopGlContextWithWebgl1Only(canvas: HTMLCanvasElement): {
  gl: DesktopGlContext;
  kind: DesktopGlContextKind;
  attempt: "auto" | "webgl1";
} {
  const attempts: Array<{
    name: "webgl" | "experimental-webgl";
    attributes: WebGLContextAttributes;
  }> = [
    { name: "webgl", attributes: WEBGL_CONTEXT_ATTRIBUTES },
    { name: "webgl", attributes: WEBGL_CONTEXT_FALLBACK_ATTRIBUTES },
    { name: "experimental-webgl", attributes: WEBGL_CONTEXT_FALLBACK_ATTRIBUTES },
  ];

  for (const attempt of attempts) {
    const context = canvas.getContext(attempt.name, attempt.attributes);
    if (!context) {
      continue;
    }
    return {
      gl: context as WebGLRenderingContext,
      kind: "webgl",
      attempt: "webgl1",
    };
  }

  throw new Error(
    "No WebGL1 context could be created for the desktop viewer. GPU acceleration may be unavailable or disabled in the current WebView/runtime.",
  );
}

export class DesktopGlRenderer {
  private readonly gl: DesktopGlContext;
  private readonly backendKind: "webgl2" | "webgl1";
  private readonly program: WebGLProgram;
  private readonly texture: WebGLTexture;
  private readonly positionBuffer: WebGLBuffer;
  private readonly texcoordBuffer: WebGLBuffer;
  private smoothing = true;
  private width = 0;
  private height = 0;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    options?: { preferWebgl1?: boolean },
  ) {
    const { gl, kind } = options?.preferWebgl1
      ? createDesktopGlContextWithWebgl1Only(canvas)
      : createDesktopGlContext(canvas);
    this.gl = gl;
    this.backendKind = kind === "webgl2" ? "webgl2" : "webgl1";
    this.program = createProgram(gl, kind);
    const texture = gl.createTexture();
    const positionBuffer = gl.createBuffer();
    const texcoordBuffer = gl.createBuffer();
    if (!texture || !positionBuffer || !texcoordBuffer) {
      throw new Error("Unable to create WebGL resources");
    }
    this.texture = texture;
    this.positionBuffer = positionBuffer;
    this.texcoordBuffer = texcoordBuffer;
    this.initialize();
  }

  private initialize() {
    const gl = this.gl;
    gl.useProgram(this.program);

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
    if (samplerLocation !== null) {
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

  getBackendKind() {
    return this.backendKind;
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
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
  }

  destroy() {
    const gl = this.gl;
    gl.deleteBuffer(this.positionBuffer);
    gl.deleteBuffer(this.texcoordBuffer);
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
