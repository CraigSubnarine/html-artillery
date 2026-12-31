// Drawing, input, sound, menus. The rules live in rules.js; this reads their events and drives them.
const $ = id => document.getElementById(id);
const canvas = $('c'), ctx = canvas.getContext('2d');
const COLORS = ['#e8503a', '#3d8bf0'], TEAM_MARK = ['▲', '●'];
const INK_TEAM = ['#b92a16', '#1d5fc0']; // darker team colours, for text on sand
const LEVELS = { easy: 'Easy', normal: 'Normal', hard: 'Hard' };

const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem('crabclash-' + k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('crabclash-' + k, JSON.stringify(v)); } catch {} },
};
const settings = { sound: true, level: 'normal', size: 3, timer: 0, guide: true, ...store.get('settings', {}) };
const best = store.get('best', {}); // by board: easy, normal, hard, daily-<date>

let game, app = 'menu', screen = 'main', mode = 'cpu', board = 'normal', result = null;
let weapon = 'coconut', aim = { angle: -.8, power: .6, tx: W / 2 };
let walking = 0, overview = false, clock = 0, turnClock = 0, cpu = null, freeze = 0, shake = 0, quitArmed = false;
let drag = null; // the aiming finger
let fx = [], cam = { x: W / 2, y: H / 2, s: .5 }, size = { w: 1, h: 1, top: 0, bottom: 0, dpr: 1 };

// ---- sound ----
let ac = null;
function unlockAudio() {
  if (!ac) try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch {}
  if (ac?.state === 'suspended') ac.resume();
}
addEventListener('pointerup', unlockAudio);
addEventListener('keydown', unlockAudio);
function tone(f, to, dur, type = 'square', vol = .08) {
  if (!settings.sound || !ac) return;
  const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime;
  o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + dur);
  o.connect(g).connect(ac.destination); o.start(); o.stop(t + dur);
}
function noise(dur, vol, cutoff) {
  if (!settings.sound || !ac) return;
  const b = ac.createBuffer(1, ac.sampleRate * dur, ac.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 2;
  const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
  s.buffer = b; f.type = 'lowpass'; f.frequency.value = cutoff; g.gain.value = vol;
  s.connect(f).connect(g).connect(ac.destination); s.start();
}

// ---- terrain picture ----
const land = document.createElement('canvas');
land.width = W; land.height = H;
const lctx = land.getContext('2d');
function paintLand() {
  const img = lctx.createImageData(W, H), d = img.data, g = game.grid;
  for (let x = 0; x < W; x++) {
    let depth = 0;
    for (let y = 0; y < H; y++) {
      if (!g[y * W + x]) { depth = 0; continue; }
      depth++;
      const speck = ((x * 7 + y * 13) % 17 === 0 || (x * 3 + y * 5) % 29 === 0) ? -18 : 0;
      const wob = Math.sin(x / 23) * 6 + Math.sin(x / 7) * 2;
      let c = depth <= 3 ? [150, 224, 72] : depth <= 11 ? [72, 164, 62] : (y + wob) % 46 < 23 ? [196, 140, 82] : [176, 120, 70];
      if (x < 1 || !g[y * W + x - 2] || !g[y * W + x + 2] || !g[(y + 2) * W + x]) c = [86, 54, 36]; // dark outline
      d.set([c[0] + speck, c[1] + speck, c[2] + speck, 255], (y * W + x) * 4);
    }
  }
  lctx.putImageData(img, 0, 0);
}
function punch(x, y, r) {
  lctx.save();
  lctx.globalCompositeOperation = 'source-atop'; // scorched rim, only where there's ground
  lctx.fillStyle = '#4a2c1e';
  lctx.beginPath(); lctx.arc(x, y, r + 6, 0, 7); lctx.fill();
  lctx.globalCompositeOperation = 'destination-out';
  lctx.beginPath(); lctx.arc(x, y, r, 0, 7); lctx.fill();
  lctx.restore();
}

// ---- events from the rules ----
function burst(x, y, n, color, speed, up = 0) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * 7, v = Math.random() * speed;
    fx.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - up, life: .5 + Math.random() * .5, color, r: 2 + Math.random() * 3 });
  }
}
function handle(e) {
  if (e.type === 'carve') punch(e.x, e.y, e.r);
  else if (e.type === 'boom') {
    fx.push({ x: e.x, y: e.y, vx: 0, vy: 0, life: .25, ring: e.r });
    burst(e.x, e.y, 26, '#8a5a34', 260, 120); burst(e.x, e.y, 14, '#ffb52e', 200);
    shake = .15; noise(.55, .6, 900); tone(160, 40, .35, 'sine', .25);
  } else if (e.type === 'hurt') {
    fx.push({ x: e.x, y: e.y - 34, vx: 0, vy: -30, life: 1.3, text: '-' + e.amount, color: COLORS[e.team] });
    if (e.amount >= 30) freeze = .08;
  } else if (e.type === 'die') { burst(e.x, e.y - 8, 20, COLORS[e.crab.team], 220, 100); tone(500, 70, .6, 'sawtooth'); }
  else if (e.type === 'splash') { burst(e.x, game.water, 24, '#bfeaff', 180, 220); noise(.4, .35, 2500); }
  else if (e.type === 'fire') { e.key === 'rooster' ? (tone(700, 1100, .12), tone(900, 500, .35, 'sawtooth')) : tone(380, 90, .22, 'square', .12); }
  else if (e.type === 'jump') tone(250, 520, .12, 'triangle');
  else if (e.type === 'bounce') tone(220, 160, .07, 'triangle');
  else if (e.type === 'rise') { banner('The sea is rising!'); tone(120, 260, .7, 'sine', .15); }
  else if (e.type === 'turn') newTurn();
  else if (e.type === 'over') gameOver();
}
function drain() { while (game.events.length) handle(game.events.shift()); }

