// BotArena duel engine: deterministic sealed-bid auctions between two bots.
// Same seed + same bots => byte-identical match log and log hash, every time.

export const CAPACITY_PER_PLAYING = 24;
export const ORDERS_PER_SEQUENCE = 14;
export const TIE_PRIORITY = 'Seat A wins equal bids (fixed tie priority)';

// mulberry32: small fast seeded PRNG, identical across browsers and Node.
export function createRng(seed) {
  let state = (seed >>> 0) || 1;
  return function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashSeed(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

const GOODS = [
  'Copper coils', 'Silk bolts', 'Solar cells', 'Coffee sacks', 'Titanium rods',
  'Glass panels', 'Lithium cells', 'Oak barrels', 'Circuit boards', 'Wool bales',
  'Steel beams', 'Herb crates', 'Neon tubes', 'Rubber rolls', 'Amber resin',
  'Frozen tuna', 'Ceramic tiles', 'Motor units', 'Paper pulp', 'Quartz sand',
];

// An order sequence is generated once from the seed, then played twice with
// the seats swapped, so neither bot keeps a seat advantage.
export function generateOrders(seed, count = ORDERS_PER_SEQUENCE) {
  const rng = createRng(hashSeed('orders:' + seed));
  const orders = [];
  for (let i = 0; i < count; i++) {
    const size = 1 + Math.floor(rng() * 8); // 1..8 capacity units
    const unitCost = 4 + Math.floor(rng() * 17); // 4..20 per unit
    const marginRoom = 0.75 + rng() * 1.1; // ceiling may sit below cost
    const ceiling = Math.max(1, Math.round(unitCost * marginRoom));
    orders.push({
      index: i,
      good: GOODS[Math.floor(rng() * GOODS.length)],
      size,
      unitCost,
      ceiling,
      rush: rng() < 0.18,
    });
  }
  return orders;
}

function validBid(bid, order, capacityLeft) {
  if (!bid || typeof bid.price !== 'number' || !Number.isFinite(bid.price)) return false;
  if (order.size > capacityLeft) return false;
  return bid.price > order.unitCost && bid.price <= order.ceiling;
}

// Play one pass over the order sequence. seatA/seatB are bot instances with
// decideBid(view) -> { price } | null (pass). Bids are sealed: neither bot
// sees the other's bid before both are in.
export function playSequence(orders, seatA, seatB, seed, playing) {
  const rng = createRng(hashSeed(`duel:${seed}:${playing}:${seatA.id}:${seatB.id}`));
  const state = {
    A: { bot: seatA, capacity: CAPACITY_PER_PLAYING, profit: 0, wins: 0, spent: 0 },
    B: { bot: seatB, capacity: CAPACITY_PER_PLAYING, profit: 0, wins: 0, spent: 0 },
  };
  const rounds = [];
  const history = [];
  for (const order of orders) {
    const view = (seat, foe) => ({
      order,
      capacityLeft: state[seat].capacity,
      foeCapacityLeft: state[foe].capacity,
      profit: state[seat].profit,
      foeProfit: state[foe].profit,
      roundsLeft: orders.length - order.index - 1,
      history,
      rng,
    });
    const bidA = seatA.decideBid(view('A', 'B'));
    const bidB = seatB.decideBid(view('B', 'A'));
    const okA = validBid(bidA, order, state.A.capacity);
    const okB = validBid(bidB, order, state.B.capacity);
    let winner = null;
    if (okA && okB) winner = bidA.price >= bidB.price ? 'A' : 'B'; // tie -> Seat A
    else if (okA) winner = 'A';
    else if (okB) winner = 'B';
    let profit = 0;
    if (winner) {
      const winBid = winner === 'A' ? bidA : bidB;
      profit = (winBid.price - order.unitCost) * order.size;
      state[winner].capacity -= order.size;
      state[winner].profit += profit;
      state[winner].wins += 1;
      state[winner].spent += winBid.price * order.size;
    }
    const round = {
      playing,
      index: order.index,
      good: order.good,
      size: order.size,
      unitCost: order.unitCost,
      ceiling: order.ceiling,
      rush: order.rush,
      bidA: okA ? round2(bidA.price) : null,
      bidB: okB ? round2(bidB.price) : null,
      winner,
      profit: round2(profit),
      capacityA: state.A.capacity,
      capacityB: state.B.capacity,
      profitA: round2(state.A.profit),
      profitB: round2(state.B.profit),
    };
    rounds.push(round);
    history.push(round);
  }
  return { rounds, state };
}

function round2(n) {
  return Math.round(n * 100) / 100;
}

// Full match: sequence played twice, seats swapped in the second playing.
// A bot's match profit is the sum over both playings.
export function runDuel(botX, botY, seed) {
  const orders = generateOrders(seed);
  const first = playSequence(orders, botX, botY, seed, 1);
  const second = playSequence(orders, botY, botX, seed, 2);
  const profitX = round2(first.state.A.profit + second.state.B.profit);
  const profitY = round2(first.state.B.profit + second.state.A.profit);
  const winsX = first.state.A.wins + second.state.B.wins;
  const winsY = first.state.B.wins + second.state.A.wins;
  const log = {
    format: 'botarena-log/v1',
    seed,
    capacityPerPlaying: CAPACITY_PER_PLAYING,
    tiePriority: TIE_PRIORITY,
    bots: [
      { id: botX.id, name: botX.name, version: botX.version },
      { id: botY.id, name: botY.name, version: botY.version },
    ],
    orders,
    rounds: [...first.rounds, ...second.rounds],
    result: {
      profit: [profitX, profitY],
      ordersWon: [winsX, winsY],
      winner: profitX === profitY ? null : profitX > profitY ? botX.id : botY.id,
    },
  };
  log.hash = logHash(log);
  return log;
}

// FNV-1a over the canonical log text (hash field excluded).
export function logHash(log) {
  const { hash, ...rest } = log;
  const text = JSON.stringify(rest);
  let h1 = 2166136261;
  let h2 = 4242424242 % 4294967296;
  for (let i = 0; i < text.length; i++) {
    h1 ^= text.charCodeAt(i);
    h1 = Math.imul(h1, 16777619);
    h2 ^= text.charCodeAt(i) + i;
    h2 = Math.imul(h2, 2654435761);
  }
  const hex = (n) => (n >>> 0).toString(16).padStart(8, '0');
  return hex(h1) + hex(h2);
}

export function exportLog(log) {
  return JSON.stringify(log, null, 2);
}

export function importLog(text) {
  const log = JSON.parse(text);
  if (log.format !== 'botarena-log/v1') throw new Error('Not a botarena-log/v1 file');
  if (!Array.isArray(log.rounds) || !log.result) throw new Error('Log is missing rounds/result');
  const expected = logHash(log);
  return { log, hashOk: expected === log.hash, expected };
}

// Round-robin over a bot roster: every pair duels on a derived seed.
// Returns table rows with W/D/L, profit and an Elo-style rating.
export function runTournament(bots, baseSeed) {
  const table = new Map(bots.map((b) => [b.id, {
    id: b.id, name: b.name, version: b.version,
    played: 0, won: 0, drawn: 0, lost: 0, profit: 0, rating: 1500,
  }]));
  const matches = [];
  for (let i = 0; i < bots.length; i++) {
    for (let j = i + 1; j < bots.length; j++) {
      const seed = `${baseSeed}-${bots[i].id}-vs-${bots[j].id}`;
      const log = runDuel(bots[i], bots[j], seed);
      matches.push(log);
      const a = table.get(bots[i].id);
      const b = table.get(bots[j].id);
      a.played++; b.played++;
      a.profit = round2(a.profit + log.result.profit[0]);
      b.profit = round2(b.profit + log.result.profit[1]);
      const expectedA = 1 / (1 + Math.pow(10, (b.rating - a.rating) / 400));
      let scoreA = 0.5;
      if (log.result.winner === bots[i].id) { a.won++; b.lost++; scoreA = 1; }
      else if (log.result.winner === bots[j].id) { b.won++; a.lost++; scoreA = 0; }
      else { a.drawn++; b.drawn++; }
      a.rating = Math.round(a.rating + 32 * (scoreA - expectedA));
      b.rating = Math.round(b.rating + 32 * ((1 - scoreA) - (1 - expectedA)));
    }
  }
  const rows = [...table.values()].sort((x, y) => y.rating - x.rating || y.profit - x.profit);
  return { rows, matches };
}
