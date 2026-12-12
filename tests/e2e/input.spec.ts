import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { enableCanvas2dFallback } from "./support";

interface TestInputs {
  microphone?: MediaStreamTrack;
  system?: MediaStreamTrack;
  video?: MediaStreamTrack;
  grantDisplay?: () => void;
}

declare global {
  interface Window {
    testInputs: TestInputs;
  }
}

// Simulate the two permission prompts. Chromium supplies the Web Audio
// graph, streams, tracks, analyser, canvas capture and MediaRecorder.
async function openStudio(page: Page, scenario: "normal" | "errors" | "delayed" = "normal") {
  await enableCanvas2dFallback(page);
  await page.addInitScript((mode) => {
    const inputs: TestInputs = {};
    window.testInputs = inputs;
    let context: AudioContext;
    async function tone(frequency: number) {
      context ??= new AudioContext();
      await context.resume();
      const oscillator = context.createOscillator();
      oscillator.frequency.value = frequency;
      const output = context.createMediaStreamDestination();
      oscillator.connect(output);
      oscillator.start();
      return output.stream.getAudioTracks()[0];
    }
    Object.assign(navigator.mediaDevices, {
      async getUserMedia() {
        if (mode === "errors") throw new DOMException("Permission denied", "NotAllowedError");
        inputs.microphone = await tone(375);
        return new MediaStream([inputs.microphone]);
      },
      async getDisplayMedia() {
        if (mode === "delayed") {
          await new Promise<void>((resolve) => { inputs.grantDisplay = resolve; });
        }
        const canvas = document.createElement("canvas");
        inputs.video = canvas.captureStream(1).getVideoTracks()[0];
        if (mode === "errors") return new MediaStream([inputs.video]);
        inputs.system = await tone(6000);
        return new MediaStream([inputs.video, inputs.system]);
      },
    });
  }, scenario);
  await page.goto("/");
  await expect(page.locator("canvas.stage-canvas")).toHaveAttribute("data-analysis-source", "synthetic-preview");
}

async function expectTone(page: Page, frequency: number) {
  const stage = page.locator("canvas.stage-canvas");
  await expect(stage).toHaveAttribute("data-analysis-source", "measured");
  await expect.poll(async () => {
    const centroid = Number(await stage.getAttribute("data-centroid-hz"));
    return Math.abs(centroid - frequency);
  }).toBeLessThan(80);
}

test("microphone pause mutes the input, resume restores analysis and End capture releases it", async ({ page }) => {
  await openStudio(page);
  await page.getByRole("button", { name: "Use microphone" }).click();
  await expectTone(page, 375);
  await expect(page.getByRole("button", { name: "Sequence", exact: true })).toBeDisabled();
  await expect(page.getByRole("slider", { name: "Playback position" })).toHaveCount(0);
  const track = await page.evaluateHandle(() => window.testInputs.microphone!);
  await page.getByRole("button", { name: "Pause audio" }).click();
  expect(await track.evaluate((mic) => [mic.readyState, mic.enabled])).toEqual(["live", false]);

  const stage = page.locator("canvas.stage-canvas");
  const pausedAt = Number(await stage.getAttribute("data-analysis-sequence"));
  await page.getByRole("button", { name: "Play audio" }).click();
  await expect.poll(() => track.evaluate((mic) => mic.enabled)).toBe(true);
  await expect.poll(async () => Number(await stage.getAttribute("data-analysis-sequence"))).toBeGreaterThan(pausedAt);
  await expectTone(page, 375);
  await page.getByRole("button", { name: "End capture" }).click();
  await expect(stage).toHaveAttribute("data-analysis-source", "synthetic-preview");
  expect(await track.evaluate((mic) => mic.readyState)).toBe("ended");
  await expect(page.getByRole("slider", { name: "Playback position" })).toBeVisible();
});

