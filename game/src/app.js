// BotArena UI: four screens driven by the real duel engine in engine.js.
import { runDuel, runTournament, exportLog, importLog, TIE_PRIORITY, CAPACITY_PER_PLAYING } from './engine.js';
import { BOT_SPECS, BOT_VERSIONS, createBot, createCustomBot, botFromJson } from './bots.js';

const params = new URLSearchParams(location.search);
const shot = params.get('shot');
const state = {
  seed: params.get('seed') || 'arena-42',
  botAId: 'margin-hunter',
  botBId: 'adaptive-learner',
  log: null,
  cursor: 0, // rounds revealed in arena/replay
  playing: false,
  timer: null,
  tournament: null,
  custom: { name: 'My Bot', keep: 0.4, minRoom: 0.3, maxSize: 6, passChance: 0.1 },
  compareBot: 'margin-hunter',
};

const $ = (sel) => document.querySelector(sel);
const money = (n) => (n < 0 ? '-$' : '$') + Math.abs(n).toFixed(2);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const BOT_NAMES = {
  'margin-hunter': 'Margin Hunter', 'volume-hog': 'Volume Hog', 'sniper': 'Sniper',
  'adaptive-learner': 'Adaptive Learner', 'conservative': 'Conservative',
  'capacity-keeper': 'Capacity Keeper', 'seeded-random': 'Seeded Random', 'mirror': 'Mirror',
};

function botById(id) {
  if (id === 'custom') return createCustomBot(state.custom);
  return createBot(BOT_SPECS.find((b) => b.id === id));
}

function newMatch() {
  stopPlayback();
  state.log = runDuel(botById(state.botAId), botById(state.botBId), state.seed);
  state.cursor = shot ? state.log.rounds.length : 0;
  renderArena();
  renderReplay();
}

function stopPlayback() {
  state.playing = false;
  if (state.timer) clearInterval(state.timer);
  state.timer = null;
}

// Which physical bot sits in Seat A for a given round (seats swap in playing 2).
function seatBots(round) {
  const [x, y] = state.log.bots;
  return round.playing === 1 ? [x, y] : [y, x];
}

function totalsAt(cursor) {
  // Aggregate profit / wins / capacity per bot id up to the cursor.
  const totals = {};
  for (const b of state.log.bots) totals[b.id] = { profit: 0, wins: 0, capacity: CAPACITY_PER_PLAYING, bids: 0 };
  state.log.rounds.slice(0, cursor).forEach((round, i) => {
    const [seatA, seatB] = seatBots(round);
    const inPlaying2 = round.playing === 2;
    if (i === 0 || (inPlaying2 && state.log.rounds[i - 1].playing === 1)) {
      totals[seatA.id].capacity = CAPACITY_PER_PLAYING;
      totals[seatB.id].capacity = CAPACITY_PER_PLAYING;
    }
    if (round.bidA !== null) totals[seatA.id].bids++;
    if (round.bidB !== null) totals[seatB.id].bids++;
    if (round.winner) {
      const winner = round.winner === 'A' ? seatA : seatB;
      totals[winner.id].profit = Math.round((totals[winner.id].profit + round.profit) * 100) / 100;
      totals[winner.id].wins++;
    }
    totals[seatA.id].capacity = round.capacityA;
    totals[seatB.id].capacity = round.capacityB;
  });
  return totals;
}

function botCard(bot, totals, isWinner) {
  const capPct = (totals.capacity / CAPACITY_PER_PLAYING) * 100;
  return `<div class="card bot-card ${isWinner ? 'winner' : ''}">
    <div class="bot-name"><span class="dot" style="background:${bot.color}"></span>${esc(bot.name)}<span class="bot-ver">${esc(bot.version)}</span></div>
    <div class="bot-blurb">${esc(bot.blurb)}</div>
    <div class="stat-grid">
      <div class="stat"><b>${money(totals.profit)}</b><small>Profit</small></div>
      <div class="stat"><b>${totals.wins}</b><small>Orders won</small></div>
      <div class="stat"><b>${totals.bids}</b><small>Bids placed</small></div>
      <div class="stat"><b>${totals.capacity}</b><small>Capacity left</small></div>
    </div>
    <div class="capbar"><div class="capfill" style="width:${capPct}%;background:${bot.color}"></div></div>
    <div class="caplabel"><span>Capacity ${totals.capacity}/${CAPACITY_PER_PLAYING} units</span><span>${isWinner ? '🏆 Match winner' : ''}</span></div>
  </div>`;
}

