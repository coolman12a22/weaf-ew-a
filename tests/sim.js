// Plays full CIRCUT games with random bots in jsdom and reports errors and win stats.
const fs = require('fs');
const { JSDOM } = require('jsdom');

const file = process.argv[2];
const games = Number(process.argv[3] || 100);
const html = fs.readFileSync(file, 'utf8');

function newWindow() {
  const dom = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true });
  const w = dom.window;
  // Stub WebSocket: the bot never uses the network.
  w.WebSocket = function () { this.readyState = 0; this.send = () => {}; };
  w.WebSocket.OPEN = 1;
  w.console.error = (...a) => { throw new Error('console.error: ' + a.join(' ')); };
  return w;
}

function botTurn(w, rnd) {
  const ev = code => w.eval(code);
  // Try a few random builds.
  for (let t = 0; t < 4; t++) {
    const S = ev('S');
    if (S.acted || S.over) break;
    const keys = ['wire', 'adaptor', 'battery', 'solar', 'wind', 'light', 'fan', 'fridge', 'computer'];
    const key = keys[Math.floor(rnd() * keys.length)];
    ev(`S.selected = null`);
    const free = ev(`(() => { const o=[]; for (let i=0;i<81;i++) if (canPlaceAt(i, '${key}')) o.push(i); return o; })()`);
    if (!free.length) continue;
    const i = free[Math.floor(rnd() * free.length)];
    ev(`dispatch({ type: 'build', i: ${i}, key: '${key}' })`);
  }
  // Maybe use a card or an ability.
  const r = rnd();
  if (r < 0.15) {
    const ab = ev(`(() => { const o=[]; S.cells.forEach((c,i)=>{ if(c&&c.owner===S.turn&&ABILITIES[c.type]&&c.cd===0&&isConnected(i,liveSet(S.turn))) o.push(i); }); return o; })()`);
    if (ab.length) ev(`dispatch({ type: 'ability', i: ${ab[0]} })`);
  } else if (r < 0.25) {
    ev(`dispatch({ type: 'card', key: 'steal' })`);
  }
  ev(`dispatch({ type: 'end' })`);
}

function playGame(count, seed) {
  let s = seed;
  const rnd = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const w = newWindow();
  w.eval(`newGame(${count}, 'TEST-${seed}')`);
  let guard = 0;
  while (!w.eval('S.over')) {
    botTurn(w, rnd);
    if (++guard > 5000) throw new Error('game did not finish');
  }
  return w.eval(`S.players.map((p, idx) => p.score + Math.floor((p.energy + storedOf(idx)) / 3))`);
}

for (const count of (process.env.COUNTS || "2,3").split(",").map(Number)) {
  const wins = Array(count).fill(0);
  let totals = Array(count).fill(0);
  let errors = 0;
  for (let g = 0; g < games; g++) {
    try {
      const scores = playGame(count, g + 1);
      const max = Math.max(...scores);
      const winners = scores.map((x, i) => (x === max ? i : -1)).filter(i => i >= 0);
      if (winners.length === 1) wins[winners[0]]++;
      scores.forEach((x, i) => (totals[i] += x));
    } catch (e) {
      errors++;
      if (errors <= 3) console.log(`[${count}p game ${g + 1}] ${e.message.split('\n')[0]}`);
    }
  }
  const done = games - errors;
  console.log(`${count} players: ${done} games, ${errors} errors`);
  if (done > 0) {
    console.log('  outright wins by seat:', wins.map((w, i) => `P${i + 1} ${(100 * w / done).toFixed(0)}%`).join('  '));
    console.log('  average total score:  ', totals.map((t, i) => `P${i + 1} ${(t / done).toFixed(1)}`).join('  '));
  }
}
