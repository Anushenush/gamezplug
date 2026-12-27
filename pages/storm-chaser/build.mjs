// npm install && npm run build
//
// Turns src/ into games/storm-chaser/data.txt: one script (the game, three.js, its style, its fonts and its models from Blender), compressed,
// in the form the card reads (framework/README.md, "Page games"). Its first line also carries a hash of the sources,
// so a test can tell when they changed and this was not run. Then it prints the hash framework/card.js must name.
import { build } from "esbuild";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { gzipAsync } from "@gfx/zopfli";
import { sourceHash } from "./source-hash.mjs";

const at = (f) => new URL(f, import.meta.url).pathname;
// The models are kept compressed in src/, and go into the script unpacked: the whole script is compressed below.
const models = { name: "models", setup: (b) => b.onLoad({ filter: /\.bin\.gz$/ }, (a) => ({ contents: gunzipSync(readFileSync(a.path)), loader: "binary" })) };
const r = await build({
  entryPoints: [at("./src/js/page.js")], bundle: true, minify: true, format: "iife", target: "es2022", write: false,
  loader: { ".woff2": "binary" }, plugins: [models], legalComments: "inline", nodePaths: [at("./node_modules")],
});
const js = r.outputFiles[0].text;
const packed = Buffer.from(await gzipAsync(js, { numiterations: 15 })); // gzip, packed tighter than zlib does it
packed[9] = 255; // the byte that names the system it was made on: the same file everywhere
const text = `gamezplug-page 1 ${sourceHash()}\n${packed.toString("base64")}\n`;
writeFileSync(at("../../games/storm-chaser/data.txt"), text);
console.log(`games/storm-chaser/data.txt  ${text.length} characters (${js.length} unpacked)`);
console.log(`PAGE_GAMES["storm-chaser"]    ${createHash("sha256").update(text).digest("hex")}`);
