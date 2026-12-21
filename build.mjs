import { build } from "esbuild";
await build({
  entryPoints: ["public/app.js"],
  outdir: "public/assets",
  bundle: true,
  format: "esm",
  minify: true,
  jsx: "automatic",
  loader: { ".woff2": "file" },
  legalComments: "linked",
});
