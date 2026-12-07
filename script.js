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

    playHint() {
      this.playTone({ freq: 587.33, endFreq: 880, type: "sine", duration: 0.16, gain: 0.16 });
    }

    playTick() {
      this.playTone({ freq: 780, endFreq: 740, type: "sine", duration: 0.045, gain: 0.11 });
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
  const STORAGE_KEY = "moving_ttt_v113_prefs";
  const TURN_TIME_LIMIT = 15; // 15 seconds per turn option (2-Player only)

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
    turnTimerEnabled: false,
    turnTimeLeft: TURN_TIME_LIMIT,
    turnTimerId: null,
    customNames: {
      solo: "You",
      p1: "Player X",
      p2: "Player O"
    },
    humanPlayer: "X",       // 'X' | 'O' (used when mode === 'cpu')
    cpuPlayer: "O",
    startingPlayer: "X",    // Alternates 'X' <-> 'O' after every completed game
    currentPlayer: "X",
    pieces: { X: [], O: [] },
    scores: { X: 0, O: 0 },
    turnCount: 0,
    hintCell: -1,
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
      speed: 1,             // 1 or 2 (1x / 2x)
      timerId: null
    }
  };

  /* =========================================================================
   * DOM ELEMENTS
   * ========================================================================= */
  const versionBadge = document.getElementById("version-badge");
  const homeScreen = document.getElementById("home-screen");
  const homeRulesCard = document.getElementById("home-rules-card");
  const gameScreen = document.getElementById("game-screen");
  const modeButtons = document.getElementById("mode-buttons");
  const rolePicker = document.getElementById("role-picker");
  const pvpPicker = document.getElementById("pvp-picker");

  const diffButtons = document.querySelectorAll(".diff-btn");
  const timerToggleButtons = document.querySelectorAll("[data-timer-toggle]");
  const input1pName = document.getElementById("input-1p-name");
  const inputP1Name = document.getElementById("input-p1-name");
  const inputP2Name = document.getElementById("input-p2-name");

  const btnHome = document.getElementById("btn-home");
  const btnRestart = document.getElementById("btn-restart");
  const btnHint = document.getElementById("btn-hint");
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
  const btnStartPvp = document.getElementById("btn-start-pvp");
  const btnCancelPvp = document.getElementById("btn-cancel-pvp");

  const pillX = document.getElementById("pill-x");
  const pillO = document.getElementById("pill-o");
  const labelX = document.getElementById("label-x");
  const labelO = document.getElementById("label-o");
  const scoreX = document.getElementById("score-x");
  const scoreO = document.getElementById("score-o");
  const modeTag = document.getElementById("mode-tag");
  const liveTurnCount = document.getElementById("live-turn-count");
  const btnResetScore = document.getElementById("btn-reset-score");

  const turnDot = document.getElementById("turn-dot");
  const turnTitle = document.getElementById("turn-title");
  const turnTimerPill = document.getElementById("turn-timer-pill");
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
  const btnRepSpeed = document.getElementById("btn-rep-speed");
  const btnRepContinue = document.getElementById("btn-rep-continue");

  const hintModalBackdrop = document.getElementById("hint-modal-backdrop");
  const btnConfirmHint = document.getElementById("btn-confirm-hint");
  const btnCancelHint = document.getElementById("btn-cancel-hint");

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
   * LOCALSTORAGE SETTINGS PERSISTENCE
   * ========================================================================= */
  function loadSavedSettings() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const data = JSON.parse(raw);

      if (typeof data.muted === "boolean") {
        sound.muted = data.muted;
        iconSoundOn.classList.toggle("hidden", sound.muted);
        iconSoundOff.classList.toggle("hidden", !sound.muted);
      }

      if (["easy", "medium", "hard"].includes(data.difficulty)) {
        state.difficulty = data.difficulty;
        diffButtons.forEach(b => {
          b.classList.toggle("active", b.dataset.diff === state.difficulty);
        });
      }

      if (typeof data.turnTimerEnabled === "boolean") {
        state.turnTimerEnabled = data.turnTimerEnabled;
        syncTimerToggleUI();
      }

      if (data.customNames) {
        if (data.customNames.solo) input1pName.value = data.customNames.solo;
        if (data.customNames.p1) inputP1Name.value = data.customNames.p1;
        if (data.customNames.p2) inputP2Name.value = data.customNames.p2;
      }
    } catch (e) {
      // Ignore storage errors in restricted environments
    }
  }

  function saveSettings() {
    try {
      const payload = {
        muted: sound.muted,
        difficulty: state.difficulty,
        turnTimerEnabled: state.turnTimerEnabled,
        customNames: {
          solo: input1pName.value.trim(),
          p1: inputP1Name.value.trim(),
          p2: inputP2Name.value.trim()
        }
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch (e) {
      // Ignore storage errors
    }
  }

  function syncTimerToggleUI() {
    timerToggleButtons.forEach(btn => {
      btn.classList.toggle("active", state.turnTimerEnabled);
      btn.textContent = state.turnTimerEnabled ? "ON (15s)" : "OFF";
    });
  }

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
   * PLAYER NAME HELPERS
   * ========================================================================= */
  function getPlayerDisplayName(side) {
    if (state.mode === "cpu") {
      const solo = state.customNames.solo || "You";
      return side === state.humanPlayer ? `${solo} (${side})` : `CPU (${side})`;
    }
    const name = side === "X"
      ? (state.customNames.p1 || "Player X")
      : (state.customNames.p2 || "Player O");
    return `${name} (${side})`;
  }

  function getShortPlayerName(side) {
    if (state.mode === "cpu") {
      const solo = state.customNames.solo || "You";
      return side === state.humanPlayer ? solo : "CPU";
    }
    return side === "X"
      ? (state.customNames.p1 || "Player X")
      : (state.customNames.p2 || "Player O");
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
   * 15-SECOND PER-TURN SHOT CLOCK (2-Player Mode Only)
   * ========================================================================= */
  function stopTurnTimer() {
    if (state.turnTimerId) {
      clearInterval(state.turnTimerId);
      state.turnTimerId = null;
    }
    turnTimerPill.classList.add("hidden");
    turnTimerPill.classList.remove("low-time");
  }

  function startTurnTimerIfEnabled() {
    stopTurnTimer();
    if (state.mode !== "pvp" || !state.turnTimerEnabled || state.gameOver || state.replay.active) return;

    state.turnTimeLeft = TURN_TIME_LIMIT;
    turnTimerPill.textContent = `${state.turnTimeLeft}s`;
    turnTimerPill.classList.remove("hidden");

    const currentSession = state.sessionId;
    state.turnTimerId = setInterval(() => {
      if (state.sessionId !== currentSession || state.gameOver || state.replay.active) {
        stopTurnTimer();
        return;
      }
      if (state.isLocked) return;

      state.turnTimeLeft--;
      turnTimerPill.textContent = `${Math.max(0, state.turnTimeLeft)}s`;

      if (state.turnTimeLeft <= 3 && state.turnTimeLeft > 0) {
        turnTimerPill.classList.add("low-time");
        sound.playTick();
      }

      if (state.turnTimeLeft <= 0) {
        stopTurnTimer();
        const empty = getEmptySquares(state.pieces.X, state.pieces.O);
        if (empty.length > 0) {
          const autoCell = empty[Math.floor(Math.random() * empty.length)];
          executeTurn(autoCell);
        }
      }
    }, 1000);
  }

  /* =========================================================================
   * SCREEN NAVIGATION & MATCH SETUP
   * ========================================================================= */
  function updateModeLabelsAndTag() {
    labelX.textContent = getPlayerDisplayName("X");
    labelO.textContent = getPlayerDisplayName("O");

    if (state.mode === "cpu") {
      modeTag.textContent = `CPU • ${state.difficulty.toUpperCase()}`;
    } else {
      modeTag.textContent = "2 PLAYERS";
    }
    scoreX.textContent = String(state.scores.X);
    scoreO.textContent = String(state.scores.O);
  }

  function showHomeScreen() {
    state.sessionId++;
    stopTurnTimer();
    stopReplayTimer();
    stopConfetti();
    state.replay.active = false;

    winModalBackdrop.classList.add("hidden");
    hintModalBackdrop.classList.add("hidden");
    gameScreen.classList.add("hidden");
    homeScreen.classList.remove("hidden");

    versionBadge.classList.remove("hidden");
    btnHome.classList.add("hidden");
    btnRestart.classList.add("hidden");
    btnHint.classList.add("hidden");

    rolePicker.classList.add("hidden");
    pvpPicker.classList.add("hidden");
    homeRulesCard.classList.remove("hidden");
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
    state.customNames.solo = input1pName.value.trim() || "You";
    state.customNames.p1 = inputP1Name.value.trim() || "Player X";
    state.customNames.p2 = inputP2Name.value.trim() || "Player O";
    saveSettings();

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
    btnResetScore.classList.remove("hidden");

    startMatchRound(false);
  }

  function continueMatchFromReplayOrPostGame() {
    if (state.replay.active && state.lastGameRecord) {
      const rec = state.lastGameRecord;
      state.mode = rec.mode;
      state.difficulty = rec.difficulty;
      state.humanPlayer = rec.humanPlayer;
      state.cpuPlayer = rec.cpuPlayer;
      state.startingPlayer = rec.startingPlayer;
      state.scores = { ...rec.scoresAfter };
    }
    btnResetScore.classList.remove("hidden");
    updateModeLabelsAndTag();
    startMatchRound(true);
  }

  function startMatchRound(alternateStarter = false) {
    state.sessionId++;
    stopTurnTimer();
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
    state.hintCell = -1;
    state.isLocked = false;
    state.gameOver = false;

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
    hintModalBackdrop.classList.add("hidden");
    winLineSvg.classList.add("hidden");
    finalBoardBar.classList.add("hidden");
    replayControlsBar.classList.add("hidden");
    legendBar.classList.remove("hidden");
    btnRestart.classList.remove("hidden");
    btnResetScore.classList.remove("hidden");

    renderBoard();
    updateHUD();
    startTurnTimerIfEnabled();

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
        if (i === state.hintCell) {
          cell.classList.add("hint-cell");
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

    const shortName = getShortPlayerName(p);
    let actorName = shortName === "You" ? `Your Turn (${p})` : `${shortName}'s Turn (${p})`;
    if (state.turnCount === 0) {
      actorName += " • Starts";
    }
    turnTitle.textContent = actorName;

    if (queueLen < 3) {
      turnSubtitle.innerHTML = `Placement Phase &bull; Place piece <strong>#${queueLen + 1}</strong> of 3`;
    } else {
      turnSubtitle.innerHTML = `Movement Phase &bull; Tap an empty square to move <strong>#1</strong>`;
    }

    const showHintBtn = state.mode === "cpu" && !state.gameOver && !state.replay.active;
    btnHint.classList.toggle("hidden", !showHintBtn);
    if (showHintBtn) {
      btnHint.disabled = p !== state.humanPlayer || state.isLocked || state.hintCell !== -1;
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
    stopTurnTimer();
    state.hintCell = -1;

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
    startTurnTimerIfEnabled();

    if (state.mode === "cpu" && state.currentPlayer === state.cpuPlayer) {
      scheduleCpuTurn();
    }
  }

  function handleWin(winner, winLineInfo) {
    stopTurnTimer();
    state.gameOver = true;
    state.scores[winner]++;
    scoreX.textContent = String(state.scores.X);
    scoreO.textContent = String(state.scores.O);
    liveTurnCount.textContent = String(state.turnCount);
    btnHint.classList.add("hidden");

    const winnerShort = getShortPlayerName(winner);
    const winnerLabel = winnerShort === "You" ? `You (${winner}) Won` : `${winnerShort} (${winner}) Won`;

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

    const winnerShort = getShortPlayerName(winner);
    winHeading.textContent = winnerShort === "You" ? "Victory! You Win!" : `${winnerShort} Wins!`;
    winDetail.textContent = `3-in-a-row completed in ${state.turnCount} turns`;

    const nextStarter = state.startingPlayer === "X" ? "O" : "X";
    const nextShort = getShortPlayerName(nextStarter);
    winNextStarter.textContent = `Next Round Starter: ${nextShort} (${nextStarter})`;

    winModalBackdrop.classList.remove("hidden");
  }

  /* =========================================================================
   * REPLAY LAST GAME MODE (With 1x/2x Speed Toggle & Next Round Continuation)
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
    stopTurnTimer();
    stopConfetti();
    stopReplayTimer();

    const rec = state.lastGameRecord;
    state.replay.active = true;
    state.replay.stepIndex = 0;
    state.replay.playing = false;

    winModalBackdrop.classList.add("hidden");
    hintModalBackdrop.classList.add("hidden");
    versionBadge.classList.add("hidden");
    homeScreen.classList.add("hidden");
    gameScreen.classList.remove("hidden");

    btnHome.classList.remove("hidden");
    btnRestart.classList.remove("hidden");
    btnHint.classList.add("hidden");
    btnResetScore.classList.add("hidden");

    legendBar.classList.add("hidden");
    finalBoardBar.classList.add("hidden");
    replayControlsBar.classList.remove("hidden");

    labelX.textContent = rec.labelX;
    labelO.textContent = rec.labelO;
    scoreX.textContent = String(rec.scoresAfter.X);
    scoreO.textContent = String(rec.scoresAfter.O);
    modeTag.textContent = `REPLAY • ${state.replay.speed}X`;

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
    const intervalMs = state.replay.speed === 2 ? 425 : 850;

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
    }, intervalMs);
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
      turnSubtitle.textContent = "Use arrows/buttons or tap Next to continue match";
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
        turnSubtitle.textContent = `Turn ${clamped} of ${total} • Tap Next to keep playing`;
        renderBoard(move.to, rec.winCells);
        drawCenteredWinLine(rec.winCells, rec.winner);
        if (animate) sound.playWin();
      } else {
        const actionDesc = move.type === "place"
          ? `Placed piece on square ${move.to + 1}`
          : `Moved #1 from square ${move.from + 1} &rarr; ${move.to + 1}`;
        turnTitle.textContent = `Turn ${clamped}: ${move.player}`;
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
   * CPU AI & "BEST MOVE" HINT CALCULATOR
   * ========================================================================= */
  function scheduleCpuTurn() {
    state.isLocked = true;
    updateHUD();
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

  function evaluateHeuristic(targetQueue, oppQueue) {
    let score = 0;
    const targetCenterIdx = targetQueue.indexOf(4);
    if (targetCenterIdx !== -1) score += (targetCenterIdx + 1) * 4;

    const oppCenterIdx = oppQueue.indexOf(4);
    if (oppCenterIdx !== -1) score -= (oppCenterIdx + 1) * 4;

    const targetActive = targetQueue.length === 3 ? [targetQueue[1], targetQueue[2]] : targetQueue;
    const oppActive = oppQueue.length === 3 ? [oppQueue[1], oppQueue[2]] : oppQueue;

    for (const line of WIN_LINES) {
      const tCount = line.cells.filter(c => targetActive.includes(c)).length;
      const oCount = line.cells.filter(c => oppActive.includes(c)).length;
      if (tCount === 2 && oCount === 0) score += 14;
      if (oCount === 2 && tCount === 0) score -= 14;
    }

    return score;
  }

  function minimax(xQueue, oQueue, depth, isMaximizing, alpha, beta, perspectiveSide) {
    const oppSide = perspectiveSide === "X" ? "O" : "X";
    const myQueue = perspectiveSide === "X" ? xQueue : oQueue;
    const oppQueue = oppSide === "X" ? xQueue : oQueue;

    if (isWinningQueue(myQueue)) return 100 + depth * 10;
    if (isWinningQueue(oppQueue)) return -100 - depth * 10;
    if (depth === 0) return evaluateHeuristic(myQueue, oppQueue);

    const empty = getEmptySquares(xQueue, oQueue);

    if (isMaximizing) {
      let maxEval = -Infinity;
      for (const cell of empty) {
        const nextX = perspectiveSide === "X" ? applySimulatedMove(xQueue, cell) : xQueue;
        const nextO = perspectiveSide === "O" ? applySimulatedMove(oQueue, cell) : oQueue;
        const score = minimax(nextX, nextO, depth - 1, false, alpha, beta, perspectiveSide);
        maxEval = Math.max(maxEval, score);
        alpha = Math.max(alpha, score);
        if (beta <= alpha) break;
      }
      return maxEval;
    } else {
      let minEval = Infinity;
      for (const cell of empty) {
        const nextX = oppSide === "X" ? applySimulatedMove(xQueue, cell) : xQueue;
        const nextO = oppSide === "O" ? applySimulatedMove(oQueue, cell) : oQueue;
        const score = minimax(nextX, nextO, depth - 1, true, alpha, beta, perspectiveSide);
        minEval = Math.min(minEval, score);
        beta = Math.min(beta, score);
        if (beta <= alpha) break;
      }
      return minEval;
    }
  }

  function computeBestMoveForSide(side, searchDepth) {
    const xQueue = [...state.pieces.X];
    const oQueue = [...state.pieces.O];
    const empty = getEmptySquares(xQueue, oQueue);
    if (empty.length === 0) return null;

    if (xQueue.length === 0 && oQueue.length === 0) {
      return 4;
    }

    let bestScore = -Infinity;
    let bestMoves = [];

    for (const cell of empty) {
      const nextX = side === "X" ? applySimulatedMove(xQueue, cell) : xQueue;
      const nextO = side === "O" ? applySimulatedMove(oQueue, cell) : oQueue;
      const score = minimax(nextX, nextO, searchDepth - 1, false, -Infinity, Infinity, side);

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
      return computeBestMoveForSide(state.cpuPlayer, 1);
    }

    if (state.difficulty === "medium") {
      if (Math.random() < 0.3) {
        return empty[Math.floor(Math.random() * empty.length)];
      }
      return computeBestMoveForSide(state.cpuPlayer, 2);
    }

    return computeBestMoveForSide(state.cpuPlayer, 6);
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
   * EVENT LISTENERS & KEYBOARD CONTROLS
   * ========================================================================= */
  btnMute.addEventListener("click", () => {
    const isMuted = sound.toggleMute();
    iconSoundOn.classList.toggle("hidden", isMuted);
    iconSoundOff.classList.toggle("hidden", !isMuted);
    saveSettings();
  });

  diffButtons.forEach(btn => {
    btn.addEventListener("click", () => {
      sound.playClick();
      diffButtons.forEach(b => b.classList.remove("active"));
      btn.classList.add("active");
      state.difficulty = btn.dataset.diff;
      saveSettings();
    });
  });

  timerToggleButtons.forEach(btn => {
    btn.addEventListener("click", () => {
      sound.playClick();
      state.turnTimerEnabled = !state.turnTimerEnabled;
      syncTimerToggleUI();
      saveSettings();
    });
  });

  [input1pName, inputP1Name, inputP2Name].forEach(inp => {
    inp.addEventListener("change", saveSettings);
  });

  btnModeCpu.addEventListener("click", () => {
    sound.playClick();
    homeRulesCard.classList.add("hidden");
    modeButtons.classList.add("hidden");
    rolePicker.classList.remove("hidden");
  });

  btnCancelPicker.addEventListener("click", () => {
    sound.playClick();
    rolePicker.classList.add("hidden");
    homeRulesCard.classList.remove("hidden");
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
    homeRulesCard.classList.add("hidden");
    modeButtons.classList.add("hidden");
    pvpPicker.classList.remove("hidden");
  });

  btnCancelPvp.addEventListener("click", () => {
    sound.playClick();
    pvpPicker.classList.add("hidden");
    homeRulesCard.classList.remove("hidden");
    modeButtons.classList.remove("hidden");
  });

  btnStartPvp.addEventListener("click", () => {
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
      startMatchRound(false);
    }
  });

  btnResetScore.addEventListener("click", () => {
    sound.playClick();
    state.scores = { X: 0, O: 0 };
    scoreX.textContent = "0";
    scoreO.textContent = "0";
    if (state.currentGameRecording) {
      state.currentGameRecording.scoresAfter = { X: 0, O: 0 };
    }
  });

  btnHint.addEventListener("click", () => {
    if (btnHint.disabled) return;
    sound.playClick();
    hintModalBackdrop.classList.remove("hidden");
  });

  btnCancelHint.addEventListener("click", () => {
    sound.playClick();
    hintModalBackdrop.classList.add("hidden");
  });

  btnConfirmHint.addEventListener("click", () => {
    hintModalBackdrop.classList.add("hidden");
    const bestSquare = computeBestMoveForSide(state.humanPlayer, 6);
    if (bestSquare !== null) {
      state.hintCell = bestSquare;
      sound.playHint();
      renderBoard();
      updateHUD();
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

  btnRepSpeed.addEventListener("click", () => {
    sound.playClick();
    state.replay.speed = state.replay.speed === 1 ? 2 : 1;
    btnRepSpeed.textContent = `${state.replay.speed}x`;
    modeTag.textContent = `REPLAY • ${state.replay.speed}X`;
    if (state.replay.playing) {
      stopReplayTimer();
      toggleReplayAutoPlay(true);
    }
  });

  window.addEventListener("keydown", (e) => {
    const tag = document.activeElement ? document.activeElement.tagName : "";
    if (tag === "INPUT" || tag === "TEXTAREA") return;

    if (!hintModalBackdrop.classList.contains("hidden")) {
      if (e.key === "Escape") {
        btnCancelHint.click();
      } else if (e.key === "Enter") {
        btnConfirmHint.click();
      }
      return;
    }

    if (gameScreen.classList.contains("hidden")) return;

    if (e.key === "r" || e.key === "R") {
      e.preventDefault();
      btnRestart.click();
      return;
    }

    if (state.replay.active) {
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        if (!btnRepPrev.disabled) btnRepPrev.click();
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        if (!btnRepNext.disabled) btnRepNext.click();
      } else if (e.key === " ") {
        e.preventDefault();
        btnRepPlay.click();
      }
      return;
    }

    if (!state.gameOver) {
      if ((e.key === "h" || e.key === "H") && !btnHint.classList.contains("hidden") && !btnHint.disabled) {
        e.preventDefault();
        btnHint.click();
        return;
      }

      const num = parseInt(e.key, 10);
      if (num >= 1 && num <= 9) {
        e.preventDefault();
        handleCellClick(num - 1);
      }
    }
  });

  window.addEventListener("resize", () => {
    if (state.gameOver && state.lastGameRecord && !winLineSvg.classList.contains("hidden")) {
      drawCenteredWinLine(state.lastGameRecord.winCells, state.lastGameRecord.winner);
    } else if (state.replay.active && state.lastGameRecord && state.replay.stepIndex === state.lastGameRecord.moves.length) {
      drawCenteredWinLine(state.lastGameRecord.winCells, state.lastGameRecord.winner);
    }
  });

  loadSavedSettings();
})();
