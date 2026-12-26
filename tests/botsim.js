const fs = require('fs');
const { JSDOM } = require('jsdom');
const html = fs.readFileSync(process.argv[2], 'utf8');
const games = Number(process.argv[3] || 20);
function play(count, level, seed) {
  const w = new JSDOM(html, { runScripts: 'dangerously', url: 'http://localhost/' }).window;
  w.WebSocket = function () { this.readyState = 0; this.send = () => {}; };
  w.Math.random = (() => { let s = seed; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();
  w.newGame(count, 'SIM', Array(count).fill(true), level);
  let guard = 0;
  while (!w.eval('S.over') && guard++ < 5000) w.eval('botTurn()');
  const scores = w.eval('S.players.map((p, idx) => p.score + Math.floor((p.energy + storedOf(idx)) / 3))');
  const round = w.eval('S.round');
  w.close();
  return { scores, round };
}
for (const level of ['easy', 'medium', 'hard']) {
  for (const count of [2, 3]) {
    const wins = Array(count).fill(0), totals = Array(count).fill(0);
    let errors = 0;
    for (let g = 0; g < games; g++) {
      try {
        const { scores, round } = play(count, level, g + 7);
        if (round !== 15) errors++;
        const max = Math.max(...scores);
        const winners = scores.map((x, i) => x === max ? i : -1).filter(i => i >= 0);
        if (winners.length === 1) wins[winners[0]]++;
        scores.forEach((x, i) => totals[i] += x);
      } catch (e) { errors++; if (errors < 3) console.log(level, count, e.message.split('\n')[0]); }
    }
    console.log(`${level.padEnd(6)} ${count}p  errors ${errors}/${games}  wins ${wins.map((w, i) => `P${i + 1}:${w}`).join(' ')}  avg ${totals.map((t, i) => `P${i + 1}:${(t / games).toFixed(1)}`).join(' ')}`);
  }
}
process.exit(0);
