import { initializeApp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
import { getAuth, signInAnonymously } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import { getDatabase, ref, set, get, onValue, update, remove } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-database.js";
import { QUESTIONS, ROUNDS } from "./questions.js";

const $ = (id) => document.getElementById(id);
const sections = ["home", "lobby", "board", "game", "finished"];
const TEAM_NAMES = ["Bright Lights, Secure Bytes", "Fa-la-la-LAN", "Merry, Bright & Quantum-Safe", "TLS the Season", "DNS and Chill"];
let auth, db, user, roomCode = "", room = null, host = false, answerKey = {}, roomUnsubscribe = null;
let answerUnsubscribe = null, hostDataUnsubscribe = null, answers = {}, hostData = {};
const show = (name) => sections.forEach((id) => { $(id).hidden = id !== name; });
const notice = (message = "") => { $("notice").textContent = message; $("notice").hidden = !message; };
const roomPath = () => `rooms/${roomCode}`;
const statePath = () => `${roomPath()}/state`;
const safeCode = (v) => /^[A-Z0-9]{6}$/.test(v);

function normalize(value) {
  return String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ").trim().replace(/\s+/g, " ");
}
function matches(value, accepted) {
  const actual = normalize(value);
  return !!actual && (Array.isArray(accepted) ? accepted : [accepted]).some((item) => actual === normalize(item));
}
function isCorrect(qIndex, uid, component, value, accepted) {
  const override = hostData.overrides?.[String(qIndex)]?.[uid]?.[component];
  return typeof override === "boolean" ? override : matches(value, accepted);
}
function answerCredit(qIndex, uid, value, key) {
  const override = hostData.overrides?.[String(qIndex)]?.[uid]?.answer;
  if (typeof override === "boolean") return override ? 1 : 0;
  if (matches(value, key.answers)) return 1;
  if (matches(value, key.partialAnswers)) return 0.5;
  return 0;
}
function make(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
}
function randomCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("");
}
function startListening() {
  roomUnsubscribe?.();
  hostDataUnsubscribe?.();
  roomUnsubscribe = onValue(ref(db, statePath()), (snap) => {
    room = snap.val();
    if (!room) { roomUnsubscribe?.(); roomUnsubscribe = null; answerUnsubscribe?.(); answerUnsubscribe = null; roomCode = ""; host = false; show("home"); notice("That room has ended or the code is no longer active."); return; }
    if (host && !hostDataUnsubscribe) {
      hostDataUnsubscribe = onValue(ref(db, `${roomPath()}/host`), (hostSnap) => {
        hostData = hostSnap.val() || {};
        renderRoom();
      }, () => notice("Couldn't load host-only scoring controls."));
    }
    syncAnswerListener();
    renderRoom();
  }, () => notice("Couldn't connect to the room. Check your connection and try again."));
}
function syncAnswerListener() {
  const qIndex = Number(room?.currentQuestion);
  const shouldListen = Number.isInteger(qIndex) && qIndex >= 0 && qIndex < QUESTIONS.length && room.phase !== "board" && room.phase !== "lobby" && room.phase !== "finished";
  const key = shouldListen ? `${qIndex}:${host ? "host" : user.uid}` : "";
  if (answerUnsubscribe?.key === key) return;
  answerUnsubscribe?.(); answerUnsubscribe = null; answers = {};
  if (!shouldListen) return;
  const answerRef = ref(db, host ? `${roomPath()}/answers/${qIndex}` : `${roomPath()}/answers/${qIndex}/${user.uid}`);
  const unsubscribe = onValue(answerRef, (snap) => {
    answers = host ? (snap.val() || {}) : (snap.exists() ? { [user.uid]: snap.val() } : {});
    renderRoom();
  }, () => notice("Couldn't load answers for this question."));
  unsubscribe.key = key;
  answerUnsubscribe = unsubscribe;
}
function renderRoster(players = {}) {
  const roster = $("roster"); roster.replaceChildren();
  const entries = Object.entries(players);
  $("player-count").textContent = String(entries.length);
  entries.forEach(([, player]) => {
    const label = player.team ? `${player.nickname} · ${player.team}` : player.nickname;
    roster.append(make("span", "roster-chip", label));
  });
}
function renderPlayerTeam() {
  const banner = $("player-team-banner");
  const player = host ? null : room?.players?.[user?.uid];
  banner.hidden = !player?.team;
  banner.textContent = player?.team ? `❄ You’re on ${player.team}` : "";
}
function renderQuestionTeam() {
  const panel = $("question-team");
  const mine = host ? null : room?.players?.[user?.uid];
  panel.hidden = !mine?.team;
  if (!mine?.team) return;
  const members = $("question-team-members");
  members.replaceChildren();
  Object.entries(room.players || {}).filter(([, player]) => player.team === mine.team).forEach(([uid, player]) => {
    members.append(make("span", "roster-chip own-team-chip", uid === user.uid ? `${player.nickname} (you)` : player.nickname));
  });
}
function renderLobby() {
  show("lobby");
  $("room-label").textContent = roomCode;
  $("join-code-label").textContent = roomCode;
  $("host-controls").hidden = !host;
  $("join-card").hidden = !host;
  $("nickname-form").hidden = host || !!room.players?.[user.uid];
  const lateJoin = !host && room.phase !== "lobby";
  $("lobby-title").textContent = host ? "Your holiday lobby is open" : lateJoin ? "Join the game in progress" : "You're in the holiday lobby";
  $("lobby-copy").textContent = host
    ? "Share the QR code. Shuffle teams when the people who are here have joined."
    : lateJoin
      ? "The game is underway. Enter your first and last name and we’ll add you to the smallest team."
      : "Hang tight while the host gathers everyone and shuffles the teams.";
  if (host) {
    const joinUrl = `${location.origin}${location.pathname}?room=${roomCode}`;
    $("join-qr").src = `https://api.qrserver.com/v1/create-qr-code/?size=240x240&data=${encodeURIComponent(joinUrl)}`;
  }
  const mine = room.players?.[user.uid];
  const ownTeam = mine?.team || "";
  $("my-team-panel").hidden = !ownTeam;
  if (ownTeam) {
    $("my-team-name").textContent = ownTeam;
    const members = $("my-team-members"); members.replaceChildren();
    Object.values(room.players || {}).filter((player) => player.team === ownTeam).forEach((player) => {
      members.append(make("span", "roster-chip own-team-chip", player.nickname));
    });
  }
  renderRoster(room.players || {});
  const players = Object.values(room.players || {});
  $("shuffle-button").disabled = players.length === 0 || players.every((player) => !!player.team);
  $("start-button").hidden = !host || !players.length || !players.every((player) => !!player.team) || !answerKeyReady();
}
function answerKeyReady() {
  return QUESTIONS.every((q, i) => {
    const key = answerKey[String(i)];
    if (!key) return false;
    if (q.type === "music") return Array.isArray(key.song) && key.song.length > 0 && Array.isArray(key.artist) && key.artist.length > 0;
    if (q.type === "movieFact") return Array.isArray(key.movie) && key.movie.length > 0 && Array.isArray(key.fact) && key.fact.length > 0;
    return Array.isArray(key.answers) && key.answers.length > 0;
  });
}
function renderScoreboard(target, scores = {}) {
  target.replaceChildren();
  TEAM_NAMES.forEach((team) => {
    const chip = make("div", "score-chip");
    chip.append(make("span", "", team), make("strong", "", String(scores[team] || 0)));
    target.append(chip);
  });
}
function currentAnswers() { return answers; }
function gradeQuestion(qIndex, answers) {
  const q = QUESTIONS[qIndex]; const key = answerKey[String(qIndex)] || {};
  const buckets = new Map(TEAM_NAMES.map((team) => [team, { submitted: 0, first: 0, partial: 0, second: 0 }]));
  Object.entries(answers || {}).forEach(([uid, response]) => {
    const team = room.players?.[uid]?.team; if (!team || !buckets.has(team)) return;
    const bucket = buckets.get(team); bucket.submitted++;
    if (q.type === "music") {
      if (isCorrect(qIndex, uid, "song", response.song, key.song)) bucket.first++;
      if (isCorrect(qIndex, uid, "artist", response.artist, key.artist)) bucket.second++;
    } else if (q.type === "movieFact") {
      if (isCorrect(qIndex, uid, "movie", response.movie, key.movie)) bucket.first++;
      if (isCorrect(qIndex, uid, "fact", response.fact, key.fact)) bucket.second++;
    } else {
      const credit = answerCredit(qIndex, uid, response.answer, key);
      if (credit === 1) bucket.first++;
      else if (credit === 0.5) bucket.partial++;
    }
  });
  const scores = { ...(room.scores || {}) };
  TEAM_NAMES.forEach((team) => {
    const b = buckets.get(team); if (!b.submitted) return;
    // A majority must get each answer part correct for the team to earn that part's share.
    const partValue = ["music", "movieFact"].includes(q.type) ? q.points / 2 : q.points;
    if (b.first > b.submitted / 2) scores[team] = (scores[team] || 0) + partValue;
    else if (!["music", "movieFact"].includes(q.type) && b.first + b.partial > b.submitted / 2) scores[team] = (scores[team] || 0) + partValue / 2;
    if (["music", "movieFact"].includes(q.type) && b.second > b.submitted / 2) scores[team] = (scores[team] || 0) + partValue;
  });
  return scores;
}
function renderAnswerForm(q, phase) {
  const options = $("options"); options.replaceChildren();
  const feedback = $("question-feedback"); feedback.textContent = "";
  if (host) return;
  const qIndex = Number(room.currentQuestion);
  const already = currentAnswers()[user.uid];
  if (phase !== "question") {
    feedback.textContent = phase === "reveal" ? "Answers are in — check the scoreboard." : "Waiting for the host to open this question.";
    return;
  }
  if (already) { feedback.textContent = "Answer locked in. Nice work!"; return; }
  const form = make("form", "answer-form");
  const fields = q.type === "music"
    ? [["song", "Song title"], ["artist", "Artist"]]
    : q.type === "movieFact"
      ? [["movie", "Movie title"], ["fact", "Obscure fact"]]
      : [["answer", "Your answer"]];
  fields.forEach(([name, label]) => {
    const input = document.createElement("input"); input.name = name; input.maxLength = 80; input.required = true;
    input.autocomplete = "off"; input.placeholder = label; input.setAttribute("aria-label", label);
    form.append(input);
  });
  const submit = make("button", "button primary", "Submit answer"); submit.type = "submit"; form.append(submit);
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(form).entries());
    for (const value of Object.values(values)) if (!String(value).trim()) return;
    submit.disabled = true;
    try { await set(ref(db, `${roomPath()}/answers/${qIndex}/${user.uid}`), { ...values, submittedAt: Date.now() }); }
    catch { submit.disabled = false; notice("Your answer didn't go through. Please try once more."); }
  });
  options.append(form);
}
function renderAnswerReview(qIndex, answers) {
  const list = make("div", "answer-review");
  const q = QUESTIONS[qIndex]; const key = answerKey[String(qIndex)] || {};
  const accepted = q.type === "music"
    ? `Accepted song: ${(key.song || []).join(" / ")} · Artist: ${(key.artist || []).join(" / ")}`
    : q.type === "movieFact"
      ? `Accepted movie: ${(key.movie || []).join(" / ")} · Fact: ${(key.fact || []).join(" / ")}`
      : key.partialAnswers?.length
        ? `Full credit: ${key.displayAnswer || "full name"} (close spellings accepted) · Half credit: first name only`
        : `Accepted: ${(key.answers || []).join(" / ")}`;
  list.append(make("p", "accepted-key", accepted));
  const counts = new Map(TEAM_NAMES.map((team) => [team, { people: 0, right: 0, partial: 0, second: 0 }]));
  Object.entries(answers || {}).forEach(([uid, response]) => {
    const person = room.players?.[uid]; if (!person?.team) return;
    const team = counts.get(person.team); if (!team) return; team.people++;
    if (q.type === "music") {
      if (isCorrect(qIndex, uid, "song", response.song, key.song)) team.right++;
      if (isCorrect(qIndex, uid, "artist", response.artist, key.artist)) team.second++;
    } else if (q.type === "movieFact") {
      if (isCorrect(qIndex, uid, "movie", response.movie, key.movie)) team.right++;
      if (isCorrect(qIndex, uid, "fact", response.fact, key.fact)) team.second++;
    } else {
      const credit = answerCredit(qIndex, uid, response.answer, key);
      if (credit === 1) team.right++;
      else if (credit === 0.5) team.partial++;
    }
  });
  TEAM_NAMES.forEach((teamName) => {
    const data = counts.get(teamName); if (!data.people) return;
    const line = make("div", "review-line");
    const label = ["music", "movieFact"].includes(q.type)
      ? `${teamName}: ${q.type === "music" ? "song" : "movie"} ${data.right}/${data.people}, ${q.type === "music" ? "artist" : "fact"} ${data.second}/${data.people}`
      : `${teamName}: full ${data.right}/${data.people} · half ${data.partial}/${data.people}`;
    line.textContent = label; list.append(line);
  });
  const title = make("h3", "review-title", "Review typed answers");
  list.prepend(title);
  Object.entries(answers || {}).forEach(([uid, response]) => {
    const person = room.players?.[uid]; if (!person) return;
    const row = make("div", "answer-row");
    row.append(make("strong", "", `${person.nickname} · ${person.team || "Unassigned"}`));
    const parts = q.type === "music"
      ? [["song", response.song || "", key.song], ["artist", response.artist || "", key.artist]]
      : q.type === "movieFact"
        ? [["movie", response.movie || "", key.movie], ["fact", response.fact || "", key.fact]]
        : [["answer", response.answer || "", key.answers]];
    parts.forEach(([component, value, accepted]) => {
      const credit = q.type === "text" ? answerCredit(qIndex, uid, value, key) : (isCorrect(qIndex, uid, component, value, accepted) ? 1 : 0);
      const correct = credit === 1;
      const entry = make("div", `answer-part${correct ? " accepted" : credit === 0.5 ? " partial" : ""}`);
      entry.append(make("span", "", `${component === "song" ? "Song" : component === "artist" ? "Artist" : "Answer"}: ${value || "(blank)"}`));
      const button = make("button", "text-button", credit === 0.5 ? "Award full credit" : correct ? "Mark incorrect" : "Accept answer");
      button.type = "button";
      button.addEventListener("click", async () => {
        const path = `${roomPath()}/host/overrides/${qIndex}/${uid}/${component}`;
        if (hostData.overrides?.[String(qIndex)]?.[uid]?.[component] === !correct) await remove(ref(db, path));
        else await set(ref(db, path), !correct);
      });
      entry.append(button); row.append(entry);
    });
    list.append(row);
  });
  $("options").append(list);
}
function renderBoard() {
  show("board");
  $("board-room").textContent = roomCode;
  renderScoreboard($("board-scoreboard"), room.scores || {});
  const grid = $("jeopardy-board"); grid.replaceChildren();
  const completed = room.completedQuestions || {};
  let completeCount = 0;
  ROUNDS.forEach((round, roundIndex) => {
    const column = make("section", "board-category");
    column.append(make("h3", "board-category-title", round.title));
    round.questions.forEach((q, questionInRound) => {
      const qIndex = roundIndex * 5 + questionInRound;
      const done = !!completed[String(qIndex)];
      if (done) completeCount++;
      const tile = make("button", `board-tile${done ? " is-done" : ""}`, done ? "✓" : String(q.points));
      tile.type = "button";
      tile.disabled = !host || done;
      tile.setAttribute("aria-label", `${round.title}, ${q.points} points${done ? ", completed" : ""}`);
      if (host && !done) tile.addEventListener("click", async () => {
        await update(ref(db, statePath()), { currentQuestion: String(qIndex), phase: "question" });
      });
      column.append(tile);
    });
    grid.append(column);
  });
  $("board-status").textContent = completeCount === QUESTIONS.length
    ? (host ? "All questions are complete. Reveal the final scores when ready." : "All questions are complete. The host will reveal the final scores.")
    : (host ? "Choose the next open question." : "Watch the host choose a question.");
  const finish = $("finish-board");
  finish.hidden = !host || completeCount < QUESTIONS.length;
  finish.onclick = async () => { if (host && completeCount === QUESTIONS.length) await update(ref(db, statePath()), { phase: "finished" }); };
}
function renderGame() {
  const qIndex = Number(room.currentQuestion);
  const q = QUESTIONS[qIndex]; if (!q) { show("finished"); renderScoreboard($("final-scoreboard"), room.scores || {}); $("export-results").hidden = !host; $("clear-finished").hidden = !host; return; }
  show("game"); $("game").classList.toggle("movie-mode", q.type === "movieFact"); $("game").classList.toggle("music-mode", q.type === "music"); $("game-room").textContent = roomCode;
  $("round-label").textContent = q.round;
  $("question-count").textContent = `QUESTION ${q.questionInRound + 1} OF 5 · ${q.points} POINTS`;
  $("question-text").textContent = q.prompt;
  const card = $("question-card"); card.classList.toggle("movie-question", q.type === "movieFact");
  const pitch = $("question-pitch"); pitch.textContent = q.pitch || ""; pitch.hidden = !q.pitch;
  const subtext = $("question-subtext"); subtext.textContent = q.factPrompt || ""; subtext.hidden = !q.factPrompt;
  const art = $("question-art"); art.replaceChildren(); art.hidden = !q.poster;
  if (q.poster) {
    const display = make("div", "poster-display");
    const image = document.createElement("img"); image.src = q.poster.src; image.alt = q.poster.alt;
    display.append(image);
    art.append(display);
  }
  renderQuestionTeam();
  renderScoreboard($("host-scoreboard"), room.scores || {});
  $("host-scoreboard").hidden = !host;
  const answers = currentAnswers(); const count = Object.keys(answers).length;
  $("answer-count").textContent = host ? `${count} answer${count === 1 ? "" : "s"} received` : "";
  $("player-status").textContent = host ? "" : (room.players?.[user.uid]?.team ? `Team: ${room.players[user.uid].team}` : "");
  const ctrl = $("host-game-button"); ctrl.hidden = !host;
  if (host) {
    ctrl.disabled = room.phase === "reveal" && !answerKey[String(qIndex)];
    ctrl.textContent = room.phase === "reveal" ? "Score & return to board" : "Reveal & review answers";
    ctrl.onclick = async () => {
      if (room.phase === "question" || room.phase === "ready") {
        await update(ref(db, statePath()), { phase: "reveal" });
      } else if (room.phase === "reveal") {
        const scores = gradeQuestion(qIndex, answers);
        await update(ref(db, statePath()), { scores, phase: "board", [`completedQuestions/${qIndex}`]: true });
      } else await update(ref(db, statePath()), { phase: "question" });
    };
  }
  renderAnswerForm(q, room.phase === "ready" ? "question" : room.phase);
  if (host && room.phase === "reveal") renderAnswerReview(qIndex, answers);
}
function renderRoom() {
  notice("");
  renderPlayerTeam();
  if (room.phase === "lobby") { renderLobby(); return; }
  if (room.phase === "finished") { show("finished"); renderScoreboard($("final-scoreboard"), room.scores || {}); $("export-results").hidden = !host; $("clear-finished").hidden = !host; return; }
  if (!host && !room.players?.[user.uid]) { renderLobby(); return; }
  if (room.phase === "board") { renderBoard(); return; }
  renderGame();
}
async function createRoom() {
  if (!db || !user) throw new Error("Firebase sign-in isn't ready yet");
  host = true; roomCode = randomCode(); answerKey = {};
  const scores = Object.fromEntries(TEAM_NAMES.map((team) => [team, 0]));
  await set(ref(db, statePath()), { hostUid: user.uid, phase: "lobby", currentQuestion: "-1", createdAt: Date.now(), players: {}, scores });
  $("join-card").hidden = false; startListening();
}
function smallestTeam(players = {}) {
  const counts = Object.fromEntries(TEAM_NAMES.map((team) => [team, 0]));
  Object.values(players).forEach((player) => { if (player.team && Object.hasOwn(counts, player.team)) counts[player.team]++; });
  return TEAM_NAMES.reduce((smallest, team) => counts[team] < counts[smallest] ? team : smallest, TEAM_NAMES[0]);
}
async function joinRoom(code, nickname) {
  const normalized = String(code).toUpperCase().trim();
  if (!safeCode(normalized)) { notice("Enter the six-letter room code shown by the host."); return; }
  const fullName = nickname.trim().replace(/\s+/g, " ");
  if (!/^[\p{L}\p{M} .'-]{3,50}$/u.test(fullName) || fullName.split(" ").length < 2) { notice("Enter your first and last name (up to 50 characters)."); return; }
  const snap = await get(ref(db, `rooms/${normalized}/state`));
  const state = snap.val();
  if (!state || !["lobby", "board", "ready", "question", "reveal"].includes(state.phase)) { notice("That room isn't open for joining. Check the code with the host."); return; }
  roomCode = normalized; host = false;
  if (!state.players?.[user.uid]) {
    const team = state.phase === "lobby" ? "" : smallestTeam(state.players || {});
    await set(ref(db, `${statePath()}/players/${user.uid}`), { nickname: fullName, team, joinedAt: Date.now() });
  }
  startListening();
}
async function shuffleTeams() {
  const players = Object.entries(room.players || {});
  if (!players.length) return;
  const bytes = crypto.getRandomValues(new Uint8Array(players.length));
  for (let i = players.length - 1; i > 0; i--) { const j = bytes[i] % (i + 1); [players[i], players[j]] = [players[j], players[i]]; }
  const changes = {};
  players.forEach(([uid], i) => { changes[`players/${uid}/team`] = TEAM_NAMES[i % TEAM_NAMES.length]; });
  changes.phase = "lobby";
  await update(ref(db, statePath()), changes);
  $("start-button").hidden = !answerKeyReady();
}
async function clearRoom() {
  if (!host || !roomCode || !window.confirm("End the game and clear this room's nicknames and answers?")) return;
  await remove(ref(db, roomPath()));
}

function csvCell(value) {
  let text = String(value ?? "");
  // Prefix formula-like values so player-entered text cannot run as a spreadsheet formula.
  if (/^[\u0000-\u0020]*[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}
async function exportResults() {
  if (!host || !user || !roomCode) return;
  const current = (await get(ref(db, statePath()))).val();
  if (!current || current.hostUid !== user.uid || current.phase !== "finished") {
    notice("Only the host can export results after the game has ended.");
    return;
  }
  const players = current.players || {};
  const answersByQuestion = await Promise.all(QUESTIONS.map(async (_, index) => {
    const snap = await get(ref(db, `${roomPath()}/answers/${index}`));
    return snap.val() || {};
  }));
  const columns = ["Team", "Team roster", "Final team score", "Player"];
  const partsByQuestion = QUESTIONS.map((q) => q.type === "music"
    ? [["Song", "song"], ["Artist", "artist"]]
    : q.type === "movieFact"
      ? [["Movie", "movie"], ["Fact", "fact"]]
      : [["Answer", "answer"]]);
  QUESTIONS.forEach((q, index) => {
    partsByQuestion[index].forEach(([label]) => {
      columns.push(`${q.round} · Q${q.questionInRound} · ${q.points} points · ${label}`);
    });
  });
  const rows = [columns];
  const playerEntries = Object.entries(players).filter(([, player]) => TEAM_NAMES.includes(player.team));
  for (const [uid, player] of playerEntries) {
    const teammates = playerEntries.filter(([, other]) => other.team === player.team).map(([, other]) => other.nickname);
    const row = [player.team, teammates.join(" | "), current.scores?.[player.team] || 0, player.nickname];
    QUESTIONS.forEach((_, index) => {
      const response = Object.hasOwn(answersByQuestion[index], uid) ? answersByQuestion[index][uid] : {};
      partsByQuestion[index].forEach(([, field]) => row.push(response?.[field] || ""));
    });
    rows.push(row);
  }
  const csv = rows.map((row) => row.map(csvCell).join(",")).join("\r\n");
  const blob = new Blob([`\uFEFF${csv}`], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `pmm-trivia-${roomCode.toLowerCase()}-results.csv`;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  notice("Team rosters, final scores, and submitted answers exported.");
}

async function boot() {
  const config = window.FIREBASE_CONFIG;
  if (!config || !config.apiKey || config.apiKey.includes("PASTE_")) {
    notice("This game is ready for Firebase setup. Add your Firebase web-app settings to firebase-config.js before hosting."); return;
  }
  try {
    const app = initializeApp(config); auth = getAuth(app); db = getDatabase(app);
    const credential = await signInAnonymously(auth); user = credential.user;
    const params = new URLSearchParams(location.search); const initialCode = params.get("room");
    if (initialCode) $("room-code").value = initialCode.toUpperCase();
  } catch (error) { console.error("Firebase setup failed", error); notice("The game service isn't ready yet. Ask the host to check the Firebase setup."); }
}
$("host-button").addEventListener("click", () => createRoom().catch((error) => {
  console.error("Room creation failed", error);
  notice(`Couldn't open a room: ${error?.code || error?.message || "check the Firebase setup"}.`);
}));
$("join-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const code = $("room-code").value.toUpperCase();
  if (!safeCode(code)) { notice("Enter the six-letter room code shown by the host."); return; }
  try {
    const snap = await get(ref(db, `rooms/${code}/state`));
    if (!snap.exists() || !["lobby", "board", "ready", "question", "reveal"].includes(snap.val().phase)) { notice("That room isn't open for joining. Check the code with the host."); return; }
    roomCode = code; host = false; startListening();
  } catch { notice("Couldn't find that room. Please try again."); }
});
$("nickname-form").addEventListener("submit", (e) => { e.preventDefault(); joinRoom($("room-code").value, $("nickname").value).catch(() => notice("Couldn't join. Check the room code and try again.")); });
$("shuffle-button").addEventListener("click", () => shuffleTeams().catch(() => notice("Couldn't shuffle teams. Please try again.")));
$("clear-button").addEventListener("click", () => clearRoom().catch(() => notice("Couldn't clear the room. Please try again.")));
$("clear-finished").addEventListener("click", () => clearRoom().catch(() => notice("Couldn't clear the room. Please try again.")));
$("export-results").addEventListener("click", async (event) => {
  const button = event.currentTarget;
  button.disabled = true;
  const label = button.textContent;
  button.textContent = "Preparing your results…";
  try { await exportResults(); }
  catch { notice("Couldn't export the results. Please try again."); }
  finally { button.disabled = false; button.textContent = label; }
});
$("answer-key-file").addEventListener("change", async (event) => {
  const file = event.target.files?.[0]; if (!file) return;
  try {
    const parsed = JSON.parse(await file.text());
    if (!parsed || Array.isArray(parsed) || typeof parsed !== "object") throw new Error("bad key");
    answerKey = parsed;
    $("start-button").hidden = !Object.keys(room?.players || {}).length || !Object.values(room?.players || {}).every((player) => !!player.team) || !answerKeyReady();
    notice(answerKeyReady() ? "Answer key loaded on this host only." : "Answer key needs an accepted answer for all 20 questions.");
  } catch { answerKey = {}; notice("That answer key file isn't valid JSON. Please choose the answer-key file again."); }
  event.target.value = "";
});
$("start-button").addEventListener("click", async () => {
  if (!host || !answerKeyReady()) return;
  await update(ref(db, statePath()), { currentQuestion: "-1", completedQuestions: {}, phase: "board" });
});
$("copy-link").addEventListener("click", async () => {
  const link = `${location.origin}${location.pathname}?room=${roomCode}`;
  try { await navigator.clipboard.writeText(link); notice("Join link copied."); } catch { notice(`Join link: ${link}`); }
});
boot();
