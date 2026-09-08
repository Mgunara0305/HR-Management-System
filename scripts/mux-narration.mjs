/**
 * Lay the narration over the recording.
 *
 *   node scripts/mux-narration.mjs <narration-dir> <video-dir>
 *
 * Each clip is placed at the exact offset the recorder logged for its scene,
 * rather than concatenated end to end. Concatenation would assume the video
 * spent precisely the scripted time on every scene, and it does not —
 * navigation, form saves and page loads all vary. Placing by logged offset
 * survives that.
 *
 * Produces an MP4 with AAC audio, because WebM with Opus will not open in
 * PowerPoint or WhatsApp and this is the kind of thing people forward.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const NARR = process.argv[2];
const VID = process.argv[3];
if (!NARR || !VID) {
  console.error("usage: node scripts/mux-narration.mjs <narration-dir> <video-dir>");
  process.exit(1);
}

const manifest = JSON.parse(readFileSync(join(NARR, "manifest.json"), "utf8"));
const timeline = JSON.parse(readFileSync(join(VID, "timeline.json"), "utf8"));
const video = join(VID, "training.webm");
if (!existsSync(video)) {
  console.error(`no recording at ${video}`);
  process.exit(1);
}

const byKey = new Map(manifest.scenes.map((s) => [s.key, s]));
const placed = timeline.scenes
  .map((t) => ({ ...t, clip: byKey.get(t.key) }))
  .filter((t) => t.clip && existsSync(t.clip.file));

if (placed.length === 0) {
  console.error("no narration clips matched the timeline");
  process.exit(1);
}

console.log(`\n# Muxing ${placed.length} narration clips\n`);

// One input per clip, each delayed to its offset, then mixed. `amix` would
// duck the volume as inputs increase, so the clips are summed with `amerge`-
// free `amix` at full volume and normalised once at the end instead.
const inputs = placed.flatMap((p) => ["-i", p.clip.file]);
const delays = placed
  .map((p, i) => `[${i + 1}:a]adelay=${Math.round(p.startMs)}|${Math.round(p.startMs)}[a${i}]`)
  .join(";");
const mixIn = placed.map((_, i) => `[a${i}]`).join("");
const filter = `${delays};${mixIn}amix=inputs=${placed.length}:normalize=0:dropout_transition=0[out]`;

const out = join(VID, "ihrms-hr-training-narrated.mp4");

execFileSync(
  "ffmpeg",
  [
    "-y",
    "-i", video,
    ...inputs,
    "-filter_complex", filter,
    "-map", "0:v",
    "-map", "[out]",
    "-c:v", "libx264",
    "-preset", "slow",
    "-crf", "23",
    "-pix_fmt", "yuv420p",
    "-movflags", "+faststart",
    "-c:a", "aac",
    "-b:a", "128k",
    "-ac", "1",
    "-shortest",
    out,
  ],
  { stdio: ["ignore", "ignore", "pipe"], maxBuffer: 1024 * 1024 * 32 },
);

const mb = (statSync(out).size / 1048576).toFixed(1);
console.log(`  ${out}`);
console.log(`  ${mb}MB\n`);
