import { copyFile, mkdir } from "node:fs/promises";
import { build } from "esbuild";

const outdir = "dist";

await mkdir(outdir, { recursive: true });
const bundleOptions = {
  bundle: true,
  platform: "browser",
  target: "chrome109",
  sourcemap: false
};

await Promise.all([
  build({ ...bundleOptions, entryPoints: ["src/background/service-worker.ts"], outfile: `${outdir}/service-worker.js`, format: "esm" }),
  build({ ...bundleOptions, entryPoints: ["src/content/collector.ts"], outfile: `${outdir}/collector.js`, format: "iife" }),
  build({ ...bundleOptions, entryPoints: ["src/popup/popup.ts"], outfile: `${outdir}/popup.js`, format: "iife" })
]);

for (const file of ["manifest.json", "src/popup/popup.html", "src/popup/popup.css"]) {
  const destination = file === "manifest.json" ? "manifest.json" : file.split("/").at(-1);
  await copyFile(file, `${outdir}/${destination}`);
}

console.log(`Built unpacked extension in ${outdir}/`);