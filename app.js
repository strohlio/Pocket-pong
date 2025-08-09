// Pocket Pong - mobile-friendly canvas game
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
let W = canvas.width;
let H = canvas.height;

function resizeCanvas() {
  // Maintain aspect ratio (7:12) while fitting screen
  const maxW = Math.min(window.innerWidth - 16, 560);
  const maxH = Math.min(window.innerHeight - 160, 940);
  const targetRatio = 7/12;
  let w = maxW, h = Math.floor(maxW / targetRatio);
  if (h > maxH) { h = maxH; w = Math.floor(h * targetRatio); }
  canvas.style.width = w + 'px';
  canvas.style.height = h + 'px';
}
resizeCanvas();
window.addEventListener('resize', resizeCanvas);
window.addEventListener('orientationchange', resizeCanvas);

// Game state
const state = {
  running: false,
  paused: false,
  onePlayer: true,
  sound: false,
  speedMul: 1,
  score: [0,0], // bottom player : top player
  ball: { x: W/2, y: H/2, vx: 4, vy: -5, r: 7 },
  pBottom: { x: W/2, y: H - 30, w: 90, h: 10, targetX: W/2 },
  pTop: { x: W/2, y: 30, w: 90, h: 10, targetX: W/2 },
};

const SFX = {
  hit: makeBeep(220, 0.03),
  wall: makeBeep(330, 0.03),
  score: makeBeep(130, 0.15),
};

function makeBeep(freq, duration) {
  const AudioContext = window.AudioContext || window.webkitAudioContext;
  let ctxA;
  return () => {
    if (!state.sound) return;
    try {
      if (!ctxA) ctxA = new AudioContext();
      const o = ctxA.createOscillator();
      const g = ctxA.createGain();
      o.connect(g); g.connect(ctxA.destination);
      o.type = 'square'; o.frequency.value = freq;
      g.gain.setValueAtTime(0.15, ctxA.currentTime);
      g.gain.exponentialRampToValueAtTime(0.0001, ctxA.currentTime + duration);
      o.start(); o.stop(ctxA.currentTime + duration);
    } catch {}
  };
}

// Controls
const touches = new Map(); // id -> {x,y}
let mouseDown = false;

function withinBottomHalf(y) { return y >= H/2; }
function withinTopHalf(y) { return y < H/2; }

function canvasPos(e) {
  const rect = canvas.getBoundingClientRect();
  let clientX, clientY;
  if (e.touches && e.touches.length) {
    clientX = e.touches[0].clientX;
    clientY = e.touches[0].clientY;
  } else {
    clientX = e.clientX;
    clientY = e.clientY;
  }
  // Map to canvas coordinate system (internal size W,H vs displayed style)
  const scaleX = W / canvas.clientWidth;
  const scaleY = H / canvas.clientHeight;
  return { x: (clientX - rect.left) * scaleX, y: (clientY - rect.top) * scaleY };
}

function handleMove(x, y) {
  if (withinBottomHalf(y)) state.pBottom.targetX = x;
  else state.pTop.targetX = x;
}

canvas.addEventListener('touchstart', (e) => {
  e.preventDefault();
  const {x,y} = canvasPos(e);
  handleMove(x,y);
}, {passive:false});
canvas.addEventListener('touchmove', (e) => {
  e.preventDefault();
  const {x,y} = canvasPos(e);
  handleMove(x,y);
}, {passive:false});

canvas.addEventListener('mousedown', (e) => { mouseDown = true; const {x,y}=canvasPos(e); handleMove(x,y); });
canvas.addEventListener('mousemove', (e) => { if (mouseDown){ const {x,y}=canvasPos(e); handleMove(x,y);} });
window.addEventListener('mouseup', ()=> mouseDown=false);

