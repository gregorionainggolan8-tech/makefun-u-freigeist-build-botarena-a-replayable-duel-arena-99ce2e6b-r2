// BotArena screens, all driven by the real engine: Arena (live duel), Replay (step a
// finished duel from its seed), Leaderboard (round-robin), Compare (two bot versions on
// identical opponents and seeds), Developer (bot interface + duel-log export/import).
import { runDuel, exportDuelLogJson, importDuelLogJson, START_CAPACITY } from "./engine.js";
import { BOT_ROSTER, BOT_VERSIONS, botById } from "./bots.js";
import { roundRobinLeaderboard, compareBotVersions } from "./league.js";

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const state = {
  screen: "arena",
  arena: { botA: "taktik", botB: "endspurt", seed: "arena-3", log: null, step: 0, playing: false, timer: null, speed: 1, seedCounter: 3 },
  replay: { botA: "taktik", botB: "endspurt", seed: "arena-3", log: null, step: 1 },
  league: { seed: "league-1", result: null },
  compare: { x: "taktik", y: "taktik-v2", result: null },
};
const COMPARE_OPPONENTS = ["sprint", "marge", "zufall-fix"];
const COMPARE_SEEDS = ["cmp-1", "cmp-2", "cmp-3"];

function botOptions(selected, roster = BOT_ROSTER) {
  return roster.map((b) => `<option value="${b.id}"${b.id === selected ? " selected" : ""}>${esc(b.name)}</option>`).join("");
}

// Flatten a duel log to its 60 rounds in play order (playing 1, then seats swapped).
function flatRounds(log) {
  return log.playings.flatMap((p, pi) => p.rounds.map((r) => ({ ...r, playing: pi + 1 })));
}
function seatBots(log, playing) {
  const a = botById(log.botA);
  const b = botById(log.botB);
  return playing === 1 ? { A: a, B: b } : { A: b, B: a };
}
function capacityBar(left) {
  let cells = "";
  for (let i = 0; i < START_CAPACITY; i++) cells += `<i class="${i < left ? "full" : ""}"></i>`;
  return `<div class="capacity-bar">${cells}</div>`;
}
function seedStrip(log, big = false) {
  return `<div class="seed-strip${big ? " big" : ""}">
    <div class="item"><span class="k">Seed</span><span class="v">${esc(log.seed)}</span></div>
    <div class="item"><span class="k">Log hash</span><span class="v">${esc(log.hash)}</span></div>
    <div class="note">same seed + same bots = exactly the same duel log</div>
  </div>`;
}
function orderChips(log, revealed, currentFlat) {
  const rounds = flatRounds(log);
  const row = (playing) => {
    const chips = rounds.filter((r) => r.playing === playing).map((r) => {
      const flat = (playing - 1) * 30 + r.order;
      const cls = flat >= revealed ? "future" : r.winner === "A" ? "won-a" : r.winner === "B" ? "won-b" : "nobody";
      const mark = flat >= revealed ? r.order + 1 : r.winner ?? "–";
      return `<div class="chip ${cls}${flat === currentFlat ? " current" : ""}" data-flat="${flat}" title="Playing ${playing}, order ${r.order + 1}">${mark}</div>`;
    }).join("");
    const seats = seatBots(log, playing);
    return `<div class="strip-row"><div class="row-label">Playing ${playing}<br>${esc(seats.A.name)} = A</div><div class="chips">${chips}</div></div>`;
  };
  return `<div class="order-strip">${row(1)}${row(2)}</div>`;
}
function bidStatus(round, seat, bots) {
  const bid = seat === "A" ? round.bidA : round.bidB;
  const problem = seat === "A" ? round.problemA : round.problemB;
  if (problem === "pass") {
    const impossible = round.ceiling <= round.cost;
    return { value: "PASS", cls: "pass", status: impossible ? "no bid above cost fits the ceiling" : "passed", statusCls: "lost" };
  }
  if (problem) return { value: String(bid), cls: "", status: "void — " + problem, statusCls: "void" };
  if (round.winner === seat) return { value: String(bid), cls: "", status: `WINS · +${round.profit} pts`, statusCls: "won" };
  return { value: String(bid), cls: "", status: round.bidA === round.bidB ? "lost the tie (Seat A priority)" : "outbid", statusCls: "lost" };
}
function botPanel(seat, bot, round, revealed) {
  const info = revealed && round ? bidStatus(round, seat) : { value: "••", cls: "pass", status: "sealed bid hidden", statusCls: "lost" };
  const cap = revealed && round ? (seat === "A" ? round.capacityA : round.capacityB) : START_CAPACITY;
  const score = revealed && round ? (seat === "A" ? round.scoreA : round.scoreB) : 0;
  const won = revealed && round && round.winner === seat;
  return `<div class="bot-panel seat-${seat.toLowerCase()}${won ? " winner" : ""}">
    <div class="seat-tag">Seat ${seat}${seat === "A" ? " · wins ties" : ""}</div>
    <div class="bot-name">${esc(bot.name)}</div>
    <p class="bot-blurb">${esc(bot.blurb)}</p>
    <div class="bid-row"><span class="bid-label">Bid</span><span class="bid-value ${info.cls}">${info.value}</span>
    <span class="bid-status ${info.statusCls}">${esc(info.status)}</span></div>
    <div class="meters">
      <div><div class="meter-label">Capacity left</div>${capacityBar(cap)}</div>
      <div><div class="meter-label">Score · playing</div><div class="score-num">${score}</div></div>
      <div class="capacity-num">${cap} / ${START_CAPACITY} units</div><div></div>
    </div>
  </div>`;
}
function orderCard(round, bots, revealed) {
  const sizeCells = Array.from({ length: 5 }, (_, i) => `<i class="${i < round.size ? "full" : ""}"></i>`).join("");
  let result;
  if (!revealed) result = `<div>Sealed bids in…<span class="why">press play or step to reveal both bids</span></div>`;
  else if (round.winner) {
    const name = bots[round.winner].name;
    result = `<div>${esc(name)} takes the order · +${round.profit} pts<span class="why">${esc(round.reason)} · earns bid − cost</span></div>`;
  } else result = `<div>Nobody takes this order<span class="why">${esc(round.reason)}</span></div>`;
  return `<div class="order-card">
    <div class="order-title">Order ${round.order + 1} of 30 · Playing ${round.playing} of 2</div>
    <div class="order-size">${sizeCells}</div>
    <div class="order-facts">
      <div><b>${round.size}</b><span>units</span></div>
      <div><b>${round.ceiling}</b><span>ceiling</span></div>
      <div><b>${round.cost}</b><span>cost</span></div>
    </div>
    <div class="order-result">${result}</div>
    <div class="vs-badge">${esc(bots.A.name)} (A) vs ${esc(bots.B.name)} (B)</div>
  </div>`;
}

