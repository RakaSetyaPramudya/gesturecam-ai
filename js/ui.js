import { extensionForMimeType } from "./recorder.js?v=1.9.0";

export class UIManager {
  constructor() {
    this.lobby = document.getElementById("lobby");
    this.cameraScreen = document.getElementById("camera-screen");
    this.previewScreen = document.getElementById("preview-screen");
    this.loadingState = document.getElementById("loading-state");
    this.loadingText = document.getElementById("loading-text");
    this.gestureStatus = document.getElementById("gesture-status");
    this.fps = document.getElementById("fps");
    this.recordTime = document.getElementById("record-time");
    this.supportStatus = document.getElementById("support-status");
    this.preview = document.getElementById("recording-preview");
    this.fileInfo = document.getElementById("file-info");
    this.formatNote = document.getElementById("format-note");
    this.downloadButton = document.getElementById("download-btn");
    this.shareButton = document.getElementById("share-btn");
    this.toast = document.getElementById("toast");
    this.previewUrl = null;
    this.previewDuration = 0;
    this.previewShareable = false;
    this.toastTimer = 0;
  }

  showLobby() { this.#show(this.lobby); }
  showCamera() { this.#show(this.cameraScreen); }
  showPreview() { this.#show(this.previewScreen); }

  #show(active) {
    for (const screen of [this.lobby, this.cameraScreen, this.previewScreen]) {
      screen.classList.toggle("hidden", screen !== active);
    }
    window.requestAnimationFrame(() => {
      window.scrollTo(0, 0);
      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;
    });
  }

  setLoading(visible, text = "Menyiapkan kamera...") {
    this.loadingText.textContent = text;
    this.loadingState.classList.toggle("hidden", !visible);
  }

  setGesture(text) { this.gestureStatus.textContent = text; }
  setFps(value) { this.fps.textContent = `${value} FPS`; }
  setRecordTime(text) { this.recordTime.textContent = text; }

  setSupport(message, isError = false) {
    this.supportStatus.textContent = message;
    this.supportStatus.classList.toggle("error", isError);
  }

  getOptions() {
    return {
      includeMicrophone: document.getElementById("microphone-toggle").checked,
      maxDurationSeconds: Number(document.getElementById("duration-select").value) || 60,
    };
  }

  async setPreview(blob, { conversionFailed = false, mediaMetadata = null } = {}) {
    this.clearPreview();
    this.previewUrl = URL.createObjectURL(blob);
    this.preview.src = this.previewUrl;
    this.preview.load();

    const browserDuration = await waitForVideoDuration(this.preview).catch(() => 0);
    const probedDuration = Number(mediaMetadata?.durationSeconds) || 0;
    this.previewDuration = browserDuration > 0 ? browserDuration : probedDuration;

    const extension = extensionForMimeType(blob.type);
    const isMp4 = extension === "mp4";
    const hasValidDuration = Number.isFinite(this.previewDuration) && this.previewDuration >= 0.5;
    const sizeMb = (blob.size / 1024 / 1024).toFixed(1);
    const durationText = hasValidDuration ? ` · ${formatDuration(this.previewDuration)}` : "";

    this.fileInfo.textContent = `${extension.toUpperCase()} · ${sizeMb} MB${durationText}`;
    this.downloadButton.textContent = isMp4 ? "Download MP4" : "Download Rekaman Asli";
    this.shareButton.textContent = "Bagikan ke aplikasi";

    this.previewShareable = isMp4 && hasValidDuration && !conversionFailed;

    if (this.previewShareable) {
      this.formatNote.textContent = "MP4 H.264/AAC dengan durasi container, video, dan audio yang konsisten. Siap dicoba di WhatsApp Status atau TikTok Story.";
    } else if (conversionFailed) {
      this.formatNote.textContent = "Perbaikan MP4 gagal. File cadangan mungkin bisa diputar, tetapi belum aman untuk Story.";
    } else {
      this.formatNote.textContent = "Metadata durasi video belum valid, jadi fitur bagikan dinonaktifkan.";
    }
    this.formatNote.classList.toggle("warning", !this.previewShareable);

    const supportsFileShare =
      typeof navigator.share === "function" &&
      typeof navigator.canShare === "function" &&
      typeof File === "function";
    this.shareButton.classList.toggle("hidden", !supportsFileShare);
    this.shareButton.disabled = !this.previewShareable;
  }

  clearPreview() {
    this.preview.pause();
    this.preview.removeAttribute("src");
    this.preview.load();
    if (this.previewUrl) URL.revokeObjectURL(this.previewUrl);
    this.previewUrl = null;
    this.previewDuration = 0;
    this.previewShareable = false;
    this.shareButton.disabled = false;
    if (this.formatNote) {
      this.formatNote.textContent = "";
      this.formatNote.classList.remove("warning");
    }
  }

  download(blob) {
    const extension = extensionForMimeType(blob.type);
    const now = new Date();
    const pad = (value) => String(value).padStart(2, "0");
    const timestamp = [
      now.getFullYear(),
      pad(now.getMonth() + 1),
      pad(now.getDate()),
      "-",
      pad(now.getHours()),
      pad(now.getMinutes()),
      pad(now.getSeconds()),
    ].join("");
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `gesturecam-${timestamp}.${extension}`;
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 5_000);
  }

  async share(blob) {
    if (!this.previewShareable) {
      throw new Error("Video belum memiliki format dan durasi yang valid untuk dibagikan.");
    }
    const file = new File([blob], "gesturecam.mp4", { type: "video/mp4" });
    if (!navigator.canShare?.({ files: [file] })) {
      throw new Error("Browser ini belum mendukung share file MP4 tersebut.");
    }
    await navigator.share({
      files: [file],
      title: "GestureCam AI",
      text: "Hasil rekaman GestureCam AI",
    });
  }

  showToast(message, durationMs = 3_500) {
    this.toast.textContent = message;
    this.toast.classList.add("show");
    window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => this.toast.classList.remove("show"), durationMs);
  }
}

function waitForVideoDuration(video, timeoutMs = 10_000) {
  return new Promise((resolve, reject) => {
    const finish = () => {
      cleanup();
      const duration = Number(video.duration);
      if (Number.isFinite(duration) && duration > 0) resolve(duration);
      else reject(new Error("Durasi video tidak valid."));
    };
    const fail = () => {
      cleanup();
      reject(new Error("Metadata preview gagal dimuat."));
    };
    const cleanup = () => {
      window.clearTimeout(timer);
      video.removeEventListener("loadedmetadata", finish);
      video.removeEventListener("durationchange", finish);
      video.removeEventListener("error", fail);
    };
    const timer = window.setTimeout(fail, timeoutMs);
    video.addEventListener("loadedmetadata", finish, { once: true });
    video.addEventListener("durationchange", finish, { once: true });
    video.addEventListener("error", fail, { once: true });

    if (video.readyState >= 1) finish();
  });
}

function formatDuration(seconds) {
  const total = Math.max(0, Math.round(seconds));
  const minutes = Math.floor(total / 60);
  const remaining = total % 60;
  return `${String(minutes).padStart(2, "0")}:${String(remaining).padStart(2, "0")}`;
}
