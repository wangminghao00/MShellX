"use client";

import { useMemo } from "react";
import { useLocation, useNavigate } from "react-router";

export type ReadonlyURLSearchParams = URLSearchParams;

export function useAppNavigate() {
  const navigate = useNavigate();

  return useMemo(
    () => ({
      push: (href: string) => navigate(href),
      replace: (href: string) => navigate(href, { replace: true }),
      back: () => navigate(-1),
      forward: () => navigate(1),
      refresh: () => window.location.reload(),
    }),
    [navigate],
  );
}

export function useAppPathname() {
  return useLocation().pathname;
}

export function useAppSearchParams(): ReadonlyURLSearchParams {
  const location = useLocation();
  return useMemo(() => new URLSearchParams(location.search), [location.search]);
}
