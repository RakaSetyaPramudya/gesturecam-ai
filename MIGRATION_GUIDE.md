# Migration from `camera-ai-trend-v2`

This version is a full project replacement rather than a small patch.

## Recommended workflow

1. Keep the old ZIP as a backup.
2. Extract this project into a new folder.
3. Run it through localhost or VS Code Live Server.
4. Test camera, audio, gestures, preview, and download before publishing.
5. Replace the included audio with files you are licensed to redistribute.

## Main behavior changes

- `START` initializes the camera and begins recording automatically.
- The 3–2–1 countdown is recorded without background music.
- Background music starts from the beginning immediately after the countdown.
- The canvas is the main renderer, so blur and HUD overlays are present in downloaded video.
- Music, fist sound effect, and optional microphone are mixed into one recording.
- `Stop & Preview` creates a downloadable recording.
- Webcam access is managed by a single stream.
