import { CONFIG } from "./config.js";
import { CameraManager } from "./camera.js";
import { AudioManager } from "./audio.js";
import { MediaPipeManager } from "./mediapipe.js?v=1.8.0";
import { GestureManager } from "./gesture.js";
import { Renderer, formatTime } from "./renderer.js";
import { RecorderManager } from "./recorder.js?v=1.8.0";
import { UIManager } from "./ui.js?v=1.8.0";
import { Mp4Converter } from "./mp4-converter.js?v=1.8.0";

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
  stopButton.disabled = true;
  cancelButton.disabled = true;
  ui.clearPreview();
  currentBlob = null;
  ui.showCamera();
  ui.setLoading(true, "Membuka kamera...");
  gesture.reset();

  try {
    const options = ui.getOptions();

    // Unlock audio while this code is still inside the START button gesture.
    // The music stays muted and is reset to second 0 after the countdown.
    await audio.prepare(null);
    await audio.primeMusic();

    const cameraStream = await camera.start({
      includeMicrophone: options.includeMicrophone,
    });

    renderer.start();
    await waitForStableCameraFrames();
    await audio.prepare(cameraStream);

    // The first MediaPipe inference is the heaviest one on Android because the
    // WASM model still has to compile. Do it before the countdown and before
    // MediaRecorder starts, so the 3-2-1 animation and output timeline stay smooth.
    ui.setLoading(true, "Memanaskan model gesture...");
    await mediapipe.init((results) => gesture.update(results));
    await mediapipe.warmUp();

    ui.setLoading(false);
    await runCountdown();

    // The final video now starts AFTER the countdown. Recording, music, timer,
    // and gesture detection begin from the same monotonic timestamp.
    const mimeType = recorder.start(canvas, audio.getRecordingStream());
    sessionStartedAt = performance.now();
    renderer.setRecording(true, sessionStartedAt);
    startTimer();
    await audio.playMusic();
    mediapipe.start();

    autoStopTimeout = window.setTimeout(() => {
      ui.showToast("Batas rekaman tercapai. Menyiapkan preview...");
      stopSession({ showPreview: true });
    }, options.maxDurationSeconds * 1000);

    stopButton.disabled = false;
    cancelButton.disabled = false;
    console.info(`Recording started with ${mimeType || "browser default codec"}`);
  } catch (error) {
    console.error(error);
    await cleanupSession();
    ui.showLobby();
    ui.showToast(humanizeError(error));
  } finally {
    sessionBusy = false;
    startButton.disabled = false;
  }
}

async function stopSession({ showPreview }) {
  if (sessionBusy || !recorder.isRecording()) return;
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
  const confirmed = window.confirm(
    "Batalkan rekaman ini? Video yang sedang direkam tidak akan disimpan.",
  );
  if (!confirmed) return;
  await stopSession({ showPreview: false });
}

async function cleanupSession({ keepLoading = false } = {}) {
  window.clearInterval(timerInterval);
  window.clearTimeout(autoStopTimeout);
  timerInterval = 0;
  autoStopTimeout = 0;
  sessionStartedAt = 0;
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
  const steps = [
    { label: 3, durationMs: 1_000 },
    { label: 2, durationMs: 1_000 },
    { label: 1, durationMs: 1_000 },
    { label: "GO!", durationMs: 300 },
  ];

  // Absolute deadlines prevent small delays from accumulating into a much
  // longer countdown. MediaPipe is deliberately idle during this sequence.
  let deadline = performance.now();
  for (const step of steps) {
    renderer.setCountdown(step.label);
    deadline += step.durationMs;
    await waitUntil(deadline);
  }
  renderer.setCountdown("");
  await nextPaint();
}

async function waitForStableCameraFrames() {
  const timeoutAt = performance.now() + 4_000;
  let stableFrames = 0;

  while (stableFrames < 8) {
    await nextPaint();
    const ready =
      video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA &&
      video.videoWidth > 0 &&
      video.videoHeight > 0;

    stableFrames = ready ? stableFrames + 1 : 0;
    if (performance.now() > timeoutAt) {
      throw new Error("Frame kamera belum stabil. Tutup aplikasi kamera lain lalu coba lagi.");
    }
  }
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

function waitUntil(deadline) {
  return new Promise((resolve) => {
    const schedule = () => {
      const remaining = deadline - performance.now();
      if (remaining <= 0) {
        requestAnimationFrame(() => resolve());
        return;
      }
      window.setTimeout(schedule, Math.min(remaining, 100));
    };
    schedule();
  });
}

function nextPaint() {
  return new Promise((resolve) => requestAnimationFrame(() => resolve()));
}
