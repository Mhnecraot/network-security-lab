import { VISITORS, RULES, VERDICT_LABELS } from "./visitors.js";
import {
  createGame,
  currentVisitor,
  answerVisitor,
  nextVisitor,
  endingFor,
  maxScore,
  shareText,
} from "./game.js";

const $ = (selector) => document.querySelector(selector);
const pad = (value) => String(value).padStart(2, "0");
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const narrowQuery = window.matchMedia("(max-width: 980px)");
const AVATAR_TINTS = ["#ffd34d", "#ff9ec4", "#b8e986", "#b8a7ff", "#ffb27b", "#7edcf4"];

const dom = {
  queueDots: $("#queueDots"),
  queueCount: $("#queueCount"),
  visitorCard: $("#visitorCard"),
  verdictPanel: $("#verdictPanel"),
  scoreValue: $("#scoreValue"),
  scoreMax: $("#scoreMax"),
  correctCount: $("#correctCount"),
  wrongCount: $("#wrongCount"),
  streakCount: $("#streakCount"),
  manualBtn: $("#manualBtn"),
  manualDialog: $("#manualDialog"),
  manualClose: $("#manualClose"),
  manualCloseBottom: $("#manualCloseBottom"),
  reportDialog: $("#reportDialog"),
  toast: $("#toast"),
  liveRegion: $("#liveRegion"),
};

let game = createGame();
let toastTimer = 0;

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function showToast(message, duration = 2500) {
  dom.toast.textContent = message;
  dom.toast.classList.add("is-visible");
  dom.liveRegion.textContent = message;
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => dom.toast.classList.remove("is-visible"), duration);
}

function copyText(text) {
  if (navigator.clipboard && window.isSecureContext) {
    return navigator.clipboard.writeText(text).then(() => true, () => legacyCopy(text));
  }
  return Promise.resolve(legacyCopy(text));
}

function legacyCopy(text) {
  const area = document.createElement("textarea");
  area.value = text;
  area.setAttribute("readonly", "");
  area.style.position = "fixed";
  area.style.opacity = "0";
  document.body.append(area);
  area.select();
  let ok = false;
  try {
    ok = document.execCommand("copy");
  } catch {
    ok = false;
  }
  area.remove();
  return ok;
}

function renderQueue() {
  dom.queueDots.innerHTML = Array.from({ length: game.totalVisitors }, (_, index) => {
    const decision = game.decisions[index];
    let state = "";
    if (decision) state = decision.correct ? "is-correct" : "is-wrong";
    else if (index === game.index && game.phase !== "finished") state = "is-current";
    return `<i class="${state}"></i>`;
  }).join("");
  dom.queueCount.textContent = `访客 ${pad(game.index + 1)} / ${pad(game.totalVisitors)}`;
}

function renderVisitor() {
  const visitor = currentVisitor(game);
  const revealed = game.phase === "revealed" || game.phase === "finished";
  const decision = revealed ? game.decisions.at(-1) : null;
  const tint = AVATAR_TINTS[game.index % AVATAR_TINTS.length];
  const stamp = decision
    ? `<div class="stamp stamp--${decision.choice} is-visible" aria-hidden="true"><span>${VERDICT_LABELS[decision.choice].stamp}</span><small>${VERDICT_LABELS[decision.choice].english}</small></div>`
    : "";
  const decisionArea = revealed
    ? ""
    : `<div class="decision-area">
        <p class="call-label">YOUR CALL · 你打算怎么处理这位访客？</p>
        <div class="gate-buttons">
          <button class="gate-button gate-button--allow" type="button" data-choice="allow"><span>请进 <small>ALLOW</small></span><span class="gate-icon" aria-hidden="true">✓</span></button>
          <button class="gate-button gate-button--deny" type="button" data-choice="block"><span>拦下 <small>BLOCK</small></span><span class="gate-icon" aria-hidden="true">×</span></button>
        </div>
      </div>`;
  dom.visitorCard.className = `visitor-card${revealed ? " is-revealed" : ""}${decision ? (decision.correct ? " is-correct" : " is-wrong") : ""}`;
  dom.visitorCard.innerHTML = `
    <div class="pass-top"><span class="eyebrow">VISITOR PASS · NO. ${pad(game.index + 1)}</span><span class="method-chip method-chip--${visitor.method.toLowerCase()}">${visitor.method}</span></div>
    <div class="visitor-profile">
      <div class="avatar" style="--avatar-bg:${tint}" aria-hidden="true">${visitor.emoji}</div>
      <div class="visitor-copy">
        <span class="role-chip">${escapeHtml(visitor.role)}</span>
        <h2>${escapeHtml(visitor.visitor)}</h2>
        <p>${escapeHtml(visitor.context)}</p>
      </div>
    </div>
    <div class="request-box">
      <div class="request-head"><span>REQUEST · 请求长这样</span>${visitor.decoded ? `<span class="decoded-tag">${escapeHtml(visitor.decoded)}</span>` : ""}</div>
      <code class="request-line">${escapeHtml(visitor.requestLine)}</code>
      <ul class="request-meta">${visitor.meta.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>
    </div>
    ${decisionArea}
    ${stamp}
  `;
  dom.visitorCard.setAttribute("aria-label", `访客 ${pad(game.index + 1)}：${visitor.visitor}，${visitor.context}`);
}

