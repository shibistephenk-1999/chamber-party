(() => {
  const viewport = document.getElementById("viewport");
  World3D.init(viewport);

  const COLORS = ["#f59e0b", "#38bdf8", "#ef4444", "#22c55e", "#a855f7", "#ec4899"];
  let myColor = COLORS[0];

  const ui = {
    round: document.getElementById("hud-round"),
    alive: document.getElementById("hud-alive"),
    net: document.getElementById("hud-net"),
    hudUsers: document.getElementById("hud-users"),
    menuUsers: document.getElementById("menu-users"),
    hint: document.getElementById("hud-hint"),
    pushPill: document.getElementById("hud-push"),
    fuse: document.getElementById("hud-fuse"),
    toast: document.getElementById("toast"),
    menu: document.getElementById("overlay-menu"),
    lobby: document.getElementById("overlay-lobby"),
    board: document.getElementById("overlay-board"),
    rPanel: document.getElementById("roulette-panel"),
    rChambers: document.getElementById("r-chambers"),
    rInfo: document.getElementById("r-info"),
    rTurn: document.getElementById("r-turn"),
    rActions: document.getElementById("r-actions"),
    specBar: document.getElementById("spec-bar"),
    specName: document.getElementById("spec-name"),
    touchHud: document.getElementById("touch-hud"),
    joyZone: document.getElementById("joy-zone"),
    joyBase: document.getElementById("joy-base"),
    joyKnob: document.getElementById("joy-knob"),
    tJump: document.getElementById("t-jump"),
    tPush: document.getElementById("t-push"),
    btnTouchToggle: document.getElementById("btn-touch-toggle"),
    name: document.getElementById("input-name"),
    swatches: document.getElementById("color-swatches"),
    menuNet: document.getElementById("menu-net"),
    menuErr: document.getElementById("menu-err"),
    code: document.getElementById("input-code"),
    pass: document.getElementById("input-pass"),
    btnCreate: document.getElementById("btn-create"),
    btnQuick: document.getElementById("btn-quick"),
    btnJoin: document.getElementById("btn-join"),
    selSolo: document.getElementById("sel-solo-mode"),
    lobbyTag: document.getElementById("lobby-tag"),
    lobbyCode: document.getElementById("lobby-code"),
    lobbyCount: document.getElementById("lobby-count"),
    lobbyRoster: document.getElementById("lobby-roster"),
    hostRow: document.getElementById("host-row"),
    selRoomMode: document.getElementById("sel-room-mode"),
    btnStart: document.getElementById("btn-start"),
    waitHost: document.getElementById("wait-host"),
    btnCopy: document.getElementById("btn-copy"),
    boardEye: document.getElementById("board-eyebrow"),
    boardTitle: document.getElementById("board-title"),
    scoreboard: document.getElementById("scoreboard"),
    btnNext: document.getElementById("btn-next"),
    mute: document.getElementById("btn-mute")
  };

  COLORS.forEach((col, i) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "swatch" + (i === 0 ? " active" : "");
    b.style.background = col;
    b.onclick = () => {
      myColor = col;
      ui.swatches.querySelectorAll(".swatch").forEach((s) => s.classList.remove("active"));
      b.classList.add("active");
      syncProfile();
    };
    ui.swatches.appendChild(b);
  });

  function safeColor(c) { return /^#[0-9a-fA-F]{6}$/.test(c || "") ? c : "#f59e0b"; }
  function myName() { return (ui.name.value || "Subject-01").trim().slice(0, 16) || "Subject-01"; }
  function syncProfile() { ChamberNet.send({ t: "profile", name: myName(), color: myColor }); }
  ui.name.onchange = syncProfile;

  let toastTimer = null;
  function showToast(txt, dur = 2600) {
    ui.toast.textContent = txt;
    ui.toast.classList.remove("hidden");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => ui.toast.classList.add("hidden"), dur);
  }
  function showErr(txt) {
    ui.menuErr.textContent = txt;
    ui.menuErr.classList.remove("hidden");
    setTimeout(() => ui.menuErr.classList.add("hidden"), 4000);
  }

  // ---- 3D Test Subject Entity ----
  class Subject {
    constructor(id, name, color, opts = {}) {
      this.id = id;
      this.name = name;
      this.color = safeColor(color);
      this.isPlayer = Boolean(opts.isPlayer);
      this.isRemote = Boolean(opts.isRemote);
      this.score = opts.score || 0;
      this.mesh = null;
      this.resetAt(0, 0, 0);
    }
    resetAt(x, y, z) {
      this.x = x; this.y = y; this.z = z;
      this.vx = 0; this.vy = 0; this.vz = 0;
      this.yaw = 0;
      this.alive = true;
      this.walkPhase = 0;
      this.shoveCd = 0;
      this.shoveAnim = 0;
      this.knockdownTimer = 0;
      this.netT = { x, y, z, yaw: 0 };
    }
    applyNet(arr) {
      this.netT.x = arr[0]; this.netT.y = arr[1]; this.netT.z = arr[2];
      this.netT.yaw = arr[3];
      this.alive = Boolean(arr[4]);
      if (arr[5] === 1) this.shoveAnim = 0.32;
      if (arr[5] === 2) this.knockdownTimer = Math.max(this.knockdownTimer, 0.25);
    }
    syncMesh(dt) {
      if (!this.mesh) return;
      if (!this.alive) {
        this.mesh.position.y -= 10 * dt;
        this.mesh.rotation.x += 5 * dt;
        this.mesh.rotation.z += 4 * dt;
        if (this.mesh.position.y < -12) this.mesh.visible = false;
        return;
      }
      this.mesh.visible = true;
      const ud = this.mesh.userData;

      // Smooth 0.48s Fall-Down & Quick Get-Up Animation!
      if (this.knockdownTimer > 0) {
        if (this.isRemote) this.knockdownTimer = Math.max(0, this.knockdownTimer - dt);
        const total = 0.48;
        const p = 1 - Math.min(1, this.knockdownTimer / total); // 0 -> 1
        let tilt = 0;
        if (p < 0.32) tilt = (p / 0.32) * (Math.PI * 0.46);           // smooth fall down
        else if (p < 0.65) tilt = Math.PI * 0.46;                     // brief floor hit
        else tilt = (1 - (p - 0.65) / 0.35) * (Math.PI * 0.46);       // quick scramble back up!
        const dropOffset = Math.sin(tilt) * 0.38;
        this.mesh.position.set(this.x, this.y + dropOffset, this.z);
        this.mesh.rotation.set(tilt, this.yaw, 0);
        ud.legL.rotation.x = tilt * 0.5;
        ud.legR.rotation.x = -tilt * 0.45;
        ud.armL.rotation.x = -tilt * 1.45;
        ud.armR.rotation.x = -tilt * 1.3;
        return;
      }

      // Expressive Forward Pushing Lunge Animation!
      if (this.shoveAnim > 0) {
        this.shoveAnim = Math.max(0, this.shoveAnim - dt);
        const sp = Math.sin((this.shoveAnim / 0.32) * Math.PI); // smooth out-and-back punch
        this.mesh.position.set(
          this.x + Math.sin(this.yaw) * sp * 0.28,
          this.y,
          this.z + Math.cos(this.yaw) * sp * 0.28
        );
        this.mesh.rotation.set(sp * 0.36, this.yaw, 0);
        ud.armL.rotation.x = -sp * 1.75;
        ud.armR.rotation.x = -sp * 1.75;
        ud.legL.rotation.x = -sp * 0.5;
        ud.legR.rotation.x = sp * 0.55;
        return;
      }

      this.mesh.position.set(this.x, this.y, this.z);
      this.mesh.rotation.set(0, this.yaw, 0);

      const spd = Math.hypot(this.vx, this.vz);
      if (spd > 0.4) this.walkPhase += dt * spd * 1.9;
      const swing = Math.sin(this.walkPhase) * Math.min(0.65, spd * 0.12);
      ud.legL.rotation.x = swing;
      ud.legR.rotation.x = -swing;
      ud.armL.rotation.x = -swing * 0.8;
      ud.armR.rotation.x = swing * 0.8;
    }
  }

  const keys = new Set();
  const touchInput = { x: 0, z: 0, jump: false, push: false, joyId: null, originX: 0, originY: 0, jumpIds: new Set(), pushIds: new Set() };
  let isTouchDevice = ("ontouchstart" in window) || (navigator.maxTouchPoints > 0) || window.matchMedia("(pointer: coarse)").matches;
  if (ui.btnTouchToggle) ui.btnTouchToggle.textContent = isTouchDevice ? "📱 Pad: ON" : "📱 Pad: OFF";
  let isMultiplayer = false;
  let currentRoom = null;
  let state = "menu"; // menu | lobby | playing | board
  let subjects = [];
  let remoteMap = {};
  let player = null;
  let specTarget = null;
  let soloQueue = [];
  let soloRoundIdx = 0;
  let elapsed = 0;
  let lastTs = 0;
  let pendingRoom = new URLSearchParams(location.search).get("room");
  let netRoulette = null;

  function renderScoreboard(rows, eyebrow, title, showNext, nextLabel = "Next Minigame →") {
    ui.boardEye.textContent = eyebrow;
    ui.boardTitle.textContent = title;
    ui.scoreboard.textContent = "";
    rows.forEach((p, idx) => {
      const div = document.createElement("div");
      div.className = "sb-row" + (p.id === (isMultiplayer ? ChamberNet.getId() : "local") ? " me" : "");
      const left = document.createElement("span");
      const medal = idx === 0 ? "🥇 " : idx === 1 ? "🥈 " : idx === 2 ? "🥉 " : `#${idx + 1} `;
      left.textContent = `${medal}${p.name}`;
      left.style.color = safeColor(p.color);
      const right = document.createElement("span");
      right.className = "sb-pts";
      right.textContent = `${p.score} pts`;
      div.append(left, right);
      ui.scoreboard.appendChild(div);
    });
    ui.btnNext.textContent = nextLabel;
    ui.btnNext.classList.toggle("hidden", !showNext);
    ui.board.classList.remove("hidden");
  }

  function startRound({ multiplayer, mode, roundNum, totalRounds, seed, roster, holderId, roulette }) {
    isMultiplayer = multiplayer;
    state = "playing";
    ChamberNet.send({ t: "activity", playing: true });
    elapsed = 0;
    specTarget = null;
    netRoulette = roulette || null;

    const myId = multiplayer ? (ChamberNet.getId() || "local") : "local";
    subjects = [];
    remoteMap = {};

    roster.forEach((p) => {
      const isMe = p.id === myId;
      const s = new Subject(p.id, p.name, p.color, {
        isPlayer: isMe,
        isRemote: multiplayer && !isMe,
        score: p.score || 0
      });
      subjects.push(s);
      if (isMe) player = s;
      else if (multiplayer) remoteMap[p.id] = s;
    });

    Minigames.setup(mode, seed, subjects, holderId, netRoulette);

    const info = MINIGAME_INFO[mode] || { name: mode.toUpperCase(), hint: "" };
    ui.round.textContent = `R${roundNum}/${totalRounds} · ${info.name}`;
    ui.hint.textContent = info.hint;
    ui.fuse.classList.toggle("hidden", mode !== "hotcore");
    ui.pushPill.classList.toggle("hidden", mode === "hotcore" || mode === "roulette");
    ui.menu.classList.add("hidden");
    ui.lobby.classList.add("hidden");
    ui.board.classList.add("hidden");
    ui.specBar.classList.add("hidden");
    ui.rPanel.classList.toggle("hidden", mode !== "roulette");
    ui.touchHud.classList.toggle("hidden", !isTouchDevice || mode === "roulette");
    ui.tPush.classList.toggle("hidden", mode === "hotcore" || mode === "roulette");
    touchInput.x = 0; touchInput.z = 0; touchInput.jump = false; touchInput.push = false; touchInput.joyId = null;
    ChamberAudio.init();
    showToast(
      mode === "laser"
        ? `ROUND ${roundNum}: LASER SWEEP — CHARGING (2.5s), GET READY TO JUMP!`
        : `ROUND ${roundNum}: ${info.name}`,
      2500
    );

    if (mode === "roulette") refreshRouletteUI();
  }

  function startSoloMatch(modeChoice) {
    isMultiplayer = false;
    soloQueue = modeChoice === "party" ? ["crusher", "laser", "hotcore", "roulette"] : [modeChoice];
    soloRoundIdx = 0;
    const roster = [
      { id: "local", name: myName(), color: myColor, score: 0 },
      { id: "bot1", name: "Unit-02", color: "#38bdf8", score: 0 },
      { id: "bot2", name: "Unit-03", color: "#ef4444", score: 0 },
      { id: "bot3", name: "Unit-04", color: "#22c55e", score: 0 }
    ];
    startRound({
      multiplayer: false,
      mode: soloQueue[0],
      roundNum: 1,
      totalRounds: soloQueue.length,
      seed: Math.floor(Math.random() * 999999),
      roster
    });
  }

  function finishSoloRound() {
    if (state !== "playing" || isMultiplayer) return;
    state = "board";
    ChamberNet.send({ t: "activity", playing: false });
    ui.rPanel.classList.add("hidden");
    ui.specBar.classList.add("hidden");
    ui.touchHud.classList.add("hidden");
    const alive = subjects.filter((s) => s.alive);
    const winner = alive[0] || null;
    if (winner) winner.score += 3;
    ChamberAudio.win();

    soloRoundIdx++;
    const hasMore = soloRoundIdx < soloQueue.length;
    const ranked = [...subjects].sort((a, b) => b.score - a.score);
    renderScoreboard(
      ranked,
      hasMore ? `ROUND ${soloRoundIdx}/${soloQueue.length} COMPLETE` : "CHAMBER PROTOCOL COMPLETE",
      winner ? `${winner.name} Survived!` : "Total Wipeout!",
      true,
      hasMore ? "Next Minigame →" : "Play Again"
    );
  }

  function refreshRouletteUI() {
    if (Minigames.getMode() !== "roulette") return;
    const alive = subjects.filter((s) => s.alive);
    let liveLeft = 0, blankLeft = 0, turnId = null, canPeek = false;

    if (isMultiplayer && netRoulette) {
      liveLeft = netRoulette.liveLeft;
      blankLeft = netRoulette.blankLeft;
      turnId = netRoulette.turnId;
      canPeek = true;
    } else {
      const lr = Minigames.getLocalRoulette();
      if (!lr || !alive.length) return;
      liveLeft = lr.chambers.filter(Boolean).length;
      blankLeft = lr.chambers.length - liveLeft;
      turnId = alive[lr.turnIdx % alive.length].id;
      canPeek = !lr.peeked.has("local");
    }

    const turnSubj = subjects.find((s) => s.id === turnId);
    if (turnSubj) Minigames.pointRigAt(turnSubj);
    ui.rInfo.textContent = `REMAINING IN RIG: ${liveLeft} LIVE ⚡ · ${blankLeft} BLANK ⚪ (Shuffled!)`;

    // Render visual cylinder chamber icons so remaining odds are instantly obvious!
    ui.rChambers.textContent = "";
    for (let i = 0; i < liveLeft; i++) {
      const s = document.createElement("span");
      s.className = "r-slot live"; s.textContent = "⚡";
      ui.rChambers.appendChild(s);
    }
    for (let i = 0; i < blankLeft; i++) {
      const s = document.createElement("span");
      s.className = "r-slot blank"; s.textContent = "⚪";
      ui.rChambers.appendChild(s);
    }

    const isMyTurn = player && player.alive && turnId === player.id;
    ui.rTurn.textContent = isMyTurn
      ? "🎯 YOUR TURN — SHOOT YOURSELF (SAFE = EXTRA TURN) OR ZAP A RIVAL!"
      : `⏳ ${turnSubj ? turnSubj.name : "..."} IS DECIDING WHO TO ZAP...`;

    ui.rActions.textContent = "";
    if (!isMyTurn) return;

    const btnSelf = document.createElement("button");
    btnSelf.className = "btn-primary";
    btnSelf.textContent = "⚡ Fire at Self (+1 Pt if Blank)";
    btnSelf.onclick = () => fireRoulette("self", player.id);
    ui.rActions.appendChild(btnSelf);

    alive.filter((s) => s !== player).forEach((rival) => {
      const b = document.createElement("button");
      b.className = "btn-danger";
      b.textContent = `🎯 Zap ${rival.name}`;
      b.onclick = () => fireRoulette("target", rival.id);
      ui.rActions.appendChild(b);
    });

    if (canPeek) {
      const bp = document.createElement("button");
      bp.className = "btn-sec";
      bp.textContent = "🔍 Peek Next";
      bp.onclick = () => fireRoulette("peek", "");
      ui.rActions.appendChild(bp);
    }
  }

  function fireRoulette(action, targetId) {
    if (isMultiplayer) {
      ChamberNet.send({ t: "raction", action, targetId });
      return;
    }
    const lr = Minigames.getLocalRoulette();
    if (!lr) return;
    if (action === "peek") {
      lr.peeked.add("local");
      showToast(lr.chambers[0] ? "🔍 SCANNER: NEXT CHAMBER IS LIVE ⚡!" : "🔍 SCANNER: NEXT CHAMBER IS BLANK!", 3000);
      refreshRouletteUI();
      return;
    }
    const tgt = subjects.find((s) => s.id === targetId && s.alive) || player;
    resolveSoloRouletteShot(player, tgt);
  }

  function resolveSoloRouletteShot(shooter, target) {
    const lr = Minigames.getLocalRoulette();
    if (!lr) return;
    if (!lr.chambers.length) lr.chambers = [1, 1, 0, 0, 0, 0].sort(() => Math.random() - 0.5);
    const live = Boolean(lr.chambers.shift());
    if (!lr.chambers.length) lr.chambers = [1, 1, 0, 0, 0, 0].sort(() => Math.random() - 0.5);

    Minigames.pointRigAt(target);
    if (live) {
      Minigames.flashRig();
      ChamberAudio.zap();
      World3D.addShake(0.85);
      target.alive = false;
      if (target !== shooter) shooter.score += 2;
      showToast(`⚡ LIVE CHARGE! ${target.name} ELIMINATED!`, 2400);
      lr.turnIdx++;
    } else {
      ChamberAudio.clickBlank();
      if (target === shooter) {
        shooter.score += 1;
        showToast(`*CLICK* BLANK! ${shooter.name} +1 PT & EXTRA TURN!`, 2200);
      } else {
        showToast(`*CLICK* BLANK! ${target.name} SURVIVED!`, 2000);
        lr.turnIdx++;
      }
    }
    if (subjects.filter((s) => s.alive).length <= 1) {
      setTimeout(finishSoloRound, 950);
    } else {
      refreshRouletteUI();
    }
  }

  function performShove(shooter) {
    const m = Minigames.getMode();
    if (!shooter.alive || shooter.shoveCd > 0 || m === "roulette" || m === "hotcore") return;
    shooter.shoveCd = 0.55;
    shooter.shoveAnim = 0.32;
    ChamberAudio.shove();

    const reach = Minigames.getMode() === "hotcore" ? 3.25 : 2.75;
    for (const o of subjects) {
      if (o === shooter || !o.alive) continue;
      const dx = o.x - shooter.x, dz = o.z - shooter.z;
      const d = Math.hypot(dx, dz);
      if (d < reach && d > 0.01) {
        const nx = dx / d, nz = dz / d;
        // Tuned push impulse: slides rival ~1 full tile over (2.4 units) with fast 0.48s tumble & get-up!
        const power = 11.8;
        if (o.isRemote && isMultiplayer) {
          o.knockdownTimer = 0.48;
          ChamberNet.send({ t: "shove", targetId: o.id, dx: nx * power, dz: nz * power });
        } else {
          o.vx = nx * power;
          o.vz = nz * power;
          o.vy = Math.max(o.vy, 2.4);
          o.knockdownTimer = 0.48;
        }
        World3D.burstSparks(o.x, o.y + 1.1, o.z, 0xfbbf24, 12);
        World3D.addShake(0.28);
        if (shooter.isPlayer) showToast(`💥 PUSHED ${o.name}!`, 900);
        if (Minigames.getMode() === "hotcore" && shooter.id === Minigames.getHolderId()) {
          Minigames.setHolder(o.id);
          ChamberAudio.tag();
          if (isMultiplayer) ChamberNet.send({ t: "tag", targetId: o.id });
          showToast(`💣 ${o.name} HAS THE HOT CORE!`, 1600);
        }
      }
    }
  }

  function updateSubjectPhysics(s, dt, inp) {
    if (!s.alive) return;
    if (s.shoveCd > 0) s.shoveCd -= dt;
    if (Minigames.getMode() === "roulette") return;

    if (s.knockdownTimer > 0) {
      s.knockdownTimer = Math.max(0, s.knockdownTimer - dt);
      const drag = Math.exp(-4.6 * dt);
      s.vx *= drag;
      s.vz *= drag;
    } else {
      let maxSpd = inp.sprint ? 8.6 : 6.8;
      if (Minigames.getMode() === "hotcore") {
        // Hot Core holder gets adrenaline speed so they can actually catch up & push/pass the bomb!
        maxSpd = s.id === Minigames.getHolderId() ? 10.2 : 8.2;
      }
      const accel = 26;
      if (Math.abs(inp.mx) > 0.01 || Math.abs(inp.mz) > 0.01) {
        s.vx += (inp.mx * maxSpd - s.vx) * Math.min(1, accel * dt);
        s.vz += (inp.mz * maxSpd - s.vz) * Math.min(1, accel * dt);
        s.yaw = Math.atan2(inp.mx, inp.mz);
      } else {
        const drag = Math.exp(-8.5 * dt);
        s.vx *= drag;
        s.vz *= drag;
      }

      const onFloor = Minigames.isOnSolidFloor(s.x, s.z);
      if (inp.jump && onFloor && s.y <= 0.05) {
        s.vy = 9.4;
        if (s.isPlayer) ChamberAudio.jump();
      }
      if (inp.shove) performShove(s);
    }

    s.vy -= 24 * dt;
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    s.z += s.vz * dt;

    if (s.y < 0 && Minigames.isOnSolidFloor(s.x, s.z)) {
      s.y = 0;
      s.vy = 0;
    }
    Minigames.resolveArenaCollisions(s);

    // Fell into the industrial abyss!
    if (s.y < -5.5) {
      s.alive = false;
      ChamberAudio.drop();
      if (s.isPlayer) {
        World3D.addShake(0.6);
        showToast("☠ YOU FELL INTO THE ABYSS!", 2200);
        if (isMultiplayer) ChamberNet.send({ t: "elim" });
      }
    }
  }

  function update(dt) {
    if (state !== "playing") return;
    elapsed += dt;

    for (const s of subjects) {
      if (s.isRemote) {
        const blend = 1 - Math.exp(-14 * dt);
        s.x += (s.netT.x - s.x) * blend;
        s.y += (s.netT.y - s.y) * blend;
        s.z += (s.netT.z - s.z) * blend;
        s.yaw = s.netT.yaw;
      } else if (s.isPlayer) {
        const kbX = (keys.has("KeyD") || keys.has("ArrowRight") ? 1 : 0) - (keys.has("KeyA") || keys.has("ArrowLeft") ? 1 : 0);
        const kbZ = (keys.has("KeyS") || keys.has("ArrowDown") ? 1 : 0) - (keys.has("KeyW") || keys.has("ArrowUp") ? 1 : 0);
        const rawX = kbX !== 0 ? kbX : touchInput.x;
        const rawZ = kbZ !== 0 ? kbZ : touchInput.z;
        const len = Math.hypot(rawX, rawZ);
        const mx = len > 1 ? rawX / len : rawX;
        const mz = len > 1 ? rawZ / len : rawZ;
        const hasNearbyRival = subjects.some((o) => o !== s && o.alive && Math.hypot(o.x - s.x, o.z - s.z) < 2.65);
        const wantPush = keys.has("Space") || keys.has("KeyE") || touchInput.push;
        const wantJump = keys.has("ShiftLeft") || keys.has("ShiftRight") || keys.has("KeyQ") || touchInput.jump
          || (Minigames.getMode() === "laser" && keys.has("Space") && !hasNearbyRival);
        updateSubjectPhysics(s, dt, {
          mx, mz,
          jump: wantJump,
          shove: wantPush,
          sprint: Minigames.getMode() === "hotcore"
        });
      } else {
        updateSubjectPhysics(s, dt, Minigames.aiSteer(s, subjects, dt));
      }
      s.syncMesh(dt);
    }

    Minigames.update(dt, subjects, {
      onElim: (s, reason) => {
        s.alive = false;
        showToast(`☠ ${s.name}: ${reason}`, 2000);
        if (s.isPlayer && isMultiplayer) ChamberNet.send({ t: "elim" });
      },
      onTag: (newHolder) => {
        showToast(`💣 ${newHolder.name} HAS THE HOT CORE!`, 1500);
        if (isMultiplayer) ChamberNet.send({ t: "tag", targetId: newHolder.id });
      },
      onSoloRouletteShot: resolveSoloRouletteShot
    });

    if (isMultiplayer && player) ChamberNet.sendPlayerState(dt, player);

    const aliveList = subjects.filter((s) => s.alive);
    ui.alive.textContent = `Alive: ${aliveList.length}/${subjects.length}`;
    if (player && ui.pushPill) {
      ui.pushPill.textContent = player.shoveCd > 0 ? `💥 PUSH (${player.shoveCd.toFixed(1)}s)` : "💥 [SPACE] PUSH";
    }
    if (Minigames.getMode() === "hotcore") {
      ui.fuse.textContent = `💣 ${Math.max(0, Minigames.getFuse()).toFixed(1)}s`;
    }

    // Eliminated Spectator Cam
    if (player && !player.alive && aliveList.length > 0) {
      ui.touchHud.classList.add("hidden");
      if (!specTarget || !specTarget.alive) specTarget = aliveList[0];
      ui.specBar.classList.remove("hidden");
      ui.specName.textContent = specTarget.name;
    }

    if (!isMultiplayer && aliveList.length <= 1 && Minigames.getMode() !== "roulette") {
      finishSoloRound();
    }
  }

  function loop(ts) {
    requestAnimationFrame(loop);
    const dt = Math.min(0.05, lastTs ? (ts - lastTs) / 1000 : 0.016);
    lastTs = ts;
    update(dt);

    const focus = (player && player.alive) ? player : (specTarget || { x: 0, y: 0, z: 0 });
    const mode = Minigames.getMode();
    const camOffset = mode === "roulette"
      ? { x: Math.sin(elapsed * 0.25) * 9.5, y: 8.5, z: Math.cos(elapsed * 0.25) * 9.5 }
      : { x: 0, y: 12.5, z: 12.5 };
    const camTarget = mode === "roulette" ? { x: 0, y: 0.8, z: 0 } : focus;
    World3D.render(elapsed, camTarget, camOffset);
  }

  // ---- Multiplayer Event Wiring ----
  ChamberNet.on("status", (st) => {
    const ok = st === "connected";
    ui.net.textContent = ok ? "Online" : st === "connecting" ? "Connecting..." : "Offline (Solo)";
    ui.net.className = "pill net " + (ok ? "online" : "offline");
    ui.menuNet.textContent = ok ? "● Connected to 3D Chamber Server" : "Server offline — Solo Practice vs AI ready!";
    ui.menuNet.className = "mp-status" + (ok ? "" : " offline");
    ui.btnCreate.disabled = !ok; ui.btnQuick.disabled = !ok; ui.btnJoin.disabled = !ok;
  });

  function updateLiveUsers(msg) {
    const on = Math.max(1, Number(msg.online) || 1);
    const pl = Math.max(0, Number(msg.playing) || 0);
    const rm = Math.max(0, Number(msg.rooms) || 0);
    const txt = pl > 0 ? `🟢 ${on} Online · ${pl} Playing` : `🟢 ${on} Online`;
    const tip = `${on} connected browser(s) · ${pl} actively playing · ${rm} active room(s)`;
    if (ui.hudUsers) { ui.hudUsers.textContent = txt; ui.hudUsers.title = tip; }
    if (ui.menuUsers) { ui.menuUsers.textContent = txt; ui.menuUsers.title = tip; }
  }
  ChamberNet.on("stats", updateLiveUsers);

  ChamberNet.on("welcome", (msg) => {
    updateLiveUsers(msg);
    syncProfile();
    ChamberNet.send({ t: "activity", playing: state === "playing" });
    if (pendingRoom) {
      const c = pendingRoom.toUpperCase();
      pendingRoom = null;
      ui.code.value = c;
      ChamberNet.send({ t: "join", code: c, password: ui.pass.value.trim() });
    }
  });
  ChamberNet.on("ping", (ms) => { if (ChamberNet.isConnected()) ui.net.textContent = `Online · ${ms}ms`; });
  ChamberNet.on("err", ({ msg, needPassword, code }) => {
    if (needPassword && code) { ui.code.value = code; ui.pass.focus(); }
    showErr(msg);
  });

  ChamberNet.on("room", (room) => {
    currentRoom = room;
    state = "lobby";
    ui.menu.classList.add("hidden");
    ui.board.classList.add("hidden");
    ui.rPanel.classList.add("hidden");
    ui.specBar.classList.add("hidden");
    ui.lobby.classList.remove("hidden");

    ui.lobbyTag.textContent = room.public ? "PUBLIC CHAMBER" : room.hasPassword ? "🔒 PRIVATE PASSWORD CHAMBER" : "PRIVATE CHAMBER";
    ui.lobbyCode.textContent = room.code;
    ui.lobbyCount.textContent = `Subjects in Chamber (${room.players.length} / 6)`;
    ui.selRoomMode.value = room.modeChoice || "party";

    const myId = ChamberNet.getId();
    const isHost = room.hostId === myId;
    ui.hostRow.style.opacity = isHost ? "1" : "0.6";
    ui.selRoomMode.disabled = !isHost;
    ui.btnStart.classList.toggle("hidden", !isHost);
    ui.waitHost.classList.toggle("hidden", isHost);

    ui.lobbyRoster.textContent = "";
    room.players.forEach((p) => {
      const el = document.createElement("div");
      el.className = "roster-item";
      const dot = document.createElement("span");
      dot.className = "dot"; dot.style.background = safeColor(p.color);
      const sp = document.createElement("span");
      sp.textContent = p.id === myId ? `${p.name} (You)` : p.name;
      el.append(dot, sp);
      if (p.isHost) {
        const ht = document.createElement("span"); ht.className = "host-tag"; ht.textContent = "★ HOST";
        el.appendChild(ht);
      }
      ui.lobbyRoster.appendChild(el);
    });
  });

  ChamberNet.on("left", () => {
    currentRoom = null; state = "menu";
    ui.touchHud.classList.add("hidden");
    ui.lobby.classList.add("hidden"); ui.board.classList.add("hidden"); ui.menu.classList.remove("hidden");
  });

  ChamberNet.on("round", (msg) => {
    startRound({
      multiplayer: true,
      mode: msg.mode,
      roundNum: msg.roundNum,
      totalRounds: msg.totalRounds,
      seed: msg.seed,
      roster: msg.players,
      holderId: msg.holderId,
      roulette: msg.roulette
    });
  });

  ChamberNet.on("s", ({ p }) => {
    if (!p) return;
    for (const [cid, arr] of Object.entries(p)) {
      if (remoteMap[cid]) remoteMap[cid].applyNet(arr);
    }
  });

  ChamberNet.on("shove", ({ targetId, dx, dz }) => {
    const tgt = subjects.find((s) => s.id === targetId);
    if (tgt && tgt.alive) {
      tgt.knockdownTimer = 0.48;
    }
    if (player && player.id === targetId && player.alive) {
      player.vx = dx; player.vz = dz; player.vy = Math.max(player.vy, 2.4);
      ChamberAudio.shove();
      World3D.addShake(0.45);
      showToast("💥 PUSHED!", 1000);
    }
  });

  ChamberNet.on("tag", ({ holderId }) => {
    Minigames.setHolder(holderId);
    const s = subjects.find((x) => x.id === holderId);
    if (s) showToast(`💣 ${s.name} HAS THE HOT CORE!`, 1500);
  });

  ChamberNet.on("elim", ({ id, name }) => {
    const s = subjects.find((x) => x.id === id);
    if (s) s.alive = false;
    showToast(`☠ ${name} ELIMINATED!`, 1800);
  });

  ChamberNet.on("rpeek", ({ live }) => {
    showToast(live ? "🔍 SCANNER: NEXT CHAMBER IS LIVE ⚡!" : "🔍 SCANNER: NEXT CHAMBER IS BLANK!", 3000);
  });

  ChamberNet.on("rshot", (msg) => {
    const tgt = subjects.find((s) => s.id === msg.targetId);
    const sht = subjects.find((s) => s.id === msg.shooterId);
    if (tgt) Minigames.pointRigAt(tgt);
    if (msg.live) {
      Minigames.flashRig();
      ChamberAudio.zap();
      World3D.addShake(0.85);
      if (tgt) tgt.alive = false;
      showToast(`⚡ LIVE BLAST! ${tgt ? tgt.name : ""} ELIMINATED!`, 2400);
    } else {
      ChamberAudio.clickBlank();
      showToast(msg.bonus ? `*CLICK* BLANK! ${sht ? sht.name : ""} +1 PT & EXTRA TURN!` : `*CLICK* BLANK! ${tgt ? tgt.name : ""} SURVIVED!`, 2000);
    }
    netRoulette = msg.roulette;
    if (msg.players) {
      msg.players.forEach((rp) => {
        const s = subjects.find((x) => x.id === rp.id);
        if (s) { s.score = rp.score; s.alive = rp.alive; }
      });
    }
    refreshRouletteUI();
  });

  ChamberNet.on("roundend", (msg) => {
    state = "board";
    ui.rPanel.classList.add("hidden");
    ui.specBar.classList.add("hidden");
    ui.touchHud.classList.add("hidden");
    ChamberAudio.win();
    const isHost = currentRoom && currentRoom.hostId === ChamberNet.getId();
    renderScoreboard(
      msg.players,
      msg.hasMore ? "ROUND COMPLETE" : "FINAL ROUND COMPLETE",
      `${msg.winnerName} Survived!`,
      isHost,
      msg.hasMore ? "Start Next Minigame →" : "Final Results →"
    );
  });

  ChamberNet.on("gameover", (msg) => {
    state = "board";
    ui.rPanel.classList.add("hidden");
    ui.specBar.classList.add("hidden");
    ui.touchHud.classList.add("hidden");
    ChamberAudio.win();
    const isHost = currentRoom && currentRoom.hostId === ChamberNet.getId();
    const champ = msg.players[0];
    renderScoreboard(
      msg.players,
      "TEST PROTOCOL COMPLETE",
      champ ? `🏆 ${champ.name} WINS THE CHAMBER!` : "MATCH OVER",
      isHost,
      "Return to Chamber Lobby"
    );
  });

  // Exact mobile viewport height lock (prevents bottom browser bar from cutting off joystick/buttons!)
  function syncViewportHeight() {
    const vh = Math.floor(window.visualViewport ? window.visualViewport.height : window.innerHeight);
    if (vh > 100) document.documentElement.style.setProperty("--app-h", `${vh}px`);
  }
  syncViewportHeight();
  window.addEventListener("resize", syncViewportHeight);
  window.addEventListener("orientationchange", () => setTimeout(syncViewportHeight, 120));
  if (window.visualViewport) window.visualViewport.addEventListener("resize", syncViewportHeight);

  // ---- Multi-Touch Floating Left-Half Analog Stick & Jump/Push Buttons ----
  function getJoyRadius() {
    return Math.max(34, (ui.joyBase.offsetWidth || 98) * 0.42);
  }
  function updateJoyPos(clientX, clientY) {
    const maxR = getJoyRadius();
    let dx = clientX - touchInput.originX;
    let dy = clientY - touchInput.originY;
    const d = Math.hypot(dx, dy);
    if (d > maxR) { dx = (dx / d) * maxR; dy = (dy / d) * maxR; }
    ui.joyKnob.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)`;
    const norm = Math.min(1, d / maxR);
    if (norm < 0.1) {
      touchInput.x = 0; touchInput.z = 0;
    } else {
      const boosted = Math.min(1, (norm - 0.1) / 0.72);
      const scale = boosted / (d || 1);
      touchInput.x = dx * scale;
      touchInput.z = dy * scale;
    }
  }
  function startJoyAt(id, clientX, clientY) {
    touchInput.joyId = id;
    const zRect = ui.joyZone.getBoundingClientRect();
    const half = (ui.joyBase.offsetWidth || 98) / 2;
    const localX = Math.max(half, Math.min(zRect.width - half, clientX - zRect.left));
    const localY = Math.max(half, Math.min(zRect.height - half, clientY - zRect.top));
    touchInput.originX = zRect.left + localX;
    touchInput.originY = zRect.top + localY;
    ui.joyBase.style.left = `${(localX - half).toFixed(0)}px`;
    ui.joyBase.style.top = `${(localY - half).toFixed(0)}px`;
    ui.joyBase.style.bottom = "auto";
    ui.joyBase.classList.add("active");
    updateJoyPos(clientX, clientY);
  }
  function resetJoy() {
    touchInput.joyId = null; touchInput.x = 0; touchInput.z = 0;
    ui.joyKnob.style.transform = "translate(0px, 0px)";
    ui.joyBase.classList.remove("active");
    ui.joyBase.style.left = ""; ui.joyBase.style.top = ""; ui.joyBase.style.bottom = "";
  }
  window.addEventListener("touchstart", () => {
    if (!isTouchDevice) {
      isTouchDevice = true;
      if (ui.btnTouchToggle) ui.btnTouchToggle.textContent = "📱 Pad: ON";
      if (state === "playing" && Minigames.getMode() !== "roulette" && player && player.alive) {
        ui.touchHud.classList.remove("hidden");
      }
    }
  }, { passive: true, once: true });

  ui.touchHud.addEventListener("contextmenu", (e) => e.preventDefault());

  ui.joyZone.addEventListener("touchstart", (e) => {
    e.preventDefault(); e.stopPropagation();
    if (touchInput.joyId === null && e.changedTouches.length) {
      const t = e.changedTouches[0];
      startJoyAt(t.identifier, t.clientX, t.clientY);
    }
  }, { passive: false });

  window.addEventListener("touchmove", (e) => {
    if (touchInput.joyId === null) return;
    for (const t of e.changedTouches) {
      if (t.identifier === touchInput.joyId) {
        e.preventDefault();
        updateJoyPos(t.clientX, t.clientY);
        break;
      }
    }
  }, { passive: false });

  function handleWindowTouchEnd(e) {
    for (const t of e.changedTouches) {
      if (t.identifier === touchInput.joyId) resetJoy();
      if (touchInput.jumpIds.delete(t.identifier) && touchInput.jumpIds.size === 0) {
        touchInput.jump = false; ui.tJump.classList.remove("pressed");
      }
      if (touchInput.pushIds.delete(t.identifier) && touchInput.pushIds.size === 0) {
        touchInput.push = false; ui.tPush.classList.remove("pressed");
      }
    }
  }
  window.addEventListener("touchend", handleWindowTouchEnd, { passive: true });
  window.addEventListener("touchcancel", handleWindowTouchEnd, { passive: true });

  ui.joyZone.addEventListener("pointerdown", (e) => {
    if (e.pointerType === "touch") return;
    e.preventDefault(); e.stopPropagation();
    if (touchInput.joyId === null) {
      ui.joyZone.setPointerCapture?.(e.pointerId);
      startJoyAt("p-" + e.pointerId, e.clientX, e.clientY);
    }
  });
  ui.joyZone.addEventListener("pointermove", (e) => {
    if (touchInput.joyId === "p-" + e.pointerId) { e.preventDefault(); updateJoyPos(e.clientX, e.clientY); }
  });
  ui.joyZone.addEventListener("pointerup", (e) => { if (touchInput.joyId === "p-" + e.pointerId) resetJoy(); });
  ui.joyZone.addEventListener("pointercancel", (e) => { if (touchInput.joyId === "p-" + e.pointerId) resetJoy(); });

  ui.tJump.addEventListener("touchstart", (e) => {
    e.preventDefault(); e.stopPropagation();
    for (const t of e.changedTouches) touchInput.jumpIds.add(t.identifier);
    touchInput.jump = true; ui.tJump.classList.add("pressed");
  }, { passive: false });
  ui.tJump.addEventListener("mousedown", (e) => { e.stopPropagation(); touchInput.jump = true; ui.tJump.classList.add("pressed"); });

  ui.tPush.addEventListener("touchstart", (e) => {
    e.preventDefault(); e.stopPropagation();
    for (const t of e.changedTouches) touchInput.pushIds.add(t.identifier);
    touchInput.push = true; ui.tPush.classList.add("pressed");
  }, { passive: false });
  ui.tPush.addEventListener("mousedown", (e) => { e.stopPropagation(); touchInput.push = true; ui.tPush.classList.add("pressed"); });
  window.addEventListener("mouseup", () => {
    if (touchInput.jumpIds.size === 0 && touchInput.jump) { touchInput.jump = false; ui.tJump.classList.remove("pressed"); }
    if (touchInput.pushIds.size === 0 && touchInput.push) { touchInput.push = false; ui.tPush.classList.remove("pressed"); }
  });

  if (ui.btnTouchToggle) {
    ui.btnTouchToggle.onclick = () => {
      isTouchDevice = !isTouchDevice;
      ui.btnTouchToggle.textContent = isTouchDevice ? "📱 Pad: ON" : "📱 Pad: OFF";
      if (state === "playing" && Minigames.getMode() !== "roulette" && player && player.alive) {
        ui.touchHud.classList.toggle("hidden", !isTouchDevice);
      } else {
        ui.touchHud.classList.add("hidden");
      }
    };
  }

  // ---- Input & Button Bindings ----
  viewport.addEventListener("contextmenu", (e) => e.preventDefault());
  viewport.addEventListener("mousedown", (e) => {
    const m = Minigames.getMode();
    if (state !== "playing" || !player || !player.alive || m === "roulette") return;
    if (e.button === 0 && m !== "hotcore") performShove(player);
    if (e.button === 2 && Minigames.isOnSolidFloor(player.x, player.z) && player.y <= 0.05) {
      player.vy = 9.4;
      ChamberAudio.jump();
    }
  });
  window.addEventListener("keydown", (e) => {
    if (document.activeElement && document.activeElement.tagName === "INPUT") return;
    if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.code)) e.preventDefault();
    keys.add(e.code);
    if (e.code === "KeyM") {
      ChamberAudio.muted = !ChamberAudio.muted;
      ui.mute.textContent = ChamberAudio.muted ? "🔇 M" : "🔊 M";
    }
  });
  window.addEventListener("keyup", (e) => keys.delete(e.code));

  document.getElementById("btn-solo").onclick = () => startSoloMatch(ui.selSolo.value);
  ui.btnCreate.onclick = () => { syncProfile(); ChamberNet.send({ t: "create", public: false, password: ui.pass.value.trim() }); };
  ui.btnQuick.onclick = () => { syncProfile(); ChamberNet.send({ t: "quick" }); };
  ui.btnJoin.onclick = () => {
    const c = ui.code.value.trim().toUpperCase();
    if (!c) return showErr("Enter a Chamber Key first.");
    syncProfile();
    ChamberNet.send({ t: "join", code: c, password: ui.pass.value.trim() });
  };
  ui.selRoomMode.onchange = () => ChamberNet.send({ t: "config", modeChoice: ui.selRoomMode.value });
  ui.btnStart.onclick = () => ChamberNet.send({ t: "start" });
  document.getElementById("btn-leave").onclick = () => ChamberNet.send({ t: "leave" });
  ui.btnCopy.onclick = async () => {
    if (!currentRoom) return;
    const url = ChamberNet.getInviteUrl(currentRoom.code);
    try {
      await navigator.clipboard.writeText(url);
      ui.btnCopy.textContent = "✓ Copied Link!";
      setTimeout(() => (ui.btnCopy.textContent = "📋 Copy Invite Link"), 1800);
    } catch { prompt("Share this Chamber link:", url); }
  };

  ui.btnNext.onclick = () => {
    if (!isMultiplayer) {
      if (soloRoundIdx < soloQueue.length) {
        startRound({
          multiplayer: false,
          mode: soloQueue[soloRoundIdx],
          roundNum: soloRoundIdx + 1,
          totalRounds: soloQueue.length,
          seed: Math.floor(Math.random() * 999999),
          roster: subjects.map((s) => ({ id: s.id, name: s.name, color: s.color, score: s.score }))
        });
      } else {
        startSoloMatch(ui.selSolo.value);
      }
    } else if (ui.btnNext.textContent.includes("Lobby")) {
      ChamberNet.send({ t: "lobby" });
    } else {
      ChamberNet.send({ t: "next" });
    }
  };
  document.getElementById("btn-board-menu").onclick = () => {
    if (isMultiplayer) ChamberNet.send({ t: "leave" });
    ChamberNet.send({ t: "activity", playing: false });
    state = "menu";
    ui.touchHud.classList.add("hidden");
    ui.board.classList.add("hidden"); ui.rPanel.classList.add("hidden"); ui.menu.classList.remove("hidden");
  };
  document.getElementById("btn-spec-prev").onclick = () => {
    const a = subjects.filter((s) => s.alive); if (!a.length) return;
    specTarget = a[(a.indexOf(specTarget) - 1 + a.length) % a.length];
  };
  document.getElementById("btn-spec-next").onclick = () => {
    const a = subjects.filter((s) => s.alive); if (!a.length) return;
    specTarget = a[(a.indexOf(specTarget) + 1) % a.length];
  };
  ui.mute.onclick = () => {
    ChamberAudio.muted = !ChamberAudio.muted;
    ui.mute.textContent = ChamberAudio.muted ? "🔇 M" : "🔊 M";
  };

  ChamberNet.connect();
  requestAnimationFrame(loop);
})();
