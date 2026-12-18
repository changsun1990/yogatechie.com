import { execFileSync } from "node:child_process";
import { copyFileSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// The web app builds straight into the site's app/ folder, where its files live. It's also the site's home
// page: the built page is copied to the site's index.html, so yogatechie.com/ opens the app (and old
// yogatechie.com/app/ links keep working). The public pose library is written alongside (scripts/pose-pages.mjs)
export default defineConfig({
  base: "/app/",
  plugins: [
    react(),
    {
      name: "site-home-page",
      apply: "build",
      closeBundle() {
        copyFileSync(resolve(__dirname, "../app/index.html"), resolve(__dirname, "../index.html"));
        execFileSync(process.execPath, [resolve(__dirname, "scripts/pose-pages.mjs")], { stdio: "inherit" });
      },
    },
  ],
  build: {
    outDir: "../app",
    emptyOutDir: true,
  },
});
