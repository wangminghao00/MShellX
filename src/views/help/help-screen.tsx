"use client";

import { useMemo } from "react";
import { ArrowUpRight, BookOpenText, Download, HelpCircle, LifeBuoy, RefreshCw, Rocket, ShieldCheck, Sparkles, Trash2 } from "lucide-react";
import { useI18n } from "@hooks/app/use-i18n";
import { Button } from "@components/ui/button";
import { useAppUpdate } from "@hooks/app/use-app-update";

type HelpScreenProps = {
  active?: boolean;
  preloaded?: boolean;
};

export default function HelpPage({
  active = true,
}: HelpScreenProps) {
  const { isEnglish } = useI18n();
  const { currentVersion, updateEndpoint, state, manifest, error, checkedAt, isChecking, hasUpdate, checkForUpdates } = useAppUpdate(isEnglish, active);

  const labels = useMemo(
    () => ({
      title: isEnglish ? "Help Center" : "帮助中心",
      subtitle: isEnglish ? "Installation, updates, troubleshooting and release guidance" : "安装、更新、排障与版本发布指引",
      installTitle: isEnglish ? "Install & Uninstall" : "安装与卸载",
      installDesc: isEnglish
        ? "MShellX is bundled as a native desktop application. Tauri generates installable targets per platform."
        : "MShellX 会打包为原生桌面应用，Tauri 会按平台生成可安装产物。",
      updateTitle: isEnglish ? "Update Center" : "更新中心",
      updateDesc: isEnglish
        ? "Check the latest release manifest online and guide users to download newer versions."
        : "在线检查最新版本清单，并引导用户下载新版本。",
      docsTitle: isEnglish ? "Getting Started" : "快速开始",
      docsDesc: isEnglish
        ? "Learn the main workspace flow, terminal controls and capability modules."
        : "了解主要工作区流程、终端控制与能力模块。",
      supportTitle: isEnglish ? "Troubleshooting" : "故障排查",
      supportDesc: isEnglish
        ? "Use the following checks when install, update or runtime behavior looks abnormal."
        : "当安装、更新或运行行为异常时，可优先执行以下检查。",
      currentVersion: isEnglish ? "Current version" : "当前版本",
      latestVersion: isEnglish ? "Latest version" : "最新版本",
      checkUpdates: isEnglish ? "Check Again" : "重新检查",
      checking: isEnglish ? "Checking..." : "检查中...",
      upToDate: isEnglish ? "You are on the latest version." : "当前已是最新版本。",
      updateAvailable: isEnglish ? "New version available" : "发现新版本",
      updateUnavailable: isEnglish ? "Update service unavailable" : "更新服务不可用",
      downloadUpdate: isEnglish ? "Download Update" : "下载更新",
      endpointHint: isEnglish ? "Manifest endpoint" : "更新清单地址",
      releaseNotes: isEnglish ? "Release notes" : "更新说明",
      checkedAt: isEnglish ? "Last checked" : "最近检查",
      installItems: isEnglish
        ? [
            "Windows: build `nsis` / `msi` installers for guided install and clean uninstall.",
            "macOS: build `.app` and `.dmg` artifacts for drag-and-drop installation.",
            "Linux: build `AppImage`, `deb` and `rpm` packages for broader distro coverage.",
          ]
        : [
            "Windows：生成 `nsis` / `msi` 安装包，支持引导安装与干净卸载。",
            "macOS：生成 `.app` 与 `.dmg` 产物，支持拖拽安装。",
            "Linux：生成 `AppImage`、`deb` 与 `rpm` 包，覆盖更多发行版。",
          ],
      uninstallItems: isEnglish
        ? [
            "Windows: uninstall from Settings > Apps or Control Panel.",
            "macOS: remove the app bundle and related support files if needed.",
            "Linux: uninstall with the package manager matching the package format.",
          ]
        : [
            "Windows：可从系统应用管理或控制面板中卸载。",
            "macOS：删除应用程序包，必要时清理相关支持文件。",
            "Linux：使用与安装包格式对应的包管理器执行卸载。",
          ],
      quickLinks: isEnglish
        ? ["Open Workspace", "Open Settings", "Review Tasks"]
        : ["打开工作区", "打开设置", "查看任务"],
      supportItems: isEnglish
        ? [
            "Verify the installer matches your current platform and CPU architecture.",
            "Keep the update manifest reachable over HTTPS and verify release URLs.",
            "If update checks fail, confirm the manifest schema and version field are valid.",
          ]
        : [
            "确认安装包与当前平台和 CPU 架构匹配。",
            "确保更新清单可通过 HTTPS 访问，并校验发布下载地址。",
            "若更新检查失败，请确认清单格式和版本号字段有效。",
          ],
    }),
    [isEnglish]
  );

  return (
    <div className="app-tech-page relative flex h-full flex-col overflow-hidden text-[color:var(--foreground)]">
      <div className="app-toolbar-strip app-surface-dense app-tech-chrome app-chrome app-tech-layer relative z-10 flex h-14 items-center justify-between rounded-none border-x-0 border-t-0 px-4 sm:h-16 sm:px-6">
        <div className="flex items-center gap-2 sm:gap-3">
          <div className="app-surface-card-strong rounded-xl p-2 sm:rounded-2xl sm:p-2.5">
            <HelpCircle className="h-4 w-4 text-[color:var(--theme-accent-primary)] sm:h-4.5 sm:w-4.5" />
          </div>
          <div>
            <h1 className="text-base font-semibold tracking-tight sm:text-lg">{labels.title}</h1>
            <p className="hidden text-xs text-[color:var(--muted-foreground)] sm:block">{labels.subtitle}</p>
          </div>
        </div>

        <Button
          size="sm"
          variant="outline"
          onClick={() => void checkForUpdates()}
          disabled={isChecking}
          className="border-[color:var(--theme-border)] bg-[color:var(--theme-bg-secondary)]/80 text-[color:var(--theme-text-primary)] backdrop-blur-xl hover:bg-[color:var(--theme-bg-tertiary)]"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isChecking ? "animate-spin" : ""}`} />
          <span className="hidden sm:inline">{isChecking ? labels.checking : labels.checkUpdates}</span>
        </Button>
      </div>

      <div className="app-tech-layer relative z-10 flex-1 overflow-auto p-3 sm:p-4 md:p-5">
        <div className="mx-auto grid max-w-7xl gap-3 sm:gap-4 xl:grid-cols-[minmax(0,1.4fr)_360px]">
          <div className="grid gap-3 sm:gap-4">
            <section className="grid gap-3 sm:gap-4 md:grid-cols-2">
              <div className="app-surface-card app-tech-panel rounded-2xl p-5">
                <div className="mb-3 flex items-center gap-2">
                  <Rocket className="h-4 w-4 text-[color:var(--theme-accent-primary)]" />
                  <h2 className="text-sm font-semibold">{labels.installTitle}</h2>
                </div>
                <p className="text-sm text-[color:var(--muted-foreground)]">{labels.installDesc}</p>
                <div className="mt-4 space-y-2 text-sm text-[color:var(--foreground)]">
                  {labels.installItems.map((item) => (
                    <div key={item} className="app-surface-card rounded-xl px-3 py-2.5">{item}</div>
                  ))}
                </div>
                <div className="mt-4 app-surface-card rounded-2xl border-dashed p-4">
                  <div className="mb-2 flex items-center gap-2 text-sm font-medium"><Trash2 className="h-4 w-4 text-[color:var(--theme-error)]" />{isEnglish ? "Uninstall guidance" : "卸载说明"}</div>
                  <div className="space-y-2 text-sm text-[color:var(--muted-foreground)]">
                    {labels.uninstallItems.map((item) => (
                      <div key={item}>{item}</div>
                    ))}
                  </div>
                </div>
              </div>

              <div className="app-surface-card app-tech-panel rounded-2xl p-5">
                <div className="mb-3 flex items-center gap-2">
                  <BookOpenText className="h-4 w-4 text-[color:var(--theme-accent-primary)]" />
                  <h2 className="text-sm font-semibold">{labels.docsTitle}</h2>
                </div>
                <p className="text-sm text-[color:var(--muted-foreground)]">{labels.docsDesc}</p>
                <div className="mt-4 grid gap-3">
                  {labels.quickLinks.map((item) => (
                    <button
                      key={item}
                      type="button"
                      className="flex items-center justify-between app-surface-card rounded-2xl px-4 py-3 text-left text-sm transition-all duration-200 hover:-translate-y-0.5 hover:bg-[color:var(--theme-bg-hover)]"
                    >
                      <span>{item}</span>
                      <ArrowUpRight className="h-4 w-4 text-[color:var(--muted-foreground)]" />
                    </button>
                  ))}
                </div>
              </div>
            </section>

            <section className="app-surface-card app-tech-panel rounded-2xl p-5">
              <div className="mb-3 flex items-center gap-2">
                <LifeBuoy className="h-4 w-4 text-[color:var(--theme-accent-primary)]" />
                <h2 className="text-sm font-semibold">{labels.supportTitle}</h2>
              </div>
              <p className="text-sm text-[color:var(--muted-foreground)]">{labels.supportDesc}</p>
              <div className="mt-4 space-y-3">
                {labels.supportItems.map((item) => (
                  <div key={item} className="app-surface-card rounded-2xl px-4 py-3 text-sm">{item}</div>
                ))}
              </div>
            </section>
          </div>

          <aside className="grid gap-4 content-start">
            <section className="app-surface-card app-tech-panel rounded-2xl p-5">
              <div className="mb-3 flex items-center gap-2">
                <Download className="h-4 w-4 text-[color:var(--theme-accent-primary)]" />
                <h2 className="text-sm font-semibold">{labels.updateTitle}</h2>
              </div>
              <p className="text-sm text-[color:var(--muted-foreground)]">{labels.updateDesc}</p>

              <div className="mt-4 space-y-3 text-sm">
                <div className="app-surface-card rounded-2xl px-4 py-3">
                  <div className="text-[11px] uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">{labels.currentVersion}</div>
                  <div className="mt-1 font-semibold">v{currentVersion}</div>
                </div>
                <div className="app-surface-card rounded-2xl px-4 py-3">
                  <div className="text-[11px] uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">{labels.latestVersion}</div>
                  <div className="mt-1 font-semibold">{manifest?.version ? `v${manifest.version}` : "-"}</div>
                </div>
                <div className="app-surface-card rounded-2xl px-4 py-3">
                  <div className="text-[11px] uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">{labels.endpointHint}</div>
                  <div className="mt-1 break-all text-xs text-[color:var(--muted-foreground)]">{updateEndpoint || "-"}</div>
                </div>
              </div>

              <div className="mt-4 app-surface-card rounded-2xl px-4 py-3 text-sm">
                {state === "available" ? (
                  <div className="text-[color:var(--theme-success)]">{labels.updateAvailable}</div>
                ) : state === "latest" ? (
                  <div className="text-[color:var(--theme-accent-primary)]">{labels.upToDate}</div>
                ) : state === "error" ? (
                  <div className="text-[color:var(--theme-error)]">{error || labels.updateUnavailable}</div>
                ) : (
                  <div className="text-[color:var(--muted-foreground)]">{labels.checking}</div>
                )}
                {checkedAt ? <div className="mt-1 text-xs text-[color:var(--muted-foreground)]">{labels.checkedAt}: {new Date(checkedAt).toLocaleString()}</div> : null}
              </div>

              {manifest?.notes ? (
                <div className="mt-4 app-surface-card rounded-2xl border-dashed px-4 py-3">
                  <div className="mb-2 flex items-center gap-2 text-sm font-medium"><Sparkles className="h-4 w-4 text-[color:var(--theme-accent-primary)]" />{labels.releaseNotes}</div>
                  <div className="whitespace-pre-wrap text-sm text-[color:var(--muted-foreground)]">{manifest.notes}</div>
                </div>
              ) : null}

              {hasUpdate && manifest?.url ? (
                <Button
                  asChild
                  className="mt-4 w-full rounded-xl shadow-[var(--app-panel-shadow)]"
                >
                  <a
                    href={manifest.url}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <Download className="h-4 w-4" />
                    {labels.downloadUpdate}
                  </a>
                </Button>
              ) : null}
            </section>

            <section className="app-surface-card app-tech-panel rounded-2xl p-5">
              <div className="mb-3 flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-[color:var(--theme-accent-primary)]" />
                <h2 className="text-sm font-semibold">{isEnglish ? "Release Policy" : "发布策略"}</h2>
              </div>
              <div className="space-y-2 text-sm text-[color:var(--muted-foreground)]">
                <div>{isEnglish ? "Use signed installers and publish hashes per release." : "每次发布建议使用签名安装包并提供校验信息。"}</div>
                <div>{isEnglish ? "Host update manifests over HTTPS for all platforms." : "更新清单建议使用 HTTPS 并按平台维护。"}</div>
                <div>{isEnglish ? "Keep version numbers synchronized between app and release manifest." : "应用版本号需与远程更新清单保持同步。"}</div>
              </div>
            </section>
          </aside>
        </div>
      </div>
    </div>
  );
}
