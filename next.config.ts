import type { NextConfig } from "next";
import { networkInterfaces } from "node:os";

const lanHosts = Object.values(networkInterfaces())
  .flatMap((addresses) => addresses ?? [])
  .filter((address) => address.family === "IPv4" && !address.internal)
  .map((address) => address.address);

// The OCR worker runs in its own thread, so build tracing does not see what it loads. Without these packages the
// standalone server cannot start OCR and every passport scan times out.
const ocrPackages = [
  "tesseract.js", "tesseract.js-core", "bmp-js", "idb-keyval", "is-url", "node-fetch", "whatwg-url", "tr46",
  "webidl-conversions", "opencollective-postinstall", "regenerator-runtime", "wasm-feature-detect", "zlibjs",
];

const nextConfig: NextConfig = {
  allowedDevOrigins: lanHosts,
  typedRoutes: false,
  agentRules: false,
  output: "standalone",
  outputFileTracingIncludes: {
    "/api/ocr/*": ocrPackages.map((name) => `./node_modules/${name}/**/*`),
  },
  serverExternalPackages: ["tesseract.js", "pdfjs-dist", "@napi-rs/canvas", "@prisma/adapter-mariadb", "mariadb"],
  experimental: {
    optimizePackageImports: ["lucide-react", "@tanstack/react-query"],
  },
  images: {
    formats: ["image/avif", "image/webp"],
  },
  async redirects() {
    return [
      {
        source: "/super-admin/candidate-options",
        destination: "/dashboard",
        permanent: false,
      },
      {
        source: "/candidate-options",
        destination: "/dashboard",
        permanent: false,
      },
      {
        source: "/super-admin/control",
        destination: "/permissions",
        permanent: false,
      },
      {
        source: "/super-admin",
        destination: "/dashboard",
        permanent: false,
      },
    ];
  },
};

export default nextConfig;
