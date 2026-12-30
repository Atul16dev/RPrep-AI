export function scoreBand(score) {
  const normalized = Number(score) || 0;
  if (normalized >= 80) return "good";
  if (normalized >= 60) return "mid";
  return "low";
}

export function clampScore(score) {
  return Math.min(100, Math.max(0, Number(score) || 0));
}

export function makeTaskKey(day, taskIndex) {
  return `${day}::${taskIndex}`;
}

export function computePreparationProgress(preparationPlan, completedTasks = []) {
  const plan = Array.isArray(preparationPlan) ? preparationPlan : [];
  const validKeys = new Set();

  for (const phase of plan) {
    const tasks = Array.isArray(phase?.tasks) ? phase.tasks : [];
    for (let i = 0; i < tasks.length; i++) {
      validKeys.add(makeTaskKey(phase.day, i));
    }
  }

  const total = validKeys.size;
  if (total === 0) {
    return { completed: 0, total: 0, percentage: 0 };
  }

  const completedSet = new Set(Array.isArray(completedTasks) ? completedTasks : []);
  let completed = 0;
  for (const key of validKeys) {
    if (completedSet.has(key)) {
      completed += 1;
    }
  }

  return {
    completed,
    total,
    percentage: Math.round((completed / total) * 100),
  };
}

export const EXPERIENCE_LEVEL_OPTIONS = [
  { value: "fresher", label: "Intern / Fresher (0–1 yr)" },
  { value: "mid", label: "Early-Career (1–3 yrs)" },
  { value: "senior", label: "Senior (4+ yrs)" },
];

export const FOCUS_MODE_OPTIONS = [
  { value: "full", label: "Full Loop (Balanced)" },
  { value: "dsa", label: "DSA & Core CS" },
  { value: "system_design", label: "System Design" },
  { value: "behavioral", label: "Behavioral & Leadership" },
];

export function formatExperienceLabel(value) {
  return EXPERIENCE_LEVEL_OPTIONS.find((item) => item.value === value)?.label || "Intern / Fresher";
}

export function formatFocusLabel(value) {
  return FOCUS_MODE_OPTIONS.find((item) => item.value === value)?.label || "Full Loop";
}

export function findPracticeAttempt(practiceAttempts, questionType, questionIndex) {
  if (!Array.isArray(practiceAttempts)) return null;
  return (
    practiceAttempts.find(
      (item) => item.questionType === questionType && item.questionIndex === questionIndex
    ) || null
  );
}

export function evaluatePasswordRules(password = "") {
  return {
    minLength: password.length >= 8 && password.length <= 128,
    hasLowercase: /[a-z]/.test(password),
    hasUppercase: /[A-Z]/.test(password),
  };
}
