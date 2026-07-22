import test from "node:test";
import assert from "node:assert/strict";
import { GestureStabilizer } from "../js/gesture-stabilizer.js";
import { GESTURES } from "../js/gesture-classifier.js";

test("gesture becomes active only after stable frames", () => {
  const stabilizer = new GestureStabilizer({ enterFrames: 3, exitFrames: 2 });
  assert.equal(stabilizer.update(GESTURES.PEACE).gesture, GESTURES.NONE);
  assert.equal(stabilizer.update(GESTURES.PEACE).gesture, GESTURES.NONE);
  const result = stabilizer.update(GESTURES.PEACE);
  assert.equal(result.gesture, GESTURES.PEACE);
  assert.equal(result.changed, true);
});

test("momentary missing frame does not immediately clear gesture", () => {
  const stabilizer = new GestureStabilizer({ enterFrames: 1, exitFrames: 2 });
  stabilizer.update(GESTURES.FIST);
  assert.equal(stabilizer.update(GESTURES.NONE).gesture, GESTURES.FIST);
  assert.equal(stabilizer.update(GESTURES.NONE).gesture, GESTURES.NONE);
});
