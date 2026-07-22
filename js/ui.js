import { extensionForMimeType } from "./recorder.js";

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
    this.toastTimer = 0;
  }

  showLobby() { this.#show(this.lobby); }
  showCamera() { this.#show(this.cameraScreen); }
  showPreview() { this.#show(this.previewScreen); }

  #show(active) {
    for (const screen of [this.lobby, this.cameraScreen, this.previewScreen]) {
      screen.classList.toggle("hidden", screen !== active);
    }

    // Mobile users may scroll down to reach START. Reset the document position
    // whenever the app switches screens so previews and controls never open cropped.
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

  setPreview(blob, { conversionFailed = false } = {}) {
    this.clearPreview();
    this.previewUrl = URL.createObjectURL(blob);
    this.preview.src = this.previewUrl;
    this.preview.load();

    const extension = extensionForMimeType(blob.type);
    const isMp4 = extension === "mp4";
    const sizeMb = (blob.size / 1024 / 1024).toFixed(1);
    this.fileInfo.textContent = `${extension.toUpperCase()} · ${sizeMb} MB`;
    this.downloadButton.textContent = isMp4 ? "Download MP4" : "Download WEBM";
    this.shareButton.textContent = isMp4 ? "Bagikan MP4 ke aplikasi" : "Bagikan WEBM ke aplikasi";

    this.formatNote.textContent = isMp4
      ? "File MP4 sudah siap untuk dipilih dari galeri WhatsApp Status dan TikTok Story."
      : conversionFailed
        ? "Konversi MP4 gagal di perangkat ini. WEBM disimpan sebagai cadangan; coba rekam maksimal 30 detik dengan internet aktif."
        : "Browser ini menghasilkan WEBM dan konversi MP4 belum selesai.";
    this.formatNote.classList.toggle("warning", !isMp4);

    const canShare =
      typeof navigator.share === "function" &&
      typeof navigator.canShare === "function" &&
      typeof File === "function";
    this.shareButton.classList.toggle("hidden", !canShare);
  }

  clearPreview() {
    this.preview.pause();
    this.preview.removeAttribute("src");
    this.preview.load();
    if (this.previewUrl) URL.revokeObjectURL(this.previewUrl);
    this.previewUrl = null;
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
    window.setTimeout(() => URL.revokeObjectURL(url), 2_000);
  }

  async share(blob) {
    const extension = extensionForMimeType(blob.type);
    const file = new File([blob], `gesturecam.${extension}`, { type: blob.type });
    if (!navigator.canShare?.({ files: [file] })) {
      throw new Error("Browser ini belum mendukung share file video tersebut.");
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
