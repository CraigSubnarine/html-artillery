// Rules check in Node (no browser): node tools/check.js  [matches per difficulty pair]
const vm = require('vm'), fs = require('fs'), path = require('path');
vm.runInThisContext(fs.readFileSync(path.join(__dirname, '..', 'js', 'rules.js'), 'utf8') + ';globalThis.R = { Game, WEAPONS, W, H, seededRandom };');
const { Game, WEAPONS, W, H } = R;
let failed = 0;
const check = (name, ok, extra = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${extra && '  ' + extra}`); if (!ok) failed++; };
const run = (g, max = 60 * 30) => { for (let i = 0; i < max && !['aim', 'over'].includes(g.state); i++) g.step(); };

// Maps: every crab starts alive, on the ground, apart from the others.
let bad = 0;
for (let s = 0; s < 200; s++) {
  const g = new Game({ seed: 'map' + s, size: 4 });
  for (let i = 0; i < 60; i++) g.step();
  if (g.crabs.length !== 8 || g.crabs.some(c => c.dead || c.hp < 100 || c.air || c.x < 0 || c.x > W)) bad++;
}
check('200 maps spawn 8 safe crabs', !bad, bad + ' bad');

const a = new Game({ seed: 'same' }), b = new Game({ seed: 'same' });
check('same seed, same map', Buffer.from(a.grid).equals(Buffer.from(b.grid)) && a.wind === b.wind);

// Every weapon fires, resolves, uses ammo and hands the turn over.
for (const key of Object.keys(WEAPONS)) {
  const g = new Game({ seed: 'w-' + key });
  const before = g.teams[0].ammo[key], team = g.turnTeam;
  const fired = g.fire(key, -1, .5, 700);
  run(g);
  check(`${key} fires and ends the turn`, fired && g.state !== 'flight' && (g.turnTeam !== team || g.state === 'over') && (before === Infinity || g.teams[0].ammo[key] === before - 1));
}

// A blast digs the ground and hurts what's near.
const g = new Game({ seed: 'dig' });
const c = g.crabs[0];
g.explode(c.x, c.y - 5, WEAPONS.coconut);
check('a blast hurts and digs', c.hp < 100 && !g.solid(c.x, c.y + 10));

// Sinking kills.
const d = new Game({ seed: 'sea' });
d.active.x = 20; d.active.y = d.water - 5; d.active.air = true;
const sunk = d.active;
for (let i = 0; i < 120; i++) d.step();
check('the sea drowns a crab', sunk.dead);

// The turn-24 flood ends any stalemate.
const s = new Game({ seed: 'stall' });
for (let i = 0; i < 200 && s.state !== 'over'; i++) { s.state = 'settle'; while (s.state === 'settle') s.step(); }
check('doing nothing still ends the match', s.state === 'over', 'turns ' + s.turns);

// Whole matches between computer players: they finish, and the harder one wins more.
function match(seed, l0, l1) {
  const g = new Game({ seed, teams: [{ cpu: l0 }, { cpu: l1 }] });
  while (g.state !== 'over' && g.turns < 80) {
    const shot = g.aim(g.teams[g.turnTeam].cpu);
    if (!g.fire(shot.key, shot.angle, shot.power, shot.tx)) { g.state = 'settle'; }
    run(g);
    g.events.length = 0;
  }
  return g;
}
const n = Number(process.argv[2]) || 12;
for (const [hi, lo] of [['hard', 'easy'], ['normal', 'easy'], ['hard', 'normal']]) {
  let wins = 0, losses = 0, turns = 0, unfinished = 0;
  const t = Date.now();
  for (let i = 0; i < n; i++) {
    const swap = i % 2, m = match('m' + i, swap ? lo : hi, swap ? hi : lo);
    if (m.state !== 'over') unfinished++;
    else if (m.winner === swap) wins++; else if (m.winner === 1 - swap) losses++;
    turns += m.turns;
  }
  check(`${hi} beats ${lo} more often`, wins > losses && !unfinished, `${wins}-${losses} of ${n}, ${(turns / n).toFixed(1)} turns, ${Math.round((Date.now() - t) / turns)} ms/turn`);
}
process.exit(failed ? 1 : 0);
