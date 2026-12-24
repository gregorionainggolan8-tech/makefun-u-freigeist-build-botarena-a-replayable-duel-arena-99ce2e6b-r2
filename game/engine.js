// BotArena duel engine: sealed-bid delivery orders, exactly as the brief states.
// A duel is 30 orders (size 1-5 capacity units, price ceiling 8-28 points), played twice
// with the seats swapped. Each bot starts each playing with 24 capacity units. A bid is
// valid only above cost (3 points per unit), not above the ceiling, with capacity to spare.
// Lowest valid bid wins and earns bid minus cost; equal bids go to Seat A (fixed, shown in
// the app); an order with no valid bid goes to nobody. Same seed + same bots = same log.

export const ORDERS_PER_DUEL = 30;
export const START_CAPACITY = 24;
export const COST_PER_UNIT = 3;
export const TIE_BREAK_SEAT = "A"; // fixed seat priority on equal bids

// Small deterministic PRNG (mulberry32) seeded from any string, so a seed typed in the
// arena ("arena-7") always deals the same 30 orders and the same bot random streams.
export function seedToInt(text) {
  let h = 2166136261 >>> 0;
  const s = String(text);
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function makeRng(seedText) {
  let state = seedToInt(seedText) || 1;
  return function nextRandom() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// The 30 delivery orders a seed deals: size 1-5 units, ceiling 8-28 points.
// A big order under a low ceiling can leave no bid above cost; it then goes to nobody.
export function ordersFromSeed(seed) {
  const rng = makeRng("orders:" + seed);
  const orders = [];
  for (let i = 0; i < ORDERS_PER_DUEL; i++) {
    orders.push({
      index: i,
      size: 1 + Math.floor(rng() * 5),
      ceiling: 8 + Math.floor(rng() * 21),
    });
  }
  return orders;
}

export function orderCost(order) {
  return COST_PER_UNIT * order.size;
}

// Why a bid counts or not. Returns null for a valid bid, else the reason it is void.
// A pass is null from the bot; anything else must be a whole number above cost,
// at or under the ceiling, and fit the bot's remaining capacity.
export function bidProblem(bid, order, capacityLeft) {
  if (bid === null || bid === undefined) return "pass";
  if (!Number.isInteger(bid)) return "not a whole number";
  if (order.size > capacityLeft) return "not enough capacity";
  if (bid <= orderCost(order)) return "at or below cost";
  if (bid > order.ceiling) return "above the ceiling";
  return null;
}

// One playing of the order sequence: seatA and seatB are bot objects (see bots.js).
// Both bots bid hidden on every order from the visible state only: the order's size and
// ceiling, their own capacity left, orders left, and a seeded random stream of their own.
export function playSequence(orders, seatA, seatB, seed, playing) {
  const cap = { A: START_CAPACITY, B: START_CAPACITY };
  const score = { A: 0, B: 0 };
  const rng = {
    A: makeRng(`bot:${seed}:${playing}:A:${seatA.id}`),
    B: makeRng(`bot:${seed}:${playing}:B:${seatB.id}`),
  };
  const rounds = [];
  for (const order of orders) {
    const stateFor = (seat) => ({
      orderIndex: order.index,
      ordersLeft: ORDERS_PER_DUEL - order.index,
      playing,
      seat,
      size: order.size,
      ceiling: order.ceiling,
      cost: orderCost(order),
      capacityLeft: cap[seat],
      random: rng[seat],
    });
    const bidA = seatA.bid(stateFor("A"));
    const bidB = seatB.bid(stateFor("B"));
    const problemA = bidProblem(bidA, order, cap.A);
    const problemB = bidProblem(bidB, order, cap.B);
    const validA = problemA === null;
    const validB = problemB === null;
    let winner = null;
    let reason;
    if (validA && validB) {
      if (bidA < bidB) { winner = "A"; reason = "lowest valid bid"; }
      else if (bidB < bidA) { winner = "B"; reason = "lowest valid bid"; }
      else { winner = TIE_BREAK_SEAT; reason = "equal bids, Seat A priority"; }
    } else if (validA) { winner = "A"; reason = "only valid bid"; }
    else if (validB) { winner = "B"; reason = "only valid bid"; }
    else reason = "no valid bid, order goes to nobody";
    let profit = 0;
    if (winner) {
      const winningBid = winner === "A" ? bidA : bidB;
      profit = winningBid - orderCost(order);
      cap[winner] -= order.size;
      score[winner] += profit;
    }
    rounds.push({
      order: order.index,
      size: order.size,
      ceiling: order.ceiling,
      cost: orderCost(order),
      bidA: bidA ?? null,
      bidB: bidB ?? null,
      problemA,
      problemB,
      winner,
      reason,
      profit,
      capacityA: cap.A,
      capacityB: cap.B,
      scoreA: score.A,
      scoreB: score.B,
    });
  }
  return { seatA: seatA.id, seatB: seatB.id, rounds, scoreA: score.A, scoreB: score.B };
}

// A full duel: the same 30 orders twice, seats swapped, capacity reset to 24 each time.
// Totals decide; equal totals are a draw. The log carries everything a replay needs.
export function runDuel(botA, botB, seed) {
  const orders = ordersFromSeed(seed);
  const first = playSequence(orders, botA, botB, seed, 1);
  const second = playSequence(orders, botB, botA, seed, 2);
  const totalA = first.scoreA + second.scoreB;
  const totalB = first.scoreB + second.scoreA;
  const log = {
    format: "botarena-duel-log/1",
    seed: String(seed),
    botA: botA.id,
    botB: botB.id,
    tieBreak: "equal bids go to Seat A",
    orders,
    playings: [first, second],
    totalA,
    totalB,
    winner: totalA > totalB ? botA.id : totalB > totalA ? botB.id : null,
  };
  log.hash = hashDuelLog(log);
  return log;
}

// Short stable hash of the log's content (FNV-1a over its canonical JSON, hash excluded),
// shown beside the seed so two runs of one seed can be compared at a glance.
export function hashDuelLog(log) {
  const { hash, ...rest } = log;
  const text = canonicalJson(rest);
  let h = 2166136261 >>> 0;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

export function canonicalJson(value) {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return "[" + value.map(canonicalJson).join(",") + "]";
  const keys = Object.keys(value).sort();
  return "{" + keys.map((k) => JSON.stringify(k) + ":" + canonicalJson(value[k])).join(",") + "}";
}

// Developer page: export a finished duel as JSON, import one back. Import re-checks the
// hash, so a tampered or truncated log is refused instead of replayed as truth.
export function exportDuelLogJson(log) {
  return JSON.stringify(log, null, 2);
}

export function importDuelLogJson(text) {
  const log = JSON.parse(text);
  if (!log || log.format !== "botarena-duel-log/1") throw new Error("not a BotArena duel log");
  if (!Array.isArray(log.orders) || log.orders.length !== ORDERS_PER_DUEL) throw new Error("log must hold 30 orders");
  if (!Array.isArray(log.playings) || log.playings.length !== 2) throw new Error("log must hold two playings");
  if (hashDuelLog(log) !== log.hash) throw new Error("log hash mismatch: the log was changed after export");
  return log;
}