function renderArena() {
  const log = state.log;
  const cursor = state.cursor;
  const totals = totalsAt(cursor);
  const [botX, botY] = [botById(state.botAId), botById(state.botBId)];
  const finished = cursor >= log.rounds.length;
  const round = log.rounds[Math.min(cursor, log.rounds.length - 1)];
  const revealed = cursor > 0 ? log.rounds[cursor - 1] : null;
  const showRound = finished ? log.rounds[log.rounds.length - 1] : (revealed || round);
  const [seatA, seatB] = seatBots(showRound);
  const bidBox = (label, bid, isWin, color) => `
    <div class="bid-box ${revealed || finished ? (isWin ? 'revealed-win' : 'revealed-lose') : ''}">
      <div class="bid-label" style="color:${color}">${esc(label)} sealed bid</div>
      <div class="bid-price">${revealed || finished ? (bid === null ? 'PASS' : money(bid)) : '🔒 sealed'}</div>
      <div class="bid-label">${revealed || finished ? (isWin ? 'wins the order' : bid === null ? 'no valid bid' : 'outbid') : 'hidden until reveal'}</div>
    </div>`;
  const ticks = log.rounds.map((r, i) => {
    const cls = i < cursor ? (r.winner === 'A' ? 'win-a' : r.winner === 'B' ? 'win-b' : 'none') : '';
    const label = i < cursor ? (r.winner || '–') : (i + 1);
    return `<div class="tick ${cls} ${i === cursor - 1 ? 'now' : ''}" title="Playing ${r.playing} order ${r.index + 1}">${label}</div>`;
  }).join('');
  const options = (selected) => [...BOT_SPECS, { id: 'custom', name: 'My Bot (custom)' }]
    .map((b) => `<option value="${b.id}" ${b.id === selected ? 'selected' : ''}>${esc(b.name || BOT_NAMES[b.id] || b.id)}</option>`).join('');
  $('#screen-arena').innerHTML = `
    <div class="row">
      ${botCard(botX, totals[botX.id], finished && log.result.winner === botX.id)}
      <div class="vs">VS</div>
      ${botCard(botY, totals[botY.id], finished && log.result.winner === botY.id)}
    </div>
    <div class="row" style="margin-top:12px">
      <div class="card order-card">
        <div class="bid-label">Playing ${showRound.playing} of 2 · Order ${showRound.index + 1} of ${log.orders.length} · seats ${showRound.playing === 1 ? 'as drawn' : 'swapped'}</div>
        <div class="order-good">${esc(showRound.good)} ${showRound.rush ? '<span class="rush">⚡ RUSH</span>' : ''}</div>
        <div class="order-meta">
          <span>Size <b>${showRound.size} units</b></span>
          <span>Unit cost <b>${money(showRound.unitCost)}</b></span>
          <span>Price ceiling <b>${money(showRound.ceiling)}</b></span>
          <span>Margin room <b>${money(showRound.ceiling - showRound.unitCost)}</b></span>
        </div>
        <div class="bid-row">
          ${bidBox(seatA.name + ' (Seat A)', showRound.bidA, showRound.winner === 'A', '#fdba74')}
          ${bidBox(seatB.name + ' (Seat B)', showRound.bidB, showRound.winner === 'B', '#67e8f9')}
        </div>
        <div class="timeline">${ticks}</div>
        <div class="caplabel"><span>◀ Playing 1 (14 orders)</span><span>Playing 2, seats swapped (14 orders) ▶</span></div>
      </div>
      <div class="card" style="flex:1">
        <h2>Profit race <span>· live</span></h2>
        <canvas id="graph" width="520" height="128"></canvas>
        <div class="caplabel"><span style="color:${botX.color}">━ ${esc(botX.name)}</span><span style="color:${botY.color}">━ ${esc(botY.name)}</span></div>
        <p class="note" style="margin-top:8px">Highest valid bid above unit cost wins the order and banks
        (bid − cost) × size. No valid bid → nobody. ${TIE_PRIORITY}. Each bot starts each playing with
        ${CAPACITY_PER_PLAYING} capacity units; winning spends capacity.</p>
      </div>
    </div>
    <div class="controls">
      <label>Bot X <select id="sel-a">${options(state.botAId)}</select></label>
      <label>Bot Y <select id="sel-b">${options(state.botBId)}</select></label>
      <label>Seed <input type="text" id="seed-input" value="${esc(state.seed)}" size="12"></label>
      <button class="btn primary" id="btn-new">New match</button>
      <button class="btn" id="btn-step">Reveal next order ▶</button>
      <button class="btn" id="btn-play">${state.playing ? '⏸ Pause' : '▶ Auto-play'}</button>
      <button class="btn" id="btn-finish">Skip to result ⏭</button>
      <span class="seedbox">seed <b>${esc(log.seed)}</b> · log hash <b>${log.hash}</b></span>
    </div>
    <div class="footer-note"><span>Round ${cursor}/${log.rounds.length} revealed</span>
    <span>${finished ? (log.result.winner ? '🏆 ' + esc(log.bots.find((b) => b.id === log.result.winner).name) + ' wins the match' : 'Drawn match') : 'Bids stay sealed until reveal'}</span></div>`;
  drawGraph(botX, botY);
  $('#sel-a').onchange = (e) => { state.botAId = e.target.value; newMatch(); };
  $('#sel-b').onchange = (e) => { state.botBId = e.target.value; newMatch(); };
  $('#btn-new').onclick = () => { state.seed = $('#seed-input').value || 'arena-42'; newMatch(); };
  $('#btn-step').onclick = () => { if (state.cursor < log.rounds.length) state.cursor++; renderArena(); renderReplay(); };
  $('#btn-finish').onclick = () => { stopPlayback(); state.cursor = log.rounds.length; renderArena(); renderReplay(); };
  $('#btn-play').onclick = () => {
    if (state.playing) { stopPlayback(); renderArena(); return; }
    if (state.cursor >= log.rounds.length) state.cursor = 0;
    state.playing = true;
    state.timer = setInterval(() => {
      if (state.cursor < log.rounds.length) { state.cursor++; renderArena(); renderReplay(); }
      else { stopPlayback(); renderArena(); }
    }, 650);
    renderArena();
  };
}

