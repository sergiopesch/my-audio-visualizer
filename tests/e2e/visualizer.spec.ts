import path from "node:path";
import { readFileSync } from "node:fs";

import { expect, test, type Page } from "@playwright/test";
import { enableCanvas2dFallback } from "./support";

const FIXTURE_DIRECTORY = path.resolve("output/science-fixtures");

function captureRuntimeFailures(page: Page): string[] {
  const failures: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") failures.push(`console: ${message.text()}`);
  });
  page.on("pageerror", (error) => failures.push(`page: ${error.message}`));
  return failures;
}

async function openFixture(page: Page, fileName: string): Promise<void> {
  await expect(page.locator("canvas.stage-canvas")).toHaveAttribute(
    "data-renderer",
    /^(webgl2|canvas2d)$/,
  );
  await page.locator('input[type="file"]').setInputFiles(path.join(FIXTURE_DIRECTORY, fileName));
  await expect(page.getByText(fileName, { exact: true }).first()).toBeVisible();
}

async function switchToAnalysisView(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Visual settings" }).click();
  await page.getByRole("button", { name: "Analysis", exact: true }).click();
  await expect(page.locator("canvas.stage-canvas")).toHaveAttribute("data-presentation", "analysis");
  await page.keyboard.press("Escape");
}

interface PigmentStats {
  renderer: string;
  coloredPixels: number;
  ratioViolations: number;
  maxGreenDeviation: number;
}

async function readCanvasPigmentStats(page: Page): Promise<PigmentStats> {
  return page.evaluate(
    () =>
      new Promise<PigmentStats>((resolve, reject) => {
        requestAnimationFrame(() => {
          const canvas = document.querySelector<HTMLCanvasElement>("canvas.stage-canvas");
          if (!canvas) {
            reject(new Error("Missing visualizer canvas."));
            return;
          }

          const renderer = canvas.dataset.renderer ?? "unknown";
          let pixels: Uint8Array | Uint8ClampedArray;
          if (renderer === "webgl2") {
            const context = canvas.getContext("webgl2");
            if (!context) {
              reject(new Error("Missing active WebGL 2 context."));
              return;
            }
            pixels = new Uint8Array(canvas.width * canvas.height * 4);
            context.readPixels(
              0,
              0,
              canvas.width,
              canvas.height,
              context.RGBA,
              context.UNSIGNED_BYTE,
              pixels,
            );
          } else {
            const context = canvas.getContext("2d");
            if (!context) {
              reject(new Error("Missing active Canvas 2D context."));
              return;
            }
            pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
          }

          const electricGreenRatio = 140 / 255;
          const tolerance = 4;
          let coloredPixels = 0;
          let ratioViolations = 0;
          let maxGreenDeviation = 0;

          for (let offset = 0; offset < pixels.length; offset += 4) {
            const red = pixels[offset];
            const green = pixels[offset + 1];
            const blue = pixels[offset + 2];
            if (Math.max(red, green, blue) <= tolerance) continue;

            coloredPixels += 1;
            const expectedGreen = red + (blue - red) * electricGreenRatio;
            const greenDeviation = Math.abs(green - expectedGreen);
            maxGreenDeviation = Math.max(maxGreenDeviation, greenDeviation);
            if (red > green + tolerance || green > blue + tolerance || greenDeviation > tolerance) {
              ratioViolations += 1;
            }
          }

          resolve({ renderer, coloredPixels, ratioViolations, maxGreenDeviation });
        });
      }),
  );
}

