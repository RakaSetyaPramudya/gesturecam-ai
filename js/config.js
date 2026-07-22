export const CONFIG = Object.freeze({
  camera: {
    width: 1280,
    height: 720,
    facingMode: "user",
    frameRate: 30,
    detectionFps: 20,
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
    enterFrames: 5,
    exitFrames: 4,
    fistCooldownMs: 1_200,
  },
  effect: {
    blurPixels: 20,
  },
  countdown: [3, 2, 1, "GO!"],
});
