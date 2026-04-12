"use client";

import { Component, type ReactNode } from "react";
import { Button } from "@components/ui/button";
import { toast } from "@components/ui/notify";
import { defaultLocale, messages } from "@i18n/messages";
import { resolveLocale } from "@i18n/resolve-locale";
import { useConfigStore } from "@stores/config/use-config-store";

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error?: Error;
}

function resolvePath(source: unknown, path: string): unknown {
  return path.split(".").reduce<unknown>((acc, key) => {
    if (acc && typeof acc === "object" && key in (acc as Record<string, unknown>)) {
      return (acc as Record<string, unknown>)[key];
    }
    return undefined;
  }, source);
}

function t(key: string, fallback: string): string {
  const language = useConfigStore.getState().config.language;
  const locale = resolveLocale(language);
  const active = resolvePath(messages[locale], key);
  if (typeof active === "string") return active;
  const fallbackText = resolvePath(messages[defaultLocale], key);
  return typeof fallbackText === "string" ? fallbackText : fallback;
}

export class ErrorBoundarySkeleton extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error) {
    toast.error(error.message ?? t("ui.somethingWrong", "Something went wrong"));
  }

  render() {
    if (this.state.hasError && this.state.error) {
      return (
        <div className="app-surface-card flex min-h-[200px] flex-col items-center justify-center gap-4 rounded-lg border-[color:color-mix(in_srgb,var(--theme-error)_36%,transparent)] bg-[color:color-mix(in_srgb,var(--theme-error)_12%,var(--theme-bg-secondary)_88%)] p-6">
          <p className="text-sm font-medium text-[color:var(--theme-error)]">{this.state.error.message}</p>
          <Button
            variant="outline"
            size="sm"
            onClick={() => this.setState({ hasError: false, error: undefined })}
          >
            {t("ui.retry", "Retry")}
          </Button>
        </div>
      );
    }
    return this.props.children;
  }
}
