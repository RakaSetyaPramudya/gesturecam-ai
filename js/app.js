import { CONFIG } from "./config.js";
import { CameraManager } from "./camera.js";
import { AudioManager } from "./audio.js";
import { MediaPipeManager } from "./mediapipe.js";
import { GestureManager } from "./gesture.js";
import { Renderer, formatTime } from "./renderer.js";
import { RecorderManager } from "./recorder.js?v=1.7.0";
import { UIManager } from "./ui.js?v=1.7.0";
import { Mp4Converter } from "./mp4-converter.js?v=1.7.0";

const video = document.getElementById("webcam");
const canvas = document.getElementById("output-canvas");
const startButton = document.getElementById("start-btn");
const stopButton = document.getElementById("stop-btn");
const cancelButton = document.getElementById("cancel-btn");
const downloadButton = document.getElementById("download-btn");
const shareButton = document.getElementById("share-btn");
const retakeButton = document.getElementById("retake-btn");
const backButton = document.getElementById("back-btn");

const ui = new UIManager();
const camera = new CameraManager(video);
const audio = new AudioManager();
const recorder = new RecorderManager();
const mp4Converter = new Mp4Converter();
const renderer = new Renderer(canvas, video, { onFps: (fps) => ui.setFps(fps) });
const mediapipe = new MediaPipeManager(video);
const gesture = new GestureManager({ renderer, audio, ui });

let currentBlob = null;
let timerInterval = 0;
let autoStopTimeout = 0;
let sessionStartedAt = 0;
let sessionBusy = false;

startButton.addEventListener("click", () => startSession());
stopButton.addEventListener("click", () => stopSession({ showPreview: true }));
cancelButton.addEventListener("click", () => cancelSession());
downloadButton.addEventListener("click", () => currentBlob && ui.download(currentBlob));
shareButton.addEventListener("click", () => shareCurrentVideo());
retakeButton.addEventListener("click", () => startSession());
backButton.addEventListener("click", () => {
  ui.clearPreview();
  currentBlob = null;
  ui.showLobby();
});

window.addEventListener("beforeunload", (event) => {
  if (!recorder.isRecording()) return;
  event.preventDefault();
  event.returnValue = "";
});

checkSupport();

async function startSession() {
  if (sessionBusy || recorder.isRecording()) return;
  sessionBusy = true;
  startButton.disabled = true;
  ui.clearPreview();
  currentBlob = null;
  ui.showCamera();
  ui.setLoading(true, "Membuka kamera...");
  stopButton.disabled = true;
  cancelButton.disabled = true;
  gesture.reset();

  try {
    const options = ui.getOptions();
    // Siapkan dan "unlock" audio langsung dari klik START agar playback setelah
    // countdown tidak diblokir kebijakan autoplay browser. Musik masih senyap.
    await audio.prepare(null);
    await audio.primeMusic();
    const cameraStream = await camera.start({ includeMicrophone: options.includeMicrophone });

    ui.setLoading(true, "Menyiapkan audio dan model gesture...");
    renderer.start();
    await audio.prepare(cameraStream);
    await mediapipe.init((results) => gesture.update(results));
    mediapipe.start();

    const mimeType = recorder.start(canvas, audio.getRecordingStream());
    sessionStartedAt = performance.now();
    renderer.setRecording(true, sessionStartedAt);
    startTimer();

    ui.setLoading(false);
    await runCountdown();

    // Rekaman sudah berjalan selama countdown, tetapi musik baru terdengar tepat
    // setelah countdown selesai agar timing tren tetap pas.
    await audio.playMusic();

    autoStopTimeout = window.setTimeout(() => {
      ui.showToast("Batas rekaman tercapai. Menyiapkan preview...");
      stopSession({ showPreview: true });
    }, options.maxDurationSeconds * 1000);

    console.info(`Recording started with ${mimeType || "browser default codec"}`);
  } catch (error) {
    console.error(error);
    await cleanupSession();
    ui.showLobby();
    ui.showToast(humanizeError(error));
  } finally {
    sessionBusy = false;
    startButton.disabled = false;
    stopButton.disabled = false;
    cancelButton.disabled = false;
  }
}