function renderVerdict() {
  if (game.phase === "guessing") {
    dom.verdictPanel.hidden = true;
    dom.verdictPanel.innerHTML = "";
    return;
  }
  const visitor = currentVisitor(game);
  const last = game.decisions.at(-1);
  const isCorrect = last.correct;
  const heading = isCorrect
    ? last.choice === "allow"
      ? "是位好访客，放得对！"
      : "这位有问题，拦得漂亮！"
    : `哎呀，其实应该${VERDICT_LABELS[last.expected].short}。`;
  const finished = game.phase === "finished" || game.index >= game.totalVisitors - 1;
  dom.verdictPanel.hidden = false;
  dom.verdictPanel.innerHTML = `
    <div class="verdict-paper ${isCorrect ? "is-correct" : "is-wrong"}">
      <div class="verdict-head">
        <span class="verdict-icon" aria-hidden="true">${isCorrect ? "✓" : "×"}</span>
        <div><span class="verdict-kicker">${isCorrect ? "NICE CALL · 判断正确" : "GOOD CATCH · 这次判断反了"}</span><h2>${heading}</h2></div>
        <span class="verdict-points">${isCorrect ? `+${last.points}` : "+0"} 分</span>
      </div>
      <p class="verdict-explain">${escapeHtml(visitor.why)}</p>
      <div class="defense-pill"><span>该上的防线</span><p>${escapeHtml(visitor.defense)}</p></div>
      <div class="verdict-bottom">
        <span class="score-hint">你选了「${VERDICT_LABELS[last.choice].short}」 · 守门分 <b>${game.score}</b></span>
        <button class="next-guest" id="nextVisitorBtn" type="button"><span>${finished ? "领取今晚的守门鉴定" : "请下一位"}</span><span aria-hidden="true">→</span></button>
      </div>
    </div>`;
}

function renderAll() {
  dom.scoreValue.textContent = String(game.score);
  dom.scoreMax.textContent = String(maxScore());
  dom.correctCount.textContent = String(game.correct);
  dom.wrongCount.textContent = String(game.wrong);
  dom.streakCount.textContent = String(game.streak);
  renderQueue();
  renderVisitor();
  renderVerdict();
  document.body.dataset.phase = game.phase;
}

function handleAnswer(choice) {
  if (game.phase !== "guessing") return;
  const visitor = currentVisitor(game);
  const { state, event } = answerVisitor(game, choice);
  if (event.type !== "revealed") return;
  game = state;
  renderAll();
  dom.liveRegion.textContent = event.correct
    ? `判断正确，加 ${event.points} 分。${visitor.why}`
    : `判断反了，正确的选择是${VERDICT_LABELS[event.expected].short}。${visitor.why}`;
  window.setTimeout(() => {
    const next = dom.verdictPanel.querySelector("#nextVisitorBtn");
    if (next) next.focus({ preventScroll: true });
  }, 50);
  if (narrowQuery.matches && !reduceMotion.matches) {
    window.setTimeout(() => {
      if (game.phase === "revealed") dom.verdictPanel.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }, 180);
  }
}