function drawGraph(botX, botY) {
  const canvas = $('#graph');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const W = canvas.width, H = canvas.height;
  ctx.clearRect(0, 0, W, H);
  const series = { [botX.id]: [0], [botY.id]: [0] };
  const running = { [botX.id]: 0, [botY.id]: 0 };
  for (const round of state.log.rounds) {
    if (round.winner) {
      const [seatA, seatB] = seatBots(round);
      const winner = round.winner === 'A' ? seatA : seatB;
      running[winner.id] = Math.round((running[winner.id] + round.profit) * 100) / 100;
    }
    series[botX.id].push(running[botX.id]);
    series[botY.id].push(running[botY.id]);
  }
  const max = Math.max(10, ...series[botX.id], ...series[botY.id]);
  ctx.strokeStyle = '#2b3a6b';
  for (let i = 1; i < 4; i++) { ctx.beginPath(); ctx.moveTo(0, (H / 4) * i); ctx.lineTo(W, (H / 4) * i); ctx.stroke(); }
  const line = (bot) => {
    ctx.strokeStyle = bot.color; ctx.lineWidth = 3; ctx.beginPath();
    series[bot.id].slice(0, state.cursor + 1).forEach((v, i) => {
      const x = (i / state.log.rounds.length) * (W - 16) + 8;
      const y = H - 10 - (v / max) * (H - 26);
      i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    });
    ctx.stroke();
  };
  line(botX); line(botY);
}

