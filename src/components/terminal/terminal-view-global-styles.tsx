"use client";

import type { TerminalChromePalette } from "./terminal-appearance";

type TerminalViewGlobalStylesProps = {
  lineHeight: number;
  chromePalette: TerminalChromePalette;
};

export function TerminalViewGlobalStyles({
  lineHeight,
  chromePalette,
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
        scrollbar-color: ${chromePalette.scrollbarThumb} transparent;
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
        background: ${chromePalette.scrollbarThumb};
        background-clip: padding-box;
      }

      .terminal-shell-host .xterm-viewport::-webkit-scrollbar-thumb:hover {
        background: ${chromePalette.scrollbarThumbHover};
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
        color: ${chromePalette.link};
        text-decoration: none;
        border-bottom: 1px solid ${chromePalette.scrollbarThumbHover};
      }

      .terminal-shell-host .xterm a:hover {
        color: ${chromePalette.linkHover};
        border-bottom-color: ${chromePalette.linkHover};
      }

      .terminal-shell-host .xterm-cursor-layer .xterm-cursor {
        box-shadow: 0 0 0 1px ${chromePalette.cursorOutline};
      }

      .terminal-shell-host .xterm-cursor.xterm-cursor-block {
        background: ${chromePalette.cursorBlockBackground} !important;
        color: ${chromePalette.cursorBlockForeground} !important;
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
