// Crab Clash rules: terrain, physics, weapons, turns and the computer player. No DOM, so tools/check.js runs it in Node.
// World units are pixels, y grows downwards. A crab's (x, y) is the point between its feet.
const W = 1400, H = 800, G = 600, DT = 1 / 60, MAX_SPEED = 900, WALK_MAX = 130, SUDDEN_DEATH = 24;

const WEAPONS = {
  coconut: { name: 'Coconut Cannon', icon: '🥥', ammo: Infinity, r: 42, dmg: 48, knock: 260, wind: 1, hint: 'Bursts on impact. The wind pushes it.' },
  mango: { name: 'Mango Bomb', icon: '🥭', ammo: Infinity, r: 48, dmg: 52, knock: 270, wind: 0, fuse: 3, bounce: .5, hint: 'Bounces, then bursts after 3 seconds. Ignores wind.' },
  ginip: { name: 'Ginip Bunch', icon: '🍇', ammo: 2, r: 30, dmg: 24, knock: 180, wind: 1, split: 5, hint: 'Bursts, then scatters five more.' },
  slipper: { name: 'Flying Slipper', icon: '🩴', ammo: 2, r: 20, dmg: 15, knock: 560, wind: .4, hint: 'Small hurt, huge shove. Slap them into the sea.' },
  rooster: { name: 'Vex Rooster', icon: '🐓', ammo: 1, r: 58, dmg: 65, knock: 320, wind: 0, walker: true, hint: 'Runs and hops at the enemy, then goes off. Aim left or right.' },
  breadfruit: { name: 'Breadfruit Rain', icon: '🍈', ammo: 1, r: 34, dmg: 28, knock: 200, wind: .3, strike: 5, hint: 'Tap a spot: five breadfruit fall on it.' },
};

