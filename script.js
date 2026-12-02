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
    { cells: [0, 1, 2] },
    { cells: [3, 4, 5] },
    { cells: [6, 7, 8] },
    { cells: [0, 3, 6] },
    { cells: [1, 4, 7] },
    { cells: [2, 5, 8] },
    { cells: [0, 4, 8] },
    { cells: [2, 4, 6] }
  ];

  const state = {
    mode: "cpu",            // 'cpu' | 'pvp'
    difficulty: "medium",   // 'easy' | 'medium' | 'hard'
    humanPlayer: "X",       // 'X' | 'O' (used when mode === 'cpu')
    cpuPlayer: "O",
    startingPlayer: "X",    // Alternates 'X' <-> 'O' after every completed game
    currentPlayer: "X",
    pieces: { X: [], O: [] },
    scores: { X: 0, O: 0 },
    turnCount: 0,
    isLocked: false,
    gameOver: false,
    sessionId: 0,
    // Single last-game replay storage (no archive of older games)
    currentGameRecording: null,
    lastGameRecord: null,
    replay: {
      active: false,
      stepIndex: 0,
      playing: false,
      timerId: null
    }
  };

  /* =========================================================================
   * DOM ELEMENTS
   * ========================================================================= */
  const versionBadge = document.getElementById("version-badge");
  const homeScreen = document.getElementById("home-screen");
  const gameScreen = document.getElementById("game-screen");
  const modeButtons = document.getElementById("mode-buttons");
  const rolePicker = document.getElementById("role-picker");
  const diffButtons = document.querySelectorAll(".diff-btn");

  const btnHome = document.getElementById("btn-home");
  const btnRestart = document.getElementById("btn-restart");
  const btnMute = document.getElementById("btn-mute");
  const iconSoundOn = document.getElementById("icon-sound-on");
  const iconSoundOff = document.getElementById("icon-sound-off");

  const btnModeCpu = document.getElementById("btn-mode-cpu");
  const btnModePvp = document.getElementById("btn-mode-pvp");
  const btnModeReplay = document.getElementById("btn-mode-replay");
  const replayBtnSub = document.getElementById("replay-btn-sub");

  const btnPickX = document.getElementById("btn-pick-x");
  const btnPickO = document.getElementById("btn-pick-o");
  const btnCancelPicker = document.getElementById("btn-cancel-picker");

  const pillX = document.getElementById("pill-x");
  const pillO = document.getElementById("pill-o");
  const labelX = document.getElementById("label-x");
  const labelO = document.getElementById("label-o");
  const scoreX = document.getElementById("score-x");
  const scoreO = document.getElementById("score-o");
  const modeTag = document.getElementById("mode-tag");
  const liveTurnCount = document.getElementById("live-turn-count");

  const turnDot = document.getElementById("turn-dot");
  const turnTitle = document.getElementById("turn-title");
  const turnSubtitle = document.getElementById("turn-subtitle");

  const boardGrid = document.getElementById("board-grid");
  const winLineSvg = document.getElementById("win-line-svg");
  const winLine = document.getElementById("win-line");

  const legendBar = document.getElementById("legend-bar");
  const finalBoardBar = document.getElementById("final-board-bar");
  const replayControlsBar = document.getElementById("replay-controls-bar");

  const btnFinalToReplay = document.getElementById("btn-final-to-replay");
  const btnFinalPlayAgain = document.getElementById("btn-final-play-again");

  const btnRepStart = document.getElementById("btn-rep-start");
  const btnRepPrev = document.getElementById("btn-rep-prev");
  const btnRepPlay = document.getElementById("btn-rep-play");
  const btnRepNext = document.getElementById("btn-rep-next");
  const btnRepEnd = document.getElementById("btn-rep-end");
  const btnRepContinue = document.getElementById("btn-rep-continue");

  const winModalBackdrop = document.getElementById("win-modal-backdrop");
  const winBadge = document.getElementById("win-badge");
  const winHeading = document.getElementById("win-heading");
  const winDetail = document.getElementById("win-detail");
  const winNextStarter = document.getElementById("win-next-starter");
  const btnPlayAgain = document.getElementById("btn-play-again");
  const btnViewBoard = document.getElementById("btn-view-board");
  const btnModalReplay = document.getElementById("btn-modal-replay");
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
   * DYNAMIC CENTER-ALIGNED WINNING STRIKE LINE
   * ========================================================================= */
  function drawCenteredWinLine(winCells, winner) {
    const gridRect = boardGrid.getBoundingClientRect();
    if (gridRect.width === 0 || gridRect.height === 0) return;

    const firstCellRect = cellEls[winCells[0]].getBoundingClientRect();
    const lastCellRect = cellEls[winCells[2]].getBoundingClientRect();

    const cx1 = firstCellRect.left - gridRect.left + firstCellRect.width / 2;
    const cy1 = firstCellRect.top - gridRect.top + firstCellRect.height / 2;
    const cx2 = lastCellRect.left - gridRect.left + lastCellRect.width / 2;
    const cy2 = lastCellRect.top - gridRect.top + lastCellRect.height / 2;

    const dx = cx2 - cx1;
    const dy = cy2 - cy1;
    const len = Math.hypot(dx, dy) || 1;
    const extend = firstCellRect.width * 0.25;

    const x1 = cx1 - (dx / len) * extend;
    const y1 = cy1 - (dy / len) * extend;
    const x2 = cx2 + (dx / len) * extend;
    const y2 = cy2 + (dy / len) * extend;

    winLineSvg.setAttribute("viewBox", `0 0 ${gridRect.width} ${gridRect.height}`);
    winLine.setAttribute("x1", x1.toFixed(1));
    winLine.setAttribute("y1", y1.toFixed(1));
    winLine.setAttribute("x2", x2.toFixed(1));
    winLine.setAttribute("y2", y2.toFixed(1));

    const colorVar = winner === "X" ? "var(--x-color)" : "var(--o-color)";
    winLine.setAttribute("stroke", colorVar);
    winLine.style.color = colorVar;
    winLineSvg.classList.remove("hidden");
  }

  /* =========================================================================
   * SCREEN NAVIGATION & MATCH SETUP
   * ========================================================================= */
  function updateModeLabelsAndTag() {
    if (state.mode === "cpu") {
      labelX.textContent = state.humanPlayer === "X" ? "You (X)" : "CPU (X)";
      labelO.textContent = state.humanPlayer === "O" ? "You (O)" : "CPU (O)";
      modeTag.textContent = `CPU • ${state.difficulty.toUpperCase()}`;
    } else {
      labelX.textContent = "Player X";
      labelO.textContent = "Player O";
      modeTag.textContent = "2 PLAYERS";
    }
    scoreX.textContent = String(state.scores.X);
    scoreO.textContent = String(state.scores.O);
  }

  function showHomeScreen() {
    state.sessionId++;
    stopReplayTimer();
    stopConfetti();
    state.replay.active = false;

    winModalBackdrop.classList.add("hidden");
    gameScreen.classList.add("hidden");
    homeScreen.classList.remove("hidden");

    versionBadge.classList.remove("hidden");
    btnHome.classList.add("hidden");
    btnRestart.classList.add("hidden");

    rolePicker.classList.add("hidden");
    modeButtons.classList.remove("hidden");
    updateHomeReplayButton();
  }

  function updateHomeReplayButton() {
    if (state.lastGameRecord) {
      btnModeReplay.disabled = false;
      const rec = state.lastGameRecord;
      replayBtnSub.textContent = `${rec.summary} (${rec.moves.length} turns) • Tap to watch`;
    } else {
      btnModeReplay.disabled = true;
      replayBtnSub.textContent = "Finish a match to unlock replay";
    }
  }

  function startNewMode(mode, humanSide = "X") {
    state.mode = mode;
    state.replay.active = false;
    state.humanPlayer = humanSide;
    state.cpuPlayer = humanSide === "X" ? "O" : "X";
    state.scores = { X: 0, O: 0 };
    state.startingPlayer = "X";

    updateModeLabelsAndTag();

    versionBadge.classList.add("hidden");
    homeScreen.classList.add("hidden");
    gameScreen.classList.remove("hidden");
    btnHome.classList.remove("hidden");
    btnRestart.classList.remove("hidden");

    startMatchRound(false);
  }

  function continueMatchFromReplayOrPostGame() {
    // If continuing after a replay, restore the match settings & scoreboard from the recorded match
    if (state.replay.active && state.lastGameRecord) {
      const rec = state.lastGameRecord;
      state.mode = rec.mode;
      state.difficulty = rec.difficulty;
      state.humanPlayer = rec.humanPlayer;
      state.cpuPlayer = rec.cpuPlayer;
      state.startingPlayer = rec.startingPlayer;
      state.scores = { ...rec.scoresAfter };
    }
    updateModeLabelsAndTag();
    startMatchRound(true); // Alternate who goes first for the next round
  }

  function startMatchRound(alternateStarter = false) {
    state.sessionId++;
    stopReplayTimer();
    stopConfetti();
    state.replay.active = false;

    if (alternateStarter) {
      state.startingPlayer = state.startingPlayer === "X" ? "O" : "X";
    }

    updateModeLabelsAndTag();

    state.pieces = { X: [], O: [] };
    state.currentPlayer = state.startingPlayer;
    state.turnCount = 0;
    state.isLocked = false;
    state.gameOver = false;

    // Initialize recording for this match
    state.currentGameRecording = {
      mode: state.mode,
      difficulty: state.difficulty,
      humanPlayer: state.humanPlayer,
      cpuPlayer: state.cpuPlayer,
      startingPlayer: state.startingPlayer,
      labelX: labelX.textContent,
      labelO: labelO.textContent,
      moves: [],
      winner: null,
      winCells: [],
      summary: "",
      scoresAfter: { ...state.scores }
    };

    winModalBackdrop.classList.add("hidden");
    winLineSvg.classList.add("hidden");
    finalBoardBar.classList.add("hidden");
    replayControlsBar.classList.add("hidden");
    legendBar.classList.remove("hidden");
    btnRestart.classList.remove("hidden");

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
        return { player: p, ageNumber: idx + 1 };
      }
    }
    return null;
  }

  function renderBoard(newlyPoppedCell = -1, winningCells = []) {
    const currentQueue = state.pieces[state.currentPlayer];
    const isInteractive = !state.gameOver && !state.replay.active;
    const isMovementPhase = currentQueue.length === 3 && isInteractive;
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
      } else if (isInteractive) {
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

    const displayTurn = state.gameOver ? state.turnCount : state.turnCount + 1;
    liveTurnCount.textContent = String(displayTurn);

    turnDot.className = `turn-dot ${p.toLowerCase()}`;

    let actorName = `Player ${p}'s Turn`;
    if (state.mode === "cpu") {
      actorName = p === state.humanPlayer ? `Your Turn (${p})` : `CPU's Turn (${p})`;
    }
    if (state.turnCount === 0) {
      actorName += " (Starts Round)";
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
    if (state.gameOver || state.isLocked || state.replay.active) return;
    if (state.mode === "cpu" && state.currentPlayer === state.cpuPlayer) return;

    const info = getOwnerAndAge(cellIndex);
    if (info !== null) {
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
      recordMoveStep({
        player,
        type: "place",
        from: null,
        to: targetIndex
      });
      sound.playPlace(player);
      renderBoard(targetIndex);
      finalizeTurn(player);
    } else {
      // MOVEMENT PHASE
      const fromIndex = queue[0];
      state.isLocked = true;
      sound.playSlide(player);

      animateSlidePiece(player, fromIndex, targetIndex, () => {
        queue.shift();
        queue.push(targetIndex);
        recordMoveStep({
          player,
          type: "move",
          from: fromIndex,
          to: targetIndex
        });
        state.isLocked = false;
        renderBoard(targetIndex);
        finalizeTurn(player);
      });
    }
  }

  function recordMoveStep(moveInfo) {
    if (!state.currentGameRecording) return;
    state.currentGameRecording.moves.push({
      ...moveInfo,
      turnNumber: state.turnCount,
      snapshot: {
        X: [...state.pieces.X],
        O: [...state.pieces.O]
      }
    });
  }

  function animateSlidePiece(player, fromIndex, toIndex, onComplete) {
    const currentSession = state.sessionId;
    const fromCell = cellEls[fromIndex];
    const toCell = cellEls[toIndex];
    const gridRect = boardGrid.getBoundingClientRect();
    const fromRect = fromCell.getBoundingClientRect();
    const toRect = toCell.getBoundingClientRect();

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
    }, 265);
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
    liveTurnCount.textContent = String(state.turnCount);

    let winnerLabel = `Player ${winner} Won`;
    if (state.mode === "cpu") {
      winnerLabel = winner === state.humanPlayer ? `You (${winner}) Won` : `CPU (${winner}) Won`;
    }

    // Save ONLY the single last completed game (including current scoreboard)
    if (state.currentGameRecording) {
      state.currentGameRecording.winner = winner;
      state.currentGameRecording.winCells = [...winLineInfo.cells];
      state.currentGameRecording.summary = winnerLabel;
      state.currentGameRecording.scoresAfter = { ...state.scores };
      state.lastGameRecord = state.currentGameRecording;
    }

    turnDot.className = `turn-dot ${winner.toLowerCase()}`;
    turnTitle.textContent = `${winnerLabel} in ${state.turnCount} Turns!`;
    turnSubtitle.textContent = "Final Board • Replay moves or start the next round below";

    renderBoard(-1, winLineInfo.cells);
    drawCenteredWinLine(winLineInfo.cells, winner);

    sound.playWin();
    startConfetti(winner);

    const currentSession = state.sessionId;
    setTimeout(() => {
      if (state.sessionId !== currentSession) return;
      showWinModal(winner);
    }, 620);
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

    const nextStarter = state.startingPlayer === "X" ? "O" : "X";
    let nextStarterDesc = `Alternating Start: ${nextStarter} goes first next round`;
    if (state.mode === "cpu") {
      const who = nextStarter === state.humanPlayer ? `You (${nextStarter})` : `CPU (${nextStarter})`;
      nextStarterDesc = `Next Round Starter: ${who}`;
    }
    winNextStarter.textContent = nextStarterDesc;

    winModalBackdrop.classList.remove("hidden");
  }

  /* =========================================================================
   * REPLAY LAST GAME MODE & FINAL BOARD VIEW
   * ========================================================================= */
  function viewFinalBoard() {
    stopConfetti();
    winModalBackdrop.classList.add("hidden");
    legendBar.classList.add("hidden");
    replayControlsBar.classList.add("hidden");
    finalBoardBar.classList.remove("hidden");
  }

  function startReplayMode() {
    if (!state.lastGameRecord) return;
    state.sessionId++;
    stopConfetti();
    stopReplayTimer();

    const rec = state.lastGameRecord;
    state.replay.active = true;
    state.replay.stepIndex = 0;
    state.replay.playing = false;

    winModalBackdrop.classList.add("hidden");
    versionBadge.classList.add("hidden");
    homeScreen.classList.add("hidden");
    gameScreen.classList.remove("hidden");

    // Keep BOTH Home and Next Round (btnRestart) accessible so you never lose your match
    btnHome.classList.remove("hidden");
    btnRestart.classList.remove("hidden");

    legendBar.classList.add("hidden");
    finalBoardBar.classList.add("hidden");
    replayControlsBar.classList.remove("hidden");

    labelX.textContent = rec.labelX;
    labelO.textContent = rec.labelO;
    scoreX.textContent = String(rec.scoresAfter.X);
    scoreO.textContent = String(rec.scoresAfter.O);
    modeTag.textContent = "REPLAY";

    applyReplayStep(0, false);
    toggleReplayAutoPlay(true);
  }

  function stopReplayTimer() {
    if (state.replay.timerId) {
      clearTimeout(state.replay.timerId);
      state.replay.timerId = null;
    }
    state.replay.playing = false;
    btnRepPlay.innerHTML = "&#9654;";
  }

  function toggleReplayAutoPlay(forceStart = null) {
    if (!state.lastGameRecord) return;
    const total = state.lastGameRecord.moves.length;
    const shouldPlay = forceStart !== null ? forceStart : !state.replay.playing;

    if (!shouldPlay) {
      stopReplayTimer();
      return;
    }

    if (state.replay.stepIndex >= total) {
      applyReplayStep(0, false);
    }

    state.replay.playing = true;
    btnRepPlay.innerHTML = "&#10074;&#10074;";
    scheduleNextReplayTick();
  }

  function scheduleNextReplayTick() {
    if (!state.replay.playing || !state.lastGameRecord) return;
    const total = state.lastGameRecord.moves.length;

    state.replay.timerId = setTimeout(() => {
      if (!state.replay.playing || !state.replay.active) return;
      if (state.replay.stepIndex < total) {
        applyReplayStep(state.replay.stepIndex + 1, true);
        if (state.replay.stepIndex < total) {
          scheduleNextReplayTick();
        } else {
          stopReplayTimer();
        }
      } else {
        stopReplayTimer();
      }
    }, 850);
  }

  function applyReplayStep(targetStep, animate = false) {
    if (!state.lastGameRecord) return;
    const rec = state.lastGameRecord;
    const total = rec.moves.length;
    const clamped = Math.max(0, Math.min(total, targetStep));
    state.replay.stepIndex = clamped;

    winLineSvg.classList.add("hidden");

    if (clamped === 0) {
      state.pieces = { X: [], O: [] };
      state.currentPlayer = rec.startingPlayer;
      liveTurnCount.textContent = `0/${total}`;
      turnDot.className = `turn-dot ${rec.startingPlayer.toLowerCase()}`;
      turnTitle.textContent = `Replay Ready • ${rec.startingPlayer} Started`;
      turnSubtitle.textContent = "Step through moves or tap Next Round to continue match";
      renderBoard();
      updateReplayButtons();
      return;
    }

    const move = rec.moves[clamped - 1];
    const prevSnapshot = clamped >= 2 ? rec.moves[clamped - 2].snapshot : { X: [], O: [] };
    const isFinalStep = clamped === total;

    liveTurnCount.textContent = `${clamped}/${total}`;
    turnDot.className = `turn-dot ${move.player.toLowerCase()}`;
    pillX.classList.toggle("active-x", move.player === "X");
    pillO.classList.toggle("active-o", move.player === "O");

    const finishRender = () => {
      state.pieces = {
        X: [...move.snapshot.X],
        O: [...move.snapshot.O]
      };

      if (isFinalStep) {
        turnTitle.textContent = `Final Board • ${rec.summary}!`;
        turnSubtitle.textContent = `Turn ${clamped} of ${total} • Tap Next Round to keep playing`;
        renderBoard(move.to, rec.winCells);
        drawCenteredWinLine(rec.winCells, rec.winner);
        if (animate) sound.playWin();
      } else {
        const actionDesc = move.type === "place"
          ? `Placed piece on square ${move.to + 1}`
          : `Moved #1 from square ${move.from + 1} &rarr; ${move.to + 1}`;
        turnTitle.textContent = `Turn ${clamped}: Player ${move.player}`;
        turnSubtitle.innerHTML = actionDesc;
        renderBoard(move.to);
      }
      updateReplayButtons();
    };

    if (animate && move.type === "move") {
      state.pieces = {
        X: [...prevSnapshot.X],
        O: [...prevSnapshot.O]
      };
      renderBoard();
      sound.playSlide(move.player);
      animateSlidePiece(move.player, move.from, move.to, finishRender);
    } else {
      if (animate) sound.playPlace(move.player);
      finishRender();
    }
  }

  function updateReplayButtons() {
    if (!state.lastGameRecord) return;
    const total = state.lastGameRecord.moves.length;
    const cur = state.replay.stepIndex;
    btnRepStart.disabled = cur === 0;
    btnRepPrev.disabled = cur === 0;
    btnRepNext.disabled = cur >= total;
    btnRepEnd.disabled = cur >= total;
  }

  /* =========================================================================
   * CPU AI WITH EASY, MEDIUM, AND HARD DIFFICULTIES
   * ========================================================================= */
  function scheduleCpuTurn() {
    state.isLocked = true;
    const currentSession = state.sessionId;

    setTimeout(() => {
      if (state.sessionId !== currentSession || state.gameOver || state.replay.active) return;
      state.isLocked = false;
      const bestCell = computeCpuMoveByDifficulty();
      if (bestCell !== null) {
        executeTurn(bestCell);
      }
    }, 450);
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
    const cpuCenterIdx = cpuQueue.indexOf(4);
    if (cpuCenterIdx !== -1) score += (cpuCenterIdx + 1) * 4;

    const humanCenterIdx = humanQueue.indexOf(4);
    if (humanCenterIdx !== -1) score -= (humanCenterIdx + 1) * 4;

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

  function computeBestMinimaxMove(searchDepth) {
    const cpuSide = state.cpuPlayer;
    const xQueue = [...state.pieces.X];
    const oQueue = [...state.pieces.O];
    const empty = getEmptySquares(xQueue, oQueue);
    if (empty.length === 0) return null;

    if (xQueue.length === 0 && oQueue.length === 0) {
      const openings = [4, 0, 2, 6, 8];
      return openings[Math.floor(Math.random() * openings.length)];
    }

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

  function computeCpuMoveByDifficulty() {
    const xQueue = [...state.pieces.X];
    const oQueue = [...state.pieces.O];
    const empty = getEmptySquares(xQueue, oQueue);
    if (empty.length === 0) return null;

    if (state.difficulty === "easy") {
      if (Math.random() < 0.75) {
        return empty[Math.floor(Math.random() * empty.length)];
      }
      return computeBestMinimaxMove(1);
    }

    if (state.difficulty === "medium") {
      if (Math.random() < 0.3) {
        return empty[Math.floor(Math.random() * empty.length)];
      }
      return computeBestMinimaxMove(2);
    }

    return computeBestMinimaxMove(6);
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

  diffButtons.forEach(btn => {
    btn.addEventListener("click", () => {
      sound.playClick();
      diffButtons.forEach(b => b.classList.remove("active"));
      btn.classList.add("active");
      state.difficulty = btn.dataset.diff;
    });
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

  btnModeReplay.addEventListener("click", () => {
    if (!state.lastGameRecord) return;
    sound.playClick();
    startReplayMode();
  });

  btnHome.addEventListener("click", () => {
    sound.playClick();
    showHomeScreen();
  });

  btnRestart.addEventListener("click", () => {
    sound.playClick();
    if (state.replay.active || state.gameOver) {
      continueMatchFromReplayOrPostGame();
    } else {
      // Mid-round restart keeps the current round's starting player
      startMatchRound(false);
    }
  });

  btnPlayAgain.addEventListener("click", () => {
    sound.playClick();
    continueMatchFromReplayOrPostGame();
  });

  btnFinalPlayAgain.addEventListener("click", () => {
    sound.playClick();
    continueMatchFromReplayOrPostGame();
  });

  btnRepContinue.addEventListener("click", () => {
    sound.playClick();
    continueMatchFromReplayOrPostGame();
  });

  btnViewBoard.addEventListener("click", () => {
    sound.playClick();
    viewFinalBoard();
  });

  btnModalReplay.addEventListener("click", () => {
    sound.playClick();
    startReplayMode();
  });

  btnFinalToReplay.addEventListener("click", () => {
    sound.playClick();
    startReplayMode();
  });

  btnModalHome.addEventListener("click", () => {
    sound.playClick();
    showHomeScreen();
  });

  // Replay control bar buttons
  btnRepStart.addEventListener("click", () => {
    sound.playClick();
    stopReplayTimer();
    applyReplayStep(0, false);
  });

  btnRepPrev.addEventListener("click", () => {
    sound.playClick();
    stopReplayTimer();
    applyReplayStep(state.replay.stepIndex - 1, false);
  });

  btnRepPlay.addEventListener("click", () => {
    sound.playClick();
    toggleReplayAutoPlay();
  });

  btnRepNext.addEventListener("click", () => {
    sound.playClick();
    stopReplayTimer();
    applyReplayStep(state.replay.stepIndex + 1, true);
  });

  btnRepEnd.addEventListener("click", () => {
    if (!state.lastGameRecord) return;
    sound.playClick();
    stopReplayTimer();
    applyReplayStep(state.lastGameRecord.moves.length, false);
  });

  window.addEventListener("resize", () => {
    if (state.gameOver && state.lastGameRecord && !winLineSvg.classList.contains("hidden")) {
      drawCenteredWinLine(state.lastGameRecord.winCells, state.lastGameRecord.winner);
    } else if (state.replay.active && state.lastGameRecord && state.replay.stepIndex === state.lastGameRecord.moves.length) {
      drawCenteredWinLine(state.lastGameRecord.winCells, state.lastGameRecord.winner);
    }
  });
})();
