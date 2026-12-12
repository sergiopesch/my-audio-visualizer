// Compare the same production page, browser and viewport on an idle machine.
// Counts frame submissions and Web Audio reads, not physical screen refreshes.
import { chromium } from "@playwright/test";

const browser = await chromium.launch({
  executablePath: process.env.AV01_CHROMIUM,
  args: ["--enable-unsafe-swiftshader"],
});

function instrument(useCanvas) {
  const stats = { frames: [], reads: 0, clicked: 0, playback: 0 };
  window.studioStats = stats;
  document.addEventListener("click", event => {
    if (event.target.closest(".library-row")) {
      stats.clicked = performance.now();
      stats.playback = 0;
    }
  }, true);
  document.addEventListener("playing", event => {
    if (event.target instanceof HTMLAudioElement && !stats.playback) {
      stats.playback = performance.now() - stats.clicked;
    }
  }, true);
  if (useCanvas) {
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      return type === "webgl2" ? null : get.call(this, type, ...args);
    };
  }
  const prototype = useCanvas ? CanvasRenderingContext2D.prototype : WebGL2RenderingContext.prototype;
  const method = useCanvas ? "putImageData" : "drawArrays";
  const submit = prototype[method];
  prototype[method] = function (...args) {
    const result = submit.apply(this, args);
    // A particle frame may flush several point batches before the final tone map.
    if (this.canvas.classList.contains("stage-canvas") && (useCanvas || args[0] === this.TRIANGLES)) {
      stats.frames.push(performance.now());
    }
    return result;
  };
  const read = AnalyserNode.prototype.getFloatFrequencyData;
  AnalyserNode.prototype.getFloatFrequencyData = function (...args) {
    stats.reads++;
    return read.apply(this, args);
  };
}

async function sample(page, title) {
  await page.getByRole("button", { name: "Tracks", exact: true }).click();
  await page.getByRole("button", { name: "Play " + title, exact: true }).click();
  await page.waitForFunction(name => {
    const audio = document.querySelector("audio");
    return window.studioStats.playback && document.querySelector(".track-button strong")?.innerText === name
      && !audio.paused && audio.currentTime >= 1;
  }, title);
  const stats = await page.evaluate(async () => {
    const state = window.studioStats;
    state.frames.length = 0;
    state.reads = 0;
    const start = performance.now();
    await new Promise(resolve => setTimeout(resolve, 3500));
    const seconds = (performance.now() - start) / 1000;
    const gaps = state.frames.slice(1).map((time, i) => time - state.frames[i]).sort((a, b) => a - b);
    if (!state.reads || !gaps.length) throw Error("No measurable playback");
    return {
      renderer: document.querySelector(".stage-canvas").dataset.renderer,
      startMs: Math.round(state.playback),
      framesPerSecond: +(state.frames.length / seconds).toFixed(1),
      p95FrameGapMs: Math.round(gaps[Math.ceil(gaps.length * 0.95) - 1]),
      analysisHz: +(state.reads / seconds).toFixed(1),
    };
  });
  console.log(JSON.stringify({ title, ...stats }));
}

try {
  for (const useCanvas of [false, true]) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    await page.addInitScript(instrument, useCanvas);
    await page.goto(process.env.AV01_CAPTURE_URL ?? "http://127.0.0.1:3000/");
    await page.waitForSelector('[data-visualizer-state="ready"]');
    for (const title of ["Undertow", "Switchyard", "Icefall", "Blue Hour"]) {
      await sample(page, title);
    }
    await page.close();
  }
} finally {
  await browser.close();
}
