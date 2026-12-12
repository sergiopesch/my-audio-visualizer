import path from "node:path";
import { expect, test, type Page, type Route } from "@playwright/test";

const fixture = path.resolve("output/science-fixtures/motif-a-b-a-c.wav");
const cors = { "access-control-allow-origin": "*" };
const audioResponse = { path: fixture, contentType: "audio/wav", headers: cors };

function library(page: Page) {
  return page.getByRole("dialog", { name: "Track library" });
}

async function submitLink(page: Page, url: string) {
  await page.getByRole("button", { name: "Paste link" }).click();
  const dialog = library(page);
  const input = dialog.getByRole("textbox", { name: "Audio link" });
  await expect(input).toBeFocused();
  await input.fill(url);
  await dialog.getByRole("button", { name: "Visualize", exact: true }).click();
}

async function expectPlayback(page: Page, provenance: "library-track" | "linked-track") {
  await expect(library(page)).toBeHidden();
  const stage = page.locator("canvas.stage-canvas");
  await expect(stage).toHaveAttribute("data-source-provenance", provenance);
  await expect(stage).toHaveAttribute("data-analysis-source", "measured");
  await expect(stage).toHaveAttribute("data-prism", "true");
  await expect(page.getByRole("button", { name: "Pause audio", exact: true })).toBeVisible();
  await expect.poll(() =>
    page.locator("audio").evaluate((audio: HTMLAudioElement) => audio.currentTime),
  ).toBeGreaterThan(0);
}

async function loadLocalTrack(page: Page) {
  await page.locator('input[type="file"]').setInputFiles(fixture);
  await expect(page.locator("canvas.stage-canvas")).toHaveAttribute("data-source-provenance", "user-source");
  const audio = page.locator("audio");
  await expect(audio).toHaveAttribute("src", /^blob:/);
  return audio.evaluate((element: HTMLAudioElement) => element.src);
}

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("canvas.stage-canvas")).toHaveAttribute("data-renderer", /^(webgl2|canvas2d)$/);
});

test("library navigation preserves keyboard focus and returns to the launcher", async ({ page }) => {
  const tracks = page.getByRole("button", { name: "Tracks", exact: true });
  const dialog = library(page);
  const references = dialog.getByRole("button", { name: "Reference signals" });
  await tracks.press("Enter");
  await references.press("Enter");
  await expect(dialog.getByRole("button", { name: "Back to tracks" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(references).toBeFocused();
  await dialog.getByRole("button", { name: "Close", exact: true }).press("Enter");
  await expect(tracks).toBeFocused();

  await submitLink(page, "invalid");
  await expect(dialog.getByRole("alert")).toBeVisible();
  await expect(dialog.getByRole("textbox", { name: "Audio link" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Paste link" })).toBeFocused();
});

test.describe("mobile track library", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test("one tap plays a track with its scene and Prism can be toggled on stage", async ({ page }) => {
    const tracks = page.getByRole("button", { name: "Tracks", exact: true });
    const stage = page.locator("canvas.stage-canvas");
    const dialog = library(page);
    await tracks.tap();
    await expect(dialog).toBeVisible();
    for (const title of ["Undertow", "Ember", "Afterimage", "Switchyard", "Icefall"]) {
      await expect(dialog.getByRole("button", { name: `Play ${title}` })).toBeEnabled();
    }
    expect(await dialog.evaluate((node) => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1);
    await dialog.getByRole("button", { name: "Play Undertow" }).tap();
    await expectPlayback(page, "library-track");
    await expect(stage).toHaveAttribute("data-scene", "field");

    const prism = page.getByRole("button", { name: "Prism", exact: true });
    await prism.tap();
    await expect(stage).toHaveAttribute("data-prism", "false");
    await prism.tap();
    await expect(stage).toHaveAttribute("data-prism", "true");

    const firstTrack = await page.locator("audio").getAttribute("src");
    await tracks.tap();
    await dialog.getByRole("button", { name: "Play Icefall" }).tap();
    await expectPlayback(page, "library-track");
    await expect(stage).toHaveAttribute("data-scene", "trace");
    await expect(page.locator("audio")).not.toHaveJSProperty("src", firstTrack);
  });
});

test("a direct audio link plays the downloaded WAV with Prism and scene sequencing", async ({ page }) => {
  const url = "https://audio.example.test/recording.wav";
  await page.route(url, (route) => route.fulfill(audioResponse));
  await submitLink(page, url);
  await expectPlayback(page, "linked-track");
  await expect(page.locator("i.scene-cue")).not.toHaveCount(0);
});

test("a web page instead of audio shows an inline error and leaves the previous track intact", async ({ page }) => {
  const original = await loadLocalTrack(page);
  const url = "https://audio.example.test/player";
  await page.route(url, (route) => route.fulfill({
    headers: cors,
    contentType: "text/html",
    body: "<!doctype html><title>Audio player</title>",
  }));
  await submitLink(page, url);
  await expect(library(page).getByRole("alert")).toContainText(/web page|direct audio/i);
  await expect(page.locator("audio")).toHaveJSProperty("src", original);
  await expect(page.locator("canvas.stage-canvas")).toHaveAttribute("data-source-provenance", "user-source");
});

test("cancelling an in-flight download aborts the request and keeps the original audio", async ({ page }) => {
  const original = await loadLocalTrack(page);
  const url = "https://audio.example.test/slow.wav";
  // Hold the response until the user has cancelled, independent of machine speed.
  const pending = Promise.withResolvers<Route>();
  await page.route(url, (route) => pending.resolve(route));
  await submitLink(page, url);
  const route = await pending.promise;
  await library(page).getByRole("button", { name: "Cancel", exact: true }).click();
  await route.fulfill(audioResponse);
  expect(await route.request().response()).toBeNull();
  await expect(page.locator("audio")).toHaveJSProperty("src", original);
  await expect(page.locator("canvas.stage-canvas")).toHaveAttribute("data-source-provenance", "user-source");
});

test("pasting a direct link only contacts the host after confirmation", async ({ page }) => {
  const url = "https://audio.example.test/private.wav?signature=test-only";
  let requests = 0;
  await page.route(url, route => {
    requests++;
    return route.fulfill(audioResponse);
  });
  await page.evaluate(value => {
    const data = new DataTransfer();
    data.setData("text/plain", value);
    window.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data }));
  }, url);
  const input = library(page).getByRole("textbox", { name: "Audio link" });
  await expect(input).toBeFocused();
  await expect(input).toHaveValue(url);
  expect(requests).toBe(0);
  await input.press("Enter");
  await expectPlayback(page, "linked-track");
  expect(requests).toBe(1);
  await expect(page.locator(".track-button")).toContainText("private.wav");
  await expect(page.getByRole("main")).not.toContainText("signature");
  await page.getByRole("button", { name: "Paste link" }).click();
  await expect(input).toHaveValue("");
});