function seededRandom(seed) {
  let a = 2166136261;
  for (const ch of String(seed)) a = Math.imul(a ^ ch.charCodeAt(0), 16777619);
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

class Game {
  // teams: [{ name, cpu: null | 'easy' | 'normal' | 'hard' }, ...]
  constructor({ seed = 'crab', size = 3, teams = [{ name: 'Red' }, { name: 'Blue', cpu: 'normal' }] } = {}) {
    this.seed = String(seed);
    this.rand = seededRandom(this.seed);      // map and wind: the same seed gives the same battle
    this.aimRand = seededRandom(this.seed + '/aim'); // the computer's wobble, so it never shifts the wind
    this.teams = teams.map(t => ({ ...t, dealt: 0, next: 0, ammo: Object.fromEntries(Object.entries(WEAPONS).map(([k, w]) => [k, w.ammo])) }));
    this.grid = new Uint8Array(W * H);
    this.events = [];
    this.shots = [];
    this.water = H - 40;
    this.turns = 0;
    this.winner = null; // 0, 1 or -1 for a draw
    this.makeTerrain();
    this.spawn(size);
    this.turnTeam = 1;
    this.startTurn();
  }

  makeTerrain() {
    const r = this.rand;
    const waves = [[r() * 6, 190 + r() * 120, 90], [r() * 6, 90 + r() * 60, 45], [r() * 6, 37 + r() * 20, 14]];
    const gap = r() < .5 ? { x: W * (.4 + r() * .2), half: 40 + r() * 50 } : null; // sometimes two islands
    for (let x = 0; x < W; x++) {
      let top = 500;
      for (const [p, len, amp] of waves) top += Math.sin(p + x / len * 2) * amp;
      const edge = Math.min(x - 40, W - 40 - x);
      if (edge < 0) continue;
      if (edge < 140) top += (140 - edge) ** 2 / 55;
      if (gap && Math.abs(x - gap.x) < gap.half + 60) top += Math.max(0, gap.half + 60 - Math.abs(x - gap.x)) * 5;
      for (let y = Math.max(150, Math.round(top)); y < H; y++) this.grid[y * W + x] = 1;
    }
    for (let i = 0, n = 2 + Math.floor(r() * 3); i < n; i++) { // floating ledges
      const cx = 200 + r() * (W - 400), cy = 230 + r() * 140, rx = 50 + r() * 80, ry = 16 + r() * 16;
      for (let y = Math.floor(cy - ry); y <= cy + ry; y++)
        for (let x = Math.floor(cx - rx); x <= cx + rx; x++)
          if (((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1) this.grid[y * W + x] = 1;
    }
    for (let i = 0; i < 4; i++) this.carve(150 + r() * (W - 300), 470 + r() * 220, 25 + r() * 35); // caves
    this.events.length = 0;
  }

  spawn(size) {
    const names = [['Pepper', 'Sorrel', 'Tamarind', 'Dasheen'], ['Guava', 'Cassava', 'Ochro', 'Chennette']];
    const spots = [];
    for (let x = 100; x < W - 100; x += 12) {
      for (let y = 160; y < this.water - 30; y++) {
        if (this.solid(x, y + 1) && this.solid(x - 6, y + 4) && this.solid(x + 6, y + 4) && !this.blocked(x, y)) { spots.push({ x, y }); break; }
      }
    }
    // Spread all the crabs across the map, then deal the places out to the teams in random order.
    const n = size * 2;
    const picks = [];
    for (let i = 0; i < n; i++) {
      const at = 100 + (W - 200) * (i + .2 + this.rand() * .6) / n;
      const free = spots.filter(s => !picks.some(p => Math.abs(p.x - s.x) < 45));
      free.sort((a, b) => Math.abs(a.x - at) - Math.abs(b.x - at));
      picks.push(free[0]);
    }
    const order = [];
    for (let i = 0; i < size; i++) order.push(...(this.rand() < .5 ? [0, 1] : [1, 0]));
    const count = [0, 0];
    this.crabs = order.map((team, i) => ({ team, name: names[team][count[team]++], x: picks[i].x, y: picks[i].y, vx: 0, vy: 0, hp: 100, face: picks[i].x < W / 2 ? 1 : -1, air: false, dead: false }));
  }

  solid(x, y) {
    x |= 0; y |= 0;
    return x >= 0 && x < W && y >= 0 && y < H && this.grid[y * W + x] === 1;
  }

  // Would a crab standing at (x, y) be stuck in the ground?
  blocked(x, y) {
    return this.solid(x, y) || this.solid(x - 7, y - 7) || this.solid(x + 7, y - 7) || this.solid(x, y - 17);
  }

  carve(cx, cy, r) {
    for (let y = Math.max(0, Math.floor(cy - r)); y <= Math.min(H - 1, cy + r); y++)
      for (let x = Math.max(0, Math.floor(cx - r)); x <= Math.min(W - 1, cx + r); x++)
        if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r) this.grid[y * W + x] = 0;
    this.events.push({ type: 'carve', x: cx, y: cy, r });
  }

  get active() { return this.crabs[this.activeIndex]; }
  alive(team) { return this.crabs.filter(c => c.team === team && !c.dead); }

  startTurn() {
    this.turnTeam = 1 - this.turnTeam;
    const t = this.teams[this.turnTeam];
    const mine = this.crabs.map((c, i) => [c, i]).filter(([c]) => c.team === this.turnTeam);
    let i;
    do { i = t.next++ % mine.length; } while (mine[i][0].dead);
    this.activeIndex = mine[i][1];
    this.turns++;
    this.wind = Math.round((this.rand() * 2 - 1) * 10) * 14;
    this.walkLeft = WALK_MAX;
    this.state = 'aim';
    this.wait = 0;
    if (this.turns > SUDDEN_DEATH) { this.water -= 16; this.events.push({ type: 'rise' }); this.drown(); }
    this.events.push({ type: 'turn' });
    if (this.active.dead) this.state = 'settle';
  }

  walk(dir) {
    const c = this.active;
    if (this.state !== 'aim' || c.air || this.walkLeft <= 0) return false;
    c.face = dir;
    const x = c.x + dir * 1.5;
    if (x < 8 || x > W - 8) return false;
    for (let up = 0; up <= 6; up++) {
      if (!this.blocked(x, c.y - up)) {
        c.x = x; c.y -= up;
        this.walkLeft = Math.max(0, this.walkLeft - 1.5);
        let down = 0;
        while (down < 7 && !this.solid(c.x, c.y + 1) && !this.blocked(c.x, c.y + 1)) { c.y++; down++; }
        if (!this.solid(c.x, c.y + 1)) c.air = true;
        return true;
      }
    }
    return false;
  }

  jump() {
    const c = this.active;
    if (this.state !== 'aim' || c.air || this.walkLeft <= 0) return false;
    this.walkLeft = Math.max(0, this.walkLeft - 30);
    c.air = true; c.vx = c.face * 130; c.vy = -270;
    this.events.push({ type: 'jump' });
    return true;
  }

  canUse(key) { return this.teams[this.turnTeam].ammo[key] > 0; }

  // The projectile(s) a shot starts as. angle in radians (0 = right, -PI/2 = up), power 0..1, tx for strikes.
  launch(key, angle, power, tx) {
    const c = this.active, w = WEAPONS[key];
    if (w.strike) {
      return Array.from({ length: w.strike }, (_, i) => ({ key, x: tx + (i - (w.strike - 1) / 2) * 34, y: -40 - i * 70, vx: 0, vy: 80, age: 0, owner: -1 }));
    }
    const face = Math.cos(angle) < 0 ? -1 : 1;
    if (w.walker) return [{ key, x: c.x + face * 12, y: c.y - 8, vx: face * 90, vy: -120, face, age: 0, owner: this.activeIndex }];
    const speed = 100 + power * (MAX_SPEED - 100);
    return [{ key, x: c.x, y: c.y - 12, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, age: 0, owner: this.activeIndex }];
  }

  fire(key, angle, power, tx = 0) {
    if (this.state !== 'aim' || this.active.air || !this.canUse(key)) return false;
    this.teams[this.turnTeam].ammo[key]--;
    this.active.face = Math.cos(angle) < 0 ? -1 : 1;
    this.shots = this.launch(key, angle, power, tx);
    this.state = 'flight';
    this.events.push({ type: 'fire', key });
    return true;
  }

  crabAt(s, radius) {
    // A shot can't hit its thrower until it has had time to leave.
    return this.crabs.find((c, i) => !c.dead && (i !== s.owner || s.age > .25) && (c.x - s.x) ** 2 + (c.y - 9 - s.y) ** 2 < radius * radius);
  }

  // Moves one shot by DT. Returns 'boom', 'gone' or null. Changes only the shot, so the computer player can dry-run it.
  moveShot(s) {
    const w = WEAPONS[s.key];
    s.age += DT;
    s.vy += G * DT;
    if (w.walker) return this.moveRooster(s);
    s.vx += this.wind * w.wind * DT;
    const steps = Math.max(1, Math.ceil(Math.hypot(s.vx, s.vy) * DT / 3));
    for (let i = 0; i < steps; i++) {
      const x = s.x + s.vx * DT / steps, y = s.y + s.vy * DT / steps;
      if (this.solid(x, y)) {
        if (!w.bounce) { s.x = x; s.y = y; return 'boom'; }
        const hitX = this.solid(x, s.y), hitY = this.solid(s.x, y);
        if (hitX || !hitY) s.vx *= -w.bounce;
        if (hitY || !hitX) { s.vy *= -w.bounce; s.vx *= .8; }
        if (Math.hypot(s.vx, s.vy) > 90) s.bounced = true;
        break;
      }
      s.x = x; s.y = y;
      if (!w.bounce && this.crabAt(s, 13)) return 'boom';
    }
    if (w.fuse && s.age >= w.fuse) return 'boom';
    if (s.y > this.water || s.x < -200 || s.x > W + 200) return 'gone';
    return null;
  }

  moveRooster(s) {
    const x = s.x + s.vx * DT, y = s.y + s.vy * DT;
    if (this.solid(x, y)) {
      if (s.vy > 0 && this.solid(s.x, y)) { // landed: hop on
        while (this.solid(s.x, s.y)) s.y--;
        s.vy = -200; s.vx = s.face * 90;
      } else if (!this.solid(x, s.y - 14)) { s.y -= 4; s.vy = -200; } else { s.face *= -1; s.vx = s.face * 90; }
    } else { s.x = x; s.y = y; }
    const near = this.crabAt(s, 22);
    if ((near && near.team !== this.crabs[s.owner].team) || s.age > 5) return 'boom';
    if (s.y > this.water || s.x < 0 || s.x > W) return 'gone';
    return null;
  }

  // What an explosion at (x, y) does to each living crab: [{ crab, dmg, vx, vy }].
  blast(x, y, w) {
    const out = [];
    for (const c of this.crabs) {
      if (c.dead) continue;
      const dx = c.x - x, dy = c.y - 9 - y, d = Math.hypot(dx, dy), reach = w.r + 10;
      if (d >= reach) continue;
      const f = 1 - .7 * d / reach;
      out.push({ crab: c, dmg: Math.round(w.dmg * f), vx: (d ? dx / d : 0) * w.knock * f, vy: (d ? dy / d : -1) * w.knock * f - w.knock * f * .6 });
    }
    return out;
  }

  explode(x, y, w) {
    this.events.push({ type: 'boom', x, y, r: w.r });
    for (const hit of this.blast(x, y, w)) {
      this.hurt(hit.crab, hit.dmg);
      hit.crab.vx += hit.vx; hit.crab.vy += hit.vy; hit.crab.air = true;
    }
    this.carve(x, y, w.r);
  }

  hurt(c, amount) {
    if (c.dead || amount <= 0) return;
    amount = Math.min(amount, c.hp);
    c.hp -= amount;
    if (c.team !== this.turnTeam) this.teams[this.turnTeam].dealt += amount;
    this.events.push({ type: 'hurt', x: c.x, y: c.y, amount, team: c.team });
    if (!c.hp) { c.dead = true; this.events.push({ type: 'die', x: c.x, y: c.y, crab: c }); }
  }

  drown() {
    for (const c of this.crabs) {
      if (!c.dead && c.y > this.water) {
        this.events.push({ type: 'splash', x: c.x });
        this.hurt(c, c.hp);
      }
    }
  }

  moveCrab(c) {
    if (c.dead) return;
    if (!c.air) {
      if (this.solid(c.x, c.y + 1) || this.solid(c.x - 4, c.y + 1) || this.solid(c.x + 4, c.y + 1)) return;
      c.air = true;
    }
    c.vy += G * DT;
    const steps = Math.max(1, Math.ceil(Math.hypot(c.vx, c.vy) * DT / 2));
    for (let i = 0; i < steps; i++) {
      const x = Math.max(8, Math.min(W - 8, c.x + c.vx * DT / steps)), y = c.y + c.vy * DT / steps;
      if (!this.blocked(x, y)) { c.x = x; c.y = y; continue; }
      if (c.vy > 0 && (this.solid(c.x, y) || this.solid(c.x - 4, y + 1) || this.solid(c.x + 4, y + 1) || this.blocked(c.x, c.y + 1))) { // landing
        const speed = c.vy;
        c.air = false; c.vx = 0; c.vy = 0;
        if (speed > 470) this.hurt(c, Math.round((speed - 470) / 12));
      } else if (!this.blocked(c.x, y)) { c.y = y; c.vx *= -.3; } // wall
      else if (!this.blocked(x, c.y)) { c.x = x; c.vy = Math.abs(c.vy) * .3; } // ceiling
      else { c.vx *= -.3; c.vy = Math.abs(c.vy) * .3; }
      break;
    }
    if (c.y > this.water) this.drown();
  }

  // One 1/60 s tick.
  step() {
    if (this.state === 'over') return;
    for (const c of this.crabs) this.moveCrab(c);
    if (this.state === 'aim') {
      if (this.active.dead) this.state = 'settle'; // walked or jumped into the sea
      else return;
    }
    if (this.state === 'flight') {
      const next = [];
      for (const s of this.shots) {
        const result = this.moveShot(s);
        if (s.bounced) { s.bounced = false; this.events.push({ type: 'bounce' }); }
        const w = WEAPONS[s.key];
        if (result === 'boom') {
          this.explode(s.x, s.y, w);
          if (w.split && !s.child) {
            for (let i = 0; i < w.split; i++) next.push({ key: s.key, child: true, x: s.x, y: s.y - 6, vx: (i - 2) * 80 + (this.rand() - .5) * 40, vy: -230 - this.rand() * 120, age: 0, owner: -1 });
          }
        } else if (result === 'gone') { if (s.y > this.water) this.events.push({ type: 'splash', x: s.x }); }
        else next.push(s);
      }
      this.shots = next;
      if (!next.length) { this.state = 'settle'; this.wait = 0; }
      return;
    }
    // settle: wait for every crab to land, then a short beat
    this.wait = this.crabs.some(c => !c.dead && c.air) ? 0 : this.wait + DT;
    if (this.wait < .8) return;
    const a = this.alive(0).length, b = this.alive(1).length;
    if (a && b) return this.startTurn();
    this.winner = a ? 0 : b ? 1 : -1;
    this.state = 'over';
    this.events.push({ type: 'over' });
  }

  // A team's score: damage dealt, plus for winning: its remaining health and a bonus for being quick.
  score(team) {
    const t = this.teams[team];
    if (this.winner !== team) return t.dealt;
    return 500 + t.dealt + this.alive(team).reduce((n, c) => n + c.hp, 0) + Math.max(0, 40 - this.turns) * 10;
  }

  // ---- the computer player ----

  // Where a shot would end up: the burst point, or null if it sinks or leaves the map.
  dryRun(shot) {
    const s = { ...shot };
    for (let i = 0; i < 360; i++) {
      const r = this.moveShot(s);
      if (r === 'boom') return s;
      if (r === 'gone') return null;
    }
    return null;
  }

  // How good a burst at (x, y) is for the team whose turn it is.
  rate(x, y, w) {
    let score = 0;
    for (const { crab, dmg, vx } of this.blast(x, y, w)) {
      let v = Math.min(dmg, crab.hp) + (dmg >= crab.hp ? 40 : 0);
      // A big shove near the sea or a drop is worth something even when the hurt is small.
      if (Math.abs(vx) > 250 && !this.solid(crab.x + Math.sign(vx) * 70, crab.y + 40)) v += 35;
      score += crab.team === this.turnTeam ? -1.6 * v : v;
    }
    return score;
  }

  // The best shot found: { key, angle, power, tx, value }.
  bestShot() {
    const c = this.active;
    const foes = this.alive(1 - this.turnTeam);
    let best = { key: 'coconut', angle: c.face > 0 ? -.8 : -2.34, power: .5, tx: 0, value: -Infinity };
    const consider = (key, angle, power, tx, x, y, scale = 1) => {
      const w = WEAPONS[key];
      // Nearness breaks ties, so with no hit on offer it still digs towards someone. Rare weapons must earn their use.
      const near = Math.min(...foes.map(f => Math.hypot(f.x - x, f.y - y)));
      const value = this.rate(x, y, w) * scale - near * .02 - (w.ammo === Infinity ? 0 : 14);
      if (value > best.value) best = { key, angle, power, tx, value };
    };
    for (const key of ['coconut', 'mango', 'ginip', 'slipper', 'rooster']) {
      if (!this.canUse(key)) continue;
      const w = WEAPONS[key];
      if (w.walker) {
        for (const angle of [0, Math.PI]) {
          const end = this.dryRun(this.launch(key, angle, 1)[0]);
          if (end) consider(key, angle, 1, 0, end.x, end.y);
        }
        continue;
      }
      for (let deg = -175; deg <= -5; deg += 5) {
        for (let power = .15; power <= 1.001; power += .05) {
          const angle = deg * Math.PI / 180;
          const end = this.dryRun(this.launch(key, angle, power)[0]);
          if (end) consider(key, angle, power, 0, end.x, end.y, w.split ? 1.5 : 1);
        }
      }
    }
    if (this.canUse('breadfruit')) {
      for (const f of foes) {
        const hits = this.launch('breadfruit', -1.57, 0, f.x).map(s => this.dryRun(s)).filter(Boolean);
        if (!hits.length) continue;
        const value = hits.reduce((n, h) => n + this.rate(h.x, h.y, WEAPONS.breadfruit), 0) * .8 - 14;
        if (value > best.value) best = { key: 'breadfruit', angle: -1.57, power: 0, tx: f.x, value };
      }
    }
    return best;
  }

  // bestShot with the difficulty's wobble on top.
  aim(level) {
    const [deg, pow, lazy] = { easy: [11, .13, .5], normal: [5, .06, .15], hard: [1.2, .015, 0] }[level] || [5, .06, .15];
    const shot = this.bestShot(), r = this.aimRand;
    if (r() < lazy) Object.assign(shot, { key: 'coconut' });
    const wobble = () => r() + r() - 1;
    shot.angle += wobble() * deg * Math.PI / 180;
    shot.power = Math.max(.1, Math.min(1, shot.power + wobble() * pow));
    shot.tx += wobble() * deg * 10;
    return shot;
  }
}
