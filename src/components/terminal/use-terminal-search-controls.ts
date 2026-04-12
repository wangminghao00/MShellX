"use client";

import { useCallback, useEffect, useMemo, useRef } from "react";
import type { AppConfig } from "@models/config";
import { getTerminalSearchDecorations } from "./terminal-appearance";
import type { SearchAddonLike } from "./terminal-view-types";

type UseTerminalSearchControlsArgs = {
  searchAddonRef: React.MutableRefObject<SearchAddonLike | null>;
  searchOpen: boolean;
  searchQuery?: string;
  terminalBackgroundPreset: AppConfig["terminalBackgroundPreset"];
  shouldLoadSearchAddon: boolean;
  ensureSearchAddonLoaded?: () => Promise<boolean>;
  terminalEpoch: number;
  onSearchResultsChange?: (payload: {
    activeMatchIndex: number;
    matchCount: number;
  }) => void;
};

export function useTerminalSearchControls({
  searchAddonRef,
  searchOpen,
  searchQuery,
  terminalBackgroundPreset,
  shouldLoadSearchAddon,
  ensureSearchAddonLoaded,
  terminalEpoch,
  onSearchResultsChange,
}: UseTerminalSearchControlsArgs) {
  const searchRetryTimerRef = useRef<number | null>(null);
  const onSearchResultsChangeRef = useRef(onSearchResultsChange);

  useEffect(() => {
    onSearchResultsChangeRef.current = onSearchResultsChange;
  }, [onSearchResultsChange]);

  const searchOptions = useMemo(
    () => ({
      decorations: getTerminalSearchDecorations(terminalBackgroundPreset),
    }),
    [terminalBackgroundPreset],
  );

  const clearSearchResults = useCallback(() => {
    searchAddonRef.current?.clearDecorations();
    onSearchResultsChangeRef.current?.({ activeMatchIndex: 0, matchCount: 0 });
  }, [searchAddonRef]);

  const runSearch = useMemo(
    () =>
      (direction: "next" | "previous", incremental = false) => {
        const addon = searchAddonRef.current;
        const query = searchQuery?.trim() ?? "";
        if (!addon || !searchOpen || !query) {
          clearSearchResults();
          return false;
        }

        const options = { ...searchOptions, incremental };
        try {
          return direction === "previous"
            ? addon.findPrevious(query, options)
            : addon.findNext(query, options);
        } catch {
          clearSearchResults();
          return false;
        }
      },
    [clearSearchResults, searchAddonRef, searchOpen, searchOptions, searchQuery],
  );

  const scheduleSearch = useCallback(
    (direction: "next" | "previous", incremental = false) => {
      if (!shouldLoadSearchAddon) {
        clearSearchResults();
        return;
      }
      if (searchRetryTimerRef.current) {
        window.clearTimeout(searchRetryTimerRef.current);
        searchRetryTimerRef.current = null;
      }

      const startAttempt = () => {
        const attempt = () => runSearch(direction, incremental);
        window.requestAnimationFrame(() => {
          window.requestAnimationFrame(() => {
            if (attempt()) {
              return;
            }
            searchRetryTimerRef.current = window.setTimeout(() => {
              attempt();
              searchRetryTimerRef.current = null;
            }, 80);
          });
        });
      };

      if (searchAddonRef.current || !ensureSearchAddonLoaded) {
        startAttempt();
        return;
      }

      void ensureSearchAddonLoaded().finally(() => {
        startAttempt();
      });
    },
    [clearSearchResults, ensureSearchAddonLoaded, runSearch, searchAddonRef, shouldLoadSearchAddon],
  );

  useEffect(() => {
    const addon = searchAddonRef.current;
    if (!addon) return;

    const disposable = addon.onDidChangeResults(({ resultIndex, resultCount }) => {
      onSearchResultsChangeRef.current?.({
        activeMatchIndex:
          resultCount === 0 || resultIndex < 0 ? 0 : resultIndex + 1,
        matchCount: resultCount,
      });
    });

    return () => disposable.dispose();
  }, [searchAddonRef, terminalEpoch]);

  useEffect(() => {
    if (!shouldLoadSearchAddon || !searchOpen || !(searchQuery?.trim())) {
      clearSearchResults();
      return;
    }

    const timer = window.setTimeout(() => {
      scheduleSearch("next", true);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [
    clearSearchResults,
    scheduleSearch,
    searchOpen,
    searchQuery,
    shouldLoadSearchAddon,
    terminalEpoch,
  ]);

  useEffect(() => {
    return () => {
      if (searchRetryTimerRef.current) {
        window.clearTimeout(searchRetryTimerRef.current);
        searchRetryTimerRef.current = null;
      }
    };
  }, []);

  return {
    clearSearchResults,
    scheduleSearch,
  };
}
