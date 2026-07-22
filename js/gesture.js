import { CONFIG } from "./config.js";
import { classifyGesture, GESTURES } from "./gesture-classifier.js";
import { GestureStabilizer } from "./gesture-stabilizer.js";

export class GestureManager {
  constructor({ renderer, audio, ui }) {
    this.renderer = renderer;
    this.audio = audio;
    this.ui = ui;
    this.stabilizer = new GestureStabilizer(CONFIG.gesture);
  }

  update(results) {
    const landmarks = results?.multiHandLandmarks?.[0] ?? null;
    const detected = classifyGesture(landmarks);
    const state = this.stabilizer.update(detected);
    this.#apply(state.gesture, state.changed);
  }

  #apply(gesture, changed) {
    const blurActive = gesture === GESTURES.PEACE;
    this.renderer.setBlur(blurActive);

    const labels = {
      [GESTURES.NONE]: "👋 Menunggu gesture",
      [GESTURES.PEACE]: "✌️ Peace · Blur aktif",
      [GESTURES.FIST]: "✊ Fist · Sound diputar",
    };
    const label = labels[gesture];
    this.ui.setGesture(label);
    this.renderer.setGesture(label);

    if (changed && gesture === GESTURES.FIST) {
      this.audio.playFistSound().catch((error) => {
        console.warn("Sound effect gagal diputar:", error);
      });
    }
  }

  reset() {
    this.stabilizer.reset();
    this.renderer.setBlur(false);
    this.renderer.setGesture("👋 Menunggu gesture");
    this.ui.setGesture("👋 Menunggu gesture");
  }
}