// ---------- Arena: live duel, order by order ----------
function newArenaDuel() {
  const a = state.arena;
  stopArena();
  a.log = runDuel(botById(a.botA), botById(a.botB), a.seed);
  a.step = 0;
}
function stopArena() {
  const a = state.arena;
  a.playing = false;
  if (a.timer) { clearInterval(a.timer); a.timer = null; }
}
function renderArena() {
  const a = state.arena;
  if (!a.log) a.log = runDuel(botById(a.botA), botById(a.botB), a.seed);
  const rounds = flatRounds(a.log);
  const revealed = a.step > 0;
  const current = rounds[Math.min(a.step, 59)];
  const shown = revealed ? rounds[a.step - 1] : current;
  const bots = seatBots(a.log, shown.playing);
  const done = a.step >= 60;
  const totalA = rounds.slice(0, a.step).reduce((s, r) => s + (r.winner === (r.playing === 1 ? "A" : "B") ? r.profit : 0), 0);
  const totalB = rounds.slice(0, a.step).reduce((s, r) => s + (r.winner === (r.playing === 1 ? "B" : "A") ? r.profit : 0), 0);
  const finalBanner = done
    ? (a.log.winner
      ? `<div class="final-banner">${esc(botById(a.log.winner).name)} wins the duel ${a.log.totalA} – ${a.log.totalB} over both playings</div>`
      : `<div class="final-banner draw">Draw ${a.log.totalA} – ${a.log.totalB} over both playings</div>`)
    : "";
  $("screen-arena").innerHTML = `
    <div class="controls">
      <label>Bot A<select id="arena-bot-a">${botOptions(a.botA)}</select></label>
      <label>Bot B<select id="arena-bot-b">${botOptions(a.botB)}</select></label>
      <label>Seed<input type="text" id="arena-seed" value="${esc(a.seed)}" size="12"></label>
      <button class="btn primary" id="arena-new">New duel</button>
      <button class="btn" id="arena-next-seed">Next seed</button>
      <div class="transport">
        <span class="progress-label">Playing ${shown.playing}/2 · Order ${shown.order + 1}/30 · total ${totalA}–${totalB}</span>
        <button class="btn" id="arena-restart" title="Back to start">⏮</button>
        <button class="btn" id="arena-back" title="Step back">◀</button>
        <button class="btn primary" id="arena-play">${a.playing ? "⏸ Pause" : "▶ Play"}</button>
        <button class="btn" id="arena-step" title="Step forward">▶|</button>
        <button class="btn" id="arena-finish" title="Play to the end">⏭</button>
        <select id="arena-speed" title="Speed">
          ${[1, 2, 4].map((s) => `<option value="${s}"${s === a.speed ? " selected" : ""}>${s}×</option>`).join("")}
        </select>
      </div>
    </div>
    <div class="duel-grid">
      ${botPanel("A", bots.A, shown, revealed)}
      ${orderCard(shown, bots, revealed)}
      ${botPanel("B", bots.B, shown, revealed)}
    </div>
    ${seedStrip(a.log)}
    ${orderChips(a.log, a.step, revealed ? a.step - 1 : -1)}
    ${finalBanner}`;
  $("arena-bot-a").onchange = (e) => { a.botA = e.target.value; newArenaDuel(); renderArena(); };
  $("arena-bot-b").onchange = (e) => { a.botB = e.target.value; newArenaDuel(); renderArena(); };
  $("arena-new").onclick = () => { a.seed = $("arena-seed").value.trim() || "arena-1"; newArenaDuel(); renderArena(); };
  $("arena-next-seed").onclick = () => { a.seed = "arena-" + (++a.seedCounter); newArenaDuel(); renderArena(); };
  $("arena-restart").onclick = () => { stopArena(); a.step = 0; renderArena(); };
  $("arena-back").onclick = () => { stopArena(); a.step = Math.max(0, a.step - 1); renderArena(); };
  $("arena-step").onclick = () => { stopArena(); a.step = Math.min(60, a.step + 1); renderArena(); };
  $("arena-finish").onclick = () => { stopArena(); a.step = 60; renderArena(); };
  $("arena-speed").onchange = (e) => { a.speed = Number(e.target.value); if (a.playing) startArena(); };
  $("arena-play").onclick = () => { a.playing ? (stopArena(), renderArena()) : startArena(); };
  document.querySelectorAll("#screen-arena .chip").forEach((chip) => {
    chip.onclick = () => { stopArena(); a.step = Number(chip.dataset.flat) + 1; renderArena(); };
  });
}
function startArena() {
  const a = state.arena;
  stopArena();
  if (a.step >= 60) a.step = 0;
  a.playing = true;
  a.timer = setInterval(() => {
    a.step = Math.min(60, a.step + 1);
    if (a.step >= 60) stopArena();
    renderArena();
  }, 950 / a.speed);
  renderArena();
}

