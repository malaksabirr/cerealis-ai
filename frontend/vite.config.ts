/// <reference types="vitest/config" />
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { VitePWA } from "vite-plugin-pwa";

// La clé API n'est JAMAIS embarquée dans le bundle : en développement, le proxy
// Vite (côté Node) ajoute l'en-tête X-API-Key ; en production, nginx le fait.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd() + "/..", "");
  const apiTarget = env.CEREALIS_API_URL || "http://127.0.0.1:8000";
  const apiKey = env.CEREALIS_API_KEY || "";

  return {
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: "autoUpdate",
        includeAssets: ["favicon.svg", "images/hero-wheat-mdakra-960.webp"],
        manifest: {
          name: "CEREALIS AI — Prévision du rendement céréalier",
          short_name: "CEREALIS AI",
          description: "Prévision du rendement céréalier par province au Maroc",
          theme_color: "#070C10",
          background_color: "#070C10",
          display: "standalone",
          lang: "fr",
          start_url: "/",
          icons: [
            { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
            { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
            { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
          ],
        },
        workbox: {
          globPatterns: ["**/*.{js,css,html,svg,png,webp,woff2}"],
          navigateFallbackDenylist: [/^\/api\//],
          runtimeCaching: [
            {
              // Réponses API : réseau d'abord, repli sur le cache hors ligne.
              urlPattern: ({ url }) => url.pathname.startsWith("/api/v1/"),
              handler: "NetworkFirst",
              options: {
                cacheName: "cerealis-api",
                networkTimeoutSeconds: 6,
                expiration: { maxEntries: 300, maxAgeSeconds: 60 * 60 * 24 * 30 },
                cacheableResponse: { statuses: [200] },
              },
            },
            {
              urlPattern: ({ url }) => url.hostname.endsWith("basemaps.cartocdn.com"),
              handler: "CacheFirst",
              options: { cacheName: "cerealis-tiles", expiration: { maxEntries: 400, maxAgeSeconds: 60 * 60 * 24 * 30 } },
            },
          ],
        },
        devOptions: { enabled: false },
      }),
    ],
    server: {
      port: 5173,
      proxy: {
        "/api": {
          target: apiTarget,
          changeOrigin: true,
          headers: apiKey ? { "X-API-Key": apiKey } : {},
        },
      },
    },
    preview: {
      port: 4173,
      proxy: {
        "/api": { target: apiTarget, changeOrigin: true, headers: apiKey ? { "X-API-Key": apiKey } : {} },
      },
    },
    test: {
      environment: "jsdom",
      globals: true,
      setupFiles: ["./src/test/setup.ts"],
      include: ["src/**/*.test.{ts,tsx}"],
      css: false,
    },
  };
});
