"use client";

import { Bug, type LucideIcon, GitBranch, GitFork, Github, Star } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useI18n } from "@hooks/app/use-i18n";
import { ensureApiSuccess } from "@services/client/tauri-client";
import { openExternalUrl } from "@services/api/system";
import packageInfo from "../../../package.json";
import {
  SettingsChoice,
  SettingsGroup,
  SettingsInfoList,
  SettingsPane,
} from "./settings-primitives";

const GITHUB_REPO_URL = "https://github.com/wangminghao00/MShellX";
const GITHUB_ISSUES_URL = "https://github.com/wangminghao00/MShellX/issues";
const GITHUB_STAR_URL = "https://github.com/wangminghao00/MShellX/stargazers";
const GITHUB_FORK_URL = "https://github.com/wangminghao00/MShellX/fork";
const GITEE_REPO_URL = "https://gitee.com/ming-hao-wang1/mshell-x";

type ExternalLinkCard = {
  label: string;
  description: string;
  href: string;
  icon: LucideIcon;
  accent: string;
};

const FALLBACK_APP_VERSION =
  typeof packageInfo.version === "string" ? packageInfo.version.trim() : "";

function formatVersion(version: string) {
  const normalized = version.trim();
  if (!normalized) {
    return "";
  }
  return normalized.startsWith("v") ? normalized : `v${normalized}`;
}

function openExternalLink(href: string) {
  const openInBrowser = () => {
    const opened = window.open(href, "_blank", "noopener,noreferrer");
    if (!opened) {
      window.location.href = href;
    }
  };

  if (typeof window === "undefined") {
    return;
  }

  const isTauriRuntime = "__TAURI_INTERNALS__" in window;
  if (!isTauriRuntime) {
    openInBrowser();
    return;
  }

  void openExternalUrl(href)
    .then((response) => {
      ensureApiSuccess(response);
    })
    .catch(() => {
      openInBrowser();
    });
}

function ExternalLinkChoice({
  label,
  description,
  icon: Icon,
  accent,
  onClick,
}: ExternalLinkCard & {
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="app-interactive-surface app-surface-card group relative flex min-h-[136px] w-full flex-col items-center justify-center gap-3 rounded-[18px] border-[color:color-mix(in_srgb,var(--theme-border-primary)_78%,transparent)] px-4 py-4 text-center hover:border-[color:color-mix(in_srgb,var(--theme-accent-primary)_32%,var(--theme-border-secondary)_68%)] hover:bg-[color:var(--theme-bg-hover)]"
    >
      <span
        className="flex h-10 w-10 items-center justify-center rounded-2xl border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_84%,transparent)]"
        style={{ color: accent }}
      >
        <Icon className="h-4 w-4" />
      </span>

      <div className="space-y-1.5">
        <div className="text-[13px] font-semibold text-[color:var(--theme-text-primary)]">{label}</div>
        <div className="text-[11px] leading-5 text-[color:var(--theme-text-secondary)]">{description}</div>
      </div>
    </button>
  );
}