// ---------- Replay: reopen a finished duel from its seed, step every order ----------
function whySentence(round, bots) {
  const bidText = (seat) => {
    const bid = seat === "A" ? round.bidA : round.bidB;
    const problem = seat === "A" ? round.problemA : round.problemB;
    const name = `<b class="${seat.toLowerCase()}">${esc(bots[seat].name)}</b>`;
    if (problem === "pass") return `${name} passed`;
    if (problem) return `${name} bid ${bid}, void (${esc(problem)})`;
    return `${name} bid ${bid}`;
  };
  const head = `Order ${round.order + 1} (playing ${round.playing}): size ${round.size} units, ceiling ${round.ceiling}, cost ${round.cost}. ${bidText("A")}; ${bidText("B")}.`;
  if (!round.winner) return `${head} No valid bid, so the order goes to nobody and no capacity is spent.`;
  const w = round.winner;
  const winBid = w === "A" ? round.bidA : round.bidB;
  const capAfter = w === "A" ? round.capacityA : round.capacityB;
  return `${head} <b class="${w.toLowerCase()}">${esc(bots[w].name)}</b> wins — ${esc(round.reason)} — earns ${winBid} − ${round.cost} = <b>+${round.profit} pts</b>, capacity ${capAfter + round.size} → ${capAfter} units.`;
}
function renderReplay() {
  const r = state.replay;
  if (!r.log) r.log = runDuel(botById(r.botA), botById(r.botB), r.seed);
  const rounds = flatRounds(r.log);
  const round = rounds[r.step - 1];
  const bots = seatBots(r.log, round.playing);
  const list = rounds.map((x, i) => {
    const xb = seatBots(r.log, x.playing);
    const tag = x.winner ? `<span class="tag ${x.winner.toLowerCase()}">${esc(xb[x.winner].name)} +${x.profit}</span>` : `<span class="tag none">nobody</span>`;
    return `<button data-step="${i + 1}" class="${i + 1 === r.step ? "active" : ""}"><span>P${x.playing} #${String(x.order + 1).padStart(2, "0")}</span><span>size ${x.size} · ceil ${x.ceiling}</span><span>bids ${x.bidA ?? "pass"} / ${x.bidB ?? "pass"}</span>${tag}<span class="muted">${x.scoreA}–${x.scoreB}</span></button>`;
  }).join("");
  $("screen-replay").innerHTML = `
    <div class="controls">
      <label>Bot A<select id="replay-bot-a">${botOptions(r.botA)}</select></label>
      <label>Bot B<select id="replay-bot-b">${botOptions(r.botB)}</select></label>
      <label>Seed<input type="text" id="replay-seed" value="${esc(r.seed)}" size="12"></label>
      <button class="btn primary" id="replay-open">Open replay from seed</button>
      <div class="transport">
        <span class="progress-label">Step ${r.step}/60</span>
        <button class="btn" id="replay-back">◀</button>
        <button class="btn" id="replay-forward">▶</button>
      </div>
    </div>
    ${seedStrip(r.log, true)}
    <div class="controls" style="margin-top:12px">
      <input type="range" id="replay-slider" min="1" max="60" value="${r.step}">
    </div>
    <div class="duel-grid">
      ${botPanel("A", bots.A, round, true)}
      ${orderCard(round, bots, true)}
      ${botPanel("B", bots.B, round, true)}
    </div>
    <div class="two-col" style="margin-top:14px">
      <div class="panel"><h2>Why this order ended this way</h2>
      <p class="why-box">${whySentence(round, bots)}</p>
      <p class="muted small">Final over both playings: ${esc(botById(r.log.botA).name)} ${r.log.totalA} – ${r.log.totalB} ${esc(botById(r.log.botB).name)}${r.log.winner ? ` · winner ${esc(botById(r.log.winner).name)}` : " · draw"}. Reopen this seed with these bots and every bid repeats exactly; the log hash proves it.</p></div>
      <div class="replay-list">${list}</div>
    </div>`;
  const reopen = () => { r.log = runDuel(botById(r.botA), botById(r.botB), r.seed); r.step = 1; renderReplay(); };
  $("replay-bot-a").onchange = (e) => { r.botA = e.target.value; reopen(); };
  $("replay-bot-b").onchange = (e) => { r.botB = e.target.value; reopen(); };
  $("replay-open").onclick = () => { r.seed = $("replay-seed").value.trim() || "arena-1"; reopen(); };
  $("replay-back").onclick = () => { r.step = Math.max(1, r.step - 1); renderReplay(); };
  $("replay-forward").onclick = () => { r.step = Math.min(60, r.step + 1); renderReplay(); };
  $("replay-slider").oninput = (e) => { r.step = Number(e.target.value); renderReplay(); };
  document.querySelectorAll("#screen-replay .replay-list button").forEach((b) => {
    b.onclick = () => { r.step = Number(b.dataset.step); renderReplay(); };
  });
  const listEl = document.querySelector("#screen-replay .replay-list");
  const active = listEl && listEl.querySelector("button.active");
  if (active) listEl.scrollTop = active.offsetTop - listEl.clientHeight / 2;
}