function openReport() {
  const ending = endingFor(game.score);
  const rows = game.decisions
    .map((decision, index) => {
      const visitor = VISITORS.find((item) => item.id === decision.visitorId);
      return `
        <li class="${decision.correct ? "is-right" : "is-miss"}">
          <span class="report-icon" aria-hidden="true">${decision.correct ? "✓" : "×"}</span>
          <div><strong>${escapeHtml(visitor.visitor)}</strong><small>你选了「${VERDICT_LABELS[decision.choice].short}」${decision.correct ? " · 判断正确" : ` · 其实应该${VERDICT_LABELS[decision.expected].short}`}</small></div>
          <b>${decision.correct ? "+10" : "+0"}</b>
        </li>`;
    })
    .join("");
  dom.reportDialog.innerHTML = `
    <div class="report-paper">
      <button class="dialog-close report-close" type="button" data-report-action="close" aria-label="关闭守门鉴定">×</button>
      <div class="report-top"><span>DOOR LOG · 06:00</span><span>数据俱乐部 · 天亮了</span></div>
      <p class="report-kicker">今晚的守门鉴定——</p>
      <h2 id="reportTitle">${ending.title}</h2>
      <p class="report-line">${ending.line}</p>
      <div class="report-score"><strong>${game.score}</strong><span>/ ${maxScore()} 分<br><small>答对 ${game.correct} 位 · 误判 ${game.wrong} 次 · 最长连对 ${game.bestStreak}</small></span></div>
      <ol class="report-decisions">${rows}</ol>
      <div class="report-actions">
        <button class="report-primary" type="button" data-report-action="again" autofocus>再守一晚 <span aria-hidden="true">→</span></button>
        <button class="report-quiet" type="button" data-report-action="copy">复制成绩单</button>
      </div>
      <p class="report-foot">“门守得再好，也别忘记：锁要装在服务器上。” —— 守门人夜校</p>
    </div>`;
  if (typeof dom.reportDialog.showModal === "function") dom.reportDialog.showModal();
}

function handleNext() {
  if (game.phase === "revealed") {
    game = nextVisitor(game);
    renderAll();
    if (game.phase === "finished") {
      openReport();
    } else {
      dom.liveRegion.textContent = `第 ${pad(game.index + 1)} 位访客到了：${currentVisitor(game).visitor}`;
      window.setTimeout(() => {
        const first = dom.visitorCard.querySelector('button[data-choice="allow"]');
        if (first) first.focus({ preventScroll: true });
      }, 40);
      if (narrowQuery.matches) {
        dom.visitorCard.scrollIntoView({ behavior: reduceMotion.matches ? "auto" : "smooth", block: "start" });
      }
    }
  } else if (game.phase === "finished") {
    openReport();
  }
}

async function handleReportAction(action, button) {
  if (action === "close") {
    dom.reportDialog.close();
  } else if (action === "again") {
    game = createGame();
    dom.reportDialog.close();
    renderAll();
    window.scrollTo({ top: 0, behavior: reduceMotion.matches ? "auto" : "smooth" });
    showToast("新的一晚开门了。第一位访客已经在门外。");
  } else if (action === "copy") {
    const ending = endingFor(game.score);
    const ok = await copyText(shareText(game, ending));
    if (ok) {
      showToast("守门成绩单已复制，去给朋友看看你今晚的眼神。");
      if (button) {
        const original = button.textContent;
        button.textContent = "已复制 ✓";
        window.setTimeout(() => {
          if (button.isConnected) button.textContent = original;
        }, 1700);
      }
    } else {
      showToast("复制没有成功，可以直接截图保存这张成绩单。");
    }
  }
}

function bindEvents() {
  dom.visitorCard.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-choice]");
    if (button) handleAnswer(button.dataset.choice);
  });
  dom.verdictPanel.addEventListener("click", (event) => {
    if (event.target.closest("#nextVisitorBtn")) handleNext();
  });
  dom.manualBtn.addEventListener("click", () => dom.manualDialog.showModal());
  dom.manualClose.addEventListener("click", () => dom.manualDialog.close());
  dom.manualCloseBottom.addEventListener("click", () => dom.manualDialog.close());
  dom.manualDialog.addEventListener("click", (event) => {
    if (event.target === dom.manualDialog) dom.manualDialog.close();
  });
  dom.reportDialog.addEventListener("click", (event) => {
    const button = event.target.closest("[data-report-action]");
    if (button) handleReportAction(button.dataset.reportAction, button);
    else if (event.target === dom.reportDialog) dom.reportDialog.close();
  });
}

bindEvents();
renderAll();
