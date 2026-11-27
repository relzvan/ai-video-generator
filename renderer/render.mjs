// Renders the AutoVideo composition.
// Usage: node render.mjs <props.json> <output.mp4>
// Prints machine-readable lines for the backend: "STAGE <name>" and "PROGRESS <0..1>".
import { bundle } from "@remotion/bundler";
import { ensureBrowser, renderMedia, selectComposition } from "@remotion/renderer";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const [, , propsPath, outPath] = process.argv;
if (!propsPath || !outPath) {
  console.error("Usage: node render.mjs <props.json> <output.mp4>");
  process.exit(2);
}

const say = (line) => process.stdout.write(line + "\n");
const inputProps = JSON.parse(fs.readFileSync(propsPath, "utf8"));
const bundleDir = process.env.REMOTION_BUNDLE_DIR || path.join(here, "build");

/** Newest modification time of any file under dir. */
const newestMtime = (dir) => {
  let newest = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    newest = Math.max(newest, entry.isDirectory() ? newestMtime(p) : fs.statSync(p).mtimeMs);
  }
  return newest;
};

const getServeUrl = async () => {
  const index = path.join(bundleDir, "index.html");
  const fresh = fs.existsSync(index) && fs.statSync(index).mtimeMs >= newestMtime(path.join(here, "src"));
  if (fresh) return bundleDir;
  say("STAGE bundling");
  return bundle({ entryPoint: path.join(here, "src", "index.ts"), outDir: bundleDir });
};

try {
  const serveUrl = await getServeUrl();
  say("STAGE browser");
  await ensureBrowser();
  const composition = await selectComposition({ serveUrl, id: "MotionVideo", inputProps });
  say("STAGE rendering");
  let last = -1;
  await renderMedia({
    composition,
    serveUrl,
    inputProps,
    codec: "h264",
    audioCodec: "aac",
    pixelFormat: "yuv420p",
    colorSpace: "bt709",
    crf: 20,
    outputLocation: outPath,
    concurrency: process.env.REMOTION_CONCURRENCY ? Number(process.env.REMOTION_CONCURRENCY) : null,
    timeoutInMilliseconds: 120000,
    onProgress: ({ progress }) => {
      const p = Math.floor(progress * 100);
      if (p !== last) {
        last = p;
        say(`PROGRESS ${progress.toFixed(3)}`);
      }
    },
  });
  say("STAGE done");
} catch (err) {
  console.error(err?.stack || String(err));
  process.exit(1);
}
