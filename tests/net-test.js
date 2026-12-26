const WebSocket = require('ws');
const URL = 'ws://localhost:3999';
const results = []; const check = (n, ok) => { results.push(ok); console.log((ok ? 'PASS  ' : 'FAIL  ') + n); };
const open = () => new Promise(res => { const ws = new WebSocket(URL); ws.msgs = []; ws.on('message', d => ws.msgs.push(JSON.parse(d))); ws.on('open', () => res(ws)); });
const wait = ms => new Promise(r => setTimeout(r, ms));
const find = (ws, type) => ws.msgs.find(m => m.type === type);
(async () => {
  const a = await open(); const b = await open();
  a.send(JSON.stringify({ type: 'create', count: 2 })); await wait(150);
  const code = find(a, 'waiting').room;
  b.send(JSON.stringify({ type: 'join', code })); await wait(200);
  const sa = find(a, 'start'), sb = find(b, 'start');
  check('two players start a 2-player room', !!sa && !!sb && sa.seat === 0 && sb.seat === 1);
  check('each seat gets a private token', sa.token && sb.token && sa.token !== sb.token);

  // Illegal: player 2 moves on player 1's turn
  b.send(JSON.stringify({ type: 'action', action: { type: 'build', i: 70, key: 'light' } })); await wait(150);
  check('out-of-turn move is refused', !!find(b, 'error') && find(b, 'error').msg.includes('not your turn'));

  // Illegal: building on the hub
  a.msgs.length = 0;
  a.send(JSON.stringify({ type: 'action', action: { type: 'build', i: 10, key: 'light' } })); await wait(150);
  check('building on an occupied tile is refused', !!find(a, 'error'));

  // Legal wire next to the hub is accepted and echoed to both
  a.msgs.length = 0; b.msgs.length = 0;
  a.send(JSON.stringify({ type: 'action', action: { type: 'build', i: 11, key: 'wire' } })); await wait(200);
  check('legal wire echoed to both players', !!find(a, 'action') && !!find(b, 'action'));

  // Undo: player 1 undoes their own last action
  a.msgs.length = 0; b.msgs.length = 0;
  a.send(JSON.stringify({ type: 'undo' })); await wait(200);
  const rs = find(b, 'resync');
  check('undo sends a resync with the wire removed', !!rs && rs.log.length === 0);

  // Reconnect: player 2 drops and comes back with the token
  const token = sb.token;
  b.close(); await wait(150);
  const c = await open();
  c.send(JSON.stringify({ type: 'rejoin', code, token })); await wait(200);
  const rj = find(c, 'start');
  check('reconnect restores the same seat', !!rj && rj.seat === 1);
  check('reconnect is followed by the game log', !!find(c, 'resync'));
  check('other player told the opponent is back', !!find(a, 'back'));

  // Turn: player 1 ends turn; player 2's move now accepted
  a.send(JSON.stringify({ type: 'action', action: { type: 'end' } })); await wait(150);
  c.msgs.length = 0;
  c.send(JSON.stringify({ type: 'action', action: { type: 'build', i: 69, key: 'wire' } })); await wait(150);
  check('after ending the turn, the other player can move', !!find(c, 'action'));

  // Cards: a non-steal card without a target is refused
  c.close(); a.close(); await wait(100);
  const passed = results.filter(Boolean).length;
  console.log(`${passed}/${results.length} checks passed`);
  process.exit(passed === results.length ? 0 : 1);
})();
