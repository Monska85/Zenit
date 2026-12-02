import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin } from "vitest/config";
import { licenseFiles, thirdPartyNotices, workerNotices } from "./scripts/notices.ts";
import { repositoryUrl } from "./scripts/repository.ts";

// The Content Security Policy in index.html blocks the inline script that the development server needs for live
// reload, so only builds carry it.
const cspOnlyInBuilds = (): Plugin => ({
  name: "csp-only-in-builds",
  apply: "serve",
  transformIndexHtml: (html) => html.replace(/\s*<meta\s+http-equiv="Content-Security-Policy"[^>]*>/, ""),
});

const repository = repositoryUrl(process.env);

// The star dome generator's own files (docs/web/dome-generator-v1.md#who-and-where) go under dome/ in the output to keep
// the site tidy. What keeps them out of the board's web image is the image's allow list (tools/web_image.py), not these
// names: a shared chunk named here by mistake would fail that tool's check instead of slipping in.
const DOME_ONLY = [
  /[\\/]src[\\/]dome[\\/]/,
  /[\\/]dome[\\/]index\.html$/,
  /[\\/]locales[\\/][^\\/]+[\\/]dome\.json$/,
  /[\\/]node_modules[\\/](manifold-3d|astronomy-engine|opentype\.js|leaflet|@photostructure)[\\/]/,
];
const domeOnly = (ids: readonly string[]): boolean =>
  ids.length > 0 && ids.every((id) => DOME_ONLY.some((pattern) => pattern.test(id)));
const domeAsset = (names: readonly string[]): boolean =>
  names.some((name) => DOME_ONLY.some((pattern) => pattern.test(`/${name}`)));

export default defineConfig({
  // Relative URLs: the build works at /<repository>/ and anywhere else.
  base: "./",
  define: {
    __APP_VERSION__: JSON.stringify(
      (JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8")) as { version: string }).version,
    ),
    __REPOSITORY_URL__: JSON.stringify(repository),
  },
  plugins: [
    react(),
    tailwindcss(),
    cspOnlyInBuilds(),
    ...thirdPartyNotices(repository, fileURLToPath(new URL(".", import.meta.url)).replace(/\/$/, "")),
    licenseFiles(),
  ],
  // The manifest tells the web image build which files only the installer uses (tools/web_image.py)
  build: {
    outDir: "dist",
    sourcemap: false,
    manifest: true,
    rolldownOptions: {
      // The web app, and the star dome generator's page, a second entry that only the site serves
      input: { main: "index.html", dome: "dome/index.html" },
      output: {
        // Each language other than English is one chunk of its own, loaded when it is chosen (docs/adr/0007-translations.md).
        // The generator's catalog is apart: `dome-locale-<language>`, which only the generator's page reaches.
        codeSplitting: {
          groups: [
            {
              debugName: "locales",
              test: /[\\/]src[\\/]locales[\\/]/,
              name: (id) => {
                const match = /[\\/]locales[\\/]([^\\/]+)[\\/]([^\\/]+)\.json$/.exec(id);
                const language = match?.[1];
                if (language === undefined || language === "en") return null;
                return match?.[2] === "dome" ? `dome-locale-${language}` : `locale-${language}`;
              },
            },
          ],
        },
        entryFileNames: (chunk) =>
          chunk.facadeModuleId?.replaceAll("\\", "/").endsWith("/dome/index.html") || domeOnly(chunk.moduleIds)
            ? "dome/assets/[name]-[hash].js"
            : "assets/[name]-[hash].js",
        chunkFileNames: (chunk) =>
          domeOnly(chunk.moduleIds) ? "dome/assets/[name]-[hash].js" : "assets/[name]-[hash].js",
        assetFileNames: (asset) =>
          domeAsset(asset.originalFileNames) ? "dome/assets/[name]-[hash][extname]" : "assets/[name]-[hash][extname]",
      },
    },
  },
  worker: {
    format: "es",
    plugins: () => [workerNotices()],
    rolldownOptions: {
      output: {
        entryFileNames: "dome/assets/[name]-[hash].js",
        chunkFileNames: "dome/assets/[name]-[hash].js",
        assetFileNames: "dome/assets/[name]-[hash][extname]",
      },
    },
  },
  test: {
    include: ["test/**/*.test.ts", "test/**/*.test.tsx"],
    environment: "node",
  },
});
