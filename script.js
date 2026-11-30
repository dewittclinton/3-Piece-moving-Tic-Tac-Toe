(() => {
  /* =========================================================================
   * WEB AUDIO API SYNTHESIZER (No external audio files required)
   * ========================================================================= */
  class SoundEngine {
    constructor() {
      this.ctx = null;
      this.muted = false;
    }

    init() {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) this.ctx = new AudioCtx();
      }
      if (this.ctx && this.ctx.state === "suspended") {
        this.ctx.resume();
      }
    }

    toggleMute() {
      this.muted = !this.muted;
      if (!this.muted) this.playClick();
      return this.muted;
    }

    playTone({ freq = 440, endFreq = null, type = "sine", duration = 0.1, gain = 0.16, delay = 0 }) {
      if (this.muted) return;
      this.init();
      if (!this.ctx) return;

      const now = this.ctx.currentTime + delay;
      const osc = this.ctx.createOscillator();
      const amp = this.ctx.createGain();

      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      if (endFreq !== null) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
      }

      amp.gain.setValueAtTime(0.0001, now);
      amp.gain.linearRampToValueAtTime(gain, now + 0.012);
      amp.gain.exponentialRampToValueAtTime(0.0001, now + duration);

      osc.connect(amp);
      amp.connect(this.ctx.destination);

      osc.start(now);
      osc.stop(now + duration + 0.02);
    }

    playClick() {
      this.playTone({ freq: 620, endFreq: 860, type: "triangle", duration: 0.065, gain: 0.14 });
    }

    playPlace(player) {
      const base = player === "X" ? 520 : 420;
      this.playTone({ freq: base, endFreq: base * 1.45, type: "sine", duration: 0.12, gain: 0.18 });
    }

    playSlide(player) {
      const start = player === "X" ? 360 : 310;
      this.playTone({ freq: start, endFreq: start * 1.9, type: "triangle", duration: 0.18, gain: 0.16 });
      this.playTone({ freq: start * 1.9, endFreq: start * 2.2, type: "sine", duration: 0.09, gain: 0.13, delay: 0.14 });
    }

    playInvalid() {
      this.playTone({ freq: 190, endFreq: 130, type: "sawtooth", duration: 0.13, gain: 0.11 });
    }

    playWin() {
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((n, idx) => {
        this.playTone({
          freq: n,
          endFreq: n * 1.03,
          type: "triangle",
          duration: idx === notes.length - 1 ? 0.38 : 0.14,
          gain: 0.18,
          delay: idx * 0.1
        });
      });
    }
  }

  const sound = new SoundEngine();

  /* =========================================================================
   * GAME CONSTANTS & STATE
   * ========================================================================= */
  const WIN_LINES = [
    { cells: [0, 1, 2], coords: [30, 50, 270, 50] },
    { cells: [3, 4, 5], coords: [30, 150, 270, 150] },
    { cells: [6, 7, 8], coords: [30, 250, 270, 250] },
    { cells: [0, 3, 6], coords: [50, 30, 50, 270] },
    { cells: [1, 4, 7], coords: [150, 30, 150, 270] },
    { cells: [2, 5, 8], coords: [250, 30, 250, 270] },
    { cells: [0, 4, 8], coords: [35, 35, 265, 265] },
    { cells: [2, 4, 6], coords: [265, 35, 35, 265] }
  ];

  const state = {
    mode: "cpu",         // 'cpu' | 'pvp'
    humanPlayer: "X",    // 'X' | 'O' (used when mode === 'cpu')
    cpuPlayer: "O",
    currentPlayer: "X",
    // Ordered queues of board indices (0..8) from oldest (index 0 => label #1) to newest (index 2 => label #3)
    pieces: {
      X: [],
      O: []
    },
    scores: {
      X: 0,
      O: 0
    },
    turnCount: 0,
    isLocked: false,
    gameOver: false,
    sessionId: 0
  };

  /* =========================================================================
   * DOM ELEMENTS
   * ========================================================================= */
  const homeScreen = document.getElementById("home-screen");
  const gameScreen = document.getElementById("game-screen");
  const modeButtons = document.getElementById("mode-buttons");
  const rolePicker = document.getElementById("role-picker");

  const btnHome = document.getElementById("btn-home");
  const btnRestart = document.getElementById("btn-restart");
  const btnMute = document.getElementById("btn-mute");
  const iconSoundOn = document.getElementById("icon-sound-on");
  const iconSoundOff = document.getElementById("icon-sound-off");

  const btnModeCpu = document.getElementById("btn-mode-cpu");
  const btnModePvp = document.getElementById("btn-mode-pvp");
  const btnPickX = document.getElementById("btn-pick-x");
  const btnPickO = document.getElementById("btn-pick-o");
  const btnCancelPicker = document.getElementById("btn-cancel-picker");

  const pillX = document.getElementById("pill-x");
  const pillO = document.getElementById("pill-o");
  const labelX = document.getElementById("label-x");
  const labelO = document.getElementById("label-o");
  const scoreX = document.getElementById("score-x");
  const scoreO = document.getElementById("score-o");

  const turnDot = document.getElementById("turn-dot");
  const turnTitle = document.getElementById("turn-title");
  const turnSubtitle = document.getElementById("turn-subtitle");

  const boardGrid = document.getElementById("board-grid");
  const winLineSvg = document.getElementById("win-line-svg");
  const winLine = document.getElementById("win-line");

  const winModalBackdrop = document.getElementById("win-modal-backdrop");
  const winBadge = document.getElementById("win-badge");
  const winHeading = document.getElementById("win-heading");
  const winDetail = document.getElementById("win-detail");
  const btnPlayAgain = document.getElementById("btn-play-again");
  const btnModalHome = document.getElementById("btn-modal-home");

  const confettiCanvas = document.getElementById("confetti-canvas");
  const confettiCtx = confettiCanvas.getContext("2d");
  let confettiFrame = null;

  /* =========================================================================
   * INITIALIZE BOARD CELLS
   * ========================================================================= */
  const cellEls = [];
  for (let i = 0; i < 9; i++) {
    const cell = document.createElement("div");
    cell.className = "cell";
    cell.dataset.index = i;
    cell.setAttribute("role", "button");
    cell.setAttribute("aria-label", `Square ${i + 1}`);
    cell.addEventListener("click", () => handleCellClick(i));
    boardGrid.appendChild(cell);
    cellEls.push(cell);
  }

  function createSymbolSVG(player) {
    if (player === "X") {
      return `
        <svg class="symbol-svg x-svg" viewBox="0 0 64 64" fill="none" stroke-width="9" stroke-linecap="round">
          <line x1="14" y1="14" x2="50" y2="50"></line>
          <line x1="50" y1="14" x2="14" y2="50"></line>
        </svg>
      `;
    }
    return `
      <svg class="symbol-svg o-svg" viewBox="0 0 64 64" fill="none" stroke-width="9" stroke-linecap="round">
        <circle cx="32" cy="32" r="19"></circle>
      </svg>
    `;
  }

  /* =========================================================================
   * SCREEN NAVIGATION & MATCH SETUP
   * ========================================================================= */
  function showHomeScreen() {
    state.sessionId++;
    stopConfetti();
    winModalBackdrop.classList.add("hidden");
    gameScreen.classList.add("hidden");
    homeScreen.classList.remove("hidden");
    btnHome.classList.add("hidden");
    btnRestart.classList.add("hidden");
    rolePicker.classList.add("hidden");
    modeButtons.classList.remove("hidden");
  }

  function startNewMode(mode, humanSide = "X") {
    state.mode = mode;
    state.humanPlayer = humanSide;
    state.cpuPlayer = humanSide === "X" ? "O" : "X";
    state.scores = { X: 0, O: 0 };

    if (mode === "cpu") {
      labelX.textContent = humanSide === "X" ? "You (X)" : "CPU (X)";
      labelO.textContent = humanSide === "O" ? "You (O)" : "CPU (O)";
    } else {
      labelX.textContent = "Player X";
      labelO.textContent = "Player O";
    }

    scoreX.textContent = "0";
    scoreO.textContent = "0";

    homeScreen.classList.add("hidden");
    gameScreen.classList.remove("hidden");
    btnHome.classList.remove("hidden");
    btnRestart.classList.remove("hidden");

    resetBoard();
  }

  function resetBoard() {
    state.sessionId++;
    stopConfetti();
    state.pieces = { X: [], O: [] };
    state.currentPlayer = "X";
    state.turnCount = 0;
    state.isLocked = false;
    state.gameOver = false;

    winModalBackdrop.classList.add("hidden");
    winLineSvg.classList.add("hidden");

    renderBoard();
    updateHUD();

    if (state.mode === "cpu" && state.currentPlayer === state.cpuPlayer) {
      scheduleCpuTurn();
    }
  }

  /* =========================================================================
   * RENDER & UI UPDATES
   * ========================================================================= */
  function getOwnerAndAge(cellIndex) {
    for (const p of ["X", "O"]) {
      const idx = state.pieces[p].indexOf(cellIndex);
      if (idx !== -1) {
        return { player: p, ageNumber: idx + 1 }; // 1 = oldest, 3 = newest
      }
    }
    return null;
  }

  function renderBoard(newlyPoppedCell = -1, winningCells = []) {
    const currentQueue = state.pieces[state.currentPlayer];
    const isMovementPhase = currentQueue.length === 3 && !state.gameOver;
    const activeMoverCell = isMovementPhase ? currentQueue[0] : -1;

    for (let i = 0; i < 9; i++) {
      const cell = cellEls[i];
      const info = getOwnerAndAge(i);

      cell.className = "cell";
      cell.innerHTML = "";

      if (info) {
        if (i === activeMoverCell) {
          cell.classList.add("active-mover");
        }
        if (winningCells.includes(i)) {
          cell.classList.add("win-cell");
        }

        const token = document.createElement("div");
        token.className = "piece-token" + (i === newlyPoppedCell ? " spawn" : "");
        token.innerHTML = `
          ${createSymbolSVG(info.player)}
          <span class="age-badge age-${info.ageNumber}">${info.ageNumber}</span>
        `;
        cell.appendChild(token);
      } else if (!state.gameOver) {
        cell.classList.add("empty-target");
        if (isMovementPhase) {
          cell.classList.add("move-dest");
        }
      }
    }
  }

  function updateHUD() {
    const p = state.currentPlayer;
    const queueLen = state.pieces[p].length;

    pillX.classList.toggle("active-x", p === "X");
    pillO.classList.toggle("active-o", p === "O");

    turnDot.className = `turn-dot ${p.toLowerCase()}`;

    let actorName = `Player ${p}'s Turn`;
    if (state.mode === "cpu") {
      actorName = p === state.humanPlayer ? `Your Turn (${p})` : `CPU's Turn (${p})`;
    }
    turnTitle.textContent = actorName;

    if (queueLen < 3) {
      turnSubtitle.innerHTML = `Placement Phase &bull; Place piece <strong>#${queueLen + 1}</strong> of 3`;
    } else {
      turnSubtitle.innerHTML = `Movement Phase &bull; Tap an empty square to move <strong>#1</strong>`;
    }
  }

  /* =========================================================================
   * CORE GAMEPLAY & SLIDING ANIMATION
   * ========================================================================= */
  function handleCellClick(cellIndex) {
    if (state.gameOver || state.isLocked) return;
    if (state.mode === "cpu" && state.currentPlayer === state.cpuPlayer) return;

    const info = getOwnerAndAge(cellIndex);
    if (info !== null) {
      // Occupied cell tapped — give tactile shake + hint sound
      sound.playInvalid();
      const cell = cellEls[cellIndex];
      cell.classList.remove("invalid-shake");
      void cell.offsetWidth;
      cell.classList.add("invalid-shake");
      return;
    }

    executeTurn(cellIndex);
  }

  function executeTurn(targetIndex) {
    const player = state.currentPlayer;
    const queue = state.pieces[player];
    state.turnCount++;

    if (queue.length < 3) {
      // PLACEMENT PHASE
      queue.push(targetIndex);
      sound.playPlace(player);
      renderBoard(targetIndex);
      finalizeTurn(player);
    } else {
      // MOVEMENT PHASE (Slide oldest piece #1 to targetIndex)
      const fromIndex = queue[0];
      state.isLocked = true;
      sound.playSlide(player);

      animateSlidePiece(player, fromIndex, targetIndex, () => {
        queue.shift();
        queue.push(targetIndex);
        state.isLocked = false;
        renderBoard(targetIndex);
        finalizeTurn(player);
      });
    }
  }

  function animateSlidePiece(player, fromIndex, toIndex, onComplete) {
    const currentSession = state.sessionId;
    const fromCell = cellEls[fromIndex];
    const toCell = cellEls[toIndex];
    const gridRect = boardGrid.getBoundingClientRect();
    const fromRect = fromCell.getBoundingClientRect();
    const toRect = toCell.getBoundingClientRect();

    // Hide original token while clone glides across the board
    fromCell.innerHTML = "";
    fromCell.classList.remove("active-mover");

    const clone = document.createElement("div");
    clone.className = "sliding-clone";
    clone.style.width = `${fromRect.width}px`;
    clone.style.height = `${fromRect.height}px`;
    clone.style.left = `${fromRect.left - gridRect.left}px`;
    clone.style.top = `${fromRect.top - gridRect.top}px`;
    clone.innerHTML = `
      ${createSymbolSVG(player)}
      <span class="age-badge age-1">1</span>
    `;
    boardGrid.appendChild(clone);

    const dx = toRect.left - fromRect.left;
    const dy = toRect.top - fromRect.top;

    requestAnimationFrame(() => {
      clone.style.transform = `translate(${dx}px, ${dy}px) scale(1.05)`;
    });

    setTimeout(() => {
      clone.remove();
      if (state.sessionId !== currentSession) return;
      onComplete();
    }, 285);
  }

  function checkWin(piecesArray) {
    if (piecesArray.length < 3) return null;
    for (const line of WIN_LINES) {
      if (line.cells.every(c => piecesArray.includes(c))) {
        return line;
      }
    }
    return null;
  }

  function finalizeTurn(player) {
    const winLineInfo = checkWin(state.pieces[player]);
    if (winLineInfo) {
      handleWin(player, winLineInfo);
      return;
    }

    state.currentPlayer = player === "X" ? "O" : "X";
    renderBoard();
    updateHUD();

    if (state.mode === "cpu" && state.currentPlayer === state.cpuPlayer) {
      scheduleCpuTurn();
    }
  }

  function handleWin(winner, winLineInfo) {
    state.gameOver = true;
    state.scores[winner]++;
    scoreX.textContent = String(state.scores.X);
    scoreO.textContent = String(state.scores.O);

    renderBoard(-1, winLineInfo.cells);

    // Draw glowing SVG strike line
    const [x1, y1, x2, y2] = winLineInfo.coords;
    winLine.setAttribute("x1", x1);
    winLine.setAttribute("y1", y1);
    winLine.setAttribute("x2", x2);
    winLine.setAttribute("y2", y2);
    winLine.setAttribute("stroke", winner === "X" ? "var(--x-color)" : "var(--o-color)");
    winLineSvg.classList.remove("hidden");

    sound.playWin();
    startConfetti(winner);

    const currentSession = state.sessionId;
    setTimeout(() => {
      if (state.sessionId !== currentSession) return;
      showWinModal(winner);
    }, 650);
  }

  function showWinModal(winner) {
    winBadge.textContent = winner;
    winBadge.style.color = winner === "X" ? "var(--x-color)" : "var(--o-color)";
    winBadge.style.borderColor = winner === "X" ? "var(--x-color)" : "var(--o-color)";

    if (state.mode === "cpu") {
      const humanWon = winner === state.humanPlayer;
      winHeading.textContent = humanWon ? "Victory! You Win!" : "CPU Wins!";
    } else {
      winHeading.textContent = `Player ${winner} Wins!`;
    }

    winDetail.textContent = `3-in-a-row completed in ${state.turnCount} turns`;
    winModalBackdrop.classList.remove("hidden");
  }

  /* =========================================================================
   * SMART CPU AI (Minimax with Alpha-Beta Pruning modeling FIFO 3-Piece Queues)
   * ========================================================================= */
  function scheduleCpuTurn() {
    state.isLocked = true;
    const currentSession = state.sessionId;

    setTimeout(() => {
      if (state.sessionId !== currentSession || state.gameOver) return;
      state.isLocked = false;
      const bestCell = computeBestCpuMove();
      if (bestCell !== null) {
        executeTurn(bestCell);
      }
    }, 480);
  }

  function getEmptySquares(xQueue, oQueue) {
    const empty = [];
    for (let i = 0; i < 9; i++) {
      if (!xQueue.includes(i) && !oQueue.includes(i)) {
        empty.push(i);
      }
    }
    return empty;
  }

  function applySimulatedMove(queue, targetCell) {
    if (queue.length < 3) {
      return [...queue, targetCell];
    }
    return [queue[1], queue[2], targetCell];
  }

  function isWinningQueue(queue) {
    if (queue.length < 3) return false;
    for (const line of WIN_LINES) {
      if (line.cells.every(c => queue.includes(c))) return true;
    }
    return false;
  }

  function evaluateHeuristic(cpuQueue, humanQueue) {
    let score = 0;
    // Center control bonus (especially for newer pieces that won't expire next turn)
    const cpuCenterIdx = cpuQueue.indexOf(4);
    if (cpuCenterIdx !== -1) score += (cpuCenterIdx + 1) * 4;

    const humanCenterIdx = humanQueue.indexOf(4);
    if (humanCenterIdx !== -1) score -= (humanCenterIdx + 1) * 4;

    // Evaluate active pieces (pieces that remain on board after the next move: index 1 and 2 when length === 3)
    const cpuActive = cpuQueue.length === 3 ? [cpuQueue[1], cpuQueue[2]] : cpuQueue;
    const humanActive = humanQueue.length === 3 ? [humanQueue[1], humanQueue[2]] : humanQueue;

    for (const line of WIN_LINES) {
      const cpuCount = line.cells.filter(c => cpuActive.includes(c)).length;
      const humanCount = line.cells.filter(c => humanActive.includes(c)).length;
      if (cpuCount === 2 && humanCount === 0) score += 14;
      if (humanCount === 2 && cpuCount === 0) score -= 14;
    }

    return score;
  }

  function minimax(xQueue, oQueue, depth, isMaximizing, alpha, beta, cpuSide) {
    const humanSide = cpuSide === "X" ? "O" : "X";
    const cpuQueue = cpuSide === "X" ? xQueue : oQueue;
    const humanQueue = humanSide === "X" ? xQueue : oQueue;

    if (isWinningQueue(cpuQueue)) return 100 + depth * 10;
    if (isWinningQueue(humanQueue)) return -100 - depth * 10;
    if (depth === 0) return evaluateHeuristic(cpuQueue, humanQueue);

    const empty = getEmptySquares(xQueue, oQueue);

    if (isMaximizing) {
      let maxEval = -Infinity;
      for (const cell of empty) {
        const nextX = cpuSide === "X" ? applySimulatedMove(xQueue, cell) : xQueue;
        const nextO = cpuSide === "O" ? applySimulatedMove(oQueue, cell) : oQueue;
        const score = minimax(nextX, nextO, depth - 1, false, alpha, beta, cpuSide);
        maxEval = Math.max(maxEval, score);
        alpha = Math.max(alpha, score);
        if (beta <= alpha) break;
      }
      return maxEval;
    } else {
      let minEval = Infinity;
      for (const cell of empty) {
        const nextX = humanSide === "X" ? applySimulatedMove(xQueue, cell) : xQueue;
        const nextO = humanSide === "O" ? applySimulatedMove(oQueue, cell) : oQueue;
        const score = minimax(nextX, nextO, depth - 1, true, alpha, beta, cpuSide);
        minEval = Math.min(minEval, score);
        beta = Math.min(beta, score);
        if (beta <= alpha) break;
      }
      return minEval;
    }
  }

  function computeBestCpuMove() {
    const cpuSide = state.cpuPlayer;
    const xQueue = [...state.pieces.X];
    const oQueue = [...state.pieces.O];
    const empty = getEmptySquares(xQueue, oQueue);
    if (empty.length === 0) return null;

    // Opening turn shortcut for crisp feel
    if (xQueue.length === 0 && oQueue.length === 0) {
      const openings = [4, 0, 2, 6, 8];
      return openings[Math.floor(Math.random() * openings.length)];
    }

    const searchDepth = 6;
    let bestScore = -Infinity;
    let bestMoves = [];

    for (const cell of empty) {
      const nextX = cpuSide === "X" ? applySimulatedMove(xQueue, cell) : xQueue;
      const nextO = cpuSide === "O" ? applySimulatedMove(oQueue, cell) : oQueue;
      const score = minimax(nextX, nextO, searchDepth - 1, false, -Infinity, Infinity, cpuSide);

      if (score > bestScore) {
        bestScore = score;
        bestMoves = [cell];
      } else if (score === bestScore) {
        bestMoves.push(cell);
      }
    }

    return bestMoves[Math.floor(Math.random() * bestMoves.length)];
  }

  /* =========================================================================
   * CELEBRATORY CONFETTI PARTICLE SYSTEM
   * ========================================================================= */
  function startConfetti(winner) {
    stopConfetti();
    const rect = confettiCanvas.getBoundingClientRect();
    confettiCanvas.width = rect.width;
    confettiCanvas.height = rect.height;

    const palette = winner === "X"
      ? ["#00f2fe", "#ffd166", "#ffffff", "#7b61ff"]
      : ["#ff4b8b", "#ffd166", "#ffffff", "#b829ff"];

    const particles = Array.from({ length: 55 }, () => ({
      x: Math.random() * confettiCanvas.width,
      y: -20 - Math.random() * 140,
      w: 6 + Math.random() * 6,
      h: 8 + Math.random() * 8,
      vx: (Math.random() - 0.5) * 3.2,
      vy: 2.4 + Math.random() * 3.6,
      rot: Math.random() * Math.PI * 2,
      vRot: (Math.random() - 0.5) * 0.16,
      color: palette[Math.floor(Math.random() * palette.length)]
    }));

    function renderConfetti() {
      confettiCtx.clearRect(0, 0, confettiCanvas.width, confettiCanvas.height);
      let active = 0;

      for (const p of particles) {
        p.x += p.vx;
        p.y += p.vy;
        p.rot += p.vRot;

        if (p.y < confettiCanvas.height + 25) {
          active++;
          confettiCtx.save();
          confettiCtx.translate(p.x, p.y);
          confettiCtx.rotate(p.rot);
          confettiCtx.fillStyle = p.color;
          confettiCtx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
          confettiCtx.restore();
        }
      }

      if (active > 0) {
        confettiFrame = requestAnimationFrame(renderConfetti);
      }
    }

    confettiFrame = requestAnimationFrame(renderConfetti);
  }

  function stopConfetti() {
    if (confettiFrame) {
      cancelAnimationFrame(confettiFrame);
      confettiFrame = null;
    }
    confettiCtx.clearRect(0, 0, confettiCanvas.width, confettiCanvas.height);
  }

  /* =========================================================================
   * EVENT LISTENERS
   * ========================================================================= */
  btnMute.addEventListener("click", () => {
    const isMuted = sound.toggleMute();
    iconSoundOn.classList.toggle("hidden", isMuted);
    iconSoundOff.classList.toggle("hidden", !isMuted);
  });

  btnModeCpu.addEventListener("click", () => {
    sound.playClick();
    modeButtons.classList.add("hidden");
    rolePicker.classList.remove("hidden");
  });

  btnCancelPicker.addEventListener("click", () => {
    sound.playClick();
    rolePicker.classList.add("hidden");
    modeButtons.classList.remove("hidden");
  });

  btnPickX.addEventListener("click", () => {
    sound.playClick();
    startNewMode("cpu", "X");
  });

  btnPickO.addEventListener("click", () => {
    sound.playClick();
    startNewMode("cpu", "O");
  });

  btnModePvp.addEventListener("click", () => {
    sound.playClick();
    startNewMode("pvp", "X");
  });

  btnHome.addEventListener("click", () => {
    sound.playClick();
    showHomeScreen();
  });

  btnRestart.addEventListener("click", () => {
    sound.playClick();
    resetBoard();
  });

  btnPlayAgain.addEventListener("click", () => {
    sound.playClick();
    resetBoard();
  });

  btnModalHome.addEventListener("click", () => {
    sound.playClick();
    showHomeScreen();
  });
})();
