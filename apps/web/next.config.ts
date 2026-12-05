import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@respec/pixel-engine"],
  // The demo server builds into its own folder (NEXT_DIST_DIR=.next-demo) so dev servers and
  // other builds in apps/web can never overwrite the running demo (QA P0-2).
  distDir: process.env.NEXT_DIST_DIR || ".next",
};

export default nextConfig;
