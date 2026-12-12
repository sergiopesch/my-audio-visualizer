# AV/01 — Audio Visualizer

[**Open AV/01**](https://my-audio-visualizer-tz37.vercel.app/) · [Try the six tracks](#explore-the-track-library) · [Visualize a link](#visualize-a-link)

Open **Tracks** and play *Undertow* to see bass push a shell of glowing particles outward. Switch to *Icefall* and watch the high harmonics change its color. Or choose **Paste link** to turn a direct audio URL into a performance with its own editable sequence.

![Prism turns Undertow’s sub-bass into a violet and blue particle shell in Auditory Field](public/av01-prism.png)

[Run locally](#start-the-instrument) · [Edit a score](#edit-a-score) · [Render a 30 fps MP4](#render-a-film-offline) · [Explore the five comparisons](docs/EXPERIMENTS.md)

**Performance** turns sound into moving artwork. **Analysis** keeps the original five signal plots, their fixed reference marks and the numerical observations behind them. Use the sliders to switch between them without restarting playback. The information button next to the scene name opens the current measurements, source details and limits.

**Compare** lets you hear and inspect five pairs of sounds. Press **A** or **B** to switch clips at the same point in time. Use the loop control to repeat the pair. Try *Periodicity*. Both clips have fifteen transients, but shifting their timing changes the periodicity score. The two plots and both tolerance checks come from the actual samples. [See how the comparisons work.](docs/EXPERIMENTS.md)

## Explore the track library

The browser synthesizes six original stereo pieces on demand. Select a row to play immediately. The energy bars describe the intended musical feel. BPM comes from the written arrangement. To inspect the signal itself, click the information icon beside the scene name.

| Track | What to listen for | BPM | Starting view |
| --- | --- | ---: | --- |
| Blue Hour | A full mix of keys, bass, glass and percussion | 96 | Auditory Field |
| Undertow | A 35 Hz swell under higher tones | 60 | Auditory Field |
| Ember | A 110 Hz bowed tone and its octave relatives | 72 | Tonal Orbit |
| Afterimage | A 587 Hz phrase that returns more quietly | 90 | Recurrence Atlas |
| Switchyard | A kick descending toward 55 Hz against a syncopated break | 144 | Rhythm Lattice |
| Icefall | Bells at 880 Hz with a 3,520 Hz shimmer | 96 | Temporal Scope |

Start at a comfortable volume. Small speakers may reproduce very little of Undertow’s lowest tone. Choose **Tracks → Reference signals** for the five controlled tests.

### Visualize a link

Paste a URL on the stage or select **Paste link**. Check the address and choose **Visualize**. A public HTTPS link to a direct MP3, WAV, FLAC, M4A, Ogg or other browser-decodable audio file works when the host permits cross-origin reads (CORS). A filename extension is optional. The studio checks the file signature and decodes the audio before replacing the current track.

- The browser contacts the audio host only after submission. That host receives the request, including any signed query parameters. The fetch omits cookies and the referring page. AV/01 uses no server proxy and excludes URLs and audio from saved scores.
- Links have a 60-second download deadline and a 100 MiB transfer limit. The standard 30-minute duration and 512 MiB decoded audio limits also apply. Use **Cancel** to stop a download.
- A Spotify, YouTube or other player page generally provides HTML or a protected stream. If permitted, open the player in another tab and use **System** to share the tab with audio enabled in a supported browser. For a file on a host that blocks access, use **Open audio** with a local copy.

The linked track starts with **Prism** and **Sequence** enabled. The editor plans changes from sampled frequency balance, level and attacks, then the live spectrum shapes the particles. Choose any scene with the editor closed to take manual control. **Prism** toggles the color interpretation and the vibrating shell in Auditory Field. Switching to **Analysis** restores the five fixed plots. [Read how the engine chooses cuts and colors.](docs/SCIENCE.md#performance-mapping)

## Where it started

The original Audio Visualizer had one scene and one beautifully direct idea: let sound push a ripple through a field of pixels.

![The original Audio Visualizer](public/Screen_Recording.gif)

I am keeping that first version visible. It is not something I want to erase underneath the rebuild—it is the reason the rebuild exists.

- [`origin-green-grid`](https://github.com/sergiopesch/my-audio-visualizer/tree/origin-green-grid) marks the literal first working green-grid version from January 2025.
- [`v0.1.0-original`](https://github.com/sergiopesch/my-audio-visualizer/tree/v0.1.0-original) preserves the finished original release.
- [`av01-launch`](https://github.com/sergiopesch/my-audio-visualizer/tree/av01-launch) marks the first complete AV/01 rebuild now living on `main`.
- [The archived V1 README](docs/history/AUDIO-VISUALIZER-V1.md) preserves the original README text, with only an archival note and its demo-image path adjusted.
- [From Audio Visualizer to AV/01](docs/PRODUCT-REVIEW.md) explains what changed, what I learned from ThorstenClip and why I rebuilt the system this way.
- [The scientific contract and provenance](docs/SCIENCE.md) states exactly what each scene computes, what informs it and what it cannot claim.
- [The release-candidate validation record](docs/VALIDATION.md) publishes the fixtures, measured controls, failures and remaining open gates.
- [The research roadmap](docs/RESEARCH-ROADMAP.md) separates the improvements I can defend now from the experiments that still need new analysis and validation.

Along the way, I built ThorstenClip to find out how much further this idea could go. It taught me a lot about stage-first design, deeper audio analysis, visual composition and making the final result feel authored instead of decorative.

I brought the strongest lessons back here without bringing the Thorsten name, look or personality with them. AV/01 has its own identity.

## What AV/01 is now

AV/01 is a browser-native visual instrument for music, voice, instruments and live system audio.

- Play one of six stereo compositions or paste a direct audio link.
- Open local audio by picker or drag and drop.
- Capture audio from a shared tab or application.
- Use a microphone for a room, voice or instrument.
- Open five built-in PCM reference signals that isolate the behavior of each view.
- Read the signal through 24 ERB-rate-spaced triangular bands, twelve octave-folded pitch classes, time-domain dynamics, onset-envelope periodicity and rolling spectral self-similarity.
- Shape five real-time scenes with sensitivity, intensity, glow, detail, frame and visual-comfort controls in Performance or Analysis.
- Save still frames or record a complete visual performance with audio.
- Keep the entire process local to the browser.

Your audio stays with you. There is no upload service, account or tracking layer. The browser does the listening, drawing, snapshotting and recording.

## Five visual systems

| Key | Scene and claim | What is represented | What it does not claim |
| --- | --- | --- | --- |
| `1` | **Auditory Field** · `AV01-SCI-001` | Blackman-windowed short-time spectrum grouped into 24 ERB-spaced bands | Source or instrument recognition, masking or an individualized hearing model |
| `2` | **Tonal Orbit** · `AV01-SCI-002` | Twelve-bin, octave-folded equal-tempered pitch-class energy | Note, octave, chord, key or tuning identification |
| `3` | **Temporal Scope** · `AV01-SCI-003` | Peak-preserving min/max reduction of the recent mono waveform, plus RMS, sample peak, crest factor and zero-crossing rate | SPL, LUFS, true peak, stereo phase or calibrated measurement |
| `4` | **Rhythm Lattice** · `AV01-SCI-004` | Spectral-change onset strength and short-term autocorrelation periodicity | A confirmed beat, tempo, downbeat, meter or groove |
| `5` | **Recurrence Atlas** · `AV01-SCI-005` | Rolling cosine self-similarity of normalized log-ERB spectral shape | Song sections, motifs, sources or structural boundaries |

Every scene can use three output frames. Sensitivity, intensity, glow and detail alter presentation without changing the analysis underneath. The formulas, timing windows, pixel mappings, sources and limitations behind every claim ID live in the [scientific contract](docs/SCIENCE.md).

## Controlled reference signals

Choose **Tracks → Reference signals** to access five short mono PCM16 WAVs generated on demand at 48 kHz. They are not stock music and they do not travel over the network. Each one opens through the same file-decoding, analyser, feature-bus and renderer path as a user track, automatically selects the relevant view and states what to listen for, what to watch and which property is controlled.

| View | Built-in signal | Expected demonstration |
| --- | --- | --- |
| Spectrum | Equal-amplitude 375 Hz / 6 kHz alternation | ERB-band position, centroid and rolloff move while segment RMS remains approximately equal |
| Pitch class | A3 / A4 octave pair | The octave and waveform period change while the strongest folded pitch class remains A |
| Waveform | Sine / triangle / softly clipped sine | Frequency and peak remain fixed while time-domain shape and crest factor change |
| Periodicity | Fifteen transients at 0.5 s spacing | After sufficient history, the onset-envelope candidate approaches 120 BPM-equivalent |
| Similarity | A–B–A–C spectral-shape sequence | The quieter second A still creates off-diagonal recurrence because shape vectors are level-normalized |

The WAV headers, deterministic SHA-256 hashes and the expected invariants above are executable tests. This is a public demonstration layer for established signal-analysis methods and AV/01's internally tested implementation—not peer review, perceptual proof or calibrated measurement.

## How the five views differ

Each Analysis scene uses a separate declared feature channel and transform. Automated contract tests enforce the routing declarations and scan every Analysis shader for cross-scene feature access. The optimized-browser signal gates exercise the real Canvas 2D fallback against the same map, keeping fixed-duration evidence histories separate from software-GPU throughput. That proves implementation separation, not statistical independence or scientific validity. Matched controls then change one signal property at a time:

| Controlled comparison | Representation expected to change | Evidence expected to remain stable |
| --- | --- | --- |
| Equal-RMS 375 Hz versus 6 kHz tones | Auditory Field spectral position | Temporal RMS level |
| A3 versus A4 | Auditory Field position and waveform period | Tonal Orbit's strongest pitch class |
| A waveform versus its polarity inverse | Temporal Scope waveform sign | Magnitude spectrum, level and crest factor |
| Periodic versus jittered transient trains with the same event count | Rhythm Lattice periodicity evidence | The existence and count of source events |
| A–B–A versus A–B–C spectral-shape sequences | Recurrence Atlas off-diagonal similarity | The declared per-frame spectral-shape vocabulary |

That is the scientifically defensible differentiator: five falsifiably different representations, visible methods and explicit limits. The controls demonstrate implementation separation; they do not prove that AV/01 is perceptually superior, peer reviewed or a calibrated measurement instrument.

## One optical language

The controls, Analysis plots and classic stage use three source pigments.

| Source pigment | Role |
| --- | --- |
| `#000000` | Silence, absence and the stage |
| `#008CFF` | Signal-derived evidence, live state and interaction |
| `#FFFFFF` | Reference geometry, thresholds, labels and structure |

The interface uses opacity blends of those three pigments. Prism expands the Performance artwork into spectral color. Each track also has a small illustrated cover. Electric blue never stands in for a scientific variable by itself, and colour is never the only cue for selection, recording, error or focus. This follows current guidance on colour integrity and accessible non-text contrast while keeping AV/01 unmistakably its own instrument.

In Performance, dense particles can brighten into white highlights. In Analysis, white reference axes are rendered at a fixed 38% intensity after presentation tone mapping, so sensitivity, intensity and glow cannot erase the geometry needed to read a scene.

## It listens to more than volume

The original visualizer reduced each frame of audio to one peak value. AV/01 keeps the immediacy but gives the sound a larger, more exact vocabulary:

- 24 triangular bands laid out on the ERB-rate scale.
- Twelve octave-folded pitch-class energy bins under a fixed A4 = 440 Hz, twelve-tone equal-tempered mapping.
- A peak-preserving reduction of the recent mono waveform with RMS, sample peak, crest factor and zero-crossing rate.
- Positive log-spectral change for onset strength, followed by a short-window periodicity candidate.
- An eight-second rolling self-similarity matrix of normalized log-ERB spectral shape.
- Spectral centroid, 85% rolloff and a high-frequency power ratio as acoustic descriptors—not direct measures of perceived brightness.
- Silence hysteresis so the visuals settle instead of chattering around a threshold.

The level display is normalized digital dBFS, not LUFS or acoustic SPL. Concentration, onset, periodicity support and cosine similarity are shown as unitless indices rather than percentages that could look like probabilities. The analyser is a browser-defined mono downmix, microphone processing can vary by device and browser, and the nominal 50 Hz feature clock can jitter. The goal is not to show more data. It is to make the visuals respond in ways that feel musical while staying honest about what was measured.

## Start the instrument

### Requirements

- Node.js `24` or newer (`.nvmrc` selects the CI baseline)
- npm `11`
- A current browser. Availability of tab capture, microphones and recording depends on the device.

### Install and run

```bash
git clone https://github.com/sergiopesch/my-audio-visualizer.git
cd my-audio-visualizer
npx --yes npm@11.17.0 ci
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

No local certificate is required. `localhost` is accepted as a trustworthy development origin by the browser. Use HTTPS when the app is served from a hostname, LAN address, preview deployment or production domain.

For a production build:

```bash
npm run build
npm run start
```

## Using AV/01

![AV/01 performing Blue Hour in Auditory Field](output/playwright/av01-studio-readme.png)

1. Press **Play** for *Blue Hour*, select a piece from **Tracks** or choose **Paste link** for a direct audio file. To use your own audio, drag a file onto the stage, choose **Open audio** or connect **System** or **Mic**. **Tracks → Reference signals** opens five controlled examples in Analysis.
2. Pick a scene using the illustrated buttons or keys 1–5. Click the stage to pause the opening preview or toggle playback once audio is loaded.
3. Drag the waveform to seek. Loop a track or change monitoring volume without changing the measurements or the recorded signal. Select **Stop audio** in the track menu to reset playback.
4. Open the sliders to change the presentation, sensitivity, intensity, glow, detail and frame. **Sequence scenes** adds small cue marks to the waveform. *Blue Hour* has six written cues. For other files, the sequence follows sampled changes in the signal. If profiling is unavailable, the editor uses increases in the waveform peaks. Neither method detects beats. With the editor closed, pick any scene to return to manual control.
5. Open the camera to save an artwork-only PNG or choose **Render video with audio**. A file render starts at the beginning, even when the player is set to loop. You can watch the result before downloading.

Before a source is active, AV/01 can show a deterministic **synthetic preview** generated at a nominal 48 kHz with seed 7 and a 118 BPM pulse pattern. It is a designed feature demonstration, not captured audio, and it is never used to fill in missing live signal.

### Edit a score

Select the track title and choose **Blue Hour · Second Cut** to open an editable arrangement. Press **Play** to follow all eight cues through the five scenes, including the return to Tonal Orbit at 40 seconds. The [same score](docs/Blue-Hour-Second-Cut.json) works with **Sequence → Open score** and the command-line renderer.

1. Choose **Sequence** in the header. The timeline opens below the waveform. Select a block to jump to its start. Pick any illustration below it to replace the active scene.
2. Seek on the waveform and choose **Add cue**. At an existing cut the button splits the scene in half. **Remove** deletes the current cut. The first cue always starts at zero.
3. Drag a dotted handle to retime a cut. With a handle focused, use arrow keys for tenths of a second or Shift with an arrow for whole seconds. Undo and redo cover timing, scene assignments and fades.
4. In Performance, choose **Cut** or a fade of up to two seconds. A dissolve starts at its cue. Short intervals reduce the fade automatically. Analysis switches immediately to keep the plots separate.
5. Use **Save score** before changing tracks or leaving the page. The JSON contains the duration, Performance settings and up to 60 timed cues. It excludes the audio and the track name. Open the original audio first when reusing a score. AV/01 checks the duration within 50 ms, so a different track of the same length is also accepted. Switching the sequence off saves a single scene with no cues.

While editing a paused Performance track up to ten minutes long, settling on a time after zero requests a preview measured from the audio. A worker analyses roughly eight seconds leading up to the playhead at 48 kHz. The editor shows the selected scene at full strength so you can inspect it. Press Play to see the dissolve. The preview can differ slightly from a complete render because of the shorter analysis history. If workers or offline decoding are unavailable, the editor keeps the normal stage preview.

### Keyboard controls

| Key | Action |
| --- | --- |
| `Space` | Play or pause the selected audio, including Blue Hour |
| `1`–`5` | Switch visual scene |
| `Q` | Open or close the sequence editor |
| `Ctrl/⌘ Z` or `Ctrl/⌘ Shift Z` | Undo or redo a cue edit |
| `A` or `B` | Play, pause or switch clips inside Compare |
| `F` | Enter or leave stage fullscreen |
| `S` | Download the current frame as PNG |
| `E` | Open the render panel |

Text inputs, sliders and select menus keep their native keys. Space activates the focused control. Studio shortcuts pause while a dialog is open.

## Rendering a performance

### Render in the browser

**Frame by frame** is the default for Performance tracks up to ten minutes on supported browsers. The worker computes a frame every 1/30 second of track time from 48 kHz stereo audio. It uses the software particle renderer, the current cue timings and visual settings. Rendering pauses playback and can take longer than the music. The result is a seekable WebM using VP9 or VP8 video and Opus audio. The renderer runs locally with WebCodecs and Mediabunny. Browser encoder availability varies.

**Real time** captures the live stage and its audio. Use this for Analysis, live input or when offline encoding is unavailable. AV/01 requests 30 fps and the device determines how many frames arrive. Interrupted live sessions can return a partial recording with a notice. Both modes limit encoded output to 256 MB. Snapshots and videos use the dimensions below, even when the landscape preview fills a wider stage.

| Frame | Dimensions | File source | Live source |
| --- | ---: | --- | --- |
| Landscape | 1280 × 720 | Starts at `00:00`; ends with the track or first safety limit | Stops when requested or at the first safety limit |
| Square | 1080 × 1080 | Starts at `00:00`; ends with the track or first safety limit | Stops when requested or at the first safety limit |
| Portrait | 720 × 1280 | Starts at `00:00`; ends with the track or first safety limit | Stops when requested or at the first safety limit |

For real-time captures, the browser negotiates the recording format. WebM with VP9/VP8 and Opus is preferred; MP4/H.264/AAC is attempted where the browser exposes it. The downloaded extension always follows the actual recorder output.

Real-time recording limits

- A three-minute track takes roughly three minutes to render. This is real-time capture.
- File and live renders stop at 10 minutes.
- Encoded output stops at 256 MB to protect the browser tab from exhausting memory.
- When the AV/01 tab is backgrounded during a render, recording and file playback pause together and resume when the tab becomes visible again.
- System-audio capture and available recording formats vary by browser and operating system.

### Render a film offline

Use this optional path to keep every frame on slower machines. It requires Node 24 and FFmpeg with libx264 and AAC on your PATH. Run it from the project directory after installing dependencies. No browser or server needs to be open.

```bash
# Render an original track with its Prism artwork.
npm run render:film -- --track undertow --output output/Undertow.mp4

# Let the sampled signal choose scenes for a local file.
npm run render:film -- --input music.wav --prism --output output/Prism.mp4

# Render the complete 50-second Blue Hour performance to output/Blue-Hour.mp4.
npm run render:film

# Use the same eight-cue example that opens in the browser.
npm run render:film -- --score docs/Blue-Hour-Second-Cut.json --output output/second-cut.mp4

# Render your own music with a vertical frame.
npm run render:film -- --input "my song.wav" --frame portrait --output output/my-song.mp4
```

The script draws 30 frames per second of audio, regardless of how long encoding takes. Choose `landscape` (1600 × 900), `square` (1080 × 1080) or `portrait` (900 × 1600). The MP4 contains H.264 video and stereo AAC audio. Use a fresh filename for each render. A 50-second landscape film can occupy 150–200 MB. Allow room for a temporary copy during encoding.

The film uses the studio's software particle renderer, the Compare analyser at 48 kHz with a fixed 20 ms step, automatic scene changes, bright highlights and short opening and closing fades. Pass `--score` to use the saved Performance settings and cue list, including fades, in place of the default styling and opening and closing fades. An explicit `--frame` overrides the saved aspect ratio. Blue Hour follows the written cues. Choose a built-in composition by passing `--track` with `undertow`, `ember`, `afterimage`, `switchyard` or `icefall`. They default to their starting view. A local file up to ten minutes long uses rises in the mono waveform by default. Add `--prism` for the color treatment and signal-based edits from the mono downmix. For exactly the timings used in the browser, supply its saved score. Live inputs require browser capture.

## Under the hood

```text
file / system share / microphone
              │
              ▼
       Web Audio graph ──────────────► on-demand recording destination
              │
              ▼
    4096-point AnalyserNode
              │
              ▼
   allocation-stable feature bus
   ERB · chroma · dynamics · onset-envelope periodicity · self-similarity
              │
              ▼
   WebGL 2 scene renderer ───────────► Canvas 2D fallback
              │
              ├──────────────────────► PNG snapshot
              └──── canvas stream + audio ──► MediaRecorder
```

The studio keeps its renderer and GPU buffers across track changes. It creates a fresh feature bus for each source and resets the previous history. Preview frames can yield to a busy GPU. Recording and snapshots keep their requested resolution. The recording destination is created on demand so playback also works in browsers without audio stream recording. The media playhead coordinates transport and full-track export, while analysis history resets across seek, source change, stop and replay-from-end. No scene consumes an autonomous presentation clock; the feature clock remains subject to the browser-timing limits in the [scientific contract](docs/SCIENCE.md#timing-and-repeatability).

| Path | Responsibility |
| --- | --- |
| `src/hooks/useStudioShortcuts.ts` | Keyboard commands and paste handling, respecting native controls and open dialogs. |
| `src/hooks/useAudioEngine.ts` | Audio context, file decoding, waveform peaks, live capture, transport and recording output. |
| `src/lib/audio/feature-bus.ts` | Browser analyser ingestion, feature-frame lifecycle, smoothing, silence state and analysis routing. |
| `src/lib/audio/scientific-analysis.ts` | ERB transforms, chroma folding, onset-envelope periodicity and rolling self-similarity. |
| `src/lib/audio/library-synth.ts` | On-demand stereo compositions for the track library. |
| `src/lib/audio/link.ts` | Direct-link download, cancellation, size checks and format detection. |
| `src/lib/audio/sound-map.ts` | Sampled power estimates and automatic cue placement. |
| `src/lib/visualizer/resonance.ts`, `prism.ts` | Harmonic shell geometry and color shared by preview and export. |
| `src/lib/audio/demo-track.ts` | Stereo synthesis, original score and preview waveform for Blue Hour. |
| `src/lib/audio/experiments.ts` | Fixed-window offline FFT, paired plots and numerical checks for Compare. |
| `src/lib/visualizer/particles.ts` | Scalar particle accumulation, highlight mapping and software fallback. |
| `src/lib/visualizer/field.ts`, `sculptures.ts` | Five Performance geometries. |
| `src/lib/visualizer/sequence.ts`, `arrange.ts`, `score.ts` | Playback cues, dissolves, editing history and score validation. |
| `src/lib/audio/scrub.worker.ts` | Rebuilds recent signal history for a paused cue preview. |
| `src/lib/export/offline.worker.ts` | Frame-by-frame WebM rendering with stereo audio. |
| `src/lib/visualizer/shaders.ts` | Full-screen WebGL shader programs for the five Analysis views. |
| `src/lib/visualizer/renderer.ts` | Feature-to-uniform mapping, WebGL lifecycle and Canvas 2D fallback. |
| `src/hooks/useCanvasRecorder.ts` | Format negotiation, capture composition, progress, limits and downloadable recordings. |
| `src/components/studio/` | Source picker, stage, scene rail, inspector, transport, waveform and export interface. |

## Accessibility and visual comfort

- The opening animation has its own pause button over the canvas. Pressing `Space` with focus outside a control starts the selected audio.
- A reduced-motion preference opens the landing experience as a static frame.
- Increased-contrast and reduced-transparency preferences strengthen or simplify the interface.
- **Visual comfort** is enabled by default and reduces renderer glow and bright-highlight contrast.
- Measured frames are contained rather than cropped, including on narrow screens.
- Scene and frame radiogroups support arrow keys, `Home` and `End`; global shortcuts never steal native control activation.
- Scene, frame, transport, timeline and switch controls expose semantic names and states.
- Focus indicators, dialog semantics and error announcements are built into the interface.

Visual comfort is a comfort aid, not a certified photosensitivity safeguard.

## Browser support

Browser support is based on capabilities rather than a version number:

| Capability | Browser API | Notes |
| --- | --- | --- |
| Audio-file visualization | Web Audio API | Exact MP3, AAC/M4A, FLAC, OGG, Opus, WAV and WebM decoding support varies. |
| Microphone input | `getUserMedia()` | Requires permission and a secure context. |
| System/tab audio | `getDisplayMedia()` with audio | Availability depends on the browser, OS and selected share target. |
| Primary renderer | WebGL 2 | Canvas 2D is used when WebGL 2 cannot be created. |
| Frame-by-frame export | WebCodecs and Web Workers | Requires support for VP9 or VP8 video and Opus audio. |
| Live video export | `captureStream()` and `MediaRecorder` | MIME types and codecs are browser-specific. |
| Fullscreen stage | Fullscreen API | Some mobile browsers limit element fullscreen behavior. |

## Development checks

The local release check runs lint, type checks, deterministic tests, fixture checks, the dependency audit, a production build and Chromium tests.

```bash
npm run release:check
```

After a fresh dependency install, install the test browser once with `npm run browsers:install` before running that gate. On a machine with an existing Chromium installation, `AV01_CHROMIUM=/usr/bin/chromium npm run release:check` uses that executable and keeps traces and screenshots on failure. This optional path omits Playwright video evidence to avoid requiring its separately downloaded FFmpeg binary. CI uses Playwright’s bundled browser and retains video.

The same checks remain available individually for focused development:

```bash
npm run type-check
npm run lint -- --max-warnings=0
npm test
npm run science:fixtures:check
npm run audit:ci
npm run build
npm run test:e2e
```

### Measure playback

During playback choose the information icon beside the scene title, then **Signal provenance**. The panel reports the audio sample rate, the nominal analysis rate and the observed analysis and drawing rates. Slow graphics or background scheduling can lower the observed rates. **Frame by frame** is the best choice for a fixed 30 fps export.

For a repeatable comparison, start a production build locally, leave other browser sessions idle, then run `npm run measure:studio`. The script plays four tracks through the default renderer and a forced Canvas 2D fallback. It reports click-to-play time, submitted frames per second, the 95th percentile interval between submissions and analyser reads per second. Results depend on the browser, display, GPU and host load. Set `AV01_CHROMIUM` to use a system browser or `AV01_CAPTURE_URL` to target another running build. [Measurement record](docs/VALIDATION.md#production-performance)

### Production

[AV/01](https://my-audio-visualizer-tz37.vercel.app/) deploys through the repository’s Vercel integration. The production branch is `main`. Run the local release check before merging or pushing. Vercel and GitHub Actions start independently.

GitHub Actions checks pull requests and pushes to `main`. On a push to this repository’s `main`, the [release test](tests/e2e/release.spec.ts) also waits for the production page to identify the pushed commit, plays Undertow, checks for a measured signal and pauses it. Pull requests, forks and local runs use the local build. The test relies on Vercel’s `VERCEL_GIT_COMMIT_SHA` system variable and the production domain configured in the test. Failed browser runs retain screenshots, video and traces for seven days.

For a failed rollout, inspect both the Vercel deployment and the CI run for the same commit. If necessary, restore the last working deployment in Vercel and revert the affected commit on `main`. Re-run the release check and confirm the public page serves the intended revision.

The browser export worker uses [Mediabunny 1.66.7](https://www.npmjs.com/package/mediabunny/v/1.66.7) under [MPL 2.0](https://www.mozilla.org/MPL/2.0/). Its source is included in the linked npm package. [Font sources and licenses](src/app/fonts/README.md) are bundled with the project.

To rebuild the README image, run the app at `http://127.0.0.1:3000` and then run `npm run docs:screenshot`. Set `AV01_CAPTURE_URL` when the app is running somewhere else. The capture script starts Blue Hour, checks the measured signal and rendered pigments, and rejects browser console errors.

The first AV/01 rebuild was exercised in a real browser across desktop, mobile and short-landscape layouts; WebGL context loss; Canvas 2D fallback; reduced motion; file playback; background-tab recording; and a complete 1280 × 720 VP9/Opus video export. That remains the historical UI/export baseline. The scientific-analysis candidate now has a separate [validation record](docs/VALIDATION.md): deterministic, scene-routing, matched-signal, reset and local-file export gates pass; live-capture integration is partial and the defined long-session gate is still open. These are internal engineering results, not peer review, perceptual validation or metrological approval.

## What comes next

The studio uses `AnalyserNode`, WebGL 2 with Canvas fallback, real-time `MediaRecorder` output and frame-by-frame WebCodecs rendering. The companion Node script adds offline MP4 rendering.

The next steps after Compare are sample-clocked AudioWorklet capture with a fixed-hop STFT and worker/WASM analysis, tuning-aware pitch-class energy, multiple periodicity hypotheses, multiscale recurrence, recorded cross-browser signal fixtures and independent method review.

The strongest candidate for a genuinely new sixth representation is a spectrotemporal modulation field: temporal modulation rate against spectral modulation scale. That would ask a new question—how energy fluctuates across temporal rate and spectral scale—rather than repainting one of the five questions AV/01 already answers. It belongs on the roadmap until its transform, controls and limitations are validated end to end.

The goal is not more particles, more controls or louder effects. I want AV/01 to become the most expressive browser-native audio visualizer I can build: musically aware, visually distinctive, technically honest and open enough for someone else to make the result their own.

AV/01 is a major step toward that standard. It is not the end of the story.