test("system capture drops the display video and preserves a recording when sharing ends", async ({ page }) => {
  await openStudio(page);
  await page.getByRole("button", { name: "Use microphone" }).click();
  await expectTone(page, 375);
  await page.getByRole("button", { name: "Share system audio" }).click();
  await expectTone(page, 6000);
  expect(await page.evaluate(() => {
    const { microphone, system, video } = window.testInputs;
    return { microphone: microphone?.readyState, system: system?.readyState, video: video?.readyState };
  })).toEqual({ microphone: "ended", system: "live", video: "ended" });

  await page.getByRole("button", { name: "Capture image or video" }).click();
  await page.getByRole("button", { name: /Render video with audio/ }).click();
  const dialog = page.getByRole("dialog", { name: "Render the performance" });
  await dialog.getByRole("button", { name: "Start render" }).click();
  await expect(dialog.locator("time")).toHaveText(/^(?!00:00)\d+:\d+$/);
  await page.evaluate(() => {
    const track = window.testInputs.system!;
    // stop() alone doesn't dispatch the event sent by the browser's Stop sharing UI.
    track.stop();
    track.dispatchEvent(new Event("ended"));
  });
  await expect(dialog.getByRole("status")).toContainText(/live input ended/i);
  await expect(dialog.getByRole("link", { name: /Download/i })).toHaveAttribute("href", /^blob:/);
  await expect.poll(() => dialog.locator("video").evaluate((video: HTMLVideoElement) => video.videoWidth))
    .toBeGreaterThan(0);
  await expect(dialog.getByRole("button", { name: "Render another" })).toHaveCount(0);
  await dialog.getByRole("button", { name: "Close export dialog" }).click();
  await expect(page.locator("canvas.stage-canvas")).toHaveAttribute("data-analysis-source", "synthetic-preview");
  await expect(page.getByRole("button", { name: "End capture" })).toHaveCount(0);
});

test("permission denial and video-only sharing retain a playable file and release unused video", async ({ page }) => {
  await openStudio(page, "errors");
  const audio = page.locator("audio");
  await page.locator('input[type="file"]').setInputFiles(path.resolve("output/science-fixtures/tone-375hz-rms025.wav"));
  await expect(audio).toHaveAttribute("src", /^blob:/);
  const original = await audio.getAttribute("src");
  const alert = page.getByRole("main").getByRole("alert");
  await page.getByRole("button", { name: "Use microphone" }).click();
  await expect(alert).toContainText(/microphone access.*denied/i);
  await page.getByRole("button", { name: "Dismiss error" }).click();
  await expect(alert).toHaveCount(0);

  await page.getByRole("button", { name: "Share system audio" }).click();
  await expect(alert).toContainText(/no audio was shared/i);
  expect(await page.evaluate(() => window.testInputs.video?.readyState)).toBe("ended");
  await expect(audio).toHaveJSProperty("src", original);
  await page.getByRole("button", { name: "Play audio" }).click();
  await expectTone(page, 375);
  await expect(alert).toHaveCount(0);
});

test("ending capture while the share picker is open releases a late permission grant", async ({ page }) => {
  await openStudio(page, "delayed");
  await page.getByRole("button", { name: "Use microphone" }).click();
  await expectTone(page, 375);
  await page.getByRole("button", { name: "Share system audio" }).click();
  await expect(page.getByRole("button", { name: "Use microphone" })).toBeDisabled();
  await page.getByRole("button", { name: "End capture" }).click();
  await page.evaluate(() => window.testInputs.grantDisplay!());
  await expect.poll(() => page.evaluate(() => {
    const { microphone, system, video } = window.testInputs;
    return [microphone?.readyState, system?.readyState, video?.readyState];
  })).toEqual(["ended", "ended", "ended"]);
  await expect(page.locator("canvas.stage-canvas")).toHaveAttribute("data-analysis-source", "synthetic-preview");
  await expect(page.getByRole("button", { name: "Use microphone" })).toBeEnabled();
});
