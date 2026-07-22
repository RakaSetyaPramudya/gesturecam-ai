import { CONFIG } from "./config.js";

export class MediaPipeManager {
  constructor(videoElement) {
    this.video = videoElement;
    this.hands = null;
    this.callback = null;
    this.running = false;
    this.processing = false;
    this.animationFrame = 0;
    this.lastDetectionAt = 0;
    this.inputCanvas = document.createElement("canvas");
    this.inputContext = this.inputCanvas.getContext("2d", {
      alpha: false,
      desynchronized: true,
    });
  }

  async init(callback) {
    if (typeof window.Hands !== "function") {
      throw new Error("Model MediaPipe Hands gagal dimuat.");
    }

    this.callback = callback;
    this.hands = new window.Hands({
      locateFile: (file) =>
        `https://cdn.jsdelivr.net/npm/@mediapipe/hands@0.4.1675469240/${file}`,
    });

    this.hands.setOptions({
      maxNumHands: 1,
      // Complexity 0 is significantly lighter on Android and is enough for
      // the four simple finger-state gestures used by this app.
      modelComplexity: CONFIG.camera.modelComplexity,
      minDetectionConfidence: 0.68,
      minTrackingConfidence: 0.68,
      selfieMode: true,
    });

    this.hands.onResults((results) => {
      if (this.running) this.callback?.(results);
    });
  }

  async warmUp() {
    if (!this.hands) throw new Error("MediaPipe belum diinisialisasi.");
    if (this.video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) {
      throw new Error("Frame kamera belum siap untuk model gesture.");
    }

    // The first send compiles/loads the WASM graph and may take seconds on a
    // phone. Keep it outside both countdown and recording.
    for (let index = 0; index < CONFIG.camera.warmupFrames; index += 1) {
      await this.#sendCurrentFrame();
      await delay(40);
    }
  }

  start() {
    if (!this.hands) throw new Error("MediaPipe belum diinisialisasi.");
    if (this.running) return;
    this.running = true;
    this.lastDetectionAt = 0;
    this.#loop(performance.now());
  }

  async #loop(timestamp) {
    if (!this.running) return;

    const interval = 1000 / CONFIG.camera.detectionFps;
    const canProcess =
      !this.processing &&
      this.video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA &&
      timestamp - this.lastDetectionAt >= interval;

    if (canProcess) {
      this.processing = true;
      this.lastDetectionAt = timestamp;
      try {
        await this.#sendCurrentFrame();
      } catch (error) {
        if (this.running) console.warn("MediaPipe frame gagal diproses:", error);
      } finally {
        this.processing = false;
      }
    }

    this.animationFrame = requestAnimationFrame((next) => this.#loop(next));
  }

  async #sendCurrentFrame() {
    this.#drawLowResolutionInput();
    await this.hands.send({ image: this.inputCanvas });
  }

  #drawLowResolutionInput() {
    const sourceWidth = this.video.videoWidth || CONFIG.camera.width;
    const sourceHeight = this.video.videoHeight || CONFIG.camera.height;
    const maxSide = CONFIG.camera.inferenceMaxSide;
    const scale = Math.min(1, maxSide / Math.max(sourceWidth, sourceHeight));
    const width = Math.max(2, Math.round(sourceWidth * scale));
    const height = Math.max(2, Math.round(sourceHeight * scale));

    if (this.inputCanvas.width !== width || this.inputCanvas.height !== height) {
      this.inputCanvas.width = width;
      this.inputCanvas.height = height;
    }

    this.inputContext.drawImage(this.video, 0, 0, width, height);
  }

  async stop() {
    this.running = false;
    cancelAnimationFrame(this.animationFrame);
    this.animationFrame = 0;
    this.callback = null;

    if (this.hands) {
      try { await this.hands.close(); } catch (_) { /* no-op */ }
    }
    this.hands = null;
    this.processing = false;
  }
}

function delay(ms) {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}
