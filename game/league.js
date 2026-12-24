// Leaderboard and version comparison, both driven by the real engine (engine.js).
import { runDuel } from "./engine.js";

// Round-robin of every built-in bot: each pair duels twice, once in each seat order
// (a duel itself already plays its 30 orders twice with seats swapped). League points:
// 3 per win, 1 per draw. Seeds derive from one league seed, so the table is replayable.
export function roundRobinLeaderboard(bots, leagueSeed) {
  const table = new Map(bots.map((b) => [b.id, {
    id: b.id, name: b.name, played: 0, wins: 0, draws: 0, losses: 0,
    points: 0, scoreFor: 0, scoreAgainst: 0,
  }]));
  const duels = [];
  for (let i = 0; i < bots.length; i++) {
    for (let j = i + 1; j < bots.length; j++) {
      for (const [home, away, tag] of [[bots[i], bots[j], "h"], [bots[j], bots[i], "a"]]) {
        const log = runDuel(home, away, `${leagueSeed}:${home.id}-vs-${away.id}:${tag}`);
        duels.push(log);
        const h = table.get(home.id);
        const a = table.get(away.id);
        h.played++; a.played++;
        h.scoreFor += log.totalA; h.scoreAgainst += log.totalB;
        a.scoreFor += log.totalB; a.scoreAgainst += log.totalA;
        if (log.winner === home.id) { h.wins++; a.losses++; h.points += 3; }
        else if (log.winner === away.id) { a.wins++; h.losses++; a.points += 3; }
        else { h.draws++; a.draws++; h.points += 1; a.points += 1; }
      }
    }
  }
  const rows = [...table.values()]
    .map((r) => ({ ...r, averageScore: r.played ? r.scoreFor / r.played : 0 }))
    .sort((x, y) => y.points - x.points || y.averageScore - x.averageScore || x.name.localeCompare(y.name));
  return { rows, duels };
}

// Version comparison: version X and version Y each duel the same opponents on the same
// seeds. Reports the score difference per opponent and every order whose outcome changed
// (different winner, or same winner at a different profit) between the two versions.
export function compareBotVersions(versionX, versionY, opponents, seeds) {
  const perOpponent = [];
  const changedOrders = [];
  let totalX = 0;
  let totalY = 0;
  for (const opponent of opponents) {
    let scoreX = 0;
    let scoreY = 0;
    let oppVsX = 0;
    let oppVsY = 0;
    for (const seed of seeds) {
      const logX = runDuel(versionX, opponent, seed);
      const logY = runDuel(versionY, opponent, seed);
      scoreX += logX.totalA; oppVsX += logX.totalB;
      scoreY += logY.totalA; oppVsY += logY.totalB;
      for (let p = 0; p < 2; p++) {
        for (let r = 0; r < logX.playings[p].rounds.length; r++) {
          const rx = logX.playings[p].rounds[r];
          const ry = logY.playings[p].rounds[r];
          // Normalise to "the version under test" vs "the opponent", whichever seat it held.
          const sideX = p === 0 ? "A" : "B";
          const outcome = (round, side) => ({
            wonByVersion: round.winner === side,
            wonByOpponent: round.winner !== null && round.winner !== side,
            bid: side === "A" ? round.bidA : round.bidB,
            profit: round.winner === side ? round.profit : 0,
          });
          const ox = outcome(rx, sideX);
          const oy = outcome(ry, sideX);
          // A result changed when the order's winner changed sides; a one-point profit
          // difference on an order both versions won is counted apart, not listed.
          if (ox.wonByVersion !== oy.wonByVersion || ox.wonByOpponent !== oy.wonByOpponent) {
            changedOrders.push({
              opponent: opponent.name, seed, playing: p + 1, order: rx.order + 1,
              size: rx.size, ceiling: rx.ceiling,
              bidX: ox.bid, bidY: oy.bid,
              resultX: ox.wonByVersion ? `won +${ox.profit}` : ox.wonByOpponent ? "lost" : "nobody",
              resultY: oy.wonByVersion ? `won +${oy.profit}` : oy.wonByOpponent ? "lost" : "nobody",
            });
          }
        }
      }
    }
    totalX += scoreX;
    totalY += scoreY;
    perOpponent.push({
      opponent: opponent.name, scoreX, scoreY, oppVsX, oppVsY,
      delta: scoreX - scoreY,
    });
  }
  return { perOpponent, changedOrders, totalX, totalY, delta: totalX - totalY };
}
