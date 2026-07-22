import { CONFIG } from "./config.js";

const AudioContextClass = window.AudioContext || window.webkitAudioContext;

export class AudioManager {
  constructor() {
    this.music = new Audio(new URL("../assets/music/music.mp3", import.meta.url));
    this.sfx = new Audio(new URL("../assets/sounds/meme-sound.mp3", import.meta.url));
    this.music.preload = "auto";
    this.sfx.preload = "auto";
    this.music.loop = true;

    this.context = null;
    this.recordDestination = null;
    this.musicGain = null;
    this.sfxGain = null;
    this.micGain = null;
    this.micSource = null;
    this.lastFistAt = 0;
  }

  async prepare(cameraStream) {
    if (!AudioContextClass) {
      throw new Error("Browser ini tidak mendukung Web Audio API.");
    }

    if (!this.context) {
      this.#createGraph();
    }

    await this.context.resume();
    this.#attachMicrophone(cameraStream);
  }

  #createGraph() {
    this.context = new AudioContextClass();
    this.recordDestination = this.context.createMediaStreamDestination();

    const musicSource = this.context.createMediaElementSource(this.music);
    const sfxSource = this.context.createMediaElementSource(this.sfx);

    this.musicGain = this.context.createGain();
    this.sfxGain = this.context.createGain();
    this.micGain = this.context.createGain();

    this.musicGain.gain.value = CONFIG.audio.musicVolume;
    this.sfxGain.gain.value = CONFIG.audio.sfxVolume;
    this.micGain.gain.value = CONFIG.audio.microphoneVolume;

    musicSource.connect(this.musicGain);
    sfxSource.connect(this.sfxGain);

    this.musicGain.connect(this.context.destination);
    this.musicGain.connect(this.recordDestination);
    this.sfxGain.connect(this.context.destination);
    this.sfxGain.connect(this.recordDestination);
  }

  #attachMicrophone(cameraStream) {
    if (this.micSource) {
      try { this.micSource.disconnect(); } catch (_) { /* no-op */ }
      this.micSource = null;
    }

    const audioTrack = cameraStream?.getAudioTracks?.()[0];
    if (!audioTrack) return;

    const micStream = new MediaStream([audioTrack]);
    this.micSource = this.context.createMediaStreamSource(micStream);
    // Mikrofon hanya masuk hasil rekaman agar tidak menimbulkan feedback speaker.
    this.micSource.connect(this.micGain);
    this.micGain.connect(this.recordDestination);
  }

  async primeMusic() {
    // Mulai elemen audio saat masih berada di user gesture START, tetapi gain
    // dibuat nol. Audio dibiarkan berjalan senyap selama persiapan dan countdown
    // supaya browser tidak memblokir playback ketika musik dimunculkan nanti.
    this.musicGain.gain.value = 0;
    this.music.currentTime = 0;
    await this.music.play();
  }

  async playMusic() {
    // Mulai lagu dari detik pertama tepat setelah countdown berakhir.
    this.music.currentTime = 0;
    this.musicGain.gain.cancelScheduledValues(this.context.currentTime);
    this.musicGain.gain.setValueAtTime(0, this.context.currentTime);
    this.musicGain.gain.linearRampToValueAtTime(
      CONFIG.audio.musicVolume,
      this.context.currentTime + 0.04,
    );

    if (this.music.paused) {
      await this.music.play();
    }
  }

  async playFistSound() {
    const now = Date.now();
    if (now - this.lastFistAt < CONFIG.gesture.fistCooldownMs) return;
    this.lastFistAt = now;

    this.sfx.currentTime = 0;
    await this.sfx.play();
  }

  getRecordingStream() {
    return this.recordDestination?.stream ?? null;
  }

  stopAll() {
    for (const audio of [this.music, this.sfx]) {
      audio.pause();
      audio.currentTime = 0;
    }
    this.lastFistAt = 0;
  }
}
