// Starter games for the studio's code editor. Each is one complete HTML file.
window.MadeTemplates = [
  {
    id: 'canvas',
    name: 'blank canvas game',
    html: `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>my game</title>
<style>
  html, body { margin: 0; height: 100%; background: #000; overflow: hidden; }
  canvas { display: block; width: 100%; height: 100%; }
</style>
</head>
<body>
<canvas id="game"></canvas>
<script>
// --- setup -------------------------------------------------------------
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const W = 960, H = 600;          // the game's own resolution
canvas.width = W; canvas.height = H;

// keyboard: keys.ArrowLeft, keys.a, keys[' '] ... are true while held
const keys = {};
addEventListener('keydown', e => { keys[e.key] = true; if (e.key.startsWith('Arrow') || e.key === ' ') e.preventDefault(); });
addEventListener('keyup', e => { keys[e.key] = false; });

// --- game state --------------------------------------------------------
const player = { x: W / 2, y: H / 2, size: 28, speed: 280 };

function update(dt) {
  if (keys.ArrowLeft || keys.a) player.x -= player.speed * dt;
  if (keys.ArrowRight || keys.d) player.x += player.speed * dt;
  if (keys.ArrowUp || keys.w) player.y -= player.speed * dt;
  if (keys.ArrowDown || keys.s) player.y += player.speed * dt;
  player.x = Math.max(0, Math.min(W - player.size, player.x));
  player.y = Math.max(0, Math.min(H - player.size, player.y));
}

function draw() {
  ctx.fillStyle = '#101010';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#b8a1a1';
  ctx.fillRect(player.x, player.y, player.size, player.size);
  ctx.fillStyle = '#777';
  ctx.font = '20px monospace';
  ctx.fillText('arrow keys / WASD to move', 20, 34);
}

// --- loop --------------------------------------------------------------
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  update(dt);
  draw();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
</script>
</body>
</html>
`
  },
  {
    id: 'dodge',
    name: 'dodge (a finished little game)',
    html: `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>dodge</title>
<style>
  html, body { margin: 0; height: 100%; background: #000; overflow: hidden; touch-action: none; }
  canvas { display: block; width: 100%; height: 100%; }
</style>
</head>
<body>
<canvas id="game"></canvas>
<script>
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const W = 960, H = 600;
canvas.width = W; canvas.height = H;

const keys = {};
addEventListener('keydown', e => {
  keys[e.key] = true;
  if (e.key.startsWith('Arrow') || e.key === ' ') e.preventDefault();
  if (state === 'over' && (e.key === ' ' || e.key === 'Enter')) reset();
});
addEventListener('keyup', e => { keys[e.key] = false; });

// touch / mouse: the player follows your finger
let pointerX = null;
canvas.addEventListener('pointerdown', e => { if (state === 'over') reset(); move(e); });
canvas.addEventListener('pointermove', e => { if (e.buttons || e.pointerType === 'touch') move(e); });
canvas.addEventListener('pointerup', () => { pointerX = null; });
function move(e) {
  const r = canvas.getBoundingClientRect();
  pointerX = (e.clientX - r.left) / r.width * W;
}

let state, player, rocks, score, best = 0, spawnTimer, time;
function reset() {
  state = 'play';
  player = { x: W / 2, y: H - 70, r: 18 };
  rocks = [];
  score = 0; spawnTimer = 0; time = 0;
}
reset();

function update(dt) {
  if (state !== 'play') return;
  time += dt;
  score += dt * 10;

  const speed = 420;
  if (keys.ArrowLeft || keys.a) player.x -= speed * dt;
  if (keys.ArrowRight || keys.d) player.x += speed * dt;
  if (pointerX != null) player.x += (pointerX - player.x) * Math.min(1, dt * 12);
  player.x = Math.max(player.r, Math.min(W - player.r, player.x));

  // rocks fall faster and more often as time goes on
  spawnTimer -= dt;
  if (spawnTimer <= 0) {
    spawnTimer = Math.max(0.12, 0.6 - time * 0.012);
    const r = 12 + Math.random() * 26;
    rocks.push({ x: Math.random() * W, y: -r, r, vy: 180 + Math.random() * 120 + time * 9 });
  }
  for (const rock of rocks) {
    rock.y += rock.vy * dt;
    const dx = rock.x - player.x, dy = rock.y - player.y;
    if (dx * dx + dy * dy < (rock.r + player.r) ** 2) {
      state = 'over';
      best = Math.max(best, Math.floor(score));
    }
  }
  rocks = rocks.filter(r => r.y - r.r < H);
}

function draw() {
  ctx.fillStyle = '#0d0c0c';
  ctx.fillRect(0, 0, W, H);

  ctx.fillStyle = '#5a4f4f';
  for (const r of rocks) { ctx.beginPath(); ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2); ctx.fill(); }

  ctx.fillStyle = '#d5cccc';
  ctx.beginPath(); ctx.arc(player.x, player.y, player.r, 0, Math.PI * 2); ctx.fill();

  ctx.fillStyle = '#d5cccc';
  ctx.font = '28px monospace';
  ctx.fillText('score ' + Math.floor(score), 20, 40);
  ctx.fillStyle = '#777';
  ctx.fillText('best ' + best, 20, 74);

  if (state === 'over') {
    ctx.fillStyle = 'rgba(0,0,0,.6)';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#d5cccc';
    ctx.textAlign = 'center';
    ctx.font = '64px monospace';
    ctx.fillText('crushed.', W / 2, H / 2 - 10);
    ctx.font = '24px monospace';
    ctx.fillText('space / tap to try again', W / 2, H / 2 + 40);
    ctx.textAlign = 'left';
  }
}

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  update(dt);
  draw();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
</script>
</body>
</html>
`
  },
  {
    id: 'clicker',
    name: 'clicker (no canvas, just HTML)',
    html: `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>clicker</title>
<style>
  html, body { margin: 0; height: 100%; }
  body { background: #0c0b0b; color: #d5cccc; font-family: monospace; display: grid; place-items: center; text-align: center; }
  #big { font-size: 64px; width: 200px; height: 200px; border-radius: 50%; border: 2px solid #b8a1a1; background: #1a1515; color: inherit; cursor: pointer; }
  #big:active { transform: scale(.95); }
  .shop { display: flex; gap: 10px; justify-content: center; margin-top: 24px; flex-wrap: wrap; }
  .shop button { background: #141212; color: inherit; border: 1px solid #665b5b; padding: 10px 14px; font: inherit; cursor: pointer; }
  .shop button:disabled { opacity: .4; cursor: default; }
</style>
</head>
<body>
<div>
  <h1 id="count">0 coins</h1>
  <p id="rate">0 per second</p>
  <button id="big">🪙</button>
  <div class="shop" id="shop"></div>
</div>
<script>
// saves between visits. the key is unique to this game so it won't clash with other games on the site.
const SAVE = 'made:clicker';
let s = { coins: 0, owned: {} };
try { s = Object.assign(s, JSON.parse(localStorage.getItem(SAVE))); } catch (e) {}

const items = [
  { id: 'hand', name: 'extra hand', cost: 15, rate: 0.5 },
  { id: 'robot', name: 'robot', cost: 120, rate: 4 },
  { id: 'mine', name: 'coin mine', cost: 1200, rate: 30 },
];
const price = it => Math.floor(it.cost * Math.pow(1.15, s.owned[it.id] || 0));
const rate = () => items.reduce((sum, it) => sum + it.rate * (s.owned[it.id] || 0), 0);

const shop = document.getElementById('shop');
const buttons = items.map(it => {
  const b = document.createElement('button');
  b.onclick = () => { if (s.coins >= price(it)) { s.coins -= price(it); s.owned[it.id] = (s.owned[it.id] || 0) + 1; render(); } };
  shop.append(b);
  return b;
});

document.getElementById('big').onclick = () => { s.coins += 1; render(); };

function render() {
  document.getElementById('count').textContent = Math.floor(s.coins) + ' coins';
  document.getElementById('rate').textContent = rate().toFixed(1) + ' per second';
  items.forEach((it, i) => {
    buttons[i].textContent = it.name + ' (' + (s.owned[it.id] || 0) + ') — ' + price(it);
    buttons[i].disabled = s.coins < price(it);
  });
}

setInterval(() => { s.coins += rate() / 10; render(); }, 100);
setInterval(() => { try { localStorage.setItem(SAVE, JSON.stringify(s)); } catch (e) {} }, 2000);
render();
</script>
</body>
</html>
`
  }
];