function roundLine(round) {
  const [seatA, seatB] = seatBots(round);
  const bid = (b) => (b === null ? 'pass' : money(b));
  const outcome = round.winner
    ? `${round.winner === 'A' ? seatA.name : seatB.name} wins +${money(round.profit)}`
    : 'no valid bid — order unfilled';
  return `P${round.playing} #${String(round.index + 1).padStart(2, '0')} ${round.good.padEnd(15)} size ${round.size} cost ${money(round.unitCost)} ceil ${money(round.ceiling)} | A ${bid(round.bidA)} vs B ${bid(round.bidB)} → ${outcome} | cap ${round.capacityA}/${round.capacityB}`;
}

function renderReplay() {
  const log = state.log;
  const cursor = shot === 'replay' ? Math.floor(log.rounds.length * 0.64) : state.cursor;
  const lines = log.rounds.map((round, i) =>
    `<div class="${i === cursor - 1 ? 'now' : i < cursor ? 'done' : ''}">${esc(roundLine(round))}</div>`).join('');
  $('#screen-replay').innerHTML = `
    <div class="cols3">
      <div class="card">
        <h2>Match replay <span>· step the log</span></h2>
        <div class="replay-log" id="replay-log">${lines}</div>
        <div class="controls">
          <button class="btn" id="rp-start">⏮ Start</button>
          <button class="btn" id="rp-back">◀ Back</button>
          <button class="btn primary" id="rp-step">Step ▶</button>
          <button class="btn" id="rp-end">End ⏭</button>
          <span class="seedbox">step <b>${cursor}/${log.rounds.length}</b></span>
        </div>
      </div>
      <div>
        <div class="card">
          <div class="bid-label">Match seed</div>
          <div class="big-seed">${esc(log.seed)}</div>
          <div class="bid-label" style="margin-top:10px">Log hash (FNV-1a)</div>
          <div class="big-hash">${log.hash.slice(0, 8)}<br>${log.hash.slice(8)}</div>
          <p class="note" style="margin-top:10px">Same seed + same bots always rebuild this exact log.
          Change one bid and the hash changes — that is how a replay proves it is genuine.</p>
        </div>
        <div class="card" style="margin-top:14px">
          <h2>Final result</h2>
          <table>
            <tr><th>Bot</th><th>Profit</th><th>Orders</th></tr>
            ${log.bots.map((b, i) => `<tr class="${log.result.winner === b.id ? 'top' : ''}">
              <td>${esc(b.name)} ${esc(b.version)}</td><td>${money(log.result.profit[i])}</td><td>${log.result.ordersWon[i]}</td></tr>`).join('')}
          </table>
          <p class="note" style="margin-top:8px">${TIE_PRIORITY}. Capacity resets to ${CAPACITY_PER_PLAYING} for the second playing, seats swapped.</p>
        </div>
      </div>
    </div>`;
  const setCursor = (n) => { state.cursor = Math.max(0, Math.min(log.rounds.length, n)); renderArena(); renderReplay(); };
  $('#rp-start').onclick = () => setCursor(0);
  $('#rp-back').onclick = () => setCursor(state.cursor - 1);
  $('#rp-step').onclick = () => setCursor(state.cursor + 1);
  $('#rp-end').onclick = () => setCursor(log.rounds.length);
  const logEl = $('#replay-log');
  const now = logEl.querySelector('.now');
  if (now) logEl.scrollTop = now.offsetTop - 120;
}

