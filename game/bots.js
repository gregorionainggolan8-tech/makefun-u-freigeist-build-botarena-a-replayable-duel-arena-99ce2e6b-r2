// The bot interface and the built-in roster. A bot is a plain object:
//   { id, name, blurb, bid(state) -> whole-number bid, or null to pass }
// state is everything a bot may see on one order: orderIndex, ordersLeft, playing (1 or 2),
// seat ("A" or "B"), size, ceiling, cost, capacityLeft (its own), and random(), a seeded
// stream that repeats exactly for the same seed, so every bot here is deterministic.
// A bid counts only above cost, at or under the ceiling, with capacity to spare (engine.js).

export function defineBot(id, name, blurb, bid) {
  return { id, name, blurb, bid };
}

const clampBid = (state, wanted) => {
  if (state.size > state.capacityLeft) return null;
  const bid = Math.min(state.ceiling, Math.max(state.cost + 1, Math.round(wanted)));
  return bid > state.cost ? bid : null;
};

// Sprint: bids one point above cost and takes volume, but skips big thin orders so its
// 24 units last past the first third of the sequence.
export const sprintBot = defineBot("sprint", "Sprint", "Bids just above cost to win volume.", (s) => {
  if (s.size >= 4 && s.ceiling - s.cost < s.size) return null;
  if (s.capacityLeft <= 6 && s.ordersLeft > 10 && s.size >= 3) return null;
  return clampBid(s, s.cost + (s.size >= 3 ? 3 : 2));
});

// Marge: bids for margin, under the ceiling, and passes when the margin is thin.
export const margeBot = defineBot("marge", "Marge", "Bids near the ceiling; passes thin margins.", (s) => {
  if (s.ceiling - s.cost < 2 * s.size) return null;
  return clampBid(s, s.ceiling - 2 * s.size);
});

// Taktik: adapts to capacity against orders left. Rich in capacity late: bid low and spend.
// Short on capacity: save it for orders whose ceiling pays well per unit.
export function taktikBot(version) {
  const aggression = version === 2 ? 1.6 : 1.0; // v2 spends spare capacity harder
  return defineBot(
    version === 2 ? "taktik-v2" : "taktik",
    version === 2 ? "Taktik v2" : "Taktik",
    version === 2 ? "Taktik, tuned to spend spare capacity." : "Adapts bid to capacity and orders left.",
    (s) => {
      if (s.size > s.capacityLeft) return null;
      const headroom = s.ceiling - s.cost;
      if (headroom < 1) return null;
      const capacityPerOrder = s.capacityLeft / Math.max(1, s.ordersLeft);
      const payPerUnit = headroom / s.size;
      if (capacityPerOrder < 0.8 && payPerUnit < 2.4) return null; // hoard for richer orders
      // Capacity is scarce (90 units of orders, 48 on the table), so markups run high
      // while capacity is precious and fall as spare capacity piles up late.
      const slack = Math.min(1, capacityPerOrder / 1.8);
      const markup = Math.max(1, Math.round((2 + (1 - slack) * 7 * aggression) * (payPerUnit > 3.5 ? 1.3 : 1)));
      return clampBid(s, s.cost + markup);
    },
  );
}

// Zufall-fix: seeded pseudo-random bids; the same seed always draws the same bids.
export const zufallBot = defineBot("zufall-fix", "Zufall-fix", "Seeded random bids, fixed per seed.", (s) => {
  if (s.size > s.capacityLeft || s.ceiling <= s.cost) return null;
  if (s.random() < 0.15) return null;
  // Skewed toward the ceiling: cheap random bids win orders that waste scarce capacity.
  return clampBid(s, s.cost + 1 + Math.floor(Math.pow(s.random(), 0.55) * (s.ceiling - s.cost)));
});

// Geiz: picky. Only orders paying rich headroom per unit, bid cost+3.
export const geizBot = defineBot("geiz", "Geiz", "Only rich orders, bid cost+3.", (s) => {
  if (s.ceiling - s.cost < 2.5 * s.size) return null;
  return clampBid(s, s.cost + 3);
});

// Endspurt: dear early, then burns whatever capacity is left in the last orders.
export const endspurtBot = defineBot("endspurt", "Endspurt", "Dear early, all-in at the end.", (s) => {
  if (s.size > s.capacityLeft) return null;
  const late = s.ordersLeft <= 8 || s.capacityLeft >= s.ordersLeft * 2;
  return clampBid(s, s.cost + (late ? 1 : 7));
});

export const BOT_ROSTER = [sprintBot, margeBot, taktikBot(1), zufallBot, geizBot, endspurtBot];

// Versions a developer can compare head-to-head on the Compare screen.
export const BOT_VERSIONS = [taktikBot(1), taktikBot(2), sprintBot, endspurtBot];

export function botById(id) {
  const bot = [...BOT_ROSTER, ...BOT_VERSIONS].find((b) => b.id === id);
  if (!bot) throw new Error("unknown bot: " + id);
  return bot;
}
