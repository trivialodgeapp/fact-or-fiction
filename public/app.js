const STORAGE_KEY = "fact-or-fiction";

const topicList = document.querySelector("#topic-list");
const board = document.querySelector("#board");
const statusEl = document.querySelector("#status");
const metaEl = document.querySelector("#round-meta");
const promptEl = document.querySelector("#prompt");
const outcomeEl = document.querySelector("#outcome");
const againBtn = document.querySelector("#again");
const shareOpenBtn = document.querySelector("#share-open");
const streakEl = document.querySelector("#streak");
const bestEl = document.querySelector("#best");
const shareDialog = document.querySelector("#share-dialog");
const canvas = document.querySelector("#share-card");
const downloadLink = document.querySelector("#download");
const xShare = document.querySelector("#x-share");
const nativeShareBtn = document.querySelector("#native-share");

const state = {
  topic: "random",
  topics: [],
  round: null,
  reveal: null,
  recent: [],
  busy: false,
  score: loadScore(),
};

renderScore();
againBtn.addEventListener("click", () => deal(state.topic));
shareOpenBtn.addEventListener("click", () => openShare());
nativeShareBtn.addEventListener("click", () => shareNative());
document.addEventListener("keydown", (event) => {
  if (state.busy || !state.round || state.reveal) return;
  if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return;
  if (event.key === "1") guess("a");
  if (event.key === "2") guess("b");
});

boot();

async function boot() {
  try {
    const response = await fetch("/api/topics");
    if (!response.ok) throw new Error("topics");
    const body = await response.json();
    state.topics = body.topics;
    renderTopics();
    await deal(state.score.topic || "random");
  } catch {
    setStatus("The game could not load. Check your connection and refresh.");
    board.replaceChildren();
    board.setAttribute("aria-busy", "false");
  }
}

function renderTopics() {
  const topics = [{ slug: "random", label: "Random" }, ...state.topics];
  topicList.replaceChildren(
    ...topics.map((topic) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "topic";
      button.textContent = topic.label;
      button.dataset.slug = topic.slug;
      button.setAttribute("aria-pressed", topic.slug === state.topic ? "true" : "false");
      button.addEventListener("click", () => {
        state.score.topic = topic.slug;
        saveScore();
        deal(topic.slug);
      });
      return button;
    }),
  );
}

function markTopic(slug) {
  state.topic = slug;
  for (const button of topicList.querySelectorAll(".topic")) {
    button.setAttribute("aria-pressed", button.dataset.slug === slug ? "true" : "false");
  }
}

async function deal(topic) {
  if (state.busy) return;
  state.busy = true;
  state.reveal = null;
  markTopic(topic);
  setStatus("Dealing two statements…");
  promptEl.textContent = "Which statement is true?";
  outcomeEl.hidden = true;
  outcomeEl.replaceChildren();
  againBtn.hidden = true;
  shareOpenBtn.hidden = true;
  board.setAttribute("aria-busy", "true");
  board.replaceChildren(placeholderCard("A"), placeholderCard("B"));

  try {
    const response = await fetch("/api/round", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ topic, exclude: state.recent }),
    });
    const body = await response.json();
    if (!response.ok) throw new Error(body.error || "Could not deal a round.");
    state.round = body;
    state.recent = [body.round_id, ...state.recent].slice(0, 40);
    metaEl.textContent = `${body.topic} · ${labelDifficulty(body.difficulty)}`;
    renderBoard(body);
    setStatus("Pick the statement you think is true. Keys 1 and 2 work too.");
  } catch (error) {
    board.replaceChildren();
    metaEl.textContent = "";
    setStatus(error instanceof Error ? error.message : "Could not deal a round.");
  } finally {
    state.busy = false;
    board.setAttribute("aria-busy", "false");
  }
}

