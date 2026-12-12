import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import {
  SAMPLE_RATE,
  SCIENCE_FIXTURES,
  encodeScienceFixture,
} from "../src/lib/audio/fixtures.mjs";

const DEFAULT_OUTPUT = "output/science-fixtures";
const CHECK_MODE = process.argv.includes("--check");
const outputArgument = process.argv.slice(2).find((argument) => argument !== "--check");
const outputDirectory = CHECK_MODE
  ? mkdtempSync(join(tmpdir(), "av01-science-fixtures-"))
  : resolve(outputArgument ?? DEFAULT_OUTPUT);
const fixtures = [];

mkdirSync(outputDirectory, { recursive: true });

for (const [name, fixture] of Object.entries(SCIENCE_FIXTURES)) {
  const wav = new Uint8Array(encodeScienceFixture(name));
  const fileName = `${name}.wav`;
  writeFileSync(resolve(outputDirectory, fileName), wav);
  fixtures.push({
    file: fileName,
    sha256: createHash("sha256").update(wav).digest("hex"),
    sampleRate: SAMPLE_RATE,
    channels: 1,
    sampleFormat: "PCM16LE",
    durationSeconds: fixture.durationSeconds,
    specification: fixture.specification,
    expected: fixture.expected,
  });
}

const manifest = {
  schemaVersion: 1,
  generator: "scripts/generate-science-fixtures.mjs",
  deterministic: true,
  purpose: "Browser-path demonstration evidence; numerical unit tests remain the signal-analysis oracle.",
  fixtures,
};
writeFileSync(
  resolve(outputDirectory, "manifest.json"),
  `${JSON.stringify(manifest, null, 2)}\n`,
);

if (CHECK_MODE) {
  const validation = readFileSync(resolve("docs/VALIDATION.md"), "utf8");
  const problems = [];
  for (const fixture of fixtures) {
    const escapedFile = fixture.file.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const documented = validation.match(
      new RegExp("\\| `" + escapedFile + "` \\| `([a-f0-9]{64})` \\|"),
    )?.[1];
    if (!documented) problems.push(`${fixture.file}: missing from docs/VALIDATION.md`);
    else if (documented !== fixture.sha256) {
      problems.push(`${fixture.file}: generated ${fixture.sha256}, documented ${documented}`);
    }
  }
  rmSync(outputDirectory, { recursive: true, force: true });
  if (problems.length > 0) {
    throw new Error(`Science fixture verification failed:\n${problems.join("\n")}`);
  }
  console.log(`Verified ${fixtures.length} deterministic fixture hashes against docs/VALIDATION.md`);
} else {
  console.log(`Generated ${fixtures.length} deterministic fixtures in ${outputDirectory}`);
}