test("the stage starts silently with an interactive preview and five responsive scenes", async ({
  page,
}) => {
  const failures = captureRuntimeFailures(page);
  await page.goto("/");

  await expect(page).toHaveTitle("AV/01 — Audio Visualizer");
  await expect(page.getByRole("heading", { name: /Auditory Field/ })).toBeVisible();
  await expect(page.getByText("Blue Hour", { exact: true })).toBeVisible();
  await expect(page.getByRole("radio")).toHaveCount(5);
  expect(await page.locator("audio").evaluate((node: HTMLAudioElement) => node.paused)).toBe(true);
  await expect(page.locator('[data-brand-mark="av01-signal"]')).toHaveCount(1);

  const stage = page.locator("canvas.stage-canvas");
  await expect(stage).toHaveAttribute("data-analysis-source", "synthetic-preview");
  await expect(stage).toHaveAttribute("data-renderer", "webgl2");

  const webglPigments = await readCanvasPigmentStats(page);
  expect(webglPigments.renderer).toBe("webgl2");
  expect(webglPigments.coloredPixels).toBeGreaterThan(100);
  expect(webglPigments.ratioViolations).toBe(0);
  expect(webglPigments.maxGreenDeviation).toBeLessThanOrEqual(4);

  const opticalSystem = await page.evaluate(() => {
    const root = getComputedStyle(document.documentElement);
    const primaryAction = document.querySelector<HTMLElement>(".source-primary");
    const displayHeading = document.querySelector<HTMLElement>(".stage-heading h1");
    const eyebrow = document.querySelector<HTMLElement>(".stage-heading p");
    const mutedCopy = document.querySelector<HTMLElement>(".track-button small");
    const actionStyle = primaryAction ? getComputedStyle(primaryAction) : null;
    return {
      black: root.getPropertyValue("--ink").trim(),
      white: root.getPropertyValue("--paper").trim(),
      electricBlue: root.getPropertyValue("--electric-blue").trim(),
      actionBackground: actionStyle?.backgroundColor,
      actionText: actionStyle?.color,
      actionRadius: actionStyle?.borderRadius,
      bodyFont: getComputedStyle(document.body).fontFamily,
      displayFont: displayHeading ? getComputedStyle(displayHeading).fontFamily : "",
      eyebrowText: eyebrow ? getComputedStyle(eyebrow).color : "",
      mutedText: mutedCopy ? getComputedStyle(mutedCopy).color : "",
    };
  });
  expect(opticalSystem).toMatchObject({
    black: "#000000",
    white: "#ffffff",
    electricBlue: "#008cff",
    actionBackground: "rgb(0, 140, 255)",
    actionText: "rgb(0, 0, 0)",
    actionRadius: "6px",
    eyebrowText: "rgba(255, 255, 255, 0.72)",
    mutedText: "rgba(255, 255, 255, 0.72)",
  });
  expect(opticalSystem.bodyFont).toContain("DM Mono");
  expect(opticalSystem.displayFont).toContain("Unbounded");

  await page.getByRole("button", { name: "Pause demo visualization" }).click();
  await expect(page.getByRole("button", { name: "Play demo visualization" })).toBeVisible();

  await page.setViewportSize({ width: 390, height: 844 });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);

  await page.getByRole("button", { name: /Change audio source/ }).click();
  await page.getByRole("button", { name: "Reference signals" }).click();
  await page
    .getByRole("button", {
      name: "Open A–B–A–C sequence in Recurrence Atlas",
    })
    .click();
  await expect(stage).toHaveAttribute("data-scene", "contour");
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  const activeScenePosition = await page.evaluate(() => {
    const rail = document.querySelector(".scene-list");
    const active = document.querySelector(".scene-button.is-active");
    if (!rail || !active) return null;
    const railRect = rail.getBoundingClientRect();
    const activeRect = active.getBoundingClientRect();
    return {
      railLeft: railRect.left,
      railRight: railRect.right,
      activeLeft: activeRect.left,
      activeRight: activeRect.right,
    };
  });
  expect(activeScenePosition).not.toBeNull();
  expect(activeScenePosition!.activeLeft).toBeGreaterThanOrEqual(activeScenePosition!.railLeft);
  expect(activeScenePosition!.activeRight).toBeLessThanOrEqual(activeScenePosition!.railRight);
  expect(failures).toEqual([]);
});

