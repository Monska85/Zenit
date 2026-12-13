import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin } from "vitest/config";
import { licenseFiles, thirdPartyNotices, workerNotices } from "./scripts/notices.ts";
import { repositoryUrl } from "./scripts/repository.ts";
import { siteUrl } from "./scripts/site.ts";

// The Content Security Policy in index.html blocks the inline script that the development server needs for live
// reload, so only builds carry it.
const cspOnlyInBuilds = (): Plugin => ({
  name: "csp-only-in-builds",
  apply: "serve",
  transformIndexHtml: (html) => html.replace(/\s*<meta\s+http-equiv="Content-Security-Policy"[^>]*>/, ""),
});

const repository = repositoryUrl(process.env);
const site = siteUrl(process.env);

// Each language other than English is one chunk of its own, loaded when it is chosen (docs/adr/0007-translations.md)
const localeChunks = {
  groups: [
    {
      test: /[\\/]src[\\/]locales[\\/]/,
      name: (id: string) => {
        const language = /[\\/]locales[\\/]([^\\/]+)[\\/][^\\/]+\.json$/.exec(id)?.[1];
        return language === undefined || language === "en" ? null : `locale-${language}`;
      },
    },
  ],
};

// Two builds, one after the other (docs/web/dome-generator-v1.md#who-and-where): `vite build` builds the web app
// alone, as before the generator existed, and `vite build --mode dome` then builds the star dome generator's page on
// its own into dist/dome/, with its own chunks and its own copy of the code both pages use. The development server
// serves both pages.
export default defineConfig(({ mode }) => {
  const dome = mode === "dome";
  const root = fileURLToPath(new URL(".", import.meta.url)).replace(/\/$/, "");
  return {
    // Relative URLs: the build works at /<repository>/ and anywhere else.
    base: "./",
    define: {
      __APP_VERSION__: JSON.stringify(
        (JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8")) as { version: string }).version,
      ),
      __REPOSITORY_URL__: JSON.stringify(repository),
      __SITE_URL__: JSON.stringify(site),
    },
    plugins: [
      react(),
      tailwindcss(),
      cspOnlyInBuilds(),
      ...thirdPartyNotices(repository, root, dome ? "dome" : "app"),
      ...(dome ? [] : [licenseFiles()]),
    ],
    // The app's manifest tells the web image build which files only the installer uses (tools/web_image.py). The
    // generator's build adds its files under dome/ to the app's output and needs no manifest.
    build: dome
      ? {
          outDir: "dist",
          emptyOutDir: false,
          sourcemap: false,
          manifest: false,
          // The app's static files are already there
          copyPublicDir: false,
          rolldownOptions: {
            input: { dome: "dome/index.html" },
            output: {
              codeSplitting: localeChunks,
              entryFileNames: "dome/assets/[name]-[hash].js",
              chunkFileNames: "dome/assets/[name]-[hash].js",
              assetFileNames: "dome/assets/[name]-[hash][extname]",
            },
          },
        }
      : {
          outDir: "dist",
          sourcemap: false,
          manifest: true,
          rolldownOptions: {
            output: {
              codeSplitting: localeChunks,
            },
          },
        },
    // The generator's build worker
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
  };
});
