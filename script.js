(() => {
  "use strict";

  /** @type {HTMLCanvasElement} */
  const canvas = document.getElementById("game");
  const ctx = canvas.getContext("2d", { alpha: false });

  const elScore = document.getElementById("score");
  const elBest = document.getElementById("best");
  const overlay = document.getElementById("overlay");
  const overlayTitle = document.getElementById("overlayTitle");
  const overlayText = document.getElementById("overlayText");
  const btnStart = document.getElementById("btnStart");
  const btnRestart = document.getElementById("btnRestart");
  const btnToggleGrid = document.getElementById("btnToggleGrid");

  const STORAGE_KEY = "snake.bestScore.v1";

  const state = {
    cell: 20,
    cols: 30,
    rows: 30,
    showGrid: false,
    running: false,
    paused: false,
    gameOver: false,
    lastTickAt: 0,
    stepMs: 120,
    minStepMs: 70,
    score: 0,
    best: 0,
    dir: { x: 1, y: 0 },
    nextDir: { x: 1, y: 0 },
    snake: [],
    food: { x: 0, y: 0 },
  };

  function clamp(n, min, max) {
    return Math.max(min, Math.min(max, n));
  }

  function loadBest() {
    const raw = localStorage.getItem(STORAGE_KEY);
    const num = raw == null ? 0 : Number(raw);
    state.best = Number.isFinite(num) ? Math.max(0, Math.floor(num)) : 0;
    elBest.textContent = String(state.best);
  }

  function saveBest() {
    localStorage.setItem(STORAGE_KEY, String(state.best));
  }

  function setOverlay(visible, title, text) {
    if (visible) overlay.removeAttribute("hidden");
    else overlay.setAttribute("hidden", "hidden");
    if (title != null) overlayTitle.textContent = title;
    if (text != null) overlayText.textContent = text;
  }

  function setScore(next) {
    state.score = next;
    elScore.textContent = String(state.score);
    if (state.score > state.best) {
      state.best = state.score;
      elBest.textContent = String(state.best);
      saveBest();
    }
  }

  function cellPx() {
    const dpr = window.devicePixelRatio || 1;
    const cssW = canvas.width / dpr;
    const cssH = canvas.height / dpr;
    return Math.floor(Math.min(cssW / state.cols, cssH / state.rows));
  }

  function resizeCanvas() {
    const dpr = clamp(window.devicePixelRatio || 1, 1, 2);
    const wrap = canvas.parentElement;
    const rect = wrap.getBoundingClientRect();

    // Square canvas based on available width; keep crisp via DPR scaling.
    const cssSize = clamp(Math.floor(rect.width - 2), 260, 820);
    canvas.style.width = `${cssSize}px`;
    canvas.style.height = `${cssSize}px`;
    canvas.width = Math.floor(cssSize * dpr);
    canvas.height = Math.floor(cssSize * dpr);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.scale(dpr, dpr);
  }

  function randInt(maxExclusive) {
    return Math.floor(Math.random() * maxExclusive);
  }

  function keyOf(p) {
    return `${p.x},${p.y}`;
  }

  function spawnFood() {
    const occupied = new Set(state.snake.map(keyOf));
    let x = 0;
    let y = 0;
    let tries = 0;
    do {
      x = randInt(state.cols);
      y = randInt(state.rows);
      tries++;
    } while (occupied.has(`${x},${y}`) && tries < 10_000);
    state.food = { x, y };
  }

  function resetGame() {
    state.dir = { x: 1, y: 0 };
    state.nextDir = { x: 1, y: 0 };
    state.running = false;
    state.paused = false;
    state.gameOver = false;
    state.lastTickAt = 0;
    state.stepMs = 120;
    setScore(0);

    const startX = Math.floor(state.cols / 2) - 3;
    const startY = Math.floor(state.rows / 2);
    state.snake = [
      { x: startX + 3, y: startY },
      { x: startX + 2, y: startY },
      { x: startX + 1, y: startY },
      { x: startX, y: startY },
    ];
    spawnFood();
    draw();
  }

  function startGame() {
    if (state.gameOver) resetGame();
    state.running = true;
    state.paused = false;
    state.gameOver = false;
    setOverlay(false);
    requestAnimationFrame(loop);
  }

  function pauseToggle() {
    if (!state.running && !state.gameOver) {
      startGame();
      return;
    }
    if (!state.running && state.gameOver) {
      resetGame();
      startGame();
      return;
    }
    state.paused = !state.paused;
    if (state.paused) {
      setOverlay(true, "Paused", "Press Space to continue.");
    } else {
      setOverlay(false);
      requestAnimationFrame(loop);
    }
  }

  function die(reason) {
    state.running = false;
    state.paused = false;
    state.gameOver = true;
    const msg =
      reason === "self"
        ? "You ran into yourself."
        : reason === "wall"
          ? "You hit a wall."
          : "Game over.";
    setOverlay(true, "Game Over", `${msg} Press R to restart.`);
  }

  function canChangeTo(dx, dy) {
    // Prevent reversing into self (e.g. left -> right)
    return !(dx === -state.dir.x && dy === -state.dir.y);
  }

  function setDir(dx, dy) {
    if (!canChangeTo(dx, dy)) return;
    state.nextDir = { x: dx, y: dy };
    if (state.running && !state.paused) {
      // Small input buffering: applying nextDir on next tick.
    }
  }

  function tick() {
    state.dir = state.nextDir;
    const head = state.snake[0];
    const next = { x: head.x + state.dir.x, y: head.y + state.dir.y };

    if (next.x < 0 || next.x >= state.cols || next.y < 0 || next.y >= state.rows) {
      die("wall");
      return;
    }

    // Self collision: allow moving into the tail if it will move away this tick.
    const tail = state.snake[state.snake.length - 1];
    const willGrow = next.x === state.food.x && next.y === state.food.y;
    for (let i = 0; i < state.snake.length; i++) {
      const seg = state.snake[i];
      const isTail = seg.x === tail.x && seg.y === tail.y && i === state.snake.length - 1;
      if (seg.x === next.x && seg.y === next.y) {
        if (!isTail || willGrow) {
          die("self");
          return;
        }
      }
    }

    state.snake.unshift(next);

    if (willGrow) {
      setScore(state.score + 1);
      spawnFood();
      // Speed up a bit as you grow.
      const speedup = state.score <= 10 ? 2 : state.score <= 25 ? 1.5 : 1;
      state.stepMs = Math.max(state.minStepMs, state.stepMs - speedup);
    } else {
      state.snake.pop();
    }
  }

  function drawGrid(cell) {
    ctx.save();
    ctx.globalAlpha = 0.10;
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 1;
    const w = state.cols * cell;
    const h = state.rows * cell;
    for (let x = 0; x <= state.cols; x++) {
      ctx.beginPath();
      ctx.moveTo(x * cell + 0.5, 0);
      ctx.lineTo(x * cell + 0.5, h);
      ctx.stroke();
    }
    for (let y = 0; y <= state.rows; y++) {
      ctx.beginPath();
      ctx.moveTo(0, y * cell + 0.5);
      ctx.lineTo(w, y * cell + 0.5);
      ctx.stroke();
    }
    ctx.restore();
  }

  function roundRect(x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  function drawApple(cell) {
    const r = Math.max(7, Math.floor(cell * 0.34));

    // Soft shadow/glow.
    ctx.save();
    ctx.globalAlpha = 0.35;
    ctx.fillStyle = "rgba(0,0,0,0.55)";
    ctx.beginPath();
    ctx.ellipse(2, r + 6, r * 1.05, r * 0.40, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Apple body (two lobes).
    const body = ctx.createRadialGradient(-r * 0.35, -r * 0.35, 2, 0, 0, r * 1.55);
    body.addColorStop(0, "rgba(255, 255, 255, 0.55)");
    body.addColorStop(0.12, "rgba(255, 140, 140, 0.95)");
    body.addColorStop(0.55, "rgba(225, 40, 60, 0.98)");
    body.addColorStop(1, "rgba(145, 10, 22, 1)");
    ctx.fillStyle = body;
    ctx.strokeStyle = "rgba(255,255,255,0.12)";
    ctx.lineWidth = Math.max(1, Math.floor(cell * 0.06));

    ctx.beginPath();
    ctx.arc(-r * 0.35, 2, r, 0, Math.PI * 2);
    ctx.arc(r * 0.35, 2, r, 0, Math.PI * 2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Top notch.
    ctx.save();
    ctx.globalCompositeOperation = "source-atop";
    ctx.fillStyle = "rgba(0,0,0,0.20)";
    ctx.beginPath();
    ctx.ellipse(0, -r * 0.55, r * 0.65, r * 0.35, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Stem.
    ctx.save();
    ctx.strokeStyle = "rgba(95, 55, 25, 0.95)";
    ctx.lineWidth = Math.max(2, Math.floor(cell * 0.10));
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.95);
    ctx.quadraticCurveTo(r * 0.18, -r * 1.35, r * 0.10, -r * 1.65);
    ctx.stroke();
    ctx.restore();

    // Leaf.
    ctx.save();
    const lg = ctx.createLinearGradient(0, -r * 1.25, r * 1.25, -r * 0.65);
    lg.addColorStop(0, "rgba(90, 210, 120, 0.95)");
    lg.addColorStop(1, "rgba(20, 120, 70, 0.95)");
    ctx.fillStyle = lg;
    ctx.strokeStyle = "rgba(255,255,255,0.10)";
    ctx.lineWidth = Math.max(1, Math.floor(cell * 0.05));
    ctx.beginPath();
    ctx.ellipse(r * 0.55, -r * 1.05, r * 0.55, r * 0.30, -0.55, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Leaf vein.
    ctx.strokeStyle = "rgba(0,0,0,0.18)";
    ctx.lineWidth = Math.max(1, Math.floor(cell * 0.03));
    ctx.beginPath();
    ctx.moveTo(r * 0.15, -r * 1.05);
    ctx.quadraticCurveTo(r * 0.55, -r * 1.15, r * 0.95, -r * 0.95);
    ctx.stroke();
    ctx.restore();

    // Shine.
    ctx.save();
    ctx.globalAlpha = 0.45;
    ctx.fillStyle = "rgba(255,255,255,0.85)";
    ctx.beginPath();
    ctx.ellipse(-r * 0.45, -r * 0.10, r * 0.25, r * 0.55, 0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawSnakeSmooth(cell) {
    if (state.snake.length === 0) return;

    const r = cell * 0.42;
    const points = state.snake.map((s) => ({
      x: s.x * cell + cell / 2,
      y: s.y * cell + cell / 2,
    }));

    // Body stroke.
    const bodyGrad = ctx.createLinearGradient(points[0].x, points[0].y, points[points.length - 1].x, points[points.length - 1].y);
    bodyGrad.addColorStop(0, "rgba(58, 178, 96, 1)");
    bodyGrad.addColorStop(0.55, "rgba(34, 140, 74, 1)");
    bodyGrad.addColorStop(1, "rgba(18, 88, 52, 1)");

    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.lineWidth = r * 2;
    ctx.strokeStyle = bodyGrad;
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i++) {
      const p = points[i];
      ctx.lineTo(p.x, p.y);
    }
    ctx.stroke();

    // Belly highlight.
    ctx.globalAlpha = 0.35;
    ctx.lineWidth = r * 1.15;
    ctx.strokeStyle = "rgba(210, 255, 210, 0.85)";
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y);
    ctx.stroke();
    ctx.restore();

    // Head.
    const head = points[0];
    const neck = points[1] || { x: head.x - state.dir.x * cell, y: head.y - state.dir.y * cell };
    const angle = Math.atan2(head.y - neck.y, head.x - neck.x);

    ctx.save();
    ctx.translate(head.x, head.y);
    ctx.rotate(angle);

    const headR = r * 1.08;
    const headGrad = ctx.createRadialGradient(-headR * 0.35, -headR * 0.35, 2, 0, 0, headR * 1.6);
    headGrad.addColorStop(0, "rgba(120, 245, 150, 1)");
    headGrad.addColorStop(0.55, "rgba(48, 170, 98, 1)");
    headGrad.addColorStop(1, "rgba(18, 88, 52, 1)");

    ctx.fillStyle = headGrad;
    ctx.strokeStyle = "rgba(0,0,0,0.22)";
    ctx.lineWidth = Math.max(1, Math.floor(cell * 0.06));
    ctx.beginPath();
    ctx.ellipse(0, 0, headR * 1.15, headR, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Eyes.
    const eyeX = headR * 0.45;
    const eyeY = -headR * 0.28;
    const eyeR = Math.max(2.2, headR * 0.16);
    ctx.fillStyle = "rgba(240, 255, 240, 0.95)";
    ctx.beginPath();
    ctx.arc(eyeX, eyeY, eyeR, 0, Math.PI * 2);
    ctx.arc(eyeX, -eyeY, eyeR, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "rgba(0,0,0,0.65)";
    ctx.beginPath();
    ctx.arc(eyeX + eyeR * 0.25, eyeY, eyeR * 0.55, 0, Math.PI * 2);
    ctx.arc(eyeX + eyeR * 0.25, -eyeY, eyeR * 0.55, 0, Math.PI * 2);
    ctx.fill();

    // Subtle nostrils.
    ctx.globalAlpha = 0.25;
    ctx.fillStyle = "rgba(0,0,0,0.8)";
    ctx.beginPath();
    ctx.arc(headR * 0.98, -headR * 0.10, Math.max(1.2, headR * 0.06), 0, Math.PI * 2);
    ctx.arc(headR * 0.98, headR * 0.10, Math.max(1.2, headR * 0.06), 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  function draw() {
    const cell = cellPx();
    const w = state.cols * cell;
    const h = state.rows * cell;

    const dpr = window.devicePixelRatio || 1;
    const cssW = Math.floor(canvas.width / dpr);
    const cssH = Math.floor(canvas.height / dpr);

    // Clear with solid to avoid alpha blending over time.
    ctx.fillStyle = "#070A12";
    ctx.fillRect(0, 0, cssW, cssH);

    // Center the board inside the canvas if any extra space exists.
    const ox = Math.floor((cssW - w) / 2);
    const oy = Math.floor((cssH - h) / 2);
    ctx.save();
    ctx.translate(ox, oy);

    // Board background.
    const g = ctx.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, "rgba(110,231,255,0.08)");
    g.addColorStop(1, "rgba(167,139,250,0.06)");
    ctx.fillStyle = "rgba(0,0,0,0.20)";
    roundRect(0, 0, w, h, 16);
    ctx.fill();

    if (state.showGrid) drawGrid(cell);

    // Food.
    const fx = state.food.x * cell;
    const fy = state.food.y * cell;
    ctx.save();
    ctx.translate(fx + cell / 2, fy + cell / 2);
    drawApple(cell);
    ctx.restore();

    // Snake.
    drawSnakeSmooth(cell);

    // Subtle inner border.
    ctx.strokeStyle = "rgba(255,255,255,0.10)";
    ctx.lineWidth = 2;
    roundRect(1, 1, w - 2, h - 2, 16);
    ctx.stroke();

    ctx.restore();
  }

  function loop(ts) {
    if (!state.running || state.paused) return;
    if (!state.lastTickAt) state.lastTickAt = ts;
    const elapsed = ts - state.lastTickAt;

    if (elapsed >= state.stepMs) {
      state.lastTickAt = ts;
      tick();
      draw();
    }
    if (state.running && !state.paused) requestAnimationFrame(loop);
  }

  function onKeyDown(e) {
    const k = e.key.toLowerCase();
    if (k === " " || k === "spacebar") {
      e.preventDefault();
      pauseToggle();
      return;
    }
    if (k === "r") {
      e.preventDefault();
      resetGame();
      startGame();
      return;
    }

    if (k === "arrowup" || k === "w") setDir(0, -1);
    else if (k === "arrowdown" || k === "s") setDir(0, 1);
    else if (k === "arrowleft" || k === "a") setDir(-1, 0);
    else if (k === "arrowright" || k === "d") setDir(1, 0);
  }

  // Touch controls: swipe on canvas.
  function setupSwipe() {
    let startX = 0;
    let startY = 0;
    let active = false;

    function start(ev) {
      const t = ev.changedTouches ? ev.changedTouches[0] : ev;
      startX = t.clientX;
      startY = t.clientY;
      active = true;
    }

    function end(ev) {
      if (!active) return;
      const t = ev.changedTouches ? ev.changedTouches[0] : ev;
      const dx = t.clientX - startX;
      const dy = t.clientY - startY;
      active = false;
      if (Math.abs(dx) < 18 && Math.abs(dy) < 18) return;
      if (Math.abs(dx) > Math.abs(dy)) setDir(dx > 0 ? 1 : -1, 0);
      else setDir(0, dy > 0 ? 1 : -1);
    }

    canvas.addEventListener("touchstart", start, { passive: true });
    canvas.addEventListener("touchend", end, { passive: true });
  }

  function setupDpad() {
    const buttons = document.querySelectorAll("[data-dir],[data-action]");
    for (const btn of buttons) {
      btn.addEventListener("click", () => {
        const dir = btn.getAttribute("data-dir");
        const action = btn.getAttribute("data-action");
        if (action === "pause") {
          pauseToggle();
          return;
        }
        if (dir === "up") setDir(0, -1);
        else if (dir === "down") setDir(0, 1);
        else if (dir === "left") setDir(-1, 0);
        else if (dir === "right") setDir(1, 0);
      });
    }
  }

  function init() {
    loadBest();
    resizeCanvas();
    resetGame();
    setOverlay(true, "Snake", "Eat the food. Don’t hit the walls or yourself.");

    window.addEventListener("resize", () => {
      resizeCanvas();
      draw();
    });
    window.addEventListener("keydown", onKeyDown, { passive: false });

    btnStart.addEventListener("click", () => startGame());
    btnRestart.addEventListener("click", () => {
      resetGame();
      startGame();
    });
    btnToggleGrid.addEventListener("click", () => {
      state.showGrid = !state.showGrid;
      draw();
    });

    setupSwipe();
    setupDpad();
  }

  init();
})();

