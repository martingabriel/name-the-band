import os from "node:os";
import type { NextConfig } from "next";

/**
 * The dev server only accepts requests from localhost by default. To open the
 * game on a phone on the same Wi-Fi (`npm run dev:lan`), the machine's LAN
 * addresses have to be allowed explicitly.
 */
function lanAddresses(): string[] {
  return Object.values(os.networkInterfaces())
    .flat()
    .filter((iface) => iface !== undefined && iface.family === "IPv4" && !iface.internal)
    .map((iface) => iface!.address);
}

const nextConfig: NextConfig = {
  allowedDevOrigins: lanAddresses(),
  poweredByHeader: false,
  // The Docker image runs Next's minimal standalone server (see Dockerfile).
  // Local `npm start` / e2e keep using `next start`, which needs the normal output.
  output: process.env.NEXT_OUTPUT === "standalone" ? "standalone" : undefined,
  // Loaded from node_modules at runtime instead of being bundled: PGlite reads its
  // WebAssembly files from its own folder, and pg is a plain Node driver.
  serverExternalPackages: ["@electric-sql/pglite", "pg"],
  // The standalone (Docker) build must ship PGlite's WebAssembly files, which are
  // loaded by path and so are not always found by Next's file tracing.
  outputFileTracingIncludes:
    process.env.NEXT_OUTPUT === "standalone"
      ? { "/**": ["./node_modules/@electric-sql/pglite/dist/**"] }
      : undefined,
  images: {
    // Album covers are shown straight from Deezer's CDN in the size Deezer
    // serves; nothing is proxied, resized or rehosted.
    unoptimized: true,
    remotePatterns: [{ protocol: "https", hostname: "*.dzcdn.net" }],
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
