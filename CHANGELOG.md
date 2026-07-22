# Changelog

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
