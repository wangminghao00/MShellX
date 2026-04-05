import { create } from "zustand";
import { persist } from "zustand/middleware";

export type AIAssistantRole = "system" | "user" | "assistant";

export type AIAssistantMessage = {
  id: string;
  role: AIAssistantRole | string;
  content: string;
  createdAt: number;
  status?: "running" | "done" | "error" | string;
};

export type AIAssistantPosition = {
  x: number;
  y: number;
};

export type AIAssistantWindowState = {
  open: boolean;
  minimized: boolean;
  width: number;
  height: number;
};

export type AIAssistantSessionContext = {
  pagePath: string;
  pageTitle: string;
  workspaceSessionId?: string | null;
  updatedAt: number;
};

type AIAssistantState = {
  position: AIAssistantPosition;
  windowPosition: AIAssistantPosition;
  window: AIAssistantWindowState;
  currentThreadId: string | null;
  freshThreadRequested: boolean;
  context: AIAssistantSessionContext;
  setPosition: (position: AIAssistantPosition) => void;
  setWindowPosition: (position: AIAssistantPosition) => void;
  setWindowOpen: (open: boolean) => void;
  setWindowMinimized: (minimized: boolean) => void;
  setWindowSize: (width: number, height: number) => void;
  setCurrentThreadId: (threadId: string | null) => void;
  setFreshThreadRequested: (requested: boolean) => void;
  setContext: (context: Partial<AIAssistantSessionContext>) => void;
};

const MIN_AI_ASSISTANT_WIDTH = 480;
const MAX_AI_ASSISTANT_WIDTH = 820;
const MIN_AI_ASSISTANT_HEIGHT = 560;
const MAX_AI_ASSISTANT_HEIGHT = 900;
const AI_ASSISTANT_EDGE_MARGIN = 12;
const AI_ASSISTANT_ENTRY_SIZE = 56;

const DEFAULT_WINDOW: AIAssistantWindowState = {
  open: false,
  minimized: false,
  width: 540,
  height: 680,
};

function getViewportSize() {
  if (typeof window === "undefined") {
    return { width: 1440, height: 960 };
  }

  return {
    width: window.innerWidth,
    height: window.innerHeight,
  };
}

function clampPosition(position: AIAssistantPosition, width: number, height: number) {
  const viewport = getViewportSize();

  return {
    x: Math.min(
      Math.max(position.x, AI_ASSISTANT_EDGE_MARGIN),
      Math.max(AI_ASSISTANT_EDGE_MARGIN, viewport.width - width - AI_ASSISTANT_EDGE_MARGIN),
    ),
    y: Math.min(
      Math.max(position.y, AI_ASSISTANT_EDGE_MARGIN),
      Math.max(AI_ASSISTANT_EDGE_MARGIN, viewport.height - height - AI_ASSISTANT_EDGE_MARGIN),
    ),
  };
}

function getRenderedWindowSize(width: number, height: number) {
  const viewport = getViewportSize();

  return {
    width: Math.min(width, Math.max(320, viewport.width - 16)),
    height: Math.min(height, Math.max(420, viewport.height - 16)),
  };
}

function getDefaultEntryPosition() {
  const viewport = getViewportSize();
  return clampPosition(
    {
      x: Math.max(AI_ASSISTANT_EDGE_MARGIN, viewport.width - 72),
      y: Math.max(AI_ASSISTANT_EDGE_MARGIN, viewport.height - 132),
    },
    AI_ASSISTANT_ENTRY_SIZE,
    AI_ASSISTANT_ENTRY_SIZE,
  );
}

function getDefaultWindowPosition(width = DEFAULT_WINDOW.width, height = DEFAULT_WINDOW.height) {
  const viewport = getViewportSize();
  const rendered = getRenderedWindowSize(width, height);
  return clampPosition(
    {
      x: Math.max(AI_ASSISTANT_EDGE_MARGIN, viewport.width - width - 24),
      y: Math.max(AI_ASSISTANT_EDGE_MARGIN, viewport.height - height - 88),
    },
    rendered.width,
    rendered.height,
  );
}