// ---------- Leaderboard: round-robin of all built-in bots ----------
function renderLeaderboard() {
  const l = state.league;
  if (!l.result) l.result = roundRobinLeaderboard(BOT_ROSTER, l.seed);
  const { rows, duels } = l.result;
  const maxAvg = Math.max(...rows.map((r) => r.averageScore), 1);
  const tableRows = rows.map((r, i) => `<tr class="${i === 0 ? "first" : ""}">
    <td class="rank">${i + 1}</td><td><strong>${esc(r.name)}</strong></td>
    <td class="num">${r.played}</td><td class="num">${r.wins}</td><td class="num">${r.draws}</td><td class="num">${r.losses}</td>
    <td class="num"><strong>${r.points}</strong></td>
    <td class="num">${r.averageScore.toFixed(1)}</td>
    <td><div class="avg-bar"><i style="width:${(r.averageScore / maxAvg * 100).toFixed(1)}%"></i></div></td>
    <td class="num">${r.scoreFor}–${r.scoreAgainst}</td></tr>`).join("");
  // Head-to-head matrix: total points each bot took from each opponent across both seat orders.
  const versus = new Map();
  for (const d of duels) {
    const key = d.botA + ">" + d.botB;
    versus.set(key, (versus.get(key) ?? 0) + d.totalA);
    const back = d.botB + ">" + d.botA;
    versus.set(back, (versus.get(back) ?? 0) + d.totalB);
  }
  const matrixHead = BOT_ROSTER.map((b) => `<th class="num">${esc(b.name)}</th>`).join("");
  const matrixRows = BOT_ROSTER.map((rowBot) => `<tr><td><strong>${esc(rowBot.name)}</strong></td>${
    BOT_ROSTER.map((colBot) => rowBot.id === colBot.id
      ? `<td class="num muted">·</td>`
      : `<td class="num">${versus.get(rowBot.id + ">" + colBot.id) ?? 0}</td>`).join("")
  }</tr>`).join("");
  $("screen-leaderboard").innerHTML = `
    <div class="controls">
      <label>League seed<input type="text" id="league-seed" value="${esc(l.seed)}" size="12"></label>
      <button class="btn primary" id="league-run">Run round-robin</button>
      <span class="muted small">Every pair duels twice, once in each seat order (each duel itself plays its
      30 orders twice with seats swapped) · 3 pts per win, 1 per draw · ${duels.length} duels, all replayable from the league seed.</span>
    </div>
    <table><thead><tr><th></th><th>Bot</th><th class="num">Played</th><th class="num">W</th><th class="num">D</th>
    <th class="num">L</th><th class="num">League pts</th><th class="num">Avg score</th><th></th><th class="num">For–against</th></tr></thead>
    <tbody>${tableRows}</tbody></table>
    <div class="panel" style="margin-top:14px"><h2>Points taken from each opponent</h2>
    <table><thead><tr><th>Bot \\ vs</th>${matrixHead}</tr></thead><tbody>${matrixRows}</tbody></table>
    <p class="muted small">Read across: Sprint wins orders cheaply and starves late; Marge and Taktik keep
    capacity for rich orders. Change the league seed and the whole table re-deals deterministically.</p></div>`;
  $("league-run").onclick = () => {
    l.seed = $("league-seed").value.trim() || "league-1";
    l.result = roundRobinLeaderboard(BOT_ROSTER, l.seed);
    renderLeaderboard();
  };
}

