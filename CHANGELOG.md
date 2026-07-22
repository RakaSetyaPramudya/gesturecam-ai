# Changelog

## 1.9.0 - Android MP4 repair reliability

- Removed mandatory FFprobe checks on raw Android MediaRecorder output.
- Raw WebM is now sent directly to FFmpeg for H.264/AAC normalization.
- Added an internal MP4 box parser for `ftyp`, `moov`, track codec, and per-track duration validation.
- Added browser-side duration verification after conversion.
- Kept the original recording as a fallback only when actual transcoding or MP4 validation fails.

## 1.8.0 — Mobile timing and complete-video fix

- Moves the 3–2–1 countdown before MediaRecorder, so the exported video begins exactly with the music and trend action.
- Warms up MediaPipe before countdown to prevent the number 3 from freezing while the WASM model compiles.
- Runs gesture inference at a lightweight resolution and 10 FPS to keep canvas recording smooth on Android.
- Uses wall-clock recording duration as the MP4 source of truth.
- Removes generated PTS and `-shortest`, which could compress a long recording into only a few seconds.
- Pads and validates both video and audio tracks so Gallery, WhatsApp, and TikTok see consistent duration metadata.

## 1.6.0

- Mengonversi hasil WEBM menjadi MP4 sungguhan memakai FFmpeg WebAssembly.
- Output utama menggunakan H.264 + AAC agar lebih cocok untuk WhatsApp Status dan TikTok Story.
- Konversi berjalan otomatis setelah rekaman berhenti dan menampilkan progres.
- Menambahkan preset MP4 cadangan serta pesan error untuk internet/memori HP.
- Menjadikan 30 detik sebagai durasi default agar konversi di HP lebih stabil.
- Mempertahankan perbaikan scroll dan safe-area dari versi 1.5.

## 1.5.0 — Mobile viewport and scrolling fix

- Restores vertical scrolling on the lobby and preview screens.
- Keeps camera mode fullscreen while allowing long setup content to fit small phones.
- Compacts the mobile layout so the Start button is easier to reach.
- Resets scroll position whenever the app changes screens.
- Adds safe-area spacing for notches and mobile browser controls.

## 1.4.0 — Mobile sharing compatibility

- Prioritizes native MP4 recording with H.264/AAC candidates.
- Falls back safely to WEBM when MP4 is unavailable.
- Shows the actual output format in the preview screen.
- Adds a compatibility note for WhatsApp Status and TikTok Story.
- Improves mobile-friendly download filenames and share labels.

## v1.3

- Fixed the Windows publisher on empty Git repositories.
- Prevented expected `git`, `gh repo view`, and GitHub Pages probe failures from terminating PowerShell.
- Made remote-origin detection safe before the first push.

## 1.1.0

- Changed background-music timing so it begins only after the 3–2–1 countdown
- Added silent audio priming on START to reduce autoplay blocking across browsers
- Kept recording active during the countdown, so the exported video preserves the complete trend sequence

## 1.0.0-beta.1

- Added automatic recording when the session starts
- Added canvas renderer so blur and overlays are included in recordings
- Added Web Audio mixing for music, fist sound effect, and optional microphone
- Added recording countdown, timer, real FPS, max-duration auto-stop
- Added preview, video download, retake, and share actions
- Removed duplicate webcam management
- Added gesture stabilization and unit tests
- Added responsive mobile UI, privacy notice, and project documentation

## 1.2.0 - GitHub-ready release

- Added automated Windows publishing scripts.
- Added JavaScript test and GitHub Pages deployment workflow.
- Added repository metadata and live-demo documentation.

## 1.7.0

- Selalu menormalisasi ulang hasil rekaman, termasuk MP4 native browser.
- Memprioritaskan WebM saat merekam lalu menghasilkan MP4 H.264/AAC standar.
- Memperbaiki timestamp dengan PTS dari nol, CFR 30 FPS, audio resampling, dan faststart.
- Memvalidasi codec serta durasi hasil menggunakan FFprobe sebelum tombol bagikan diaktifkan.
- Menampilkan durasi hasil di preview dan menolak file dengan metadata 0 detik.