const DEFAULT_CONTEXT: AIAssistantSessionContext = {
  pagePath: "/",
  pageTitle: "MShellX",
  workspaceSessionId: null,
  updatedAt: Date.now(),
};

export const useAIAssistantStore = create<AIAssistantState>()(
  persist(
    (set) => ({
      position: getDefaultEntryPosition(),
      windowPosition: getDefaultWindowPosition(),
      window: DEFAULT_WINDOW,
      currentThreadId: null,
      freshThreadRequested: false,
      context: DEFAULT_CONTEXT,
      setPosition: (position) =>
        set({
          position: clampPosition(position, AI_ASSISTANT_ENTRY_SIZE, AI_ASSISTANT_ENTRY_SIZE),
        }),
      setWindowPosition: (position) =>
        set((state) => {
          const rendered = getRenderedWindowSize(state.window.width, state.window.height);
          return {
            windowPosition: clampPosition(position, rendered.width, rendered.height),
          };
        }),
      setWindowOpen: (open) =>
        set((state) => ({
          window: { ...state.window, open, minimized: open ? state.window.minimized : false },
        })),
      setWindowMinimized: (minimized) =>
        set((state) => ({
          window: { ...state.window, minimized, open: minimized ? true : state.window.open },
        })),
      setWindowSize: (width, height) =>
        set((state) => {
          const nextWidth = Math.max(
            MIN_AI_ASSISTANT_WIDTH,
            Math.min(MAX_AI_ASSISTANT_WIDTH, Math.round(width)),
          );
          const nextHeight = Math.max(
            MIN_AI_ASSISTANT_HEIGHT,
            Math.min(MAX_AI_ASSISTANT_HEIGHT, Math.round(height)),
          );
          const rendered = getRenderedWindowSize(nextWidth, nextHeight);

          return {
            window: {
              ...state.window,
              width: nextWidth,
              height: nextHeight,
            },
            windowPosition: clampPosition(state.windowPosition, rendered.width, rendered.height),
          };
        }),
      setCurrentThreadId: (currentThreadId) => set({ currentThreadId }),
      setFreshThreadRequested: (freshThreadRequested) => set({ freshThreadRequested }),
      setContext: (context) =>
        set((state) => ({
          context: {
            ...state.context,
            ...context,
            updatedAt: Date.now(),
          },
        })),
    }),
    {
      name: "mshellx-ai-assistant",
      version: 5,
      partialize: (state) => ({
        position: state.position,
        windowPosition: state.windowPosition,
        window: state.window,
        currentThreadId: state.currentThreadId,
        freshThreadRequested: state.freshThreadRequested,
      }),
      migrate: (persistedState) => {
        const next = (persistedState as Partial<AIAssistantState> | undefined) ?? {};
        const window = next.window ?? DEFAULT_WINDOW;
        const width = Math.max(
          MIN_AI_ASSISTANT_WIDTH,
          Math.min(MAX_AI_ASSISTANT_WIDTH, window.width ?? DEFAULT_WINDOW.width),
        );
        const height = Math.max(
          MIN_AI_ASSISTANT_HEIGHT,
          Math.min(MAX_AI_ASSISTANT_HEIGHT, window.height ?? DEFAULT_WINDOW.height),
        );
        const rendered = getRenderedWindowSize(width, height);

        return {
          ...next,
          position: clampPosition(
            next.position ?? getDefaultEntryPosition(),
            AI_ASSISTANT_ENTRY_SIZE,
            AI_ASSISTANT_ENTRY_SIZE,
          ),
          windowPosition: clampPosition(
            next.windowPosition ?? getDefaultWindowPosition(width, height),
            rendered.width,
            rendered.height,
          ),
          currentThreadId: next.currentThreadId ?? null,
          freshThreadRequested: next.freshThreadRequested ?? false,
          context: DEFAULT_CONTEXT,
          window: {
            open: window.open ?? DEFAULT_WINDOW.open,
            minimized: window.minimized ?? DEFAULT_WINDOW.minimized,
            width,
            height,
          },
        };
      },
    }
  )
);
