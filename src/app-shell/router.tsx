"use client";

import { Suspense, lazy } from "react";
import { createHashRouter, Navigate, useLocation } from "react-router";
import { AppShellFrame } from "./app-shell-frame";

const HomeScreen = lazy(() => import("@views/home/home-screen"));
const WorkspaceScreen = lazy(() => import("@views/workspace/workspace-screen"));
const ConnectionsScreen = lazy(() => import("@views/connections/connections-screen"));
const TasksScreen = lazy(() => import("@views/tasks/tasks-screen"));
const ScriptsScreen = lazy(() => import("@views/scripts/scripts-screen"));
const HelpScreen = lazy(() => import("@views/help/help-screen"));
const SettingsRootScreen = lazy(() => import("@views/settings/settings-root-screen"));
const DesktopWindowScreen = lazy(() => import("@views/workspace/desktop-window-screen"));

function RouteSuspense({ children }: { children: React.ReactNode }) {
  return <Suspense fallback={null}>{children}</Suspense>;
}

function SettingsRoute() {
  const location = useLocation();
  return (
    <RouteSuspense>
      <SettingsRootScreen pathname={location.pathname} active />
    </RouteSuspense>
  );
}

function HomeRoute() {
  return (
    <RouteSuspense>
      <HomeScreen active />
    </RouteSuspense>
  );
}

function WorkspaceRoute() {
  return (
    <RouteSuspense>
      <WorkspaceScreen active />
    </RouteSuspense>
  );
}

function ConnectionsRoute() {
  return (
    <RouteSuspense>
      <ConnectionsScreen active />
    </RouteSuspense>
  );
}

function TasksRoute() {
  return (
    <RouteSuspense>
      <TasksScreen active />
    </RouteSuspense>
  );
}

function ScriptsRoute() {
  return (
    <RouteSuspense>
      <ScriptsScreen active />
    </RouteSuspense>
  );
}

function HelpRoute() {
  return (
    <RouteSuspense>
      <HelpScreen active />
    </RouteSuspense>
  );
}

function DesktopRoute() {
  return (
    <RouteSuspense>
      <DesktopWindowScreen />
    </RouteSuspense>
  );
}

function FallbackRoute() {
  return <Navigate to="/home" replace />;
}

export const appShellRouter = createHashRouter([
  {
    path: "/",
    element: <AppShellFrame />,
    children: [
      { index: true, element: <Navigate to="/home" replace /> },
      { path: "home", element: <HomeRoute /> },
      { path: "workspace", element: <WorkspaceRoute /> },
      { path: "workspace/desktop", element: <DesktopRoute /> },
      { path: "connections", element: <ConnectionsRoute /> },
      { path: "tasks", element: <TasksRoute /> },
      { path: "scripts", element: <ScriptsRoute /> },
      { path: "help", element: <HelpRoute /> },
      { path: "settings", element: <SettingsRoute /> },
      { path: "settings/*", element: <SettingsRoute /> },
      { path: "*", element: <FallbackRoute /> },
    ],
  },
]);
