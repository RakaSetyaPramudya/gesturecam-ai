import { CONFIG } from "./config.js";

// Prioritaskan MP4 (H.264 + AAC) agar hasil lebih mudah diterima aplikasi
// mobile seperti WhatsApp dan TikTok. WEBM tetap dipakai sebagai fallback
// jika browser/perangkat belum mampu merekam MP4 secara native.
const MIME_CANDIDATES = [
  'video/mp4;codecs="avc3.42E01E,mp4a.40.2"',
  'video/mp4;codecs="avc1.424028,mp4a.40.2"',
  'video/mp4;codecs="avc1.42E01E,mp4a.40.2"',
  'video/mp4;codecs="avc1,mp4a.40.2"',
  "video/mp4",
  "video/webm;codecs=vp9,opus",
  "video/webm;codecs=vp8,opus",
  "video/webm",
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
    const baseOptions = {
      videoBitsPerSecond: CONFIG.recording.videoBitsPerSecond,
      audioBitsPerSecond: CONFIG.recording.audioBitsPerSecond,
    };

    this.chunks = [];
    this.recorder = createCompatibleRecorder(stream, baseOptions);
    this.recorder.addEventListener("dataavailable", (event) => {
      if (event.data?.size > 0) this.chunks.push(event.data);
    });
    this.recorder.start(1000);
    return this.recorder.mimeType || "video/webm";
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

function createCompatibleRecorder(stream, baseOptions) {
  const supportedTypes = MIME_CANDIDATES.filter((type) => {
    try {
      return MediaRecorder.isTypeSupported(type);
    } catch {
      return false;
    }
  });

  for (const mimeType of supportedTypes) {
    try {
      return new MediaRecorder(stream, { ...baseOptions, mimeType });
    } catch (error) {
      console.warn(`MediaRecorder gagal memakai ${mimeType}, mencoba format berikutnya.`, error);
    }
  }

  // Biarkan browser memilih format default sebagai fallback terakhir.
  return new MediaRecorder(stream, baseOptions);
}

export function extensionForMimeType(type = "") {
  return type.toLowerCase().includes("mp4") ? "mp4" : "webm";
}
