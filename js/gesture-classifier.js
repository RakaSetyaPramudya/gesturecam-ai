export const GESTURES = Object.freeze({
  NONE: "NONE",
  PEACE: "PEACE",
  FIST: "FIST",
});

function isFingerExtended(landmarks, tip, pip) {
  return landmarks[tip].y < landmarks[pip].y;
}

export function classifyGesture(landmarks) {
  if (!Array.isArray(landmarks) || landmarks.length < 21) {
    return GESTURES.NONE;
  }

  const indexUp = isFingerExtended(landmarks, 8, 6);
  const middleUp = isFingerExtended(landmarks, 12, 10);
  const ringUp = isFingerExtended(landmarks, 16, 14);
  const pinkyUp = isFingerExtended(landmarks, 20, 18);

  if (indexUp && middleUp && !ringUp && !pinkyUp) {
    return GESTURES.PEACE;
  }

  if (!indexUp && !middleUp && !ringUp && !pinkyUp) {
    return GESTURES.FIST;
  }

  return GESTURES.NONE;
}
