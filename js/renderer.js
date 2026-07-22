import { CONFIG } from "./config.js";

export class Renderer {
  constructor(canvas, video, { onFps } = {}) {
    this.canvas = canvas;
    this.video = video;
    this.context = canvas.getContext("2d", { alpha: false });
    this.onFps = onFps;
    this.running = false;
    this.animationFrame = 0;
    this.blurActive = false;
    this.gestureLabel = "👋 Menunggu gesture";
    this.countdownLabel = "";
    this.recording = false;
    this.recordingStartedAt = 0;
    this.frameCounter = 0;
    this.fpsWindowStartedAt = performance.now();
    this.resize = this.resize.bind(this);
  }

  start() {
    if (this.running) return;
    this.running = true;
    window.addEventListener("resize", this.resize);
    window.addEventListener("orientationchange", this.resize);
    this.resize();
    this.#draw(performance.now());
  }

  stop() {
    this.running = false;
    cancelAnimationFrame(this.animationFrame);
    window.removeEventListener("resize", this.resize);
    window.removeEventListener("orientationchange", this.resize);
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    const aspect = Math.max(0.3, rect.width / Math.max(rect.height, 1));
    let width;
    let height;

    if (aspect >= 1) {
      width = 1280;
      height = Math.round(width / aspect);
    } else {
      height = 1280;
      width = Math.round(height * aspect);
    }

    this.canvas.width = Math.max(2, width - (width % 2));
    this.canvas.height = Math.max(2, height - (height % 2));
  }

  setBlur(active) { this.blurActive = Boolean(active); }
  setGesture(label) { this.gestureLabel = label; }
  setCountdown(label) { this.countdownLabel = label ? String(label) : ""; }

  setRecording(active, startedAt = performance.now()) {
    this.recording = Boolean(active);
    this.recordingStartedAt = active ? startedAt : 0;
  }

  getElapsedSeconds(now = performance.now()) {
    if (!this.recording || !this.recordingStartedAt) return 0;
    return Math.max(0, (now - this.recordingStartedAt) / 1000);
  }

  #draw(now) {
    if (!this.running) return;
    const { context: ctx, canvas } = this;
    const width = canvas.width;
    const height = canvas.height;

    ctx.save();
    ctx.fillStyle = "#02040a";
    ctx.fillRect(0, 0, width, height);

    if (this.video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
      this.#drawVideoCover(ctx, width, height);
    }

    this.#drawOverlay(ctx, width, height, now);
    ctx.restore();

    this.#updateFps(now);
    this.animationFrame = requestAnimationFrame((next) => this.#draw(next));
  }

  #drawVideoCover(ctx, width, height) {
    const videoWidth = this.video.videoWidth || width;
    const videoHeight = this.video.videoHeight || height;
    const overscan = this.blurActive ? CONFIG.effect.blurPixels * 2.2 : 0;
    const targetWidth = width + overscan * 2;
    const targetHeight = height + overscan * 2;
    const scale = Math.max(targetWidth / videoWidth, targetHeight / videoHeight);
    const drawWidth = videoWidth * scale;
    const drawHeight = videoHeight * scale;
    const x = (width - drawWidth) / 2;
    const y = (height - drawHeight) / 2;

    ctx.save();
    ctx.translate(width, 0);
    ctx.scale(-1, 1);
    ctx.filter = this.blurActive ? `blur(${CONFIG.effect.blurPixels}px)` : "none";
    ctx.drawImage(this.video, width - x - drawWidth, y, drawWidth, drawHeight);
    ctx.restore();
  }

  #drawOverlay(ctx, width, height, now) {
    const unit = Math.max(1, Math.min(width, height) / 720);
    const pad = 28 * unit;

    const gradient = ctx.createLinearGradient(0, 0, 0, height);
    gradient.addColorStop(0, "rgba(0,0,0,.36)");
    gradient.addColorStop(.25, "rgba(0,0,0,0)");
    gradient.addColorStop(.72, "rgba(0,0,0,0)");
    gradient.addColorStop(1, "rgba(0,0,0,.5)");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, width, height);

    ctx.textBaseline = "middle";
    ctx.font = `700 ${24 * unit}px Inter, sans-serif`;
    ctx.fillStyle = "rgba(255,255,255,.96)";
    ctx.shadowColor = "rgba(0,0,0,.55)";
    ctx.shadowBlur = 12 * unit;
    ctx.fillText(this.gestureLabel, pad, height - 44 * unit);

    ctx.textAlign = "right";
    ctx.font = `800 ${18 * unit}px Inter, sans-serif`;
    ctx.fillStyle = "rgba(255,255,255,.72)";
    ctx.fillText("GestureCam AI", width - pad, height - 42 * unit);
    ctx.textAlign = "left";

    if (this.recording) {
      ctx.shadowBlur = 0;
      ctx.fillStyle = "#ff385c";
      ctx.beginPath();
      ctx.arc(pad + 7 * unit, pad + 8 * unit, 7 * unit, 0, Math.PI * 2);
      ctx.fill();
      ctx.font = `800 ${20 * unit}px Inter, sans-serif`;
      ctx.fillStyle = "#fff";
      ctx.fillText(`REC ${formatTime(this.getElapsedSeconds(now))}`, pad + 26 * unit, pad + 8 * unit);
    }

    if (this.countdownLabel) {
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = `800 ${Math.min(width, height) * .2}px Inter, sans-serif`;
      ctx.fillStyle = "#fff";
      ctx.shadowColor = "rgba(39,216,255,.85)";
      ctx.shadowBlur = 34 * unit;
      ctx.fillText(this.countdownLabel, width / 2, height / 2);
      ctx.textAlign = "left";
    }
  }

  #updateFps(now) {
    this.frameCounter += 1;
    const elapsed = now - this.fpsWindowStartedAt;
    if (elapsed < 1000) return;
    const fps = Math.round((this.frameCounter * 1000) / elapsed);
    this.onFps?.(fps);
    this.frameCounter = 0;
    this.fpsWindowStartedAt = now;
  }
}

export function formatTime(totalSeconds) {
  const safeSeconds = Math.max(0, Math.floor(totalSeconds));
  const minutes = String(Math.floor(safeSeconds / 60)).padStart(2, "0");
  const seconds = String(safeSeconds % 60).padStart(2, "0");
  return `${minutes}:${seconds}`;
}