test("built-in references use the measured path with explicit provenance", async ({ page }) => {
  const failures = captureRuntimeFailures(page);
  await page.goto("/");

  await page.getByRole("button", { name: /Change audio source/ }).click();
  await page.getByRole("button", { name: "Reference signals" }).click();
  await page
    .getByRole("button", {
      name: "Open Low / high tone in Auditory Field",
    })
    .click();

  const stage = page.locator("canvas.stage-canvas");
  await expect(stage).toHaveAttribute("data-scene", "field");
  await expect(stage).toHaveAttribute("data-analysis-source", "measured");
  await expect(stage).toHaveAttribute("data-source-provenance", "built-in-reference");
  await expect(page.getByText("Built-in reference", { exact: true })).toBeVisible();
  await expect(stage).toHaveAttribute("data-presentation", "analysis");
  await page.getByRole("button", { name: "About this scene" }).click();
  await expect(page.getByRole("heading", { name: "Low / high tone" })).toBeVisible();
  await expect(page.locator('[data-brand-mark="av01-signal"]')).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute("content", "#000000");

  await page.getByRole("button", { name: "Play audio" }).click();
  await expect
    .poll(async () => Number(await stage.getAttribute("data-analysis-sequence")))
    .toBeGreaterThan(2);

  await page.getByRole("button", { name: /Change audio source/ }).click();
  await page.getByRole("button", { name: "Play Blue Hour" }).click();
  await expect(stage).toHaveAttribute("data-source-provenance", "demo-track");
  await expect(stage).toHaveAttribute("data-analysis-source", "measured");
  await expect(page.getByRole("button", { name: "Pause audio" })).toBeVisible();

  // A user file that happens to share the generated filename must not inherit
  // built-in provenance from its name.
  await page.locator('input[type="file"]').setInputFiles({
    name: "reference-01-low-high-spectrum.wav",
    mimeType: "audio/wav",
    buffer: readFileSync(path.join(FIXTURE_DIRECTORY, "tone-375hz-rms025.wav")),
  });
  await expect(stage).toHaveAttribute("data-source-provenance", "user-source");
  await expect(page.getByText("Built-in reference", { exact: true })).toHaveCount(0);
  expect(failures).toEqual([]);
});

test("measured frames remain complete and controls keep native keyboard behavior", async ({ page }) => {
  const failures = captureRuntimeFailures(page);
  await page.goto("/");
  await openFixture(page, "tone-375hz-rms025.wav");

  const stage = page.locator("canvas.stage-canvas");
  const orbit = page.getByRole("radio", { name: "Tonal Orbit" });
  await orbit.focus();
  await page.keyboard.press("Space");
  await expect(stage).toHaveAttribute("data-scene", "orbit");
  await expect(page.getByRole("button", { name: "Play audio" })).toBeVisible();

  await page.keyboard.press("ArrowRight");
  await expect(stage).toHaveAttribute("data-scene", "trace");
  await expect(page.getByRole("radio", { name: "Temporal Scope" })).toBeFocused();

  await page.getByRole("button", { name: "Visual settings" }).click();
  await page.getByRole("button", { name: "Analysis", exact: true }).click();
  await expect(stage).toHaveAttribute("data-presentation", "analysis");
  const landscape = page.getByRole("radio", { name: "16:9" });
  await landscape.focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("radio", { name: "1:1" })).toBeChecked();
  await expect(page.getByRole("radio", { name: "1:1" })).toBeFocused();
  await expect(page.getByRole("radio", { name: "1:1" })).toHaveCSS("border-top-width", "2px");

  await landscape.click();
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 390, height: 844 });
  const layout = await page.evaluate(() => {
    const canvas = document.querySelector<HTMLCanvasElement>("canvas.stage-canvas");
    const studioStage = document.querySelector<HTMLElement>(".studio-stage");
    const transport = document.querySelector<HTMLElement>(".transport-bar");
    const rail = document.querySelector<HTMLElement>(".scene-rail");
    if (!canvas || !studioStage || !transport || !rail) return null;
    const canvasBounds = canvas.getBoundingClientRect();
    return {
      objectFit: getComputedStyle(canvas).objectFit,
      displayedRatio: canvasBounds.width / canvasBounds.height,
      intrinsicRatio: canvas.width / canvas.height,
      transportTop: transport.getBoundingClientRect().top,
      railTop: rail.getBoundingClientRect().top,
    };
  });
  expect(layout).not.toBeNull();
  expect(layout?.objectFit).toBe("contain");
  expect(Math.abs((layout?.displayedRatio ?? 0) - 16 / 9)).toBeLessThan(0.02);
  expect(layout?.intrinsicRatio).toBeCloseTo(16 / 9, 2);
  expect(layout?.transportTop).toBeLessThan(layout?.railTop ?? 0);
  expect(failures).toEqual([]);
});

