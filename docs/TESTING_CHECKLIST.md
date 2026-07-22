# Manual Testing Checklist

## Startup

- [ ] Page works on localhost or HTTPS
- [ ] Start requests camera permission
- [ ] Optional microphone permission only appears when enabled
- [ ] Permission rejection shows a useful error
- [ ] Start–cancel–start works repeatedly

## Recording

- [ ] Recording starts automatically
- [ ] Countdown runs without background music
- [ ] Music starts immediately after the countdown and is audible
- [ ] Countdown is visible and included in the recorded video
- [ ] Recording timer increases
- [ ] Auto-stop follows the selected duration
- [ ] Stop opens preview
- [ ] Downloaded file contains video and music
- [ ] Optional microphone is included when enabled

## Gestures

- [ ] Peace activates blur after stable detection
- [ ] Blur does not flicker on a single noisy frame
- [ ] Fist plays the sound once per activation
- [ ] Fist sound is included in the downloaded recording
- [ ] No hand resets the active effect

## Responsive UI

- [ ] Android Chrome portrait
- [ ] Android Chrome landscape
- [ ] Desktop Chrome
- [ ] Desktop Edge
- [ ] Safe-area spacing works on notched devices

## Cleanup

- [ ] Camera indicator turns off after Stop
- [ ] Camera indicator turns off after Cancel
- [ ] Audio stops after leaving a session
- [ ] Preview URL is released when returning to lobby
