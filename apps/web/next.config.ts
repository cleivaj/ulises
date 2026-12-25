import type { NextConfig } from "next";

// `output: "export"` gera um bundle estático em `out/` que é servido por
// qualquer CDN/estático e embutido no Capacitor (apps/mobile) sem duplicar UI.
const nextConfig: NextConfig = {
  output: "export",
  trailingSlash: true,
  images: { unoptimized: true },
  transpilePackages: ["@ulises/shared"],
};

export default nextConfig;