// ---- match flow ----
let bannerUntil = 0;
function banner(text, small = '', secs = 2.2) {
  $('banner').textContent = text;
  if (small) { const s = document.createElement('small'); s.textContent = small; $('banner').append(s); }
  bannerUntil = clock + secs;
}
const today = () => new Date().toISOString().slice(0, 10);
const teamName = i => mode === 'two' ? ['Red team', 'Blue team'][i] : i ? 'Computer' : 'Your crabs';
const humanTurn = () => app === 'playing' && game.state === 'aim' && !game.teams[game.turnTeam].cpu;

function start(m, seed) {
  mode = m;
  const daily = m === 'daily';
  const level = daily ? 'normal' : settings.level;
  board = daily ? 'daily-' + today() : level;
  game = new Game({
    seed: seed || (daily ? 'DAY' + today().slice(2).replaceAll('-', '') : Math.random().toString(36).slice(2, 7).toUpperCase()),
    size: daily ? 3 : settings.size,
    teams: [{ name: 'Red' }, { name: 'Blue', cpu: m === 'two' ? null : level }],
  });
  paintLand();
  fx = []; result = null; cpu = null; walking = 0; overview = false;
  app = 'playing';
  if (!history.state) history.pushState({ inGame: true }, ''); // so the phone's Back button pauses, not leaves
  show(null);
  cam.s = Math.min(size.w / W, (size.h - size.top - size.bottom) / H); // open on the whole map, then glide in
  cam.x = W / 2; cam.y = H / 2;
  drain();
}

function newTurn() {
  const c = game.active, t = game.turnTeam;
  walking = 0; drag = null; overview = false; turnClock = settings.timer;
  if (!game.canUse(weapon)) weapon = 'coconut';
  aim = { angle: c.face > 0 ? -.8 : -2.34, power: .6, tx: c.x + c.face * 250 };
  cpu = game.teams[t].cpu ? { wait: 1, shot: null, walk: 0, walked: false } : null;
  const who = mode === 'two' ? `${teamName(t)}'s turn` : t ? "Computer's turn" : 'Your turn';
  const tip = !store.get('hinted', false) && !cpu ? 'Drag anywhere to aim, then press FIRE' : `${TEAM_MARK[t]} ${c.name}`;
  banner(who, tip, tip.startsWith('Drag') ? 8 : 2.2);
  $('tray').hidden = true;
  hud();
}

function fire() {
  if (!humanTurn()) return;
  walking = 0;
  if (game.fire(weapon, aim.angle, aim.power, aim.tx)) {
    store.set('hinted', true);
    bannerUntil = 0;
    $('tray').hidden = true;
    overview = false;
  }
  drain(); hud();
}

