import { defineConfig, type ProxyOptions } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { DISCOVERY_URLS } from "./src/data/servers";

const discoveryProxies = Object.fromEntries(
  DISCOVERY_URLS.map((url) => {
    const hostname = new URL(url).hostname;
    return [
      `/__discovery/${hostname}`,
      {
        target: url,
        changeOrigin: true,
        headers: {
          Origin: "https://chronicleclassic.com",
          Referer: "https://chronicleclassic.com/",
        },
        rewrite: () => "/api/v1/discovery",
      } satisfies ProxyOptions,
    ];
  }),
);

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    // Discovery deployments do not need browser CORS configuration during local development.
    proxy: discoveryProxies,
  },
  // Relative base so the same build works at both:
  //   - the custom domain root (https://chronicleclassic.com/)
  //   - the github.io subpath (https://<user>.github.io/chronicle/)
  base: "./",
  build: {
    outDir: "dist",
    rollupOptions: {
      input: {
        main: "index.html",
        "servers": "servers/index.html",
        selfHosting: "self-hosting/index.html",
        support: "support/index.html",
        ads: "ads/index.html",
        privacy: "privacy/index.html",
        caseStudies: "case-studies/index.html",
        ulduar: "case-studies/zug-zug-ulduar/index.html",
        welf: "case-studies/welf/index.html",
        zugZug: "case-studies/zug-zug-blackwing-lair/index.html",
        skullEmoji: "case-studies/skull-emoji-molten-core/index.html",
        cleave: "case-studies/cleave-blackwing-lair/index.html",
        about: "about/index.html",
        contact: "contact/index.html",
        warcraftLogs: "warcraft-logs/index.html",
      },
    },
  },
});