export function HelpSettingsPanel() {
  const router = useRouter();
  const { t } = useI18n();
  const [appVersion, setAppVersion] = useState("");
  const [versionResolved, setVersionResolved] = useState(false);

  useEffect(() => {
    let mounted = true;
    const fallbackVersion = formatVersion(FALLBACK_APP_VERSION);

    const commitVersion = (rawVersion?: string | null) => {
      const resolvedVersion = rawVersion ? formatVersion(rawVersion) : "";
      const version = resolvedVersion || fallbackVersion;
      if (!mounted) {
        return;
      }
      setAppVersion(version);
      setVersionResolved(true);
    };

    if (typeof window === "undefined" || !("__TAURI_INTERNALS__" in window)) {
      commitVersion(null);
      return () => {
        mounted = false;
      };
    }

    void import("@tauri-apps/api/app")
      .then(({ getVersion }) => getVersion())
      .then((version) => {
        commitVersion(version);
      })
      .catch(() => {
        commitVersion(null);
      });

    return () => {
      mounted = false;
    };
  }, []);

  const resources = useMemo(
    () => [
      {
        label: t("helpSettings.workspace"),
        description: t("helpSettings.workspaceDesc"),
        path: "/workspace",
      },
      {
        label: t("helpSettings.tasks"),
        description: t("helpSettings.tasksDesc"),
        path: "/tasks",
      },
      {
        label: t("helpSettings.aiSettings"),
        description: t("helpSettings.aiSettingsDesc"),
        path: "/settings/ai",
      },
    ],
    [t],
  );

  const guides = useMemo(
    () => [
      {
        label: t("helpSettings.currentVersion"),
        value: versionResolved
          ? (appVersion || t("helpSettings.versionUnknown"))
          : t("helpSettings.versionLoading"),
      },
      {
        label: t("helpSettings.connectionFlow"),
        value: t("helpSettings.connectionFlowDesc"),
      },
      {
        label: t("helpSettings.terminalWorkflow"),
        value: t("helpSettings.terminalWorkflowDesc"),
      },
      {
        label: t("helpSettings.themeWorkflow"),
        value: t("helpSettings.themeWorkflowDesc"),
      },
      {
        label: t("helpSettings.quickPanel"),
        value: t("helpSettings.shortcuts"),
      },
    ],
    [appVersion, t, versionResolved],
  );

  const projectLinks = useMemo<ExternalLinkCard[]>(
    () => [
      {
        label: t("helpSettings.githubRepo"),
        description: t("helpSettings.githubRepoDesc"),
        href: GITHUB_REPO_URL,
        icon: Github,
        accent: "var(--theme-accent-primary)",
      },
      {
        label: t("helpSettings.githubIssues"),
        description: t("helpSettings.githubIssuesDesc"),
        href: GITHUB_ISSUES_URL,
        icon: Bug,
        accent: "var(--theme-warning)",
      },
      {
        label: t("helpSettings.giteeRepo"),
        description: t("helpSettings.giteeRepoDesc"),
        href: GITEE_REPO_URL,
        icon: GitBranch,
        accent: "var(--theme-success)",
      },
      {
        label: t("helpSettings.starProject"),
        description: t("helpSettings.starProjectDesc"),
        href: GITHUB_STAR_URL,
        icon: Star,
        accent: "var(--theme-warning)",
      },
      {
        label: t("helpSettings.forkProject"),
        description: t("helpSettings.forkProjectDesc"),
        href: GITHUB_FORK_URL,
        icon: GitFork,
        accent: "var(--theme-accent-secondary)",
      },
    ],
    [t],
  );

  return (
    <div className="space-y-3">
      <SettingsPane>
        <SettingsGroup
          title={t("helpSettings.resources")}
          subtitle={t("helpSettings.resourcesDesc")}
        >
          <div className="grid gap-2 sm:grid-cols-3">
            {resources.map((item) => (
              <SettingsChoice
                key={item.path}
                active={false}
                label={item.label}
                description={item.description}
                onClick={() => router.push(item.path)}
                accent="var(--theme-accent-primary)"
              />
            ))}
          </div>
        </SettingsGroup>
      </SettingsPane>

      <SettingsPane>
        <SettingsGroup
          title={t("helpSettings.guides")}
          subtitle={t("helpSettings.guidesDesc")}
        >
          <SettingsInfoList items={guides} />
        </SettingsGroup>
      </SettingsPane>

      <SettingsPane>
        <SettingsGroup
          title={t("helpSettings.projectLinks")}
          subtitle={t("helpSettings.projectLinksDesc")}
        >
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {projectLinks.map((item) => (
              <ExternalLinkChoice
                key={item.href}
                {...item}
                onClick={() => openExternalLink(item.href)}
              />
            ))}
          </div>
        </SettingsGroup>
      </SettingsPane>
    </div>
  );
}