function renderBoard(round) {
  board.replaceChildren(
    ...round.statements.map((statement) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "card";
      button.dataset.choice = statement.id;
      const kicker = document.createElement("span");
      kicker.className = "card-kicker";
      kicker.textContent = statement.id === "a" ? "Statement A" : "Statement B";
      const text = document.createElement("span");
      text.className = "card-text";
      text.textContent = statement.text;
      button.append(kicker, text);
      button.addEventListener("click", () => guess(statement.id));
      return button;
    }),
  );
}

async function guess(choiceId) {
  if (state.busy || !state.round || state.reveal) return;
  state.busy = true;
  for (const card of board.querySelectorAll(".card")) card.disabled = true;
  setStatus("Checking…");
  try {
    const response = await fetch("/api/guess", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        round_id: state.round.round_id,
        seed: state.round.seed,
        choice_id: choiceId,
      }),
    });
    const body = await response.json();
    if (!response.ok) throw new Error(body.error || "Could not check that guess.");
    state.reveal = { ...body, choiceId };
    if (body.correct) {
      state.score.streak += 1;
      state.score.best = Math.max(state.score.best, state.score.streak);
    } else {
      state.score.streak = 0;
    }
    saveScore();
    renderScore();
    showReveal(body, choiceId);
  } catch (error) {
    for (const card of board.querySelectorAll(".card")) card.disabled = false;
    setStatus(error instanceof Error ? error.message : "Could not check that guess.");
  } finally {
    state.busy = false;
  }
}

function showReveal(reveal, choiceId) {
  for (const card of board.querySelectorAll(".card")) {
    const text = card.querySelector(".card-text")?.textContent;
    const mark = text === reveal.true_text ? "fact" : "fiction";
    card.dataset.mark = mark;
    card.disabled = true;
    const stamp = document.createElement("span");
    stamp.className = "stamp";
    stamp.setAttribute("aria-hidden", "true");
    stamp.textContent = mark === "fact" ? "Fact" : "Fiction";
    card.append(stamp);
  }

  const heading = document.createElement("h2");
  heading.tabIndex = -1;
  heading.textContent = reveal.correct ? "That one is the fact." : "That one was fiction.";

  const trueHeading = document.createElement("h3");
  trueHeading.textContent = "The true statement";
  const trueText = document.createElement("p");
  trueText.textContent = reveal.true_text;
  const source = document.createElement("p");
  const link = document.createElement("a");
  const safeUrl = safeHttps(reveal.source_url);
  if (safeUrl) {
    link.href = safeUrl;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = reveal.source_title || safeUrl;
    source.append(link);
  } else {
    source.textContent = reveal.source_title || "Source unavailable";
  }

  const whyHeading = document.createElement("h3");
  whyHeading.textContent = "Why the other one is fake";
  const why = document.createElement("p");
  why.textContent = reveal.why_fake;

  outcomeEl.replaceChildren(heading, trueHeading, trueText, source, whyHeading, why);
  outcomeEl.hidden = false;
  againBtn.hidden = false;
  shareOpenBtn.hidden = false;
  promptEl.textContent = reveal.correct ? "You spotted the real one." : "The fake got this one.";
  setStatus(
    reveal.correct
      ? `Correct. Streak ${state.score.streak}.`
      : `Not this time. The streak resets. Best is still ${state.score.best}.`,
  );
  heading.focus();
  void choiceId;
}

async function openShare() {
  if (!state.reveal) return;
  await document.fonts.ready.catch(() => {});
  drawCard(canvas, {
    correct: state.reveal.correct,
    topic: state.reveal.topic,
    streak: state.score.streak,
    best: state.score.best,
    trueText: state.reveal.true_text,
  });
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
  if (blob) {
    if (downloadLink.href.startsWith("blob:")) URL.revokeObjectURL(downloadLink.href);
    downloadLink.href = URL.createObjectURL(blob);
    nativeShareBtn.hidden = !(navigator.canShare && navigator.canShare({ files: [new File([blob], "fact-or-fiction.png", { type: "image/png" })] }));
    nativeShareBtn.dataset.ready = "1";
  }
  const text = shareText();
  xShare.href = `https://x.com/intent/post?text=${encodeURIComponent(text)}`;
  shareDialog.showModal();
}

