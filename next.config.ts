import type { NextConfig } from "next";

// Every screen reads live data from Neon, so pages are rendered per request (force-dynamic)
// rather than using Cache Components.
const nextConfig: NextConfig = {
  serverExternalPackages: ["unpdf"],
};

export default nextConfig;
