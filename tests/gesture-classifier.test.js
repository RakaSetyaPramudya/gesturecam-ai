import test from "node:test";
import assert from "node:assert/strict";
import { classifyGesture, GESTURES } from "../js/gesture-classifier.js";

function makeHand({ indexUp, middleUp, ringUp, pinkyUp }) {
  const hand = Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.5, z: 0 }));
  const setFinger = (tip, pip, up) => {
    hand[pip].y = 0.5;
    hand[tip].y = up ? 0.3 : 0.7;
  };
  setFinger(8, 6, indexUp);
  setFinger(12, 10, middleUp);
  setFinger(16, 14, ringUp);
  setFinger(20, 18, pinkyUp);
  return hand;
}

test("recognizes peace gesture", () => {
  const result = classifyGesture(makeHand({ indexUp: true, middleUp: true, ringUp: false, pinkyUp: false }));
  assert.equal(result, GESTURES.PEACE);
});

test("recognizes fist gesture", () => {
  const result = classifyGesture(makeHand({ indexUp: false, middleUp: false, ringUp: false, pinkyUp: false }));
  assert.equal(result, GESTURES.FIST);
});

test("returns none for unsupported gesture", () => {
  const result = classifyGesture(makeHand({ indexUp: true, middleUp: false, ringUp: false, pinkyUp: false }));
  assert.equal(result, GESTURES.NONE);
});