function renderBoard() {
  if (!state.tournament) {
    state.tournament = runTournament(BOT_SPECS.map((s) => createBot(s)), state.seed);
  }
  const { rows, matches } = state.tournament;
  const colorOf = (id) => (BOT_SPECS.find((b) => b.id === id) || {}).color || '#94a3b8';
  const compareId = state.compareBot;
  const versions = BOT_VERSIONS[compareId];
  const spec = BOT_SPECS.find((b) => b.id === compareId);
  const versionRows = versions.map((v) => {
    const bot = createBot({ ...spec, version: v.version, params: v.params });
    let profit = 0, wins = 0, played = 0;
    for (const foeSpec of BOT_SPECS) {
      if (foeSpec.id === compareId) continue;
      const log = runDuel(bot, createBot(foeSpec), `${state.seed}-cmp-${compareId}-${v.version}-${foeSpec.id}`);
      profit = Math.round((profit + log.result.profit[0]) * 100) / 100;
      if (log.result.winner === compareId) wins++;
      played++;
    }
    return { ...v, profit, wins, played };
  });
  const delta = versionRows.length === 2 ? Math.round((versionRows[1].profit - versionRows[0].profit) * 100) / 100 : 0;
  $('#screen-board').innerHTML = `
    <div class="cols3">
      <div class="card">
        <h2>Round-robin leaderboard <span>· ${matches.length} duels, seed ${esc(state.seed)}</span></h2>
        <table>
          <tr><th>#</th><th>Bot</th><th>Rating</th><th>W</th><th>D</th><th>L</th><th>Total profit</th><th>Avg / duel</th></tr>
          ${rows.map((r, i) => `<tr class="${i === 0 ? 'top' : ''}">
            <td>${i === 0 ? '🏆' : i + 1}</td>
            <td><span class="dot" style="background:${colorOf(r.id)}"></span>${esc(r.name)} <span class="bot-ver">${esc(r.version)}</span></td>
            <td><b>${r.rating}</b></td><td>${r.won}</td><td>${r.drawn}</td><td>${r.lost}</td>
            <td>${money(r.profit)}</td><td>${money(r.profit / r.played)}</td></tr>`).join('')}
        </table>
        <div class="controls">
          <button class="btn primary" id="btn-tourney">Re-run tournament</button>
          <span class="seedbox">every pair duels twice-seated · Elo K=32</span>
        </div>
      </div>
      <div class="card">
        <h2>Version comparison</h2>
        <label class="note">Bot
          <select id="sel-compare">${Object.keys(BOT_VERSIONS).map((id) =>
            `<option value="${id}" ${id === compareId ? 'selected' : ''}>${esc(BOT_NAMES[id])}</option>`).join('')}
          </select></label>
        <div class="versus-compare" style="margin-top:12px">
          ${versionRows.map((v, i) => `
            ${i === 1 ? '<div class="vs" style="font-size:22px">→</div>' : ''}
            <div class="stat" style="padding:12px">
              <b style="font-size:26px">${esc(v.version)}</b>
              <div class="note">${Object.entries(v.params).map(([k, val]) => `${k}=${val}`).join(' · ')}</div>
              <b style="margin-top:8px">${money(v.profit)}</b><small>profit vs field</small>
              <b>${v.wins}/${v.played}</b><small>duels won</small>
            </div>`).join('')}
        </div>
        <p class="note" style="margin-top:12px">Same seed set, same opponents, only the parameters changed:
          <span class="${delta >= 0 ? 'delta-up' : 'delta-down'}">${delta >= 0 ? '▲' : '▼'} ${money(Math.abs(delta))}</span>
          from ${esc(versionRows[0].version)} to ${esc(versionRows[1].version)}.
          Deterministic seeds make version A/B tests exact, not anecdotal.</p>
      </div>
    </div>`;
  $('#btn-tourney').onclick = () => { state.tournament = null; renderBoard(); };
  $('#sel-compare').onchange = (e) => { state.compareBot = e.target.value; renderBoard(); };
}