// UI buttons
const $ = (id)=>document.getElementById(id);
const btnStart=$('btnStart'), btnPause=$('btnPause'), btnReset=$('btnReset'), btnMode=$('btnMode');
const btnSpeed=$('btnSpeed'), btnSound=$('btnSound');
const modeLabel=$('modeLabel'), scoreLabel=$('scoreLabel'), speedLabel=$('speedLabel');

btnStart.onclick = () => { state.running = true; state.paused=false; };
btnPause.onclick = () => { state.paused = !state.paused; btnPause.textContent = state.paused ? 'Resume' : 'Pause'; };
btnReset.onclick = resetGame;
btnMode.onclick = () => { state.onePlayer = !state.onePlayer; modeLabel.textContent = state.onePlayer ? 'Mode: 1P vs CPU' : 'Mode: 2P (same phone)'; resetRound(); };
btnSpeed.onclick = () => { state.speedMul = state.speedMul % 3 + 1; speedLabel.textContent = 'Speed: ' + state.speedMul + 'x'; };
btnSound.onclick = () => { state.sound = !state.sound; btnSound.textContent = 'Sound: ' + (state.sound ? 'On' : 'Off'); };

function resetGame() {
  state.score = [0,0];
  scoreLabel.textContent = '0 : 0';
  resetRound(true);
}

function resetRound(center=false, lastScored=0) {
  state.ball.x = W/2; state.ball.y = H/2;
  const angle = (Math.random()*0.6 + 0.2) * Math.PI; // 36°-144°
  const dirY = lastScored === 0 ? -1 : 1; // serve toward the scorer's opponent
  const speed = 6 * state.speedMul;
  state.ball.vx = Math.cos(angle) * speed * (Math.random()<0.5?-1:1);
  state.ball.vy = Math.sin(angle) * speed * dirY;
  state.pBottom.x = W/2; state.pTop.x = W/2;
  state.pBottom.targetX=W/2; state.pTop.targetX=W/2;
}

function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

function updatePaddles(dt) {
  // Smooth follow toward target
  const follow = 18 * state.speedMul;
  state.pBottom.x += (state.pBottom.targetX - state.pBottom.x) * Math.min(1, follow*dt);
  state.pTop.x += (state.pTop.targetX - state.pTop.x) * Math.min(1, follow*dt);

  // AI for top paddle if 1P mode
  if (state.onePlayer) {
    // Predict ball x when reaching top
    if (state.ball.vy < 0) {
      // Basic prediction with wall bounces
      let t = (state.ball.y - state.pTop.y) / -state.ball.vy;
      let predictedX = state.ball.x + state.ball.vx * t;
      const w = W - state.ball.r;
      // reflect across vertical walls
      while (predictedX < state.ball.r || predictedX > w) {
        if (predictedX < state.ball.r) predictedX = state.ball.r + (state.ball.r - predictedX);
        if (predictedX > w) predictedX = w - (predictedX - w);
      }
      // Add slight inaccuracy so it's beatable
      predictedX += (Math.random()-0.5)*40;
      state.pTop.targetX = predictedX;
    } else {
      // Return to center
      state.pTop.targetX = W/2;
    }
  }

  // Constrain within field
  state.pBottom.x = clamp(state.pBottom.x, state.pBottom.w/2+6, W - state.pBottom.w/2-6);
  state.pTop.x = clamp(state.pTop.x, state.pTop.w/2+6, W - state.pTop.w/2-6);
}