// ---------- Compare: two versions, same three opponents, same seeds ----------
function renderCompare() {
  const c = state.compare;
  const opponents = COMPARE_OPPONENTS.map(botById);
  if (!c.result) c.result = compareBotVersions(botById(c.x), botById(c.y), opponents, COMPARE_SEEDS);
  const res = c.result;
  const nameX = botById(c.x).name;
  const nameY = botById(c.y).name;
  const better = res.delta > 0 ? nameX : res.delta < 0 ? nameY : null;
  const perRows = res.perOpponent.map((p) => `<tr><td><strong>${esc(p.opponent)}</strong></td>
    <td class="num">${p.scoreX} <span class="muted">(opp ${p.oppVsX})</span></td>
    <td class="num">${p.scoreY} <span class="muted">(opp ${p.oppVsY})</span></td>
    <td class="num"><strong>${p.delta > 0 ? "+" : ""}${p.delta}</strong></td></tr>`).join("");
  const changedRows = res.changedOrders.slice(0, 14).map((o) => `<tr>
    <td>${esc(o.opponent)}</td><td class="num">${esc(o.seed)}</td><td class="num">P${o.playing} #${o.order}</td>
    <td class="num">size ${o.size} · ceil ${o.ceiling}</td>
    <td class="num">${o.bidX ?? "pass"} → ${esc(o.resultX)}</td>
    <td class="num">${o.bidY ?? "pass"} → ${esc(o.resultY)}</td></tr>`).join("");
  $("screen-compare").innerHTML = `
    <div class="controls">
      <label>Version X<select id="compare-x">${botOptions(c.x, BOT_VERSIONS)}</select></label>
      <label>Version Y<select id="compare-y">${botOptions(c.y, BOT_VERSIONS)}</select></label>
      <span class="muted small">Both face the same three opponents (${opponents.map((o) => esc(o.name)).join(", ")})
      on the same seeds (${COMPARE_SEEDS.join(", ")}), so every difference is the version, not the draw.</span>
    </div>
    <div class="delta-hero">
      <div class="delta-card${better === nameX ? " better" : ""}"><div class="name">${esc(nameX)} · total vs all three</div><div class="total">${res.totalX}</div></div>
      <div class="delta-vs">${better ? `${esc(better)}<br>+${Math.abs(res.delta)}` : "level"}</div>
      <div class="delta-card${better === nameY ? " better" : ""}"><div class="name">${esc(nameY)} · total vs all three</div><div class="total">${res.totalY}</div></div>
    </div>
    <div class="two-col">
      <div>
        <table><thead><tr><th>Opponent</th><th class="num">${esc(nameX)}</th><th class="num">${esc(nameY)}</th><th class="num">Δ X−Y</th></tr></thead>
        <tbody>${perRows}</tbody></table>
        <div class="dev-strip"><span><b>Bot interface:</b> bid(state) → bid | null</span>
        <span><b>Log:</b> exportDuelLogJson / importDuelLogJson</span>
        <span>full contract on the Developer tab</span></div>
      </div>
      <div>
        <div class="panel" style="padding:12px 16px"><h2>Orders where the result changed (${res.changedOrders.length})</h2></div>
        <div class="scroll-table" style="margin-top:8px"><table>
        <thead><tr><th>Opponent</th><th class="num">Seed</th><th class="num">Order</th><th class="num">Terms</th>
        <th class="num">${esc(nameX)}</th><th class="num">${esc(nameY)}</th></tr></thead>
        <tbody>${changedRows}</tbody></table></div>
        ${res.changedOrders.length > 14 ? `<p class="muted small">…and ${res.changedOrders.length - 14} more changed orders across the nine duels.</p>` : ""}
      </div>
    </div>`;
  $("compare-x").onchange = (e) => { c.x = e.target.value; c.result = null; renderCompare(); };
  $("compare-y").onchange = (e) => { c.y = e.target.value; c.result = null; renderCompare(); };
}