test("sustained tone remains spectral evidence, never a periodicity claim", async ({ page }) => {
  const failures = captureRuntimeFailures(page);
  await enableCanvas2dFallback(page);
  await page.goto("/");
  await openFixture(page, "tone-6000hz-rms025.wav");
  await switchToAnalysisView(page);

  const stage = page.locator("canvas.stage-canvas");
  await expect(stage).toHaveAttribute("data-renderer", "canvas2d");
  await page.getByRole("radio", { name: "Rhythm Lattice" }).click();
  await page.getByRole("button", { name: "Play audio" }).click();
  await expect
    .poll(async () => Number(await stage.getAttribute("data-analysis-sequence")), { timeout: 5_000 })
    .toBeGreaterThan(125);

  const centroid = Number(await stage.getAttribute("data-centroid-hz"));
  const candidates = Number(await stage.getAttribute("data-transient-candidate-count"));
  expect(centroid).toBeGreaterThan(5_900);
  expect(centroid).toBeLessThan(6_100);
  expect(candidates).toBeLessThanOrEqual(1);
  await expect(stage).toHaveAttribute("data-periodicity-bpm", "0.00");
  await expect(stage).toHaveAttribute("data-periodicity-evidence", "0.0000");

  await page.getByRole("radio", { name: "Auditory Field" }).click();
  const canvasPigments = await readCanvasPigmentStats(page);
  expect(canvasPigments.renderer).toBe("canvas2d");
  expect(canvasPigments.coloredPixels).toBeGreaterThan(100);
  expect(canvasPigments.ratioViolations).toBe(0);
  expect(canvasPigments.maxGreenDeviation).toBeLessThanOrEqual(4);
  await page.getByRole("radio", { name: "Rhythm Lattice" }).click();

  const scenes = [
    ["Auditory Field", "field", "AV01-SCI-001"],
    ["Tonal Orbit", "orbit", "AV01-SCI-002"],
    ["Temporal Scope", "trace", "AV01-SCI-003"],
    ["Rhythm Lattice", "lattice", "AV01-SCI-004"],
    ["Recurrence Atlas", "contour", "AV01-SCI-005"],
  ] as const;
  for (const [label, scene, claimId] of scenes) {
    await page.getByRole("radio", { name: label }).click();
    await expect(stage).toHaveAttribute("data-scene", scene);
    await page.getByRole("button", { name: "About this scene" }).click();
    await expect(page.getByText(claimId, { exact: true })).toBeVisible();
    await page.keyboard.press("Escape");
  }

  await page.getByRole("button", { name: /Change audio source/ }).click();
  await page.getByRole("button", { name: "Stop audio" }).click();
  await expect(stage).toHaveAttribute("data-analysis-sequence", "0");
  await expect(stage).toHaveAttribute("data-transient-candidate-count", "0");
  expect(failures).toEqual([]);
});

test("periodic transients separate from the matched aperiodic control", async ({ page }, testInfo) => {
  const failures = captureRuntimeFailures(page);
  await enableCanvas2dFallback(page);
  await page.goto("/");
  await openFixture(page, "pulses-120bpm-equivalent.wav");
  await switchToAnalysisView(page);
  await page.getByRole("radio", { name: "Rhythm Lattice" }).click();
  await page.getByRole("button", { name: "Play audio" }).click();

  const stage = page.locator("canvas.stage-canvas");
  await expect(stage).toHaveAttribute("data-renderer", "canvas2d");
  await expect
    .poll(async () => Number(await stage.getAttribute("data-analysis-sequence")), { timeout: 8_000, intervals: [200] })
    .toBeGreaterThan(340);
  const periodicBpm = Number(await stage.getAttribute("data-periodicity-bpm"));
  const periodicEvidence = Number(await stage.getAttribute("data-periodicity-evidence"));
  const periodicCandidates = Number(await stage.getAttribute("data-transient-candidate-count"));
  expect(periodicBpm).toBeGreaterThan(115);
  expect(periodicBpm).toBeLessThan(125);
  expect(periodicEvidence).toBeGreaterThan(0.65);
  expect(periodicCandidates).toBeGreaterThanOrEqual(12);

  await openFixture(page, "pulses-aperiodic-control.wav");
  await page.getByRole("button", { name: "Play audio" }).click();
  await expect
    .poll(async () => Number(await stage.getAttribute("data-analysis-sequence")), { timeout: 8_000, intervals: [200] })
    .toBeGreaterThan(340);
  const aperiodicEvidence = Number(await stage.getAttribute("data-periodicity-evidence"));
  expect(aperiodicEvidence).toBeLessThan(periodicEvidence * 0.75);
  await testInfo.attach("rhythm-readout.json", {
    body: JSON.stringify(
      { periodicBpm, periodicEvidence, periodicCandidates, aperiodicEvidence },
      null,
      2,
    ),
    contentType: "application/json",
  });
  expect(failures).toEqual([]);
});