function renderDev() {
  const c = state.custom;
  const slider = (key, label, min, max, step) => `
    <div class="slider-row"><span>${label}</span>
      <input type="range" id="sl-${key}" min="${min}" max="${max}" step="${step}" value="${c[key]}">
      <b id="slv-${key}">${c[key]}</b></div>`;
  $('#screen-dev').innerHTML = `
    <div class="cols">
      <div class="card">
        <h2>Bot interface <span>· createBot / decideBid</span></h2>
        <pre>// A bot is one function. Bids are sealed:
// decideBid never sees the rival's bid.
createBot({
  id: 'margin-hunter', version: 'v2',
  params: { minRoom: 0.35, keep: 0.62 }
})
// → { id, name, version, decideBid(view) }

decideBid(view) → { price } | null  // pass
view = {
  order: { good, size, unitCost, ceiling, rush },
  capacityLeft, foeCapacityLeft,   // of 24
  profit, foeProfit, roundsLeft,
  history,   // revealed rounds so far
  rng        // seeded: deterministic
}
// Valid bid: unitCost &lt; price ≤ ceiling,
// order.size ≤ capacityLeft. Highest wins.</pre>
        <p class="note" style="margin-top:10px">Built-in strategies: ${BOT_SPECS.map((b) => `<code>${b.id}</code>`).join(' ')}.
        Paste a strategy as JSON below, or tune the custom bot — then send it into the arena.</p>
        <div class="controls">
          <input type="text" id="json-bot" size="44" value='{"id":"sniper","version":"json","params":{"keep":0.2,"lateRounds":6}}'>
          <button class="btn" id="btn-json">Load JSON bot → Arena</button>
        </div>
        <div class="seedbox" id="dev-msg" style="margin-top:10px">ready</div>
      </div>
      <div>
        <div class="card">
          <h2>Custom bot <span>· parameter sliders</span></h2>
          <div class="slider-row"><span>Name</span><input type="text" id="custom-name" value="${esc(c.name)}"><span></span></div>
          ${slider('keep', 'Margin kept (keep)', 0.02, 0.9, 0.01)}
          ${slider('minRoom', 'Min margin room', 0, 1, 0.01)}
          ${slider('maxSize', 'Max order size', 1, 8, 1)}
          ${slider('passChance', 'Pass chance', 0, 0.8, 0.01)}
          <div class="controls">
            <button class="btn primary" id="btn-custom">Send custom bot to Arena ⚔</button>
          </div>
        </div>
        <div class="card" style="margin-top:14px">
          <h2>Match log <span>· exportLog / importLog</span></h2>
          <textarea id="log-text" rows="5" style="width:100%" placeholder="Exported botarena-log/v1 JSON appears here; paste one to import and verify its hash."></textarea>
          <div class="controls">
            <button class="btn" id="btn-export">Export current match</button>
            <button class="btn" id="btn-import">Import + verify hash</button>
          </div>
        </div>
      </div>
    </div>`;
  const msg = (text) => { $('#dev-msg').innerHTML = text; };
  for (const key of ['keep', 'minRoom', 'maxSize', 'passChance']) {
    $('#sl-' + key).oninput = (e) => {
      state.custom[key] = Number(e.target.value);
      $('#slv-' + key).textContent = e.target.value;
    };
  }
  $('#custom-name').oninput = (e) => { state.custom.name = e.target.value; };
  $('#btn-custom').onclick = () => { state.botAId = 'custom'; newMatch(); switchScreen('arena'); };
  $('#btn-json').onclick = () => {
    try {
      const bot = botFromJson($('#json-bot').value);
      const spec = BOT_SPECS.find((b) => b.id === bot.id);
      Object.assign(spec, { version: bot.version, params: bot.params });
      state.botBId = bot.id;
      newMatch();
      msg(`loaded <b>${esc(bot.name)} ${esc(bot.version)}</b> into Seat Y — open the Arena`);
    } catch (err) { msg('error: ' + esc(err.message)); }
  };
  $('#btn-export').onclick = () => { $('#log-text').value = exportLog(state.log); msg(`exported log <b>${state.log.hash}</b>`); };
  $('#btn-import').onclick = () => {
    try {
      const { log, hashOk, expected } = importLog($('#log-text').value);
      if (!hashOk) { msg(`hash mismatch: file says ${esc(log.hash)}, recomputed ${expected}`); return; }
      state.log = log;
      state.seed = log.seed;
      state.cursor = log.rounds.length;
      renderArena(); renderReplay();
      msg(`imported and verified ✓ hash <b>${log.hash}</b> — replay it in the Replay tab`);
    } catch (err) { msg('import error: ' + esc(err.message)); }
  };
}

function switchScreen(name) {
  document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('active', b.dataset.screen === name));
  document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('active', s.id === 'screen-' + name));
}

document.querySelectorAll('#tabs button').forEach((b) => {
  b.onclick = () => switchScreen(b.dataset.screen);
});

newMatch();
renderBoard();
renderDev();
if (shot === 'replay') switchScreen('replay');
else if (shot === 'board') switchScreen('board');
else if (shot === 'dev') switchScreen('dev');
else if (shot === 'arena') { state.cursor = 14; renderArena(); renderReplay(); }
