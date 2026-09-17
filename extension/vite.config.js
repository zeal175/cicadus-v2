import { defineConfig } from "vite";
import { resolve } from "path";
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "fs";
import { execSync } from "child_process";
import esbuild from "esbuild";

/** Build background/popup as ES modules; content.js as single IIFE (no chunk imports). */
export default defineConfig({
  build: {
    outDir: "dist",
    emptyOutDir: true,
    rollupOptions: {
      input: {
        background: resolve(__dirname, "src/background.js"),
        "auth-bridge": resolve(__dirname, "src/auth-bridge.js"),
        popup: resolve(__dirname, "src/popup.js"),
      },
      output: {
        entryFileNames: "[name].js",
        chunkFileNames: "chunks/[name].js",
        format: "es",
      },
    },
    target: "esnext",
    minify: false,
  },
  plugins: [
    {
      name: "bundle-content-iife",
      async closeBundle() {
        const dist = resolve(__dirname, "dist");

        // Single-file content script — avoids broken ./chunks/ imports in isolated world
        await esbuild.build({
          entryPoints: [resolve(__dirname, "src/content.js")],
          bundle: true,
          outfile: resolve(dist, "content.js"),
          format: "iife",
          platform: "browser",
          target: ["chrome109"],
          loader: { ".css": "text" },
          logLevel: "silent",
        });

        mkdirSync(resolve(dist, "icons"), { recursive: true });
        copyFileSync(resolve(__dirname, "manifest.json"), resolve(dist, "manifest.json"));
        copyFileSync(resolve(__dirname, "src/popup.html"), resolve(dist, "popup.html"));
        copyFileSync(resolve(__dirname, "src/popup.css"), resolve(dist, "popup.css"));

        const logoSrc = resolve(__dirname, "../public/cicadus-logo-dark.png");
        copyFileSync(logoSrc, resolve(dist, "icons/cicadus-logo.png"));
        try {
          execSync(`sips -z 16 16 "${logoSrc}" --out "${resolve(dist, "icons/icon16.png")}"`, { stdio: "ignore" });
          execSync(`sips -z 48 48 "${logoSrc}" --out "${resolve(dist, "icons/icon48.png")}"`, { stdio: "ignore" });
          execSync(`sips -z 128 128 "${logoSrc}" --out "${resolve(dist, "icons/icon128.png")}"`, { stdio: "ignore" });
        } catch {
          copyFileSync(logoSrc, resolve(dist, "icons/icon16.png"));
          copyFileSync(logoSrc, resolve(dist, "icons/icon48.png"));
          copyFileSync(logoSrc, resolve(dist, "icons/icon128.png"));
        }

        const manifest = JSON.parse(readFileSync(resolve(dist, "manifest.json"), "utf8"));
        // content.js is classic IIFE — no type: module
        for (const cs of manifest.content_scripts || []) {
          if (cs.js?.includes("content.js")) delete cs.type;
        }
        writeFileSync(resolve(dist, "manifest.json"), JSON.stringify(manifest, null, 2));
      },
    },
  ],
});
