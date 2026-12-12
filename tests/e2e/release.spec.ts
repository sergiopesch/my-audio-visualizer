import { expect, test } from "@playwright/test";

const production = "https://my-audio-visualizer-tz37.vercel.app/";
const onMain = process.env.GITHUB_REPOSITORY === "sergiopesch/my-audio-visualizer"
  && process.env.GITHUB_EVENT_NAME === "push"
  && process.env.GITHUB_REF === "refs/heads/main";
const revision = onMain ? process.env.GITHUB_SHA : undefined;

// The same journey runs locally and on the production alias after a main push.
// Never contact the public site from pull requests, local tests or forks.
test(revision ? "production serves this commit and plays Prism" : "release page plays Prism", async ({ page, request }) => {
  if (revision) {
    test.setTimeout(180_000);
    await expect.poll(async () => {
      const response = await request.get(production, { timeout: 10_000, failOnStatusCode: false });
      if (!response.ok()) return String(response.status());
      const marker = (await response.text()).match(/<meta name="av01-revision" content="([0-9a-f]+)"/);
      return marker?.[1] ?? "Waiting for deployment";
    }, { timeout: 135_000, intervals: [3000, 5000, 10000] }).toBe(revision);
  }

  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto(revision ? production : "/");
  await expect(page).toHaveTitle("AV/01 — Audio Visualizer");
  if (revision) await expect(page.locator('meta[name="av01-revision"]')).toHaveAttribute("content", revision);
  const stage = page.locator(".stage-canvas");
  await expect(stage).toHaveAttribute("data-visualizer-state", "ready");
  await page.getByRole("button", { name: "Tracks", exact: true }).click();
  await page.getByRole("button", { name: "Play Undertow" }).click();
  await expect(stage).toHaveAttribute("data-analysis-source", "measured");
  await expect(stage).toHaveAttribute("data-prism", "true");
  await expect.poll(async () => Number(await stage.getAttribute("data-peak-linear"))).toBeGreaterThan(0.01);
  await page.getByRole("button", { name: "Pause audio", exact: true }).click();
  await expect(page.locator("audio")).toHaveJSProperty("paused", true);
  expect(errors).toEqual([]);
  if (revision) console.log("Verified playback on", production, "at", revision);
});

test("track changes reuse WebGL resources and context restoration resumes measurement", async ({ page }) => {
  await page.addInitScript(() => {
    let programs = 0;
    const create = WebGL2RenderingContext.prototype.createProgram;
    WebGL2RenderingContext.prototype.createProgram = function () {
      if (this.canvas instanceof HTMLCanvasElement && this.canvas.classList.contains("stage-canvas")) {
        document.documentElement.dataset.programs = String(++programs);
      }
      return create.call(this);
    };
  });
  await page.goto("/");
  const stage = page.locator(".stage-canvas");
  await expect(stage).toHaveAttribute("data-renderer", "webgl2");
  const count = Number(await page.locator("html").getAttribute("data-programs"));
  expect(count).toBeGreaterThan(0);
  for (const song of ["Ember", "Switchyard"]) {
    await page.getByRole("button", { name: "Tracks", exact: true }).click();
    await page.getByRole("button", { name: "Play " + song }).click();
    await expect(page.locator(".track-button strong")).toHaveText(song);
    await expect(stage).toHaveAttribute("data-analysis-source", "measured");
    await expect(page.locator("html")).toHaveAttribute("data-programs", String(count));
  }
  await stage.evaluate((canvas: HTMLCanvasElement) => {
    const simulate = canvas.getContext("webgl2")!.getExtension("WEBGL_lose_context")!;
    canvas.addEventListener("webglcontextlost", () => {
      window.setTimeout(() => simulate.restoreContext(), 150);
    }, { once: true });
    simulate.loseContext();
  });
  await expect.poll(async () => Number(await page.locator("html").getAttribute("data-programs")))
    .toBeGreaterThan(count);
  await expect(stage).toHaveAttribute("data-visualizer-state", "ready");
  const sequence = Number(await stage.getAttribute("data-analysis-sequence"));
  await expect.poll(async () => Number(await stage.getAttribute("data-analysis-sequence"))).toBeGreaterThan(sequence);
  await expect(stage).toHaveAttribute("data-scene", "lattice");
});
