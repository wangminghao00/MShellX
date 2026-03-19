"use client";

import type { MouseEvent } from "react";

const RIPPLE_DURATION_MS = 420;

export function triggerWorkspaceRipple(event: MouseEvent<HTMLElement>) {
  const target = event.currentTarget;
  if (!(target instanceof HTMLElement)) return;

  const rect = target.getBoundingClientRect();
  target.style.setProperty("--ws-ripple-x", `${event.clientX - rect.left}px`);
  target.style.setProperty("--ws-ripple-y", `${event.clientY - rect.top}px`);

  target.classList.remove("ws-ripple-active");
  // Force reflow so repeated clicks can replay the ripple animation.
  void target.offsetWidth;
  target.classList.add("ws-ripple-active");

  window.setTimeout(() => {
    target.classList.remove("ws-ripple-active");
  }, RIPPLE_DURATION_MS);
}
