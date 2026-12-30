import assert from "node:assert/strict";
import { test } from "node:test";
import {
  clampScore,
  computePreparationProgress,
  evaluatePasswordRules,
  findPracticeAttempt,
  formatExperienceLabel,
  formatFocusLabel,
  makeTaskKey,
  scoreBand,
} from "./reportUtils.js";

test("scoreBand classifies scores into good, mid, and low bands", () => {
  assert.equal(scoreBand(85), "good");
  assert.equal(scoreBand(80), "good");
  assert.equal(scoreBand(65), "mid");
  assert.equal(scoreBand(60), "mid");
  assert.equal(scoreBand(45), "low");
});

test("clampScore bounds values between 0 and 100", () => {
  assert.equal(clampScore(120), 100);
  assert.equal(clampScore(-10), 0);
  assert.equal(clampScore("invalid"), 0);
  assert.equal(clampScore(74), 74);
});

test("computePreparationProgress counts only valid tasks and computes percentage", () => {
  const plan = [
    { day: 1, focus: "Core JS", tasks: ["Closures", "Event loop"] },
    { day: 2, focus: "React", tasks: ["Hooks", "State"] },
  ];

  assert.deepEqual(computePreparationProgress(plan, []), {
    completed: 0,
    total: 4,
    percentage: 0,
  });

  assert.deepEqual(
    computePreparationProgress(plan, [makeTaskKey(1, 0), makeTaskKey(2, 1), "99::0"]),
    {
      completed: 2,
      total: 4,
      percentage: 50,
    }
  );
});

test("evaluatePasswordRules verifies length, uppercase, and lowercase requirements", () => {
  assert.deepEqual(evaluatePasswordRules("weak"), {
    minLength: false,
    hasLowercase: true,
    hasUppercase: false,
  });

  assert.deepEqual(evaluatePasswordRules("StrongPass1"), {
    minLength: true,
    hasLowercase: true,
    hasUppercase: true,
  });
});

test("Tier 2 label helpers and findPracticeAttempt resolve values cleanly", () => {
  assert.match(formatExperienceLabel("mid"), /1–3 yrs/i);
  assert.match(formatExperienceLabel("unknown"), /Fresher/i);
  assert.match(formatFocusLabel("system_design"), /System Design/i);
  assert.match(formatFocusLabel("unknown"), /Full Loop/i);

  const attempts = [
    { questionType: "technical", questionIndex: 1, overallScore: 88 },
    { questionType: "behavioral", questionIndex: 0, overallScore: 76 },
  ];
  assert.equal(findPracticeAttempt(attempts, "technical", 1)?.overallScore, 88);
  assert.equal(findPracticeAttempt(attempts, "technical", 0), null);
  assert.equal(findPracticeAttempt(null, "behavioral", 0), null);
});
