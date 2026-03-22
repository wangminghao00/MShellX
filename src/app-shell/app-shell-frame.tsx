"use client";

import { Outlet } from "react-router";
import { TitleBar } from "@components/layout/title-bar";

export function AppShellFrame() {
  return (
    <div className="app-theme-scope app-shell-frame relative flex h-screen flex-col overflow-hidden text-foreground">
      <div className="relative z-10 flex h-full flex-col">
        <TitleBar />
        <div className="relative flex-1 overflow-hidden">
          <div className="relative z-10 h-full">
            <Outlet />
          </div>
        </div>
      </div>
    </div>
  );
}