// The computer thinks, maybe walks closer, shows its aim, then fires.
function cpuTurn(dt) {
  if (game.state !== 'aim') return;
  if (cpu.walk > 0) {
    cpu.walk -= dt;
    const c = game.active;
    let ground = false;
    for (let y = c.y - 20; y < Math.min(c.y + 60, game.water); y += 4) ground ||= game.solid(c.x + cpu.dir * 14, y);
    if (ground) game.walk(cpu.dir); else cpu.walk = 0;
    return;
  }
  if ((cpu.wait -= dt) > 0) return;
  if (!cpu.shot) {
    const shot = game.aim(game.teams[game.turnTeam].cpu);
    if (shot.value < 0 && !cpu.walked) {
      const c = game.active, foe = game.alive(1 - c.team).sort((a, b) => Math.abs(a.x - c.x) - Math.abs(b.x - c.x))[0];
      Object.assign(cpu, { walked: true, walk: 1, dir: Math.sign(foe.x - c.x) || 1, wait: .3 });
      return;
    }
    cpu.shot = shot; cpu.wait = .9;
    weapon = shot.key; aim = { angle: shot.angle, power: shot.power, tx: shot.tx };
    hud();
    return;
  }
  if (!game.fire(cpu.shot.key, cpu.shot.angle, cpu.shot.power, cpu.shot.tx) && !game.active.air) game.state = 'settle';
  drain(); hud();
}

function gameOver() {
  app = 'over';
  const w = game.winner, solo = mode !== 'two';
  result = { winner: w, score: solo ? game.score(0) : 0, newBest: false, rank: null };
  if (solo && w === 0) {
    result.newBest = result.score > (best[board] || 0);
    if (result.newBest) { best[board] = result.score; store.set('best', best); }
    const mine = result;
    arcade.post(mine.score, board, game.seed).then(async ok => {
      if (!ok) return;
      mine.rank = await arcade.standing(board);
      if (result === mine && screen === 'over') show('over');
    });
    tone(520, 1040, .5, 'triangle', .15);
  } else tone(300, 110, .7, 'triangle', .15);
  setTimeout(() => result && app === 'over' && show('over'), 900);
}

// ---- HUD ----
function hud() {
  $('teams').innerHTML = [0, 1].map(t => {
    const list = game.crabs.filter(c => c.team === t), hp = list.reduce((n, c) => n + c.hp, 0);
    return `<div class="team"><span style="color:${INK_TEAM[t]}">${TEAM_MARK[t]} ${teamName(t)}</span><div class="bar" role="meter" aria-label="${teamName(t)} health" aria-valuenow="${hp}" aria-valuemax="${list.length * 100}"><i style="width:${hp / list.length}%;background:${COLORS[t]}"></i></div></div>`;
  }).join('');
  const w = game.wind / 14, arrows = ICONS[w < 0 ? 'left' : 'right'].repeat(Math.ceil(Math.abs(w) / 3));
  $('wind').innerHTML = `Wind ${Math.abs(w)}<b>${arrows || 'calm'}</b>`;
  const ammo = game.teams[game.turnTeam].ammo;
  $('weapon').innerHTML = `${ICONS[weapon]}${ammo[weapon] === Infinity ? 'Weapon' : '×' + ammo[weapon]}`;
  $('weapon').setAttribute('aria-label', 'Weapon: ' + WEAPONS[weapon].name);
  const mine = humanTurn();
  for (const id of ['left', 'right', 'jump', 'weapon', 'fire']) $(id).disabled = !mine;
  $('map').setAttribute('aria-pressed', overview);
  layout();
}

function tray() {
  const ammo = game.teams[game.turnTeam].ammo;
  $('tray').innerHTML = Object.entries(WEAPONS).map(([k, w]) =>
    `<button data-weapon="${k}" aria-pressed="${k === weapon}" ${ammo[k] > 0 ? '' : 'disabled'}>${ICONS[k]}${w.name}${ammo[k] === Infinity ? '' : `<i>×${ammo[k]}</i>`}<small>${w.hint}</small></button>`).join('');
}

// ---- input ----
// Buttons act on pointerdown so a second thumb works; click only covers the keyboard (detail 0).
function press(id, fn) {
  $(id).addEventListener('pointerdown', e => { e.preventDefault(); if (!$(id).disabled) fn(); });
  $(id).addEventListener('click', e => { if (!e.detail) fn(); });
}
for (const [id, dir] of [['left', -1], ['right', 1]]) {
  press(id, () => { if (humanTurn()) walking = dir; });
  for (const t of ['pointerup', 'pointercancel', 'pointerleave']) $(id).addEventListener(t, () => { walking = 0; });
  $(id).addEventListener('click', e => { if (!e.detail && humanTurn()) { for (let i = 0; i < 8; i++) game.walk(dir); walking = 0; drain(); } });
}
press('jump', () => { if (humanTurn()) { game.jump(); drain(); } });
press('fire', fire);
press('map', () => { overview = !overview; $('map').setAttribute('aria-pressed', overview); });
press('pauseBtn', pause);
$('weapon').addEventListener('click', () => { $('weapon').blur(); tray(); $('tray').hidden = !$('tray').hidden; });
$('tray').addEventListener('click', e => {
  const b = e.target.closest('[data-weapon]');
  if (!b) return;
  weapon = b.dataset.weapon;
  $('tray').hidden = true;
  if (WEAPONS[weapon].strike) { overview = true; banner('Tap where it should fall', 'Then press FIRE'); }
  else if (WEAPONS[weapon].walker) banner('Aim left or right', 'Then press FIRE');
  hud();
});

