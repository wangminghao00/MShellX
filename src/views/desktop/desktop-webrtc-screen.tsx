"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Button } from "@components/ui/button";
import { getConnection } from "@services/api/connections";
import type { ConnectionNode } from "@models/connections/connection-types";
import { ensureApiValue } from "@services/client/tauri-client";
import { isConfigNode } from "@models/connections/connection-tree";

function closeWindowOrFallback(router: ReturnType<typeof useRouter>) {
  if (typeof window === "undefined") {
    return;
  }

  if ("__TAURI_INTERNALS__" in window) {
    void import("@tauri-apps/api/window")
      .then(({ getCurrentWindow }) => getCurrentWindow().close())
      .catch(() => {
        router.replace("/connections");
      });
    return;
  }

  window.close();
  if (!window.closed) {
    router.replace("/connections");
  }
}

function DesktopWebrtcScreenContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const connectionId = searchParams.get("connectionId")?.trim() ?? "";
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [connection, setConnection] = useState<ConnectionNode | null>(null);
  const config = isConfigNode(connection) ? connection : null;

  useEffect(() => {
    if (!connectionId) {
      setLoading(false);
      setErrorMessage("Missing WebRTC connection id.");
      return;
    }

    let cancelled = false;
    setLoading(true);
    setErrorMessage(null);

    void getConnection(connectionId)
      .then(ensureApiValue)
      .then((node) => {
        if (cancelled) {
          return;
        }
        if (!isConfigNode(node) || node.protocol !== "webrtc") {
          setErrorMessage("The selected connection is not a WebRTC desktop profile.");
          setConnection(null);
          return;
        }
        setConnection(node);
      })
      .catch((error) => {
        if (!cancelled) {
          setErrorMessage(error instanceof Error ? error.message : String(error));
          setConnection(null);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [connectionId]);

  const title = useMemo(
    () => config?.name || "WebRTC Desktop",
    [config?.name],
  );

  useEffect(() => {
    document.title = title;
  }, [title]);

  return (
    <main className="workspace-shell relative flex h-full min-h-0 flex-col overflow-hidden bg-[var(--app-page-bg)] text-[color:var(--theme-text-primary)]">
      <div className="border-b border-[color:var(--theme-border-primary)] px-4 py-3">
        <div className="flex items-center gap-2">
          <span className="rounded-full border border-[color:color-mix(in_srgb,var(--theme-accent-primary)_24%,var(--theme-border-primary)_76%)] bg-[color:color-mix(in_srgb,var(--theme-accent-primary)_10%,transparent)] px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.16em]">
            WebRTC
          </span>
          <span className="text-sm text-[color:var(--theme-text-secondary)]">
            {config
              ? `${config.host}:${config.port}${config.webrtcWsPath}`
              : "Standalone desktop window"}
          </span>
        </div>
        <h1 className="mt-2 text-lg font-semibold">{title}</h1>
      </div>

      <div className="grid min-h-0 flex-1 gap-4 p-4 xl:grid-cols-[minmax(0,1fr)_360px]">
        <section className="min-h-[18rem] rounded-[28px] border border-[color:var(--theme-border-primary)] bg-black p-6 text-white shadow-[0_18px_42px_color-mix(in_srgb,black_24%,transparent)]">
          <div className="text-[11px] font-semibold uppercase tracking-[0.16em] text-white/60">
            Pipeline
          </div>
          <pre className="mt-4 whitespace-pre-wrap text-sm leading-7 text-white/92">
{`GNOME (Wayland)
   ↓
PipeWire（视频流）
   ↓
服务端（H264 编码）
   ↓
WebSocket
   ↓
客户端（解码显示）`}
          </pre>
          <div className="mt-6 rounded-2xl border border-white/10 bg-white/5 px-4 py-3 text-sm leading-6 text-white/80">
            {loading
              ? "Loading WebRTC desktop profile..."
              : errorMessage
                ? errorMessage
                : "WebRTC desktop profile has been mounted as a standalone window type. This page is ready to host the upcoming WebSocket/H264 viewer pipeline."}
          </div>
        </section>

        <aside className="space-y-4">
          <section className="rounded-[24px] border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_70%,transparent)] p-4">
            <div className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[color:var(--theme-text-secondary)]">
              Runtime Profile
            </div>
            <div className="mt-3 grid gap-3">
              {config ? (
                <>
                  <div className="rounded-2xl bg-[color:var(--theme-bg-hover)] px-3 py-2.5 text-sm">
                    <div className="text-[11px] uppercase tracking-[0.14em] text-[color:var(--theme-text-secondary)]">
                      Display Server
                    </div>
                    <div className="mt-1">{config.webrtcDisplayServer}</div>
                  </div>
                  <div className="rounded-2xl bg-[color:var(--theme-bg-hover)] px-3 py-2.5 text-sm">
                    <div className="text-[11px] uppercase tracking-[0.14em] text-[color:var(--theme-text-secondary)]">
                      Capture Source
                    </div>
                    <div className="mt-1">{config.webrtcCaptureSource}</div>
                  </div>
                  <div className="rounded-2xl bg-[color:var(--theme-bg-hover)] px-3 py-2.5 text-sm">
                    <div className="text-[11px] uppercase tracking-[0.14em] text-[color:var(--theme-text-secondary)]">
                      Video Codec
                    </div>
                    <div className="mt-1">{config.webrtcVideoCodec}</div>
                  </div>
                  <div className="rounded-2xl bg-[color:var(--theme-bg-hover)] px-3 py-2.5 text-sm">
                    <div className="text-[11px] uppercase tracking-[0.14em] text-[color:var(--theme-text-secondary)]">
                      Transport
                    </div>
                    <div className="mt-1">{config.webrtcTransport}</div>
                  </div>
                  <div className="rounded-2xl bg-[color:var(--theme-bg-hover)] px-3 py-2.5 text-sm">
                    <div className="text-[11px] uppercase tracking-[0.14em] text-[color:var(--theme-text-secondary)]">
                      Token
                    </div>
                    <div className="mt-1">
                      {config.webrtcAccessToken ? "Configured" : "Not configured"}
                    </div>
                  </div>
                </>
              ) : null}
            </div>
          </section>

          <div className="flex gap-2">
            <Button
              type="button"
              className="rounded-full px-4"
              onClick={() => router.push("/connections")}
            >
              Connections
            </Button>
            <Button
              type="button"
              variant="ghost"
              className="rounded-full px-4"
              onClick={() => closeWindowOrFallback(router)}
            >
              Close
            </Button>
          </div>
        </aside>
      </div>
    </main>
  );
}

export default function DesktopWebrtcScreen() {
  return (
    <Suspense fallback={null}>
      <DesktopWebrtcScreenContent />
    </Suspense>
  );
}
