# Compare two signals

In **Compare**, choose a view and listen to each clip. The paired plots show one difference and one control. For example, the two sine waves in Auditory Field have almost identical RMS levels. Their spectral centroids are more than 5 kHz apart. The numbers come from the samples in the two playable files, so you can inspect the results without turning on sound.

Press **A** or **B** to switch at the current playback position. Press the active letter to pause and press it again to resume. Loop repeats the current sound so you can switch on the next pass. The two time-based plots share a cursor. Other plots show fixed observations and use a progress line under the plot. Short crossfades smooth the playback switch. The measurements always use the original samples.

## What the comparisons measure

| View | What changes | What stays fixed |
| --- | --- | --- |
| Auditory Field | The centroid must rise by at least 5,000 Hz between 375 Hz and 6 kHz. Each plot scales its 24 ERB bands to its own maximum. | Digital RMS levels must agree within 0.01 dB. The plots show relative spectral position, so use the level readout to check this. |
| Tonal Orbit | The ratio of the second centroid to the first must be 2.00 ± 0.02 across the 220 and 440 Hz tones. | The largest of the twelve chroma bins must be A in both. Their heights can differ because the FFT has fixed frequency resolution. |
| Temporal Scope | For opposite polarities, the maximum absolute sum of corresponding trace values must be ≤ 0.001. The test uses all 256 ordered extrema. The plot shows four cycles of the original PCM for clarity. | The differences in linear RMS, sample peak and crest factor must each be ≤ 0.001. Quantization can leave a small residual. |
| Rhythm Lattice | Moving the pulse times off a regular grid must reduce the final periodicity index by at least 0.35. The plot shows peak onset strength per 100 ms. | The transient detector must retain exactly 15 candidates for each clip. This checks the detector independently of the known source count. |
| Recurrence Atlas | Compare the spectrum at 5 s against the opening. Similarity must fall by at least 0.90 from the quieter repeat in A–B–A–C to the new tone pair in A–B–C–D. | At 1 s and 3 s the two clips must have the same respective strongest ERB bands. Band numbers start at 1. |

These thresholds are engineering checks for these particular files. They do not set audibility thresholds, recognize musical notes or beats, or label song structure.

## How to reproduce the numbers

The browser and command line use [the same nine fixtures](../src/lib/audio/fixtures.mjs). The 375 Hz tone appears in two pairs. Each file is mono 48 kHz PCM16. The [experiment engine](../src/lib/audio/experiments.ts) reads the quantized samples back from the WAV buffer and sends 4,096-sample windows through a periodic Blackman window and a radix-2 FFT. The spectrum uses the FFT magnitude divided by the window length and converted to dB. The time-domain snapshot stays unwindowed. Both enter the studio's [feature bus](../src/lib/audio/feature-bus.ts).

- Tone observations use a steady window ending at 1 s.
- Pulse observations start with zero padding and advance by 960 samples per frame for eight seconds. The displayed index measures evidence for a repeating onset envelope.
- Recurrence uses the bus's 8 Hz similarity cadence. Each point compares the current shape with the first window ending at 125 ms. This fixed reference isolates a specific return. The live studio instead reports the strongest eligible match anywhere outside its two-second exclusion window.

The comparison runs offline. Browser playback may resample the clips, and the live analyser's scheduling can vary. Live readings can therefore differ from these controlled observations.

Run `npm run science:fixtures:check` to verify the nine [published WAV hashes](VALIDATION.md#deterministic-browser-fixtures). Run `npm test -- src/lib/audio/experiments.test.ts` to check the plots and numerical outcomes. To inspect the WAVs in another tool, run `npm run science:fixtures` and open `output/science-fixtures/`.
