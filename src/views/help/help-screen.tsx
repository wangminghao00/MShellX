"use client";

import { useMemo } from "react";
import { ArrowUpRight, BookOpenText, HelpCircle, LifeBuoy, Rocket, ShieldCheck, Trash2 } from "lucide-react";
import { useI18n } from "@hooks/app/use-i18n";

type HelpScreenProps = {
  active?: boolean;
  preloaded?: boolean;
};

export default function HelpPage({
  active: _active = true,
}: HelpScreenProps) {
  void _active;
  const { isEnglish } = useI18n();

  const labels = useMemo(
    () => ({
      title: isEnglish ? "Help Center" : "帮助中心",
      subtitle: isEnglish ? "Installation, troubleshooting and release guidance" : "安装、排障与发布指引",
      installTitle: isEnglish ? "Install & Uninstall" : "安装与卸载",
      installDesc: isEnglish
        ? "MShellX is bundled as a native desktop application. Tauri generates installable targets per platform."
        : "MShellX 会打包为原生桌面应用，Tauri 会按平台生成可安装产物。",
      docsTitle: isEnglish ? "Getting Started" : "快速开始",
      docsDesc: isEnglish
        ? "Learn the main workspace flow, terminal controls and capability modules."
        : "了解主要工作区流程、终端控制与能力模块。",
      supportTitle: isEnglish ? "Troubleshooting" : "故障排查",
      supportDesc: isEnglish
        ? "Use the following checks when install or runtime behavior looks abnormal."
        : "当安装或运行行为异常时，可优先执行以下检查。",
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
            "Keep runtime dependencies and network permissions aligned with your operating system.",
            "If terminal or desktop features fail, verify the target connection and local environment first.",
          ]
        : [
            "确认安装包与当前平台和 CPU 架构匹配。",
            "确保运行依赖与当前操作系统的权限和环境一致。",
            "若终端或桌面功能异常，请优先检查目标连接与本地环境。",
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

        <div />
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
                <ShieldCheck className="h-4 w-4 text-[color:var(--theme-accent-primary)]" />
                <h2 className="text-sm font-semibold">{isEnglish ? "Release Policy" : "发布策略"}</h2>
              </div>
              <div className="space-y-2 text-sm text-[color:var(--muted-foreground)]">
                <div>{isEnglish ? "Use signed installers and publish hashes per release." : "每次发布建议使用签名安装包并提供校验信息。"}</div>
                <div>{isEnglish ? "Keep installers and documentation aligned across platforms." : "保持各平台安装包与文档说明一致。"}</div>
                <div>{isEnglish ? "Record release notes and rollback guidance for each desktop build." : "为每个桌面版本保留发布说明与回滚指引。"}</div>
              </div>
            </section>
          </aside>
        </div>
      </div>
    </div>
  );
}