// ---------- Developer: bot interface, log export and import ----------
function renderDeveloper() {
  $("screen-developer").innerHTML = `
    <div class="two-col">
      <div class="panel">
        <h2>The bot interface</h2>
        <p class="small muted">A bot is a JavaScript object with a <span class="mono">bid(state)</span> function.
        It sees only what the brief allows — the order's size and ceiling and its own capacity left —
        and returns a whole-number bid, or <span class="mono">null</span> to pass. A bid counts only above
        cost (3 pts/unit), at or under the ceiling, with capacity to spare; anything else is void and the
        replay says why. <span class="mono">state.random()</span> is a seeded stream, so a bot that uses it
        still replays exactly.</p>
        <pre class="code">// bots.js — defineBot(id, name, blurb, bid)
export const myBot = defineBot(
  "my-bot", "MyBot", "Bids cost+3 on rich orders.",
  (state) =&gt; {
    if (state.size &gt; state.capacityLeft) return null;
    if (state.ceiling - state.cost &lt; 3 * state.size) return null;
    return state.cost + 3;
  },
);
// Add it to BOT_ROSTER in bots.js and it appears
// in the Arena, the league and the comparison.</pre>
        <h3>State fields</h3>
        <table><tbody>
          <tr><td class="num">size, ceiling, cost</td><td>this order: units needed, max bid, 3 × size</td></tr>
          <tr><td class="num">capacityLeft</td><td>your units left this playing (starts at 24)</td></tr>
          <tr><td class="num">orderIndex, ordersLeft</td><td>0–29, and orders remaining including this one</td></tr>
          <tr><td class="num">playing, seat</td><td>1 or 2 (seats swap), "A" wins ties</td></tr>
          <tr><td class="num">random()</td><td>seeded stream in [0, 1), fixed per seed</td></tr>
        </tbody></table>
      </div>
      <div class="panel">
        <h2>Duel log export / import</h2>
        <p class="small muted">Export writes the full duel log as JSON — seed, both bots, all 30 orders,
        both playings round by round, totals and the log hash. Import checks the hash before replaying,
        so a changed log is refused instead of shown as truth.</p>
        <button class="btn primary" id="dev-export">Export current arena duel</button>
        <span class="muted small" id="dev-export-note"></span>
        <h3>Import a duel log</h3>
        <textarea class="log" id="dev-log" placeholder="Paste an exported duel log JSON here…"></textarea>
        <div style="margin-top:8px"><button class="btn" id="dev-import">Import and open in Replay</button></div>
        <div class="status-line" id="dev-status"></div>
        <h3>Determinism</h3>
        <p class="small muted">Orders, bot random streams and tie-breaking all derive from the seed.
        Run the same two bots on the same seed anywhere and the exported log — hash included — is
        byte-for-byte the same.</p>
      </div>
    </div>`;
  $("dev-export").onclick = () => {
    if (!state.arena.log) newArenaDuel();
    $("dev-log").value = exportDuelLogJson(state.arena.log);
    $("dev-export-note").textContent = `seed ${state.arena.log.seed} · hash ${state.arena.log.hash}`;
    $("dev-status").textContent = "Exported. Copy it, or import it straight back below.";
    $("dev-status").className = "status-line ok";
  };
  $("dev-import").onclick = () => {
    const status = $("dev-status");
    try {
      const log = importDuelLogJson($("dev-log").value);
      state.replay.log = log;
      state.replay.botA = log.botA;
      state.replay.botB = log.botB;
      state.replay.seed = log.seed;
      state.replay.step = 1;
      status.textContent = `Log accepted: seed ${log.seed}, hash ${log.hash}. Opening Replay…`;
      status.className = "status-line ok";
      showScreen("replay");
    } catch (err) {
      status.textContent = "Import refused: " + err.message;
      status.className = "status-line err";
    }
  };
}

// ---------- Tabs, screenshot poses, boot ----------
const RENDERERS = { arena: renderArena, replay: renderReplay, leaderboard: renderLeaderboard, compare: renderCompare, developer: renderDeveloper };
function showScreen(name) {
  state.screen = name;
  if (name !== "arena") stopArena();
  for (const key of Object.keys(RENDERERS)) $("screen-" + key).classList.toggle("hidden", key !== name);
  document.querySelectorAll("#tabs button").forEach((b) => b.classList.toggle("active", b.dataset.screen === name));
  RENDERERS[name]();
}
document.querySelectorAll("#tabs button").forEach((b) => { b.onclick = () => showScreen(b.dataset.screen); });

// Fixed poses for the entry screenshots (?shot=arena|replay|leaderboard|compare):
// same engine, same screens, just a chosen seed and step so captures are reproducible.
const params = new URLSearchParams(location.search);
const shot = params.get("shot");
if (shot === "arena") {
  state.arena.step = 16;
  showScreen("arena");
} else if (shot === "replay") {
  state.replay.step = 40;
  showScreen("replay");
} else if (shot === "leaderboard") {
  showScreen("leaderboard");
} else if (shot === "compare") {
  showScreen("compare");
} else {
  showScreen("arena");
}