canvas.addEventListener('pointerdown', e => {
  $('tray').hidden = true;
  if (drag || !humanTurn()) return;
  drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
  canvas.setPointerCapture(e.pointerId);
  if (WEAPONS[weapon].strike) aim.tx = worldX(e.clientX);
});
canvas.addEventListener('pointermove', e => {
  if (!drag || e.pointerId !== drag.id || !humanTurn()) return;
  if (WEAPONS[weapon].strike) { aim.tx = worldX(e.clientX); return; }
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y, len = Math.hypot(dx, dy);
  if (len < 10) return; // a tap changes nothing
  aim.angle = Math.atan2(dy, dx);
  aim.power = Math.max(.1, Math.min(1, len / Math.min(200, size.w * .45)));
});
for (const t of ['pointerup', 'pointercancel']) canvas.addEventListener(t, e => { if (drag?.id === e.pointerId) drag = null; });
const worldX = px => Math.max(0, Math.min(W, cam.x + (px - size.w / 2) / cam.s));

const held = new Set();
addEventListener('keydown', e => {
  if (e.target.closest?.('input, textarea, dialog')) return;
  const k = e.key.toLowerCase();
  if (k === 'escape' || k === 'p') return app === 'playing' ? pause() : app === 'paused' ? resume() : null;
  if (app !== 'playing' || e.target.closest?.('button')) return;
  held.add(k);
  if (k === ' ') { e.preventDefault(); fire(); }
  if (k === 'w' && humanTurn()) { game.jump(); drain(); }
  if (k === 'm') overview = !overview;
  const n = Object.keys(WEAPONS)[+k - 1];
  if (n && humanTurn() && game.canUse(n)) { weapon = n; hud(); }
});
addEventListener('keyup', e => held.delete(e.key.toLowerCase()));
addEventListener('blur', () => { held.clear(); walking = 0; });

function pause() { if (app !== 'playing') return; app = 'paused'; walking = 0; drag = null; held.clear(); quitArmed = false; show('pause'); }
function resume() { app = 'playing'; show(null); }
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
addEventListener('arcade-suggest', pause);

addEventListener('popstate', () => {
  if (app === 'playing') { pause(); history.pushState({ inGame: true }, ''); }
  else { app = 'menu'; result = null; show('main'); }
});

// ---- menus ----
const arcade = createArcade('html-artillery', () => { if (arcade.user) syncBest(); if (['main', 'over'].includes(screen)) show(screen); });
async function syncBest() {
  Object.assign(best, await arcade.sync(best));
  store.set('best', best);
  const posted = store.get('posted', {});
  for (const b of Object.keys(LEVELS)) if (best[b] > (posted[b] || 0) && await arcade.post(best[b], b)) posted[b] = best[b];
  store.set('posted', posted);
}

