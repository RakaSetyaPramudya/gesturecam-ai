# GestureCam AI

[![Test and deploy GitHub Pages](https://github.com/RakaSetyaPramudya/gesturecam-ai/actions/workflows/pages.yml/badge.svg)](https://github.com/RakaSetyaPramudya/gesturecam-ai/actions/workflows/pages.yml)

**Live demo:** [rakasetyapramudya.github.io/gesturecam-ai](https://rakasetyapramudya.github.io/gesturecam-ai/)

GestureCam AI is a browser-based computer vision camera that recognizes hand gestures to trigger real-time effects and sounds. After the camera and gesture model are ready, a smooth 3–2–1 pre-roll countdown runs. Recording and background music then start together, while gesture sound effects are mixed into the result for preview, download, or sharing.

## Highlights

- One webcam stream managed through `getUserMedia()`
- Real-time hand landmarks with MediaPipe Hands
- Stabilized gesture recognition to reduce flickering
- ✌️ Peace gesture activates blur
- ✊ Fist gesture triggers a sound effect
- Smooth pre-roll countdown; recording and background music start together after “GO!”
- Canvas-based renderer, so visual effects are included in the video
- Web Audio mixer for background music, sound effects, and optional microphone
- Preview, download, retake, and Web Share support
- Responsive portrait and landscape UI
- Real FPS indicator and recording timer
- No backend: camera frames are processed locally in the browser

## Tech Stack

- HTML5, CSS3, JavaScript ES Modules
- MediaPipe Hands
- MediaDevices / `getUserMedia()`
- Canvas 2D and `captureStream()`
- Web Audio API
- MediaRecorder API
- Node.js built-in test runner

## Run Locally

Camera access and ES modules require a local web server. Do not open `index.html` directly with `file://`.

```bash
python -m http.server 5500
```

Then open:

```text
http://localhost:5500
```

You can also use the VS Code Live Server extension.

## Publish to GitHub

On Windows, double-click `publish-github.bat`. The included script tests the project, creates or connects the GitHub repository, pushes the `main` branch, configures repository metadata, and enables GitHub Pages. See [`GITHUB_SETUP.md`](./GITHUB_SETUP.md) for details.

## Test

No npm dependencies are required.

```bash
npm test
npm run check
```

## Recording Flow

```text
Start
→ request camera/microphone permission
→ initialize MediaPipe and audio mixer
→ warm up MediaPipe before the countdown
→ show a smooth 3–2–1 pre-roll countdown
→ start MediaRecorder and background music together after “GO!”
→ run lightweight gesture detection and apply effects
→ Stop & Preview
→ Download or Share
```

## Project Structure

```text
gesturecam-ai/
├── assets/
│   ├── music/
│   ├── sounds/
│   └── screenshots/
├── .github/workflows/
├── docs/
├── js/
│   ├── app.js
│   ├── audio.js
│   ├── camera.js
│   ├── gesture-classifier.js
│   ├── gesture-stabilizer.js
│   ├── gesture.js
│   ├── mediapipe.js
│   ├── recorder.js
│   ├── renderer.js
│   └── ui.js
├── tests/
├── index.html
├── style.css
├── publish-github.bat
├── publish-github.ps1
└── package.json
```

## Browser Notes

The primary target is a recent version of Chrome or Edge on desktop and Android. The app automatically chooses a supported recording MIME type. Most Chromium-based browsers will download WebM; other browsers may use a different supported format.

## Privacy

Camera frames are processed locally in the browser. This project does not upload recordings or camera frames to a server.

## Audio Asset Notice

The included audio files came from the original prototype and are not covered by the source-code license. Before publishing a live demo or redistributing the project, replace them with audio that you created or are licensed to use. See [`ASSET_NOTICE.md`](./ASSET_NOTICE.md).

## Known Limitations

- Gesture classification is heuristic and may be affected by hand angle, lighting, or occlusion.
- Recording support and output format depend on browser capabilities.
- iOS/Safari behavior has not been fully validated.
- The first model load requires an internet connection because MediaPipe assets are loaded from jsDelivr.

## Roadmap

- Configurable gesture-to-action mapping
- Thumbs-up photo capture
- Camera switcher for mobile devices
- Landmark overlay toggle
- User-selected music and sound effects
- More automated browser tests

## Author

**Raka Setya Pramudya**  
Informatics Engineering Student — Universitas Komputer Indonesia

## Mobile video format

GestureCam records a browser-compatible source stream, then normalizes it to **MP4 H.264/AAC** so Gallery, WhatsApp Status, and TikTok Story can read consistent codec and duration metadata. Renaming a `.webm` file to `.mp4` does not convert its video codec.



## MP4 export on mobile

WEBM recordings are converted locally to MP4 H.264/AAC using FFmpeg WebAssembly.

### Catatan kompatibilitas MP4

Versi 1.9 menormalisasi rekaman menjadi MP4 H.264/AAC non-fragmented, memulai timestamp dari nol, lalu memvalidasi struktur `ftyp`/`moov`, codec, serta durasi container, video, dan audio tanpa bergantung pada FFprobe untuk file mentah Android. Tombol bagikan hanya aktif setelah hasil akhir terbaca valid.


## Mobile timing fix

Version 1.8 warms up MediaPipe before the countdown and keeps gesture inference lightweight. The countdown is a pre-roll and is not included in the exported file; the recording, timer, music, and gesture loop begin from the same timestamp after `GO!`. MP4 validation checks container, video-track, and audio-track duration separately.


## Android MP4 compatibility

GestureCam records a browser-friendly WebM source and then converts it to MP4 H.264/AAC. Version 1.9 no longer requires FFprobe to accept the raw Android recording, because some phones create playable WebM files without a complete duration index. The converted MP4 is checked directly from its MP4 boxes and again through the browser preview.

