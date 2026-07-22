import { GESTURES } from "./gesture-classifier.js";

export class GestureStabilizer {
  constructor({ enterFrames = 5, exitFrames = 4 } = {}) {
    this.enterFrames = enterFrames;
    this.exitFrames = exitFrames;
    this.reset();
  }

  update(detectedGesture) {
    const previous = this.activeGesture;

    if (detectedGesture === this.activeGesture) {
      this.candidateGesture = GESTURES.NONE;
      this.candidateFrames = 0;
      this.missingFrames = 0;
      return { gesture: this.activeGesture, changed: false };
    }

    if (detectedGesture === GESTURES.NONE) {
      this.missingFrames += 1;
      this.candidateGesture = GESTURES.NONE;
      this.candidateFrames = 0;

      if (this.missingFrames >= this.exitFrames) {
        this.activeGesture = GESTURES.NONE;
      }
    } else {
      this.missingFrames = 0;
      if (this.candidateGesture === detectedGesture) {
        this.candidateFrames += 1;
      } else {
        this.candidateGesture = detectedGesture;
        this.candidateFrames = 1;
      }

      if (this.candidateFrames >= this.enterFrames) {
        this.activeGesture = detectedGesture;
        this.candidateGesture = GESTURES.NONE;
        this.candidateFrames = 0;
      }
    }

    return {
      gesture: this.activeGesture,
      changed: previous !== this.activeGesture,
    };
  }

  reset() {
    this.activeGesture = GESTURES.NONE;
    this.candidateGesture = GESTURES.NONE;
    this.candidateFrames = 0;
    this.missingFrames = 0;
  }
}
