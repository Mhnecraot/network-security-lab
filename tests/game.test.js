import test from "node:test";
import assert from "node:assert/strict";

import { VISITORS, RULES, ENDINGS, VERDICT_LABELS } from "../src/visitors.js";
import {
  createGame,
  currentVisitor,
  answerVisitor,
  nextVisitor,
  endingFor,
  maxScore,
  shareText,
  verdictLabel,
} from "../src/game.js";

test("fourteen distinct visitors arrive, with a healthy mix of good and bad calls", () => {
  assert.equal(VISITORS.length, 14);
  assert.equal(new Set(VISITORS.map((visitor) => visitor.id)).size, VISITORS.length);
  for (const visitor of VISITORS) {
    assert.ok(["GET", "POST"].includes(visitor.method));
    assert.ok(visitor.requestLine.startsWith(`${visitor.method} /`));
    assert.ok(visitor.visitor.length >= 3 && visitor.role.length >= 3 && visitor.context.length > 12);
    assert.ok(visitor.emoji.length > 0);
    assert.ok(["allow", "block"].includes(visitor.answer));
    assert.ok(visitor.meta.length >= 2 && visitor.meta.every((item) => item.length > 3));
    assert.ok(visitor.why.length > 30 && visitor.defense.length > 12);
    assert.equal(typeof visitor.decoded, "string");
  }
  const allow = VISITORS.filter((visitor) => visitor.answer === "allow");
  const block = VISITORS.filter((visitor) => visitor.answer === "block");
  assert.equal(allow.length, 6);
  assert.equal(block.length, 8);
});

