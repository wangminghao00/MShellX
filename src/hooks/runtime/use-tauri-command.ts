"use client";

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { tauriInvoke, type RequestConfig } from "@services/client/tauri-client";

export function useTauriQuery<T>(
  key: string[],
  command: string,
  args?: Record<string, unknown>,
  config?: RequestConfig
) {
  return useQuery({
    queryKey: key,
    queryFn: () => tauriInvoke<T>(command, args, config),
    retry: 2,
    retryDelay: (attemptIndex) => Math.min(1000 * 2 ** attemptIndex, 10000),
  });
}

export function useTauriMutation<TData, TVars = unknown>(
  key: string[],
  command: string,
  options?: { onSuccess?: () => void }
) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (args?: TVars) => tauriInvoke<TData>(command, args as Record<string, unknown>),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: key });
      options?.onSuccess?.();
    },
  });
}

export function useTauriMutationWithArgs<TData, TVars = unknown>(
  key: string[],
  commandFn: (vars: TVars) => { command: string; args: Record<string, unknown> },
  options?: { onSuccess?: () => void }
) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (variables: TVars & { queryKey?: string[] }) => {
      const { command, args } = commandFn(variables as TVars);
      return tauriInvoke<TData>(command, args);
    },
    onSuccess: (_, variables) => {
      const queryKey = (variables as { queryKey?: string[] }).queryKey;
      if (queryKey) qc.invalidateQueries({ queryKey });
      options?.onSuccess?.();
    },
  });
}

export function useTauriInvoke() {
  const invoke = useCallback(
    async <T>(command: string, args?: Record<string, unknown>, config?: RequestConfig) =>
      tauriInvoke<T>(command, args, config),
    []
  );
  return { invoke };
}
