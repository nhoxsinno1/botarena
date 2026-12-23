// Bot interface: createBot(spec) -> { id, name, version, decideBid(view) }.
// decideBid receives a sealed view { order, capacityLeft, foeCapacityLeft,
// profit, foeProfit, roundsLeft, history, rng } and returns { price } with
// unitCost < price <= ceiling, or null to pass. It never sees the rival bid.

function clampBid(price, order) {
  const p = Math.round(price * 100) / 100;
  if (p <= order.unitCost || p > order.ceiling) return null;
  return { price: p };
}

function marginBid(order, keepFraction) {
  // Bid so we keep keepFraction of the room between cost and ceiling.
  return clampBid(order.ceiling - (order.ceiling - order.unitCost) * keepFraction, order);
}

const STRATEGIES = {
  'margin-hunter': {
    name: 'Margin Hunter',
    blurb: 'Only bids when the margin room is fat, keeps most of it.',
    decide(view, params) {
      const { order } = view;
      const room = (order.ceiling - order.unitCost) / order.unitCost;
      if (room < params.minRoom) return null;
      return marginBid(order, params.keep);
    },
  },
  'volume-hog': {
    name: 'Volume Hog',
    blurb: 'Bids near the ceiling on almost everything to win volume.',
    decide(view, params) {
      const { order } = view;
      if (order.size > view.capacityLeft) return null;
      return marginBid(order, params.keep);
    },
  },
  'sniper': {
    name: 'Sniper',
    blurb: 'Waits for rush orders and thin rival capacity, then strikes high.',
    decide(view, params) {
      const { order } = view;
      const late = view.roundsLeft <= params.lateRounds;
      if (!order.rush && !late && view.foeCapacityLeft > 6) return null;
      return marginBid(order, params.keep);
    },
  },
  'adaptive-learner': {
    name: 'Adaptive Learner',
    blurb: 'Tracks rival winning bids and shades just above their habit.',
    decide(view, params) {
      const { order, history } = view;
      const rivalWins = history.filter((r) => r.winner && r.winner !== undefined);
      let keep = params.keep;
      if (rivalWins.length >= 3) {
        const avgRoom = rivalWins.reduce((s, r) => {
          const bid = r.winner === 'A' ? r.bidA : r.bidB;
          return s + (r.ceiling - bid) / Math.max(1, r.ceiling - r.unitCost);
        }, 0) / rivalWins.length;
        keep = Math.max(0.02, Math.min(0.9, avgRoom - params.shade));
      }
      if (order.size > view.capacityLeft) return null;
      return marginBid(order, keep);
    },
  },
  'conservative': {
    name: 'Conservative',
    blurb: 'Small orders only, deep margin, never risks capacity early.',
    decide(view, params) {
      const { order } = view;
      if (order.size > params.maxSize) return null;
      const room = (order.ceiling - order.unitCost) / order.unitCost;
      if (room < params.minRoom) return null;
      return marginBid(order, params.keep);
    },
  },
  'capacity-keeper': {
    name: 'Capacity Keeper',
    blurb: 'Budgets 24 units across the sequence, bids up as rounds run out.',
    decide(view, params) {
      const { order } = view;
      const fairShare = view.capacityLeft / (view.roundsLeft + 1);
      if (order.size > fairShare * params.greed && view.roundsLeft > 2) return null;
      const urgency = 1 - view.roundsLeft / 14;
      return marginBid(order, Math.max(0.03, params.keep - urgency * 0.35));
    },
  },
  'seeded-random': {
    name: 'Seeded Random',
    blurb: 'Deterministic dice: same seed, same bids, wild swings.',
    decide(view, params) {
      const { order, rng } = view;
      if (rng() < params.passChance) return null;
      return marginBid(order, 0.05 + rng() * 0.85);
    },
  },
  'mirror': {
    name: 'Mirror',
    blurb: 'Copies the shape of the last winning bid it saw.',
    decide(view, params) {
      const { order, history } = view;
      const last = [...history].reverse().find((r) => r.winner);
      if (!last) return marginBid(order, params.keep);
      const bid = last.winner === 'A' ? last.bidA : last.bidB;
      const keep = (last.ceiling - bid) / Math.max(1, last.ceiling - last.unitCost);
      return marginBid(order, Math.max(0.02, keep - params.shade));
    },
  },
};

export const BOT_SPECS = [
  { id: 'margin-hunter', version: 'v2', color: '#f59e0b', params: { minRoom: 0.35, keep: 0.62 } },
  { id: 'volume-hog', version: 'v3', color: '#ef4444', params: { keep: 0.08 } },
  { id: 'sniper', version: 'v1', color: '#8b5cf6', params: { keep: 0.12, lateRounds: 4 } },
  { id: 'adaptive-learner', version: 'v4', color: '#06b6d4', params: { keep: 0.45, shade: 0.06 } },
  { id: 'conservative', version: 'v2', color: '#22c55e', params: { maxSize: 4, minRoom: 0.5, keep: 0.7 } },
  { id: 'capacity-keeper', version: 'v1', color: '#3b82f6', params: { keep: 0.55, greed: 1.6 } },
  { id: 'seeded-random', version: 'v1', color: '#ec4899', params: { passChance: 0.25 } },
  { id: 'mirror', version: 'v2', color: '#eab308', params: { keep: 0.4, shade: 0.04 } },
];

// Older parameter sets, kept so the arena can compare versions head to head.
export const BOT_VERSIONS = {
  'margin-hunter': [
    { version: 'v1', params: { minRoom: 0.2, keep: 0.45 } },
    { version: 'v2', params: { minRoom: 0.35, keep: 0.62 } },
  ],
  'volume-hog': [
    { version: 'v2', params: { keep: 0.2 } },
    { version: 'v3', params: { keep: 0.08 } },
  ],
  'adaptive-learner': [
    { version: 'v3', params: { keep: 0.55, shade: 0.02 } },
    { version: 'v4', params: { keep: 0.45, shade: 0.06 } },
  ],
  'conservative': [
    { version: 'v1', params: { maxSize: 3, minRoom: 0.7, keep: 0.8 } },
    { version: 'v2', params: { maxSize: 4, minRoom: 0.5, keep: 0.7 } },
  ],
};

export function createBot(spec) {
  const strategy = STRATEGIES[spec.id];
  if (!strategy) throw new Error('Unknown bot strategy: ' + spec.id);
  const params = { ...spec.params };
  return {
    id: spec.id,
    name: spec.name || strategy.name,
    version: spec.version || 'v1',
    color: spec.color || '#94a3b8',
    blurb: strategy.blurb,
    params,
    decideBid(view) {
      if (view.order.size > view.capacityLeft) return null;
      return strategy.decide(view, params);
    },
  };
}

export function createCustomBot({ name, keep, minRoom, maxSize, passChance }) {
  return {
    id: 'custom',
    name: name || 'Custom Bot',
    version: 'custom',
    color: '#f97316',
    blurb: 'Your own parameter set from the developer screen.',
    params: { keep, minRoom, maxSize, passChance },
    decideBid(view) {
      const { order, rng } = view;
      if (order.size > maxSize || order.size > view.capacityLeft) return null;
      const room = (order.ceiling - order.unitCost) / order.unitCost;
      if (room < minRoom) return null;
      if (passChance > 0 && rng() < passChance) return null;
      return marginBid(order, keep);
    },
  };
}

export function botFromJson(text) {
  const spec = JSON.parse(text);
  if (!spec.id || !STRATEGIES[spec.id]) throw new Error('JSON needs a known strategy id');
  return createBot({ ...spec, version: spec.version || 'json' });
}
