import { CONFIG } from "./config.js";

export class CameraManager {
  constructor(videoElement) {
    this.video = videoElement;
    this.stream = null;
  }

  async start({ includeMicrophone = false } = {}) {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error("Browser ini tidak mendukung akses kamera.");
    }

    this.stop();

    const constraints = {
      video: {
        width: { ideal: CONFIG.camera.width },
        height: { ideal: CONFIG.camera.height },
        frameRate: { ideal: CONFIG.camera.frameRate, max: CONFIG.camera.frameRate },
        facingMode: CONFIG.camera.facingMode,
      },
      audio: includeMicrophone
        ? {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          }
        : false,
    };

    this.stream = await navigator.mediaDevices.getUserMedia(constraints);
    this.video.srcObject = this.stream;
    await this.video.play();
    await this.#waitForVideoDimensions();
    return this.stream;
  }

  #waitForVideoDimensions() {
    if (this.video.videoWidth > 0 && this.video.videoHeight > 0) {
      return Promise.resolve();
    }

    return new Promise((resolve, reject) => {
      const timeout = window.setTimeout(() => {
        cleanup();
        reject(new Error("Kamera aktif, tetapi frame video belum tersedia."));
      }, 8_000);

      const onReady = () => {
        if (this.video.videoWidth === 0) return;
        cleanup();
        resolve();
      };

      const cleanup = () => {
        window.clearTimeout(timeout);
        this.video.removeEventListener("loadedmetadata", onReady);
        this.video.removeEventListener("resize", onReady);
      };

      this.video.addEventListener("loadedmetadata", onReady);
      this.video.addEventListener("resize", onReady);
    });
  }

  getStream() {
    return this.stream;
  }

  stop() {
    if (this.stream) {
      this.stream.getTracks().forEach((track) => track.stop());
    }
    this.stream = null;
    this.video.pause();
    this.video.srcObject = null;
  }
}
