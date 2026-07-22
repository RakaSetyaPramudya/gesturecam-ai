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
      modelComplexity: 1,
      minDetectionConfidence: 0.72,
      minTrackingConfidence: 0.72,
      selfieMode: true,
    });

    this.hands.onResults((results) => {
      if (this.running) this.callback?.(results);
    });
  }

  start() {
    if (!this.hands) throw new Error("MediaPipe belum diinisialisasi.");
    if (this.running) return;
    this.running = true;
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
        await this.hands.send({ image: this.video });
      } catch (error) {
        if (this.running) console.warn("MediaPipe frame gagal diproses:", error);
      } finally {
        this.processing = false;
      }
    }

    this.animationFrame = requestAnimationFrame((next) => this.#loop(next));
  }

  async stop() {
    this.running = false;
    cancelAnimationFrame(this.animationFrame);
    this.animationFrame = 0;
    this.processing = false;
    this.callback = null;

    if (this.hands) {
      try { await this.hands.close(); } catch (_) { /* no-op */ }
    }
    this.hands = null;
  }
}
