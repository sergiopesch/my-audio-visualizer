# Application fonts

The application serves WOFF2 versions of these upstream Google Fonts files under their original SIL Open Font License 1.1 notices. The application keeps its existing Unbounded display and DM Mono body typography, weights and CSS variables while avoiding Google Fonts requests during production builds.

| File | Upstream path in `google/fonts` | Immutable Git blob |
| --- | --- | --- |
| `Unbounded-Variable.woff2` | `ofl/unbounded/Unbounded[wght].ttf` | `e3c064ddfa3acdd3af2e0f06cd2f2288cc4fcae3` |
| `DMMono-Regular.woff2` | `ofl/dmmono/DMMono-Regular.ttf` | `1cdda9146d31e5dfb28cf299548b73f502142ccc` |
| `DMMono-Medium.woff2` | `ofl/dmmono/DMMono-Medium.ttf` | `3e7a7634be5f0c2414f71f459c63c521ce59c5f2` |

Retrieved on 2026-10-25 from the official [`google/fonts`](https://github.com/google/fonts) repository. The application uses weights 400–600 of the Unbounded variable font. DM Mono uses the original regular (400) and medium (500) files. `OFL-Unbounded.txt` and `OFL-DM-Mono.txt` contain the required license notices.

To reproduce the bundles, retrieve the three TTF files at the listed Git blobs, rename the variable face to `Unbounded-Variable.ttf` and run `fonttools ttLib.woff2 compress <file.ttf>` for each (FontTools 4.61.1 with Brotli 1.2.1). The conversion retains the full character maps, advances and variable axis. The three files total 301,572 bytes, down from 878,376.