async function stopSession({ showPreview }) {
  if (sessionBusy) return;
  sessionBusy = true;
  stopButton.disabled = true;
  cancelButton.disabled = true;
  ui.setLoading(true, "Memproses video...");

  try {
    const recordedDurationSeconds = Math.max(
      0.1,
      (performance.now() - sessionStartedAt) / 1000,
    );
    const blobPromise = recorder.stop();
    audio.stopAll();
    const recordedBlob = await blobPromise;
    await cleanupSession({ keepLoading: true });

    if (recordedBlob?.size && showPreview) {
      let finalBlob = recordedBlob;
      let mediaMetadata = null;
      let conversionFailed = false;

      // Semua hasil, termasuk MP4 native dari browser, dinormalisasi ulang.
      // MP4 native tertentu bisa diputar tetapi memiliki metadata durasi 0 detik.
      try {
        const result = await mp4Converter.convert(recordedBlob, {
          expectedDurationSeconds: recordedDurationSeconds,
          onStatus: (message) => ui.setLoading(true, message),
          onProgress: (progress) => {
            const percent = Math.max(0, Math.min(100, Math.round(progress * 100)));
            ui.setLoading(true, `Memperbaiki MP4... ${percent}%`);
          },
        });
        finalBlob = result.blob;
        mediaMetadata = result.metadata;
      } catch (conversionError) {
        conversionFailed = true;
        console.error("MP4 normalization failed", conversionError);
        ui.showToast(
          `${conversionError.message} Rekaman asli tetap tersedia sebagai cadangan.`,
          8_000,
        );
      }

      currentBlob = finalBlob;
      ui.showPreview();
      await ui.setPreview(finalBlob, { conversionFailed, mediaMetadata });
    } else {
      ui.showLobby();
    }
  } catch (error) {
    console.error(error);
    await cleanupSession();
    ui.showLobby();
    ui.showToast(`Gagal menyimpan rekaman: ${error.message}`);
  } finally {
    ui.setLoading(false);
    stopButton.disabled = false;
    cancelButton.disabled = false;
    sessionBusy = false;
  }
}

async function cancelSession() {
  const confirmed = window.confirm("Batalkan rekaman ini? Video yang sedang direkam tidak akan disimpan.");
  if (!confirmed) return;
  await stopSession({ showPreview: false });
}

async function cleanupSession({ keepLoading = false } = {}) {
  window.clearInterval(timerInterval);
  window.clearTimeout(autoStopTimeout);
  timerInterval = 0;
  autoStopTimeout = 0;
  renderer.setRecording(false);
  renderer.setCountdown("");
  gesture.reset();
  audio.stopAll();
  await mediapipe.stop();
  camera.stop();
  renderer.stop();
  ui.setRecordTime("00:00");
  ui.setFps(0);
  if (!keepLoading) ui.setLoading(false);
}

function startTimer() {
  window.clearInterval(timerInterval);
  timerInterval = window.setInterval(() => {
    const elapsed = (performance.now() - sessionStartedAt) / 1000;
    ui.setRecordTime(formatTime(elapsed));
  }, 250);
}

async function runCountdown() {
  for (const value of CONFIG.countdown) {
    renderer.setCountdown(value);
    await sleep(value === "GO!" ? 500 : 850);
  }
  renderer.setCountdown("");
}

async function shareCurrentVideo() {
  if (!currentBlob) return;
  try {
    await ui.share(currentBlob);
  } catch (error) {
    ui.showToast(error.message || "Video belum bisa dibagikan dari browser ini.");
  }
}

function checkSupport() {
  const failures = [];
  if (!window.isSecureContext && location.hostname !== "localhost") {
    failures.push("Buka lewat HTTPS atau localhost");
  }
  if (!navigator.mediaDevices?.getUserMedia) failures.push("Camera API tidak tersedia");
  if (!RecorderManager.isSupported()) failures.push("MediaRecorder/canvas recording tidak tersedia");
  if (!(window.AudioContext || window.webkitAudioContext)) failures.push("Web Audio tidak tersedia");

  if (failures.length) {
    ui.setSupport(failures.join(" · "), true);
    startButton.disabled = true;
  } else {
    ui.setSupport("Siap digunakan di Chrome/Edge modern.");
  }
}

function humanizeError(error) {
  const name = error?.name;
  if (name === "NotAllowedError") return "Izin kamera/mikrofon ditolak. Aktifkan izin browser lalu coba lagi.";
  if (name === "NotFoundError") return "Kamera atau mikrofon tidak ditemukan di perangkat ini.";
  if (name === "NotReadableError") return "Kamera sedang digunakan aplikasi lain. Tutup aplikasi tersebut lalu coba lagi.";
  return error?.message || "GestureCam gagal dimulai.";
}

function sleep(ms) {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}
