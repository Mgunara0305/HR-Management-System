/**
 * Turn the narration script into audio, and measure it.
 *
 *   node scripts/generate-narration.mjs <out-dir>
 *
 * Produces one WAV per scene plus `manifest.json` holding each line's duration.
 * The recorder reads that manifest and holds each scene for exactly as long as
 * its line takes to say — which is the only way the two end up in sync without
 * hand-editing a timeline afterwards.
 *
 * ## The voice
 *
 * Microsoft Hazel, a British-English voice built into Windows. It is clear and
 * it is audibly synthetic; no neural voices are installed on this machine.
 * That is a deliberate, stated limitation rather than a surprise — the script
 * is written out in `lib/narration.mjs` so the same words can be re-recorded
 * by a person, and `mux-narration.mjs` will lay any replacement audio over the
 * same video.
 *
 * Rate is one notch below default. The default gallops, and this is being
 * watched by somebody learning the system rather than revising it.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync, existsSync, statSync } from "node:fs";
import { join } from "node:path";

import { NARRATION } from "./lib/narration.mjs";

const OUT = process.argv.slice(2).find((a) => !a.startsWith("--")) ?? "narration";
const VOICE = "Microsoft Hazel Desktop";
// SAPI rate runs -10 to +10. Default (0) gallops for somebody learning; -1 was
// clear but pushed the finished video past twenty minutes. Adjustable so the
// length can be measured rather than guessed.
const rateIdx = process.argv.indexOf("--rate");
const RATE = rateIdx >= 0 ? Number(process.argv[rateIdx + 1]) : -1;

mkdirSync(OUT, { recursive: true });

/** Duration of a PCM wav, read from its header rather than shelling to ffprobe. */
function wavSeconds(path) {
  const { size } = statSync(path);
  // 44-byte canonical header, 22050 Hz, mono, 16-bit → 44100 bytes per second.
  return Math.max(0, (size - 44) / 44100);
}

const manifest = [];
console.log(`\n# Narration — ${VOICE}\n`);

for (const scene of NARRATION) {
  const file = join(OUT, `${scene.key}.wav`);

  // PowerShell rather than a library: System.Speech is part of Windows and
  // needs nothing installed. The text is passed through a temporary file
  // because quoting a paragraph containing apostrophes through a shell
  // argument is a losing game.
  const textFile = join(OUT, `${scene.key}.txt`);
  writeFileSync(textFile, scene.text, "utf8");

  const ps = [
    "Add-Type -AssemblyName System.Speech;",
    "$s = New-Object System.Speech.Synthesis.SpeechSynthesizer;",
    `$s.SelectVoice('${VOICE}');`,
    `$s.Rate = ${RATE};`,
    `$s.SetOutputToWaveFile('${file.replace(/\\/g, "\\\\")}');`,
    `$s.Speak([IO.File]::ReadAllText('${textFile.replace(/\\/g, "\\\\")}'));`,
    "$s.Dispose();",
  ].join(" ");

  execFileSync("powershell", ["-NoProfile", "-Command", ps], { stdio: "pipe" });

  if (!existsSync(file)) {
    console.error(`  FAIL  ${scene.key}`);
    process.exitCode = 1;
    continue;
  }
  const seconds = wavSeconds(file);
  manifest.push({ key: scene.key, seconds: Number(seconds.toFixed(2)), file });
  console.log(`  ${scene.key.padEnd(18)} ${seconds.toFixed(1).padStart(5)}s`);
}

const total = manifest.reduce((s, m) => s + m.seconds, 0);
writeFileSync(
  join(OUT, "manifest.json"),
  JSON.stringify({ voice: VOICE, rate: RATE, totalSeconds: total, scenes: manifest }, null, 1),
  "utf8",
);

const mins = Math.floor(total / 60);
const secs = Math.round(total % 60);
console.log(`\n  ${manifest.length} lines, ${mins}m ${secs}s of speech`);
console.log(`  manifest: ${join(OUT, "manifest.json")}\n`);