async function shareNative() {
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) return;
  const file = new File([blob], "fact-or-fiction.png", { type: "image/png" });
  try {
    await navigator.share({ files: [file], text: shareText() });
  } catch {
    // The player dismissed the sheet. The download link is still there.
  }
}

function shareText() {
  const reveal = state.reveal;
  if (!reveal) return "Fact or Fiction";
  const verdict = reveal.correct ? "I spotted the real one" : "The fake fooled me";
  return `Fact or Fiction: ${verdict} on ${reveal.topic}. Streak ${state.score.streak}. Best ${state.score.best}.`;
}

function drawCard(target, { correct, topic, streak, best, trueText }) {
  const ctx = target.getContext("2d");
  if (!ctx) return;
  const width = target.width;
  const height = target.height;
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = "#f4ecdf";
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = "#fffaf3";
  roundRect(ctx, 48, 48, width - 96, height - 96, 28);
  ctx.fill();
  ctx.fillStyle = "#b42318";
  ctx.fillRect(88, 92, 84, 10);
  ctx.fillStyle = "#1b1612";
  ctx.font = "600 26px Outfit, sans-serif";
  ctx.fillText("FACT OR FICTION", 88, 148);
  ctx.font = "680 84px Fraunces, Georgia, serif";
  ctx.fillText(correct ? "Spotted it" : "Fooled me", 88, 260);
  ctx.font = "500 32px Outfit, sans-serif";
  ctx.fillStyle = "#5e534a";
  ctx.fillText(topic, 88, 318);
  ctx.fillStyle = "#1b1612";
  ctx.font = "560 34px Fraunces, Georgia, serif";
  const lines = wrap(ctx, clip(trueText, 180), width - 180).slice(0, 3);
  lines.forEach((line, index) => ctx.fillText(line, 88, 400 + index * 46));
  ctx.font = "600 30px Outfit, sans-serif";
  ctx.fillText(`Streak  ${streak}`, 88, 575);
  ctx.fillText(`Best  ${best}`, 360, 575);
  ctx.font = "500 22px Outfit, sans-serif";
  ctx.fillStyle = "#5e534a";
  ctx.fillText("by trivialodgeapp", width - 88 - ctx.measureText("by trivialodgeapp").width, 575);
}

function wrap(ctx, text, maxWidth) {
  const words = text.split(/\s+/);
  const lines = [];
  let line = "";
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function placeholderCard(letter) {
  const card = document.createElement("div");
  card.className = "card";
  card.setAttribute("aria-hidden", "true");
  const kicker = document.createElement("span");
  kicker.className = "card-kicker";
  kicker.textContent = `Statement ${letter}`;
  const text = document.createElement("span");
  text.className = "card-text";
  text.textContent = "…";
  card.append(kicker, text);
  return card;
}

function setStatus(message) {
  statusEl.textContent = message;
}

function renderScore() {
  streakEl.textContent = String(state.score.streak);
  bestEl.textContent = String(state.score.best);
}

function loadScore() {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || "");
    return {
      streak: numberOrZero(parsed.streak),
      best: numberOrZero(parsed.best),
      topic: typeof parsed.topic === "string" ? parsed.topic : "random",
    };
  } catch {
    return { streak: 0, best: 0, topic: "random" };
  }
}

function saveScore() {
  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({ streak: state.score.streak, best: state.score.best, topic: state.score.topic || state.topic }),
  );
}

function numberOrZero(value) {
  return Number.isFinite(value) && value >= 0 ? Math.floor(value) : 0;
}

function labelDifficulty(value) {
  if (value === "easy" || value === "medium" || value === "hard") {
    return value.charAt(0).toUpperCase() + value.slice(1);
  }
  return "Mixed";
}

function safeHttps(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.href : null;
  } catch {
    return null;
  }
}

function clip(text, max) {
  if (text.length <= max) return text;
  return `${text.slice(0, max - 1).trimEnd()}…`;
}