test("Blue Hour follows the playhead, and manual scene selection takes control", async ({ page }) => {
  const failures = captureRuntimeFailures(page);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const canvas = page.locator("canvas.stage-canvas");
  await expect(page.getByRole("button", { name: "Play demo visualization" })).toBeVisible();
  await page.getByRole("button", { name: "Visual settings" }).click();
  await page.getByRole("switch", { name: "Sequence scenes" }).click();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Play audio" }).click();
  await expect(canvas).toHaveAttribute("data-source-provenance", "demo-track");
  await expect(canvas).toHaveAttribute("data-analysis-source", "measured");
  await expect
    .poll(async () => Number(await canvas.getAttribute("data-peak-linear")))
    .toBeGreaterThan(0.01);
  await page.getByRole("button", { name: "Pause audio" }).click();
  await page.getByRole("button", { name: "Loop track" }).click();
  await page.getByRole("button", { name: "Mute" }).click();
  await expect(page.getByRole("slider", { name: "Playback volume" })).toHaveValue("0");
  const seek = page.getByRole("slider", { name: "Playback position" });
  await seek.press("Home");
  await seek.press("PageUp");
  await expect(canvas).toHaveAttribute("data-scene", "orbit");
  await seek.press("PageUp");
  await expect(canvas).toHaveAttribute("data-scene", "lattice");
  await page.getByRole("radio", { name: "Temporal Scope" }).click();
  await seek.press("Home");
  await expect(canvas).toHaveAttribute("data-scene", "trace");
  await expect(page.getByRole("radio", { name: "Temporal Scope" })).toBeChecked();
  expect(failures).toEqual([]);
});

test("Second Cut opens the editable film score directly from the track menu", async ({ page }) => {
  const failures = captureRuntimeFailures(page);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await page.getByRole("button", { name: /Change audio source/ }).click();
  await page.getByRole("button", { name: /Blue Hour · Second Cut/ }).click();
  const editor = page.getByRole("region", { name: "Scene sequence editor" });
  await expect(editor.getByRole("button", { name: /^Cue / })).toHaveCount(8);
  await expect(editor.getByRole("switch", { name: "Play sequence" })).toBeChecked();
  await expect(page.getByRole("button", { name: "Play audio" })).toBeVisible();
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    editor.getByRole("button", { name: "Save score" }).click(),
  ]);
  expect(JSON.parse(readFileSync(await download.path(), "utf8"))).toEqual(
    JSON.parse(readFileSync("docs/Blue-Hour-Second-Cut.json", "utf8")),
  );
  await editor.getByRole("button", { name: /^Cue 7, Tonal Orbit, 0:40/ }).click();
  await page.getByRole("button", { name: "Play audio" }).click();
  const stage = page.locator(".stage-canvas");
  await expect(stage).toHaveAttribute("data-source-provenance", "demo-track");
  await expect(stage).toHaveAttribute("data-scene", "orbit");
  await expect(editor.getByRole("button", { name: /^Cue / })).toHaveCount(8);
  expect(failures).toEqual([]);
});

test("Compare lets listeners switch samples and inspect all five measured pairs", async ({ page }) => {
  const failures = captureRuntimeFailures(page);
  await page.goto("/");
  await page.getByRole("button", { name: "Compare signals" }).click();
  const dialog = page.getByRole("dialog", { name: "Compare signals" });
  await dialog.getByRole("button", { name: /Play A · 375 Hz/ }).click();
  await expect(dialog.getByRole("button", { name: /Pause A/ })).toBeVisible();
  await dialog.getByRole("button", { name: /Play B/ }).click();
  await expect(dialog.getByRole("button", { name: /Pause B/ })).toBeVisible();
  await expect(dialog.getByRole("button", { name: /Play A/ })).toBeVisible();
  for (const [label, observation] of [
    ["Spectrum", "375 → 6000 Hz"],
    ["Pitch class", "A → A"],
    ["Waveform", "0.00000 max. error"],
    ["Periodicity", "15 → 15"],
    ["Similarity", "1.00 → 0.00"],
  ]) {
    await dialog.getByRole("tab", { name: label }).click();
    await expect(dialog.getByText(observation)).toBeVisible();
    await expect(dialog.getByText("Within tolerance")).toHaveCount(2);
  }
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  expect(failures).toEqual([]);
});

