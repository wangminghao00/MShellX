import { create } from "zustand";
import { persist } from "zustand/middleware";

export type AIAssistantRole = "system" | "user" | "assistant";

export type AIAssistantMessage = {
  id: string;
  role: AIAssistantRole;
  content: string;
  createdAt: number;
  status?: "running" | "done" | "error";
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
  window: AIAssistantWindowState;
  messages: AIAssistantMessage[];
  context: AIAssistantSessionContext;
  setPosition: (position: AIAssistantPosition) => void;
  setWindowOpen: (open: boolean) => void;
  setWindowMinimized: (minimized: boolean) => void;
  setWindowSize: (width: number, height: number) => void;
  setContext: (context: Partial<AIAssistantSessionContext>) => void;
  appendMessage: (message: AIAssistantMessage) => void;
  patchMessage: (id: string, updater: (message: AIAssistantMessage) => AIAssistantMessage) => void;
  clearMessages: () => void;
};

const DEFAULT_POSITION: AIAssistantPosition =
  typeof window !== "undefined"
    ? { x: Math.max(12, window.innerWidth - 72), y: Math.max(12, window.innerHeight - 132) }
    : { x: 24, y: 96 };
const DEFAULT_WINDOW: AIAssistantWindowState = {
  open: false,
  minimized: false,
  width: 420,
  height: 520,
};
const DEFAULT_CONTEXT: AIAssistantSessionContext = {
  pagePath: "/",
  pageTitle: "MShellX",
  workspaceSessionId: null,
  updatedAt: Date.now(),
};

export const useAIAssistantStore = create<AIAssistantState>()(
  persist(
    (set) => ({
      position: DEFAULT_POSITION,
      window: DEFAULT_WINDOW,
      messages: [],
      context: DEFAULT_CONTEXT,
      setPosition: (position) => set({ position }),
      setWindowOpen: (open) =>
        set((state) => ({
          window: { ...state.window, open, minimized: open ? state.window.minimized : false },
        })),
      setWindowMinimized: (minimized) =>
        set((state) => ({
          window: { ...state.window, minimized, open: minimized ? true : state.window.open },
        })),
      setWindowSize: (width, height) =>
        set((state) => ({
          window: {
            ...state.window,
            width: Math.max(320, Math.min(760, Math.round(width))),
            height: Math.max(340, Math.min(840, Math.round(height))),
          },
        })),
      setContext: (context) =>
        set((state) => ({
          context: {
            ...state.context,
            ...context,
            updatedAt: Date.now(),
          },
        })),
      appendMessage: (message) =>
        set((state) => ({
          messages: [...state.messages, message].slice(-80),
        })),
      patchMessage: (id, updater) =>
        set((state) => ({
          messages: state.messages.map((message) =>
            message.id === id ? updater(message) : message
          ),
        })),
      clearMessages: () => set({ messages: [] }),
    }),
    {
      name: "mshellx-ai-assistant",
      version: 1,
      partialize: (state) => ({
        position: state.position,
        window: state.window,
        messages: state.messages,
      }),
    }
  )
);
