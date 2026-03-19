"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { listen, type UnlistenFn, type Event } from "@tauri-apps/api/event";

export interface TauriEventOptions<T> {
  onMessage?: (data: T) => void;
  onError?: (error: Error) => void;
  enabled?: boolean;
}

/**
 * Hook to listen to Tauri events
 */
export function useTauriEvent<T = unknown>(
  eventName: string,
  options: TauriEventOptions<T> = {}
) {
  const { onMessage, onError, enabled = true } = options;
  const unlistenRef = useRef<UnlistenFn | null>(null);
  const onMessageRef = useRef<typeof onMessage>(onMessage);
  const onErrorRef = useRef<typeof onError>(onError);
  const [isConnected, setIsConnected] = useState(false);

  useEffect(() => {
    onMessageRef.current = onMessage;
    onErrorRef.current = onError;
  }, [onError, onMessage]);

  useEffect(() => {
    if (!enabled) return;

    let disposed = false;

    const setupListener = async () => {
      try {
        const unlisten = await listen<T>(eventName, (event: Event<T>) => {
          onMessageRef.current?.(event.payload);
        });
        if (disposed) {
          unlisten();
          return;
        }
        unlistenRef.current = unlisten;
        setIsConnected(true);
      } catch (error) {
        onErrorRef.current?.(error as Error);
        console.error(`Failed to listen to event ${eventName}:`, error);
        if (!disposed) {
          setIsConnected(false);
        }
      }
    };

    void setupListener();

    return () => {
      disposed = true;
      if (unlistenRef.current) {
        unlistenRef.current();
        unlistenRef.current = null;
      }
      setIsConnected(false);
    };
  }, [enabled, eventName]);

  return {
    isConnected,
  };
}

/**
 * Hook to listen to multiple Tauri events
 */
export function useTauriEvents<T = unknown>(
  eventNames: string[],
  options: TauriEventOptions<T> = {}
) {
  const { onMessage, onError, enabled = true } = options;
  const unlistenRefs = useRef<Map<string, UnlistenFn>>(new Map());
  const onMessageRef = useRef<typeof onMessage>(onMessage);
  const onErrorRef = useRef<typeof onError>(onError);
  const [isConnected, setIsConnected] = useState(false);
  const normalizedEventNames = useMemo(
    () => eventNames.filter(Boolean),
    [eventNames],
  );
  const eventNamesKey = normalizedEventNames.join("\0");

  useEffect(() => {
    onMessageRef.current = onMessage;
    onErrorRef.current = onError;
  }, [onError, onMessage]);

  useEffect(() => {
    if (!enabled) return;

    let disposed = false;
    const listenerMap = new Map<string, UnlistenFn>();
    unlistenRefs.current = listenerMap;

    const setupListeners = async () => {
      for (const eventName of normalizedEventNames) {
        try {
          const unlisten = await listen<T>(eventName, (event: Event<T>) => {
            onMessageRef.current?.(event.payload);
          });
          if (disposed) {
            unlisten();
            return;
          }
          listenerMap.set(eventName, unlisten);
          setIsConnected(true);
        } catch (error) {
          onErrorRef.current?.(error as Error);
          console.error(`Failed to listen to event ${eventName}:`, error);
        }
      }
    };

    void setupListeners();

    return () => {
      disposed = true;
      listenerMap.forEach((unlisten) => unlisten());
      if (unlistenRefs.current === listenerMap) {
        unlistenRefs.current = new Map();
      }
      setIsConnected(false);
    };
  }, [enabled, eventNamesKey, normalizedEventNames]);

  return {
    isConnected,
  };
}