test("Sequence edits a cue, restores a saved score and previews paused audio", async ({ page }) => {
  const failures = captureRuntimeFailures(page);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await page.getByRole("button", { name: "Sequence", exact: true }).click();
  const editor = page.getByRole("region", { name: "Scene sequence editor" });
  await editor.getByRole("button", { name: "Add cue" }).click();
  await expect(editor.getByRole("button", { name: /^Cue 2, Tonal Orbit, 0:05/ })).toBeVisible();
  await page.getByRole("radio", { name: "Rhythm Lattice" }).click();
  const handle = editor.getByRole("slider", { name: "Start of cue 2", exact: true });
  await handle.press("ArrowRight");
  await expect(handle).toHaveAttribute("aria-valuenow", "5.1");
  await editor.getByRole("button", { name: "Undo" }).click();
  await expect(handle).toHaveAttribute("aria-valuenow", "5");
  await editor.getByRole("button", { name: "Redo" }).click();
  await editor.getByRole("combobox", { name: "Fade" }).selectOption("1.5");

  const [file] = await Promise.all([
    page.waitForEvent("download"),
    editor.getByRole("button", { name: "Save score" }).click(),
  ]);
  const bytes = readFileSync(await file.path());
  const score = JSON.parse(bytes.toString());
  expect(score.cues).toHaveLength(7);
  expect(score.settings.transitionSeconds).toBe(1.5);
  expect(score.cues[1]).toEqual({ at: 5.1, scene: "lattice" });
  await editor.getByRole("button", { name: "Remove cue" }).click();
  const picker = editor.getByLabel("Score file");
  await picker.setInputFiles({ name: "bad.json", mimeType: "application/json", buffer: Buffer.from("{") });
  await expect(page.getByRole("main").getByRole("alert")).toContainText("not valid JSON");
  await picker.setInputFiles({ name: "test.json", mimeType: "application/json", buffer: bytes });
  await expect(page.getByRole("main").getByRole("alert")).toHaveCount(0);
  await editor.getByRole("button", { name: /^Cue 2, Rhythm Lattice/ }).click();
  const stage = page.locator(".stage-canvas");
  await expect(stage).toHaveAttribute("data-scene", "lattice");
  await expect(stage).toHaveAttribute("data-analysis-source", "cue-preview");
  await expect.poll(async () => Number(await stage.getAttribute("data-peak-linear"))).toBeGreaterThan(0);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(editor.getByRole("button", { name: "Save score" })).toBeInViewport();
  await page.getByRole("button", { name: "Close sequence editor" }).click();
  await expect(editor).toHaveCount(0);
  expect(failures).toEqual([]);
});

test("frame export cancels cleanly and produces a playable local film", async ({ page }) => {
  test.setTimeout(90_000);
  const failures = captureRuntimeFailures(page);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await enableCanvas2dFallback(page);
  await page.goto("/");
  await openFixture(page, "tone-375hz-rms025.wav");
  await page.getByRole("button", { name: "Capture image or video" }).click();
  await page.getByRole("switch", { name: "Sequence scenes" }).click();
  await page.getByRole("button", { name: /Render video with audio/ }).click();
  const dialog = page.getByRole("dialog", { name: "Render the performance" });
  await expect(dialog.getByRole("button", { name: "Frame by frame" })).toHaveAttribute("aria-pressed", "true");
  const start = dialog.getByRole("button", { name: /Start render/i });
  await start.click();
  await dialog.getByRole("button", { name: /Cancel/i }).click();
  await start.click();
  const video = dialog.locator("video");
  await expect(video).toBeVisible({ timeout: 60_000 });
  const metadata = await video.evaluate(async (element: HTMLVideoElement) => {
    element.muted = true;
    await element.play();
    return [element.videoWidth, element.videoHeight, element.duration];
  });
  expect(metadata.slice(0, 2)).toEqual([1280, 720]);
  expect(Math.abs(metadata[2] - 4)).toBeLessThan(0.05);
  const [file] = await Promise.all([
    page.waitForEvent("download"),
    dialog.getByRole("link", { name: /download webm/i }).click(),
  ]);
  expect(file.suggestedFilename()).toBe("tone-375hz-rms025-visual.webm");
  expect(failures).toEqual([]);
});
