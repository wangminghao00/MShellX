"use client";

type TerminalViewGlobalStylesProps = {
  lineHeight: number;
};

export function TerminalViewGlobalStyles({
  lineHeight,
}: TerminalViewGlobalStylesProps) {
  return (
    <style jsx global>{`
      .terminal-shell-host .xterm {
        height: 100%;
        padding: 0;
        font-feature-settings: "liga" 0, "calt" 0;
        -webkit-font-smoothing: antialiased;
        -moz-osx-font-smoothing: grayscale;
        line-height: ${lineHeight} !important;
      }

      .terminal-shell-host .xterm-viewport {
        scrollbar-width: thin;
        scrollbar-color: color-mix(in srgb, var(--theme-text-primary) 16%, transparent) transparent;
        background: transparent !important;
      }

      .terminal-shell-host .xterm-viewport::-webkit-scrollbar {
        width: 5px;
      }

      .terminal-shell-host .xterm-viewport::-webkit-scrollbar-track {
        background: transparent;
      }

      .terminal-shell-host .xterm-viewport::-webkit-scrollbar-thumb {
        border: 1px solid transparent;
        border-radius: 999px;
        background: color-mix(in srgb, var(--theme-text-primary) 14%, transparent);
        background-clip: padding-box;
      }

      .terminal-shell-host .xterm-viewport::-webkit-scrollbar-thumb:hover {
        background: color-mix(in srgb, var(--theme-text-primary) 22%, transparent);
        background-clip: padding-box;
      }

      .terminal-shell-host .xterm-screen {
        padding-top: 0;
        padding-left: 0;
        margin: 0;
      }

      .terminal-shell-host .xterm-rows {
        line-height: ${lineHeight} !important;
      }

      .terminal-shell-host .xterm-rows > div {
        line-height: ${lineHeight} !important;
      }

      .terminal-shell-host .xterm-selection div {
        border: none !important;
        box-shadow: none !important;
        outline: none !important;
      }

      .terminal-shell-host .xterm a {
        color: var(--theme-accent-primary);
        text-decoration: none;
        border-bottom: 1px solid color-mix(in srgb, var(--theme-accent-primary) 24%, transparent);
      }

      .terminal-shell-host .xterm a:hover {
        color: var(--theme-accent-hover);
        border-bottom-color: color-mix(in srgb, var(--theme-accent-hover) 40%, transparent);
      }

      .terminal-shell-host .xterm-cursor-layer .xterm-cursor {
        box-shadow: 0 0 0 1px color-mix(in srgb, var(--theme-text-primary) 8%, transparent);
      }

      .terminal-shell-host .xterm-cursor.xterm-cursor-block {
        background: color-mix(in srgb, var(--theme-text-primary) 82%, transparent) !important;
        color: var(--theme-bg-primary) !important;
      }

      @keyframes terminal-view-cursor-blink {
        0%,
        49% {
          opacity: 1;
        }
        50%,
        100% {
          opacity: 0;
        }
      }

      .terminal-shell-host .xterm.focus .xterm-cursor.xterm-cursor-blink,
      .terminal-shell-host .xterm:focus .xterm-cursor.xterm-cursor-blink,
      .terminal-shell-host .xterm .xterm-cursor.xterm-cursor-blink {
        animation: terminal-view-cursor-blink 1.08s steps(1) infinite !important;
      }

      .terminal-shell-host .xterm-decoration-top {
        display: none;
      }
    `}</style>
  );
}
