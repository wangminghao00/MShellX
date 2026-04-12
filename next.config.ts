import path from "path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "export",
  reactCompiler: true,
  devIndicators: false,
  logging: {
    incomingRequests: false,
  },
  turbopack: {
    root: path.join(__dirname),
  },
};

export default nextConfig;