const btn = (action, label, cls = '', art = '') => `<button data-action="${action}" class="${cls}">${ICONS[art] || ''}${label}</button>`;
for (const b of document.querySelectorAll('[data-icon]')) b.insertAdjacentHTML('afterbegin', ICONS[b.dataset.icon]);
let boardTab = 'normal';
function show(name) {
  screen = name;
  const playing = !!game && app !== 'menu';
  $('ui').hidden = !name;
  $('hud').hidden = !playing || app === 'over';
  $('controls').hidden = !playing || app === 'over';
  $('tray').hidden = true;
  if (name) $('banner').textContent = '';
  if (!name) return layout();
  const account = !arcade.online ? '' : arcade.user
    ? `<p class="dim">Playing as <b id="who"></b></p><div class="row">${btn('name', 'Change name')}${btn('signout', 'Sign out')}</div>`
    : btn('signin', 'Sign in with Google');
  const toggle = (key, label, locked) => `<button data-set="${key}" ${locked ? 'disabled' : ''}>${label}</button>`;
  const html = {
    main: () => `<div class="peek">${ICONS.crab.replace(/width="48" height="48"/, '')}</div><h1>Crab Clash</h1>
      ${btn('cpu', `Play the computer (${LEVELS[settings.level]})`, 'primary', 'coconut')}${btn('two', 'Two players', '', 'two')}${btn('daily', 'Daily battle', '', 'sun')}
      <p class="dim">Best (${LEVELS[settings.level]}): ${best[settings.level] || 0} · Today: ${best['daily-' + today()] || 0}</p>
      <div class="row">${btn('settings', 'Settings', '', 'gear')}${btn('board', 'Scores', '', 'trophy')}</div>${account}
      <a class="btn" href="../">${ICONS.home}Back to Arcade</a>`,
    settings: () => {
      const locked = app === 'paused';
      return `<h2>Settings</h2>
      ${toggle('sound', 'Sound: ' + (settings.sound ? 'On' : 'Off'))}
      ${toggle('guide', 'Aim guide: ' + (settings.guide ? 'On' : 'Off'))}
      ${toggle('level', 'Computer: ' + LEVELS[settings.level], locked)}
      ${toggle('size', `Crabs per team: ${settings.size}`, locked)}
      ${toggle('timer', 'Turn timer: ' + (settings.timer ? settings.timer + ' seconds' : 'Off'), locked)}
      ${locked ? '<p class="dim">Greyed out settings change from the main menu.</p>' : ''}
      ${btn('back', 'Back', 'primary')}`;
    },
    pause: () => `<h2>Paused</h2><p class="dim">Map seed <b class="seed">${game.seed}</b></p>
      ${btn('resume', 'Resume', 'primary')}${btn('settings', 'Settings', '', 'gear')}${btn('quit', quitArmed ? 'Tap again to leave' : 'Main menu')}`,
    over: () => {
      const { winner, score, newBest, rank } = result, solo = mode !== 'two';
      const title = winner < 0 ? 'Draw!' : !solo ? `${['Red', 'Blue'][winner]} team wins!` : winner ? 'The computer wins' : 'You win!';
      return `<h2>${title}</h2>
      ${solo ? `<p class="big">${score}</p><p class="dim">${newBest ? 'New best score!' : 'Best ' + (best[board] || 0)}</p>` : ''}
      ${rank ? `<p>Leaderboard: #${rank.rank} of ${rank.of}</p>` : solo && winner === 0 && arcade.online && !arcade.user ? btn('signin', 'Sign in to join the leaderboard') : ''}
      <p class="dim">${game.turns} turns · seed <b class="seed">${game.seed}</b></p>
      ${btn('again', 'Play again', 'primary')}${btn('menu', 'Main menu')}`;
    },
    board: () => `<h2>Leaderboard</h2><div class="row">${[...Object.entries(LEVELS), ['daily', 'Today']].map(([k, v]) => btn('tab-' + k, v, k === boardTab ? 'primary' : '')).join('')}</div>
      <ol id="rows"><li>Loading…</li></ol>${btn('back', 'Back')}`,
    name: () => `<h2>Your name</h2><input id="nameIn" maxlength="20" aria-label="Your public name"><p class="dim" id="nameNote">Shown on leaderboards.</p>${btn('savename', 'Save', 'primary')}${btn('back', 'Back')}`,
  }[name]();
  $('panel').innerHTML = html;
  $('panel').className = 'panel ' + name;
  if (name === 'main' && $('who')) $('who').textContent = arcade.name || '';
  if (name === 'name') $('nameIn').value = arcade.name || '';
  if (name === 'board') loadBoard();
  $('ui').scrollTop = 0;
  if (!matchMedia('(pointer: coarse)').matches) $('panel').querySelector('.primary, button')?.focus();
}
async function loadBoard() {
  const key = boardTab === 'daily' ? 'daily-' + today() : boardTab;
  const rows = await arcade.top(key);
  if (screen !== 'board' || key !== (boardTab === 'daily' ? 'daily-' + today() : boardTab)) return;
  const line = (a, b, me) => {
    const li = document.createElement('li');
    if (me) li.className = 'me';
    for (const text of [a, b]) { const s = document.createElement('span'); s.textContent = text; li.append(s); }
    return li;
  };
  $('rows').replaceChildren(...(!rows ? [line("Couldn't load. Check your connection.", '')] : !rows.length ? [line('No scores yet. Be the first!', '')]
    : rows.map((r, i) => line(`${i + 1}. ${r.name}`, r.score, r.me))));
}

let back = 'main';
$('panel').addEventListener('click', async e => {
  const set = e.target.closest('[data-set]')?.dataset.set;
  if (set) {
    const next = { sound: [true, false], guide: [true, false], level: Object.keys(LEVELS), size: [2, 3, 4], timer: [0, 30, 60] }[set];
    settings[set] = next[(next.indexOf(settings[set]) + 1) % next.length];
    store.set('settings', settings);
    show('settings');
    return $('panel').querySelector(`[data-set=${set}]`).focus();
  }
  const a = e.target.closest('[data-action]')?.dataset.action;
  if (!a) return;
  if (a === 'cpu' || a === 'two' || a === 'daily') start(a);
  else if (a === 'again') start(mode);
  else if (a === 'resume') resume();
  else if (a === 'menu' || (a === 'quit' && quitArmed)) { app = 'menu'; result = null; show('main'); }
  else if (a === 'quit') { quitArmed = true; show('pause'); }
  else if (a === 'settings') { back = screen; show('settings'); }
  else if (a === 'board') { back = screen; boardTab = settings.level; show('board'); }
  else if (a.startsWith('tab-')) { boardTab = a.slice(4); show('board'); }
  else if (a === 'back') show(back);
  else if (a === 'signin') arcade.signIn();
  else if (a === 'signout') arcade.signOut();
  else if (a === 'name') { back = screen; show('name'); }
  else if (a === 'savename') {
    const error = await arcade.rename($('nameIn').value);
    if (error) $('nameNote').textContent = error; else show('main');
  }
});

// ---- drawing ----
function layout() {
  const dpr = Math.min(2, devicePixelRatio || 1);
  size = { w: innerWidth, h: innerHeight, dpr, top: $('hud').hidden ? 0 : $('hud').offsetHeight, bottom: $('controls').hidden ? 0 : $('controls').offsetHeight };
  const w = Math.round(size.w * dpr), h = Math.round(size.h * dpr);
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
}
addEventListener('resize', layout);

function camera(dt) {
  const free = size.h - size.top - size.bottom;
  const whole = Math.min(size.w / W, free / H);
  let s = Math.max(size.w / W, Math.min(free / 560, size.w / 560)), x = W / 2, y = 450;
  if (game) {
    const shots = game.shots.filter(o => o.y > -60);
    const focus = app !== 'menu' && game.state === 'flight' && shots.length ? shots[0] : game.state === 'aim' ? game.active : null;
    if (overview || app === 'over' || app === 'menu' || (game.state === 'flight' && game.shots[0]?.owner === -1 && !game.shots[0].child)) { s = whole; x = W / 2; y = H / 2; }
    else if (focus) { x = focus.x; y = focus.y - 60; }
    else { x = cam.x; y = cam.y; }
  }
  // Keep the view over the map; centre it when the map is smaller than the screen.
  const vw = size.w / s, vh = free / s;
  x = vw >= W ? W / 2 : Math.max(vw / 2, Math.min(W - vw / 2, x));
  y = vh >= H ? H / 2 : Math.max(vh / 2 - 200, Math.min(H - vh / 2, y));
  const k = 1 - Math.exp(-dt * 6);
  cam.x += (x - cam.x) * k; cam.y += (y - cam.y) * k; cam.s += (s - cam.s) * k;
}

function drawCrab(c, active) {
  const color = COLORS[c.team], t = clock * 6 + c.x;
  ctx.save();
  ctx.translate(c.x, c.y);
  ctx.strokeStyle = '#2a1410'; ctx.lineWidth = 2; ctx.lineCap = 'round';
  for (const side of [-1, 1]) {
    for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.moveTo(side * 6, -6); ctx.lineTo(side * (11 + i * 2), -3 + i); ctx.lineTo(side * (12 + i * 2), 1); ctx.stroke(); }
    const lift = active ? Math.sin(t) * 2 : 0;
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(side * 15, -14 - lift, 5.5, side < 0 ? -.9 : 4.1, side < 0 ? 4.6 : 9.6); ctx.lineTo(side * 15, -14 - lift); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(side * 4, -14); ctx.lineTo(side * 5, -21); ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(side * 5, -22, 4, 0, 7); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#111'; ctx.beginPath(); ctx.arc(side * 5 + c.face * 1.5, -22, 1.8, 0, 7); ctx.fill();
  }
  ctx.fillStyle = color;
  ctx.beginPath(); ctx.ellipse(0, -9, 12, 9, 0, 0, 7); ctx.fill(); ctx.stroke();
  if (c.team === 1) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; for (const x of [-4, 4]) { ctx.beginPath(); ctx.moveTo(x, -16); ctx.lineTo(x, -5); ctx.stroke(); } }
  ctx.restore();
  // health tag, kept readable whatever the zoom
  const k = 1 / Math.max(.6, cam.s);
  ctx.save();
  ctx.translate(c.x, c.y - 30); ctx.scale(k, k);
  ctx.font = '13px "Lilita One", sans-serif'; ctx.textAlign = 'center';
  const label = `${TEAM_MARK[c.team]} ${c.hp}`, wide = ctx.measureText(label).width + 10;
  ctx.fillStyle = '#fbe6b0'; ctx.strokeStyle = INK; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.roundRect(-wide / 2, -13, wide, 17, 5); ctx.fill(); ctx.stroke();
  ctx.fillStyle = INK_TEAM[c.team]; ctx.fillText(label, 0, 0);
  if (active) { ctx.fillStyle = '#ffd23a'; const b = Math.sin(clock * 5) * 3; ctx.beginPath(); ctx.moveTo(-7, -24 + b); ctx.lineTo(7, -24 + b); ctx.lineTo(0, -15 + b); ctx.closePath(); ctx.stroke(); ctx.fill(); }
  ctx.restore();
}

function shotArt(s) {
  ctx.save();
  ctx.translate(s.x, s.y);
  ctx.fillStyle = 'rgb(255 255 255 / .45)'; ctx.beginPath(); ctx.arc(0, 0, 15, 0, 7); ctx.fill(); // shows against sky and ground
  if (s.key === 'rooster') ctx.scale(s.face, 1); else ctx.rotate(s.age * 8);
  ctx.drawImage(ICON_IMAGES[s.key], -12, -12, 24, 24);
  ctx.restore();
}

function aimArt() {
  const c = game.active, w = WEAPONS[weapon];
  ctx.save();
  if (w.strike) {
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.setLineDash([8, 10]);
    ctx.beginPath(); ctx.moveTo(aim.tx, 0); ctx.lineTo(aim.tx, game.water); ctx.stroke();
    ctx.fillStyle = 'rgb(255 210 58 / .25)'; ctx.fillRect(aim.tx - 85, 0, 170, game.water);
    ctx.restore(); return;
  }
  const angle = w.walker ? (Math.cos(aim.angle) < 0 ? Math.PI : 0) : aim.angle;
  const power = w.walker ? .4 : aim.power;
  const x = c.x, y = c.y - 12, len = 26 + power * 80;
  if (settings.guide && !w.walker) { // the first stretch of the flight, without wind
    const v = 100 + power * (MAX_SPEED - 100);
    ctx.fillStyle = '#fff';
    for (let t = .05; t <= .34; t += .048) { ctx.beginPath(); ctx.arc(x + Math.cos(angle) * v * t, y + Math.sin(angle) * v * t + G * t * t / 2, 3, 0, 7); ctx.fill(); }
  }
  ctx.translate(x, y); ctx.rotate(angle);
  ctx.fillStyle = `hsl(${55 - power * 55}, 100%, 55%)`; ctx.strokeStyle = '#2a1410'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(18, -3); ctx.lineTo(len, -3); ctx.lineTo(len, -9); ctx.lineTo(len + 14, 0); ctx.lineTo(len, 9); ctx.lineTo(len, 3); ctx.lineTo(18, 3); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.restore();
  if (!w.walker) {
    ctx.save(); ctx.translate(c.x, c.y + 18); ctx.scale(1 / Math.max(.6, cam.s), 1 / Math.max(.6, cam.s));
    ctx.font = '14px "Lilita One", sans-serif'; ctx.textAlign = 'center'; ctx.lineWidth = 4; ctx.lineJoin = 'round'; ctx.strokeStyle = INK; ctx.fillStyle = '#fff';
    const label = `power ${Math.round(aim.power * 100)}`;
    ctx.strokeText(label, 0, 0); ctx.fillText(label, 0, 0); ctx.restore();
  }
}

function draw(dt) {
  const { w, h, dpr } = size;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, '#3f9fe0'); sky.addColorStop(.7, '#bfe8f5'); sky.addColorStop(1, '#ffe2b0');
  ctx.fillStyle = sky; ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#ffe680'; ctx.strokeStyle = INK; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(w * .8, h * .22, 34, 0, 7); ctx.fill(); ctx.stroke();
  if (!game) return;
  camera(dt);
  shake = Math.max(0, shake - dt);
  ctx.translate(w / 2, size.top + (h - size.top - size.bottom) / 2 + (shake ? Math.sin(shake * 90) * 6 : 0));
  ctx.scale(cam.s, cam.s);
  ctx.translate(-cam.x, -cam.y);
  ctx.fillStyle = 'rgb(60 120 160 / .45)'; // far islands, drifting slower than the camera
  for (let i = -2; i < 7; i++) { ctx.beginPath(); ctx.ellipse(i * 330 + cam.x * .5, game.water, 190, 90 + (i * 53 % 70 + 70) % 70, 0, Math.PI, 0); ctx.fill(); }
  ctx.drawImage(land, 0, 0);
  if (app !== 'menu' && game.state === 'aim' && !game.active.air) aimArt();
  game.crabs.forEach((c, i) => { if (!c.dead) drawCrab(c, i === game.activeIndex && game.state === 'aim'); });
  game.shots.forEach(shotArt);
  for (const p of fx) {
    ctx.globalAlpha = Math.min(1, p.life * 2);
    if (p.ring) { ctx.fillStyle = '#fff3c0'; ctx.beginPath(); ctx.arc(p.x, p.y, p.ring * (1.2 - p.life), 0, 7); ctx.fill(); }
    else if (p.text) {
      ctx.save(); ctx.translate(p.x, p.y); ctx.scale(1 / Math.max(.6, cam.s), 1 / Math.max(.6, cam.s));
      ctx.font = '22px "Lilita One", sans-serif'; ctx.textAlign = 'center'; ctx.lineWidth = 4; ctx.strokeStyle = '#fff';
      ctx.strokeText(p.text, 0, 0); ctx.fillStyle = p.color; ctx.fillText(p.text, 0, 0); ctx.restore();
    } else { ctx.fillStyle = p.color; ctx.fillRect(p.x - p.r / 2, p.y - p.r / 2, p.r, p.r); }
  }
  ctx.globalAlpha = 1;
  for (const [off, color] of [[0, 'rgb(30 130 190 / .85)'], [14, 'rgb(20 90 150 / .9)']]) {
    ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(-1500, H + 4000);
    for (let x = -1500; x <= W + 1500; x += 30) ctx.lineTo(x, game.water + off + Math.sin(x / 45 + clock * 2 + off) * 5);
    ctx.lineTo(W + 1500, H + 4000); ctx.fill();
  }
}

// ---- the loop ----
function update(dt) {
  clock += dt;
  if (bannerUntil && clock > bannerUntil) { $('banner').textContent = ''; bannerUntil = 0; }
  if (freeze > 0) { freeze -= dt; return; }
  for (const p of fx) { p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; if (!p.text && !p.ring) p.vy += 500 * dt; }
  fx = fx.filter(p => p.life > 0);
  if (app !== 'playing' && app !== 'over') return;
  if (cpu) cpuTurn(dt);
  else if (humanTurn()) {
    if (walking) game.walk(walking);
    if (held.has('a')) game.walk(-1);
    if (held.has('d')) game.walk(1);
    const turn = (held.has('arrowright') ? 1 : 0) - (held.has('arrowleft') ? 1 : 0);
    aim.angle += turn * dt * 1.4; aim.tx = Math.max(0, Math.min(W, aim.tx + turn * dt * 350));
    aim.power = Math.max(.1, Math.min(1, aim.power + ((held.has('arrowup') ? 1 : 0) - (held.has('arrowdown') ? 1 : 0)) * dt * .6));
    if (turnClock > 0) {
      turnClock -= dt;
      if (turnClock <= 5) { banner(String(Math.ceil(Math.max(0, turnClock))), '', .2); }
      if (turnClock <= 0) { game.state = 'settle'; walking = 0; hud(); }
    }
  }
  const before = game.state;
  game.step();
  if (game.events.length) { drain(); hud(); } else if (before !== game.state) hud();
}

let last = 0, pending = 0;
const api = window.crab = { manual: false, update, draw: () => draw(1), get game() { return game; }, get app() { return app; }, get aim() { return aim; }, get weapon() { return weapon; }, get cam() { return cam; }, get size() { return size; }, arcade };
function frame(t) {
  requestAnimationFrame(frame);
  const dt = Math.min(.1, (t - last) / 1000 || 0);
  last = t;
  if (api.manual) return;
  if (app === 'playing' || app === 'over') for (pending += dt; pending >= DT; pending -= DT) update(DT);
  draw(dt);
}

// A quiet island behind the menu.
game = new Game({ seed: 'menu', teams: [{ name: 'Red' }, { name: 'Blue' }] });
paintLand();
game.events.length = 0;
show('main');
layout();
requestAnimationFrame(frame);