test("the cast covers nuanced judgement, not a one-way block-all quiz", () => {
  const byId = Object.fromEntries(VISITORS.map((visitor) => [visitor.id, visitor]));
  // Benign but unusual-looking requests.
  for (const id of ["obrien", "encoded-benign", "normal-login", "cake-comment", "campus-nat"]) {
    assert.equal(byId[id].answer, "allow", id);
  }
  // Real attacks or unauthorised access, including encoded ones and a CSRF plot.
  for (const id of ["plain-traversal", "xss-comment", "login-storm", "idor-order", "encoded-sqli", "encoded-traversal", "admin-student", "csrf-email"]) {
    assert.equal(byId[id].answer, "block", id);
  }
  assert.match(byId.obrien.requestLine, /O'Brien/);
  assert.match(byId["encoded-sqli"].decoded, /OR '1'='1/);
  assert.match(byId["encoded-traversal"].decoded, /\.\.\/\.\.\//);
  assert.match(byId["encoded-benign"].decoded, /计算机网络/);
  assert.match(byId["csrf-email"].meta.join(" "), /Origin:/);
  assert.match(byId["campus-nat"].meta.join(" "), /共享出口|共享 NAT/);
  assert.equal(RULES.pointsPerCorrect, 10);
  assert.equal(maxScore(), 140);
});

test("a new shift starts at the first visitor with a clean score sheet", () => {
  const state = createGame();
  assert.equal(state.index, 0);
  assert.equal(state.phase, "guessing");
  assert.equal(state.score, 0);
  assert.equal(state.correct, 0);
  assert.equal(state.wrong, 0);
  assert.equal(state.streak, 0);
  assert.equal(state.bestStreak, 0);
  assert.deepEqual(state.decisions, []);
  assert.equal(state.totalVisitors, VISITORS.length);
  assert.equal(currentVisitor(state), VISITORS[0]);
  assert.equal(verdictLabel("allow").short, "放行");
  assert.equal(verdictLabel("block").short, "拦下");
  assert.equal(verdictLabel("maybe"), null);
});

test("a correct call reveals an explanation, adds ten points, and keeps state pure", () => {
  const state = createGame();
  const visitor = currentVisitor(state);
  const before = JSON.stringify(state);
  const { state: after, event } = answerVisitor(state, visitor.answer);
  assert.equal(JSON.stringify(state), before, "answerVisitor must not mutate its input");
  assert.equal(event.type, "revealed");
  assert.equal(event.correct, true);
  assert.equal(event.points, 10);
  assert.equal(event.expected, visitor.answer);
  assert.equal(after.phase, "revealed");
  assert.equal(after.score, 10);
  assert.equal(after.correct, 1);
  assert.equal(after.wrong, 0);
  assert.equal(after.streak, 1);
  assert.equal(after.bestStreak, 1);
  assert.deepEqual(after.decisions, [
    {
      visitorId: visitor.id,
      visitorName: visitor.visitor,
      choice: visitor.answer,
      expected: visitor.answer,
      correct: true,
      points: 10,
    },
  ]);
  assert.equal(answerVisitor(after, visitor.answer).event.type, "inactive");
});

test("a wrong call costs nothing but teaches; it resets the streak and keeps the verdict", () => {
  const state = createGame();
  const visitor = currentVisitor(state);
  const wrongChoice = visitor.answer === "allow" ? "block" : "allow";
  const { state: after, event } = answerVisitor(state, wrongChoice);
  assert.equal(event.type, "revealed");
  assert.equal(event.correct, false);
  assert.equal(event.points, 0);
  assert.equal(event.expected, visitor.answer);
  assert.equal(event.choice, wrongChoice);
  assert.equal(after.phase, "revealed");
  assert.equal(after.score, 0);
  assert.equal(after.correct, 0);
  assert.equal(after.wrong, 1);
  assert.equal(after.streak, 0);
  assert.equal(after.bestStreak, 0);
  assert.equal(after.decisions.length, 1);
  assert.equal(after.decisions[0].choice, wrongChoice);
  assert.equal(after.decisions[0].expected, visitor.answer);
  assert.equal(after.decisions[0].correct, false);
  assert.equal(answerVisitor(state, "maybe").event.type, "unknown");
  assert.equal(answerVisitor(state, "maybe").state, state);
});

test("nextVisitor advances only after a reveal and completes the shift after the last door", () => {
  let state = createGame();
  assert.equal(nextVisitor(state), state, "cannot skip a visitor before judging");
  for (let index = 0; index < VISITORS.length; index++) {
    assert.equal(state.index, index);
    assert.equal(state.phase, "guessing");
    const visitor = currentVisitor(state);
    state = answerVisitor(state, visitor.answer).state;
    assert.equal(state.phase, "revealed");
    state = nextVisitor(state);
    if (index < VISITORS.length - 1) {
      assert.equal(state.index, index + 1);
      assert.equal(state.phase, "guessing");
    } else {
      assert.equal(state.phase, "finished");
    }
  }
  assert.equal(state.score, 140);
  assert.equal(state.correct, 14);
  assert.equal(state.wrong, 0);
  assert.equal(state.decisions.length, 14);
  assert.equal(nextVisitor(state), state);
  assert.equal(answerVisitor(state, "allow").event.type, "inactive");
});

test("streak counts consecutive correct calls and remembers the best run", () => {
  let state = createGame();
  for (let index = 0; index < 3; index++) {
    state = answerVisitor(state, currentVisitor(state).answer).state;
    state = nextVisitor(state);
  }
  assert.equal(state.streak, 3);
  assert.equal(state.bestStreak, 3);
  const target = currentVisitor(state);
  const wrongChoice = target.answer === "allow" ? "block" : "allow";
  state = answerVisitor(state, wrongChoice).state;
  assert.equal(state.streak, 0);
  assert.equal(state.bestStreak, 3);
  assert.equal(state.score, 30);
  state = nextVisitor(state);
  state = answerVisitor(state, currentVisitor(state).answer).state;
  assert.equal(state.streak, 1);
  assert.equal(state.bestStreak, 3);
  assert.equal(state.score, 40);
});

test("ending bands are exact, reachable, and share text includes every verdict", () => {
  assert.deepEqual(ENDINGS.map((ending) => ending.min), [130, 110, 85, 0]);
  assert.equal(endingFor(140).title, "数据俱乐部的首席门神");
  assert.equal(endingFor(130).title, "数据俱乐部的首席门神");
  assert.equal(endingFor(129).title, "稳如泰山的老门卫");
  assert.equal(endingFor(110).title, "稳如泰山的老门卫");
  assert.equal(endingFor(109).title, "眼神不错的实习门卫");
  assert.equal(endingFor(85).title, "眼神不错的实习门卫");
  assert.equal(endingFor(84).title, "把手册读三遍再上岗");
  assert.equal(endingFor(0).title, "把手册读三遍再上岗");

  let state = createGame();
  const first = currentVisitor(state);
  state = answerVisitor(state, first.answer).state;
  state = nextVisitor(state);
  const second = currentVisitor(state);
  const wrong = second.answer === "allow" ? "block" : "allow";
  state = answerVisitor(state, wrong).state;
  const receipt = shareText(state, endingFor(state.score));
  assert.match(receipt, /请求，请出示！· 今晚的守门成绩单/);
  assert.match(receipt, /把手册读三遍再上岗｜答对 1 \/ 14 · 10 分/);
  assert.match(receipt, /最长连对 1 位 · 误判 1 次/);
  assert.match(receipt, /✓ .*：放行/);
  assert.match(receipt, /✗ .*：拦下（其实应放行）/);
  assert.equal(receipt.split("\n").filter((line) => line.startsWith("✓ ") || line.startsWith("✗ ")).length, 2);
});
