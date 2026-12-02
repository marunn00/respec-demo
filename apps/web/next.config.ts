import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: [
    "@respec/pixel-engine",
    "@respec/dialogue-director",
    "@respec/character-pack",
    "@respec/domain-pet-care",
    "@respec/domain-study-schedule",
    "@respec/open-connectors",
  ],
};

export default nextConfig;
