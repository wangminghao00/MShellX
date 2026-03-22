import path from "path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

function resolveSrc(...segments: string[]) {
  return path.resolve(__dirname, "src", ...segments);
}

export default defineConfig({
  root: resolveSrc("app-shell"),
  plugins: [react()],
  resolve: {
    alias: {
      "@": resolveSrc(),
      "@app": resolveSrc("app"),
      "@views": resolveSrc("views"),
      "@components": resolveSrc("components"),
      "@hooks": resolveSrc("hooks"),
      "@services": resolveSrc("services"),
      "@stores": resolveSrc("stores"),
      "@models": resolveSrc("models"),
      "@styles": resolveSrc("styles"),
      "@i18n": resolveSrc("i18n"),
      "@utils": resolveSrc("utils"),
      "next/navigation": resolveSrc("app-shell", "compat", "next-navigation.ts"),
      "next/dynamic": resolveSrc("app-shell", "compat", "next-dynamic.tsx"),
    },
  },
  define: {
    "process.env.NODE_ENV": JSON.stringify(process.env.NODE_ENV ?? "development"),
  },
  server: {
    port: 3100,
    strictPort: true,
  },
  build: {
    outDir: path.resolve(__dirname, "out-shell"),
    emptyOutDir: true,
  },
});
