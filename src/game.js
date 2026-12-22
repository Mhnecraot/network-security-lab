/**
 * Pure decision logic for 请求，请出示！
 * Answers are 'allow' or 'block'; a wrong call teaches, it does not end the game.
 */
import { VISITORS, RULES, ENDINGS, VERDICT_LABELS } from "./visitors.js";

export function createGame(visitors = VISITORS) {
  return {
    index: 0,
    phase: "guessing",
    score: 0,
    correct: 0,
    wrong: 0,
    streak: 0,
    bestStreak: 0,
    decisions: [],
    totalVisitors: visitors.length,
  };
}

export function currentVisitor(state, visitors = VISITORS) {
  return visitors[state.index];
}

/** Submit a gate decision. Returns a new state plus the reveal event. */
export function answerVisitor(state, choice, visitors = VISITORS) {
  if (state.phase !== "guessing") return { state, event: { type: "inactive" } };
  if (choice !== "allow" && choice !== "block") return { state, event: { type: "unknown" } };
  const visitor = currentVisitor(state, visitors);
  const isCorrect = choice === visitor.answer;
  const points = isCorrect ? RULES.pointsPerCorrect : 0;
  const decision = {
    visitorId: visitor.id,
    visitorName: visitor.visitor,
    choice,
    expected: visitor.answer,
    correct: isCorrect,
    points,
  };
  const streak = isCorrect ? state.streak + 1 : 0;
  const next = {
    ...state,
    phase: "revealed",
    score: state.score + points,
    correct: state.correct + (isCorrect ? 1 : 0),
    wrong: state.wrong + (isCorrect ? 0 : 1),
    streak,
    bestStreak: Math.max(state.bestStreak, streak),
    decisions: [...state.decisions, decision],
  };
  return {
    state: next,
    event: { type: "revealed", correct: isCorrect, points, choice, expected: visitor.answer, visitor },
  };
}

/** Move to the next visitor; after the last one the shift is finished. */
export function nextVisitor(state) {
  if (state.phase !== "revealed") return state;
  if (state.index >= state.totalVisitors - 1) return { ...state, phase: "finished" };
  return { ...state, index: state.index + 1, phase: "guessing" };
}

export function endingFor(score, endings = ENDINGS) {
  return endings.find((ending) => score >= ending.min);
}

export function maxScore(visitors = VISITORS) {
  return visitors.length * RULES.pointsPerCorrect;
}

export function verdictLabel(choice, labels = VERDICT_LABELS) {
  return labels[choice] || null;
}

export function shareText(state, ending, visitors = VISITORS) {
  const lines = state.decisions.map((decision) => {
    const info = visitors.find((visitor) => visitor.id === decision.visitorId);
    return `${decision.correct ? "✓" : "✗"} ${info.visitor}：${decision.choice === "allow" ? "放行" : "拦下"}${decision.correct ? "" : `（其实应${decision.expected === "allow" ? "放行" : "拦下"}）`}`;
  });
  return [
    "请求，请出示！· 今晚的守门成绩单",
    `${ending.title}｜答对 ${state.correct} / ${state.totalVisitors} · ${state.score} 分`,
    `最长连对 ${state.bestStreak} 位 · 误判 ${state.wrong} 次`,
    ...lines,
  ].join("\n");
}
