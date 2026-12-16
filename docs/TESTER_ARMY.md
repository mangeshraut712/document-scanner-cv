# Verified scanner journeys

Official e2e 0.26.1, @e2e-dev/web 0.17.2 and Playwright 1.65.1 are pinned. Tests use Node 22.22.3+ or 24.8+ and an isolated Python environment with the existing declared requirements. No agent/model keys are required. Standard npm commands and CI disable SDK telemetry.

```sh
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
npm ci --no-audit --no-fund
npx playwright install chromium
MPLBACKEND=Agg npm run test:python
npm run test:tester-army
```

The existing static web app is served directly by a managed server on an isolated loopback port. It exits after the official runner completes. Synthetic uploads and Python output directories are temporary and removed; original examples and MATLAB sources are preserved. Browser tests block external HTTPS resources, including optional Google Fonts. OS fonts provide the local fallback. POSIX npm environment assignment is supported on macOS/Linux; on Windows set `E2E_TELEMETRY_DISABLED=1` and `DO_NOT_TRACK=1` in the shell before `npx e2e run`, and use the Windows virtualenv executable path.

## Implemented flow inventory — seven journeys

| Journey | Actual postconditions |
| --- | --- |
| Upload/drop/edge processing | Synthetic PNG passes the real file input, decoding and canvases; Sobel edges, Hough votes and line peaks are nonzero; threshold changes edge count; real browser drag/drop event loads a new image and clears stale processing state |
| Manual crop/rectification/download/reset | A 1200×900 synthetic image is previewed at reduced size; four actual canvas clicks map to original coordinates within click rounding tolerance; output is 850×1100; projective pixel mapping agrees with independent OpenCV homography; real download has PNG signature and dimensions; fifth click starts a new selection, reset clears corners/result/download |
| Validation | Wrong MIME, corrupt PNG, over-10MB file and degenerate four-corner selection produce visible errors and do not offer a false result |
| Example 1 | Actual existing example decodes, processes and generates a nontransparent rectified result |
| Example 2 | Same checks for the second existing example |
| Python class and CLI | Synthetic slanted document traverses actual Sobel/Hough/lines/manual homography/save and CLI; four output corner colors preserve orientation; exact output shape; five readable plot PNGs; invalid corners exit nonzero; failed writes raise; blank image produces no false line peaks |
| Layout/media | Actual 375px/1440px views have no horizontal overflow; visible mobile buttons have at least 44px width/height and remain contained; real Chromium light/dark and reduced-motion settings exercise the page at both widths; screenshots inspected |

The media journey starts and closes real Playwright browser contexts because the SDK browser fixture does not expose media emulation. It uses the same managed application, with no substitute UI or mocked scanner output. The Python regression suite runs separately.

## Fixes verified

- The original downscaled-image click handler stored preview coordinates rather than original image coordinates. Actual canvas reproduction confirmed the error; clicks now use original dimensions.
- The original browser rectifier used a bilinear quadrilateral mapping, which differs from a projective transform for skewed documents. Actual gradient-image reproduction confirmed the discrepancy. Inverse projective mapping now agrees with OpenCV; browser sampling remains nearest-neighbor.
- Uploads now enforce the displayed PNG/JPG and 10MB rules, report decode errors, and clear stale edge/Hough/line/result state. Invalid corner selections produce a visible status.
- Example processing now generates its rectified result from the supplied four corners.
- Zero-vote Hough accumulators no longer invent zero-strength peaks.
- Python saving now reports failed writes. Output geometry uses valid pixel endpoints; corner shape/convexity and output dimensions are validated.
- The Python script preserves the no-argument example and offers a CLI with explicit input/output/corners/dimensions and optional five plot outputs. `MPLBACKEND=Agg` supports headless runs.
- Narrow/coarse-pointer buttons meet 44px minimum hit dimensions, with reduced-motion CSS support.

## Concrete limits

Automatic Python corner detection explicitly raises `NotImplementedError`; manual four-corner cropping is verified. There is no implemented OCR, enhancement UI, batch operation, camera interface, HTTP API or PDF export. These are absent capabilities, not restored features. No Tesseract/model download or camera permission was requested.

MATLAB source implementations are present, but neither `matlab` nor `octave` is installed locally. Their execution and required image-processing toolbox are unverified; these files were preserved. Scientific accuracy on arbitrary photographs, exhaustive corner configurations, huge decoded-image resource limits, Firefox/WebKit and remote CI are unverified. Existing marketing claims about GPU/RANSAC/deep learning are not established by these regressions.
