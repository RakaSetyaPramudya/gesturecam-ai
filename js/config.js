export const CONFIG = Object.freeze({
  camera: {
    width: 1280,
    height: 720,
    facingMode: "user",
    frameRate: 30,
    // Lower-resolution, lower-frequency inference leaves the main thread free
    // to render and record a stable 30-second timeline on Android phones.
    detectionFps: 10,
    inferenceMaxSide: 320,
    modelComplexity: 0,
    warmupFrames: 2,
  },
  recording: {
    fps: 30,
    videoBitsPerSecond: 3_500_000,
    audioBitsPerSecond: 160_000,
  },
  audio: {
    musicVolume: 0.48,
    sfxVolume: 1,
    microphoneVolume: 1,
  },
  gesture: {
    enterFrames: 4,
    exitFrames: 3,
    fistCooldownMs: 1_200,
  },
  effect: {
    blurPixels: 20,
  },
});
