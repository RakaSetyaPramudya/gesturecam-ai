import { CONFIG } from "./config.js";

const MIME_CANDIDATES = [
  "video/webm;codecs=vp9,opus",
  "video/webm;codecs=vp8,opus",
  "video/webm",
  "video/mp4",
];

export class RecorderManager {
  constructor() {
    this.recorder = null;
    this.canvasStream = null;
    this.chunks = [];
    this.stopPromise = null;
  }

  static isSupported() {
    return typeof MediaRecorder !== "undefined" &&
      typeof HTMLCanvasElement.prototype.captureStream === "function";
  }

  start(canvas, audioStream) {
    if (!RecorderManager.isSupported()) {
      throw new Error("Browser ini belum mendukung perekaman canvas.");
    }
    if (this.recorder?.state === "recording") {
      throw new Error("Recorder masih aktif.");
    }

    this.canvasStream = canvas.captureStream(CONFIG.recording.fps);
    const tracks = [...this.canvasStream.getVideoTracks()];
    if (audioStream?.getAudioTracks?.().length) {
      tracks.push(...audioStream.getAudioTracks());
    }

    const stream = new MediaStream(tracks);
    const mimeType = selectMimeType();
    const options = {
      videoBitsPerSecond: CONFIG.recording.videoBitsPerSecond,
      audioBitsPerSecond: CONFIG.recording.audioBitsPerSecond,
      ...(mimeType ? { mimeType } : {}),
    };

    this.chunks = [];
    this.recorder = new MediaRecorder(stream, options);
    this.recorder.addEventListener("dataavailable", (event) => {
      if (event.data?.size > 0) this.chunks.push(event.data);
    });
    this.recorder.start(1000);
    return this.recorder.mimeType || mimeType || "video/webm";
  }

  stop() {
    if (!this.recorder || this.recorder.state === "inactive") {
      return Promise.resolve(null);
    }
    if (this.stopPromise) return this.stopPromise;

    this.stopPromise = new Promise((resolve, reject) => {
      const recorder = this.recorder;
      recorder.addEventListener("stop", () => {
        const type = recorder.mimeType || this.chunks[0]?.type || "video/webm";
        const blob = new Blob(this.chunks, { type });
        this.#cleanupCanvasTrack();
        this.recorder = null;
        this.chunks = [];
        this.stopPromise = null;
        resolve(blob);
      }, { once: true });
      recorder.addEventListener("error", (event) => {
        this.#cleanupCanvasTrack();
        this.stopPromise = null;
        reject(event.error || new Error("Perekaman gagal."));
      }, { once: true });
      recorder.stop();
    });

    return this.stopPromise;
  }

  async discard() {
    const blob = await this.stop();
    return Boolean(blob);
  }

  isRecording() {
    return this.recorder?.state === "recording";
  }

  #cleanupCanvasTrack() {
    this.canvasStream?.getVideoTracks().forEach((track) => track.stop());
    this.canvasStream = null;
  }
}

function selectMimeType() {
  return MIME_CANDIDATES.find((type) => MediaRecorder.isTypeSupported(type)) || "";
}

export function extensionForMimeType(type = "") {
  return type.includes("mp4") ? "mp4" : "webm";
}