function updateBall(dt) {
  const b = state.ball;
  b.x += b.vx * dt * 60;
  b.y += b.vy * dt * 60;

  // Walls
  if (b.x - b.r < 4) { b.x = 4 + b.r; b.vx = -b.vx; SFX.wall(); }
  if (b.x + b.r > W-4) { b.x = W-4 - b.r; b.vx = -b.vx; SFX.wall(); }

  // Paddle collisions
  function collidePaddle(p, isBottom) {
    const left = p.x - p.w/2, right = p.x + p.w/2;
    const top = p.y - p.h/2, bottom = p.y + p.h/2;
    if (b.x > left && b.x < right) {
      if (isBottom && b.y + b.r >= top && b.y - b.r <= bottom && b.vy > 0) {
        b.y = top - b.r; b.vy = -Math.abs(b.vy) * 1.02;
        const offset = (b.x - p.x) / (p.w/2); // -1 .. 1
        b.vx += offset * 2.2;
        SFX.hit();
      }
      if (!isBottom && b.y - b.r <= bottom && b.y + b.r >= top && b.vy < 0) {
        b.y = bottom + b.r; b.vy = Math.abs(b.vy) * 1.02;
        const offset = (b.x - p.x) / (p.w/2);
        b.vx += offset * 2.2;
        SFX.hit();
      }
    }
  }
  collidePaddle(state.pBottom, true);
  collidePaddle(state.pTop, false);

  // Scoring
  if (b.y - b.r < 0) {
    // bottom player scores
    state.score[0]++;
    scoreLabel.textContent = `${state.score[0]} : ${state.score[1]}`;
    SFX.score();
    resetRound(false, 0);
  } else if (b.y + b.r > H) {
    // top player scores
    state.score[1]++;
    scoreLabel.textContent = `${state.score[0]} : ${state.score[1]}`;
    SFX.score();
    resetRound(false, 1);
  }
}

function draw() {
  ctx.clearRect(0,0,W,H);
  // field
  ctx.fillStyle = '#0f0f0f';
  ctx.fillRect(0,0,W,H);
  // center line + circle
  ctx.strokeStyle = '#2a2a2a';
  ctx.lineWidth = 2;
  ctx.setLineDash([10,10]);
  ctx.beginPath();
  ctx.moveTo(0, H/2); ctx.lineTo(W, H/2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.arc(W/2, H/2, 60, 0, Math.PI*2);
  ctx.stroke();

  // paddles
  drawPaddle(state.pBottom);
  drawPaddle(state.pTop);

  // ball
  ctx.fillStyle = '#fafafa';
  ctx.beginPath();
  ctx.arc(state.ball.x, state.ball.y, state.ball.r, 0, Math.PI*2);
  ctx.fill();

  // glow
  ctx.shadowBlur = 0;
}

function drawPaddle(p) {
  const grad = ctx.createLinearGradient(p.x - p.w/2, p.y, p.x + p.w/2, p.y);
  grad.addColorStop(0, '#d6e4ff'); grad.addColorStop(1, '#80a7ff');
  ctx.fillStyle = grad;
  roundRect(ctx, p.x - p.w/2, p.y - p.h/2, p.w, p.h, 6);
  ctx.fill();
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x+r, y);
  ctx.arcTo(x+w, y, x+w, y+h, r);
  ctx.arcTo(x+w, y+h, x, y+h, r);
  ctx.arcTo(x, y+h, x, y, r);
  ctx.arcTo(x, y, x+w, y, r);
  ctx.closePath();
}

let last = performance.now();
function loop(ts) {
  if (!state.running || state.paused) { draw(); requestAnimationFrame(loop); return; }
  const dt = Math.min(0.033, (ts - last)/1000) || 0.016;
  last = ts;
  updatePaddles(dt);
  updateBall(dt);
  draw();
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

// Accessibility: keyboard support (desktop)
window.addEventListener('keydown', (e)=>{
  const step = 28;
  if (e.key === 'ArrowLeft') state.pBottom.targetX = Math.max(8, state.pBottom.targetX - step);
  if (e.key === 'ArrowRight') state.pBottom.targetX = Math.min(W-8, state.pBottom.targetX + step);
  if (e.key.toLowerCase() === 'p') btnPause.click();
});

// Ensure internal canvas size matches logic
function syncCanvasSize() {
  // keep logic dimensions fixed; no-op here but could adapt if needed
  // (We keep W,H static to simplify physics.)
}
