// Deterministic Seeded PRNG + All 4 Playable 3D Industrial Minigames
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const MINIGAME_INFO = {
  crusher: {
    name: "CRUSHER GRID",
    hint: "Tiles flash amber, then DROP! Space / Click = PUSH rivals off · Shift = Jump gaps!"
  },
  laser: {
    name: "LASER SWEEP",
    hint: "Lasers speed up every 5s! Shift / Right-Click = Jump over beams · Space / Click = PUSH rivals!"
  },
  hotcore: {
    name: "HOT CORE",
    hint: "Pass the ticking Reactor Core before 0! Touch a rival to tag them · Shift = Jump (Pushing Disabled)!"
  },
  roulette: {
    name: "HAZARD ROULETTE",
    hint: "6-Chamber Voltage Rig! Fire at Self for +1 bonus pt & extra turn on Blank, or Zap a Rival!"
  }
};

const Minigames = (() => {
  let mode = "crusher";
  let rand = mulberry32(1);
  let elapsed = 0;

  // Crusher state
  let tiles = [];
  let nextDropTime = 2.0;

  // Laser state
  let laserGroup = null;
  let laserAngle = 0;
  let laserSpeed = 1.2;

  // Hot Core state
  let holderId = null;
  let coreFuse = 11.0;
  let tagCooldown = 0;
  let lastTickInt = 12;
  let pillars = [];

  // Roulette state
  let rigGroup = null;
  let rigTargetYaw = 0;
  let rigSpark = null;
  let sparkTimer = 0;
  let localRoulette = null; // used in Solo vs AI bots

  function setup(newMode, seed, subjects, initialHolderId, netRoulette) {
    mode = newMode;
    rand = mulberry32(seed);
    elapsed = 0;
    tiles = [];
    pillars = [];
    laserGroup = null;
    rigGroup = null;
    rigSpark = null;
    sparkTimer = 0;
    localRoulette = null;

    World3D.clearArena();
    const arena = World3D.getArena();
    const { hazardTex, grateTex, grateBump } = World3D.getTextures();

    if (mode === "crusher") {
      nextDropTime = 2.0;
      const gridN = 6, tileSize = 2.4, gap = 0.16;
      const step = tileSize + gap;
      const offset = ((gridN - 1) * step) / 2;

      for (let gx = 0; gx < gridN; gx++) {
        for (let gz = 0; gz < gridN; gz++) {
          const mat = new THREE.MeshStandardMaterial({
            map: grateTex, bumpMap: grateBump, bumpScale: 0.08,
            color: 0xdbe3ee, roughness: 0.45, metalness: 0.42,
            emissive: 0x0c1118, emissiveIntensity: 0.25
          });
          const mesh = new THREE.Mesh(new THREE.BoxGeometry(tileSize, 0.55, tileSize), mat);
          const x = gx * step - offset, z = gz * step - offset;
          mesh.position.set(x, -0.28, z);
          mesh.receiveShadow = true;
          arena.add(mesh);
          tiles.push({ mesh, mat, x, z, half: tileSize * 0.5, state: "solid", timer: 0 });
        }
      }

      subjects.forEach((s, i) => {
        const a = (i / Math.max(1, subjects.length)) * Math.PI * 2;
        s.resetAt(Math.cos(a) * 4.2, 0, Math.sin(a) * 4.2);
      });
    } else if (mode === "laser") {
      laserAngle = 0;
      laserSpeed = 1.25;
      const plat = new THREE.Mesh(
        new THREE.CylinderGeometry(8.6, 9.0, 0.8, 28),
        new THREE.MeshStandardMaterial({ map: grateTex, color: 0x71717a, roughness: 0.75, metalness: 0.5 })
      );
      plat.position.y = -0.4;
      plat.receiveShadow = true;
      arena.add(plat);

      const rim = new THREE.Mesh(
        new THREE.TorusGeometry(8.55, 0.18, 8, 32),
        new THREE.MeshStandardMaterial({ map: hazardTex, roughness: 0.5 })
      );
      rim.rotation.x = Math.PI / 2;
      rim.position.y = 0.05;
      arena.add(rim);

      // Rotating central laser turret (2.5s charging grace period so nobody gets insta-zapped!)
      laserGroup = new THREE.Group();
      const hub = new THREE.Mesh(
        new THREE.CylinderGeometry(0.9, 1.1, 2.2, 12),
        new THREE.MeshStandardMaterial({ color: 0x27272a, metalness: 0.8, roughness: 0.3 })
      );
      hub.position.y = 1.1;
      laserGroup.add(hub);

      const beamMat1 = new THREE.MeshBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.4 });
      const beam1 = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 17.2, 8), beamMat1);
      beam1.rotation.z = Math.PI / 2;
      beam1.position.y = 0.78;
      laserGroup.add(beam1);

      const beamMat2 = new THREE.MeshBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.4 });
      const beam2 = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 17.2, 8), beamMat2);
      beam2.rotation.x = Math.PI / 2;
      beam2.position.y = 0.78;
      laserGroup.add(beam2);
      laserGroup.userData = { beamMat1, beamMat2, armed: false };

      arena.add(laserGroup);

      // Spawn safely between the cross beams (at 45° diagonal offsets!)
      subjects.forEach((s, i) => {
        const a = (i / Math.max(1, subjects.length)) * Math.PI * 2 + Math.PI * 0.25;
        s.resetAt(Math.cos(a) * 5.2, 0, Math.sin(a) * 5.2);
      });
    } else if (mode === "hotcore") {
      coreFuse = 11.0;
      lastTickInt = 12;
      tagCooldown = 0;
      holderId = initialHolderId || (subjects[0] ? subjects[0].id : null);

      const floor = new THREE.Mesh(
        new THREE.BoxGeometry(19, 0.8, 19),
        new THREE.MeshStandardMaterial({ map: grateTex, color: 0x6b7280, roughness: 0.75, metalness: 0.45 })
      );
      floor.position.y = -0.4;
      floor.receiveShadow = true;
      arena.add(floor);

      // Steel perimeter bumpers + 4 industrial cover crates
      const wallMat = new THREE.MeshStandardMaterial({ map: hazardTex, roughness: 0.6 });
      [[0, -9.5, 19.6, 1.2, 0.6], [0, 9.5, 19.6, 1.2, 0.6], [-9.5, 0, 0.6, 1.2, 19.6], [9.5, 0, 0.6, 1.2, 19.6]].forEach(([x, z, w, h, d]) => {
        const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat);
        m.position.set(x, 0.6, z);
        arena.add(m);
      });

      const crateMat = new THREE.MeshStandardMaterial({ color: 0x3f3f46, roughness: 0.7, metalness: 0.5 });
      [[-4, -4], [4, -4], [-4, 4], [4, 4]].forEach(([px, pz]) => {
        const p = new THREE.Mesh(new THREE.BoxGeometry(2.1, 2.2, 2.1), crateMat);
        p.position.set(px, 1.1, pz);
        p.castShadow = true;
        arena.add(p);
        pillars.push({ x: px, z: pz, half: 1.05 });
      });

      subjects.forEach((s, i) => {
        const a = (i / Math.max(1, subjects.length)) * Math.PI * 2;
        s.resetAt(Math.cos(a) * 6.4, 0, Math.sin(a) * 6.4);
      });
    } else if (mode === "roulette") {
      // Gritty Industrial Round Roulette Chamber Table
      const floor = new THREE.Mesh(
        new THREE.CylinderGeometry(11, 11, 0.6, 24),
        new THREE.MeshStandardMaterial({ map: grateTex, color: 0x3f3f46, roughness: 0.85 })
      );
      floor.position.y = -0.3;
      arena.add(floor);

      const table = new THREE.Mesh(
        new THREE.CylinderGeometry(3.5, 3.8, 1.15, 18),
        new THREE.MeshStandardMaterial({ color: 0x27272a, roughness: 0.55, metalness: 0.65 })
      );
      table.position.y = 0.58;
      table.receiveShadow = true;
      arena.add(table);

      const trim = new THREE.Mesh(
        new THREE.TorusGeometry(3.55, 0.1, 8, 24),
        new THREE.MeshStandardMaterial({ map: hazardTex })
      );
      trim.rotation.x = Math.PI / 2;
      trim.position.y = 1.16;
      arena.add(trim);

      // Center 3D Revolving Voltage Rig
      rigGroup = new THREE.Group();
      rigGroup.position.y = 1.55;
      const base = new THREE.Mesh(
        new THREE.CylinderGeometry(0.65, 0.8, 0.5, 12),
        new THREE.MeshStandardMaterial({ color: 0x18181b, metalness: 0.8 })
      );
      const barrel = new THREE.Mesh(
        new THREE.BoxGeometry(0.32, 0.34, 2.4),
        new THREE.MeshStandardMaterial({ color: 0xd97706, metalness: 0.7, roughness: 0.3 })
      );
      barrel.position.set(0, 0.25, 0.9);
      const tip = new THREE.Mesh(
        new THREE.SphereGeometry(0.24, 8, 8),
        new THREE.MeshBasicMaterial({ color: 0xef4444 })
      );
      tip.position.set(0, 0.25, 2.15);
      rigSpark = new THREE.PointLight(0xff4422, 0, 14);
      rigSpark.position.set(0, 0.3, 2.3);
      rigGroup.add(base, barrel, tip, rigSpark);
      arena.add(rigGroup);

      // Seat all subjects facing the center table
      subjects.forEach((s, i) => {
        const a = (i / Math.max(1, subjects.length)) * Math.PI * 2;
        const sx = Math.cos(a) * 4.9, sz = Math.sin(a) * 4.9;
        s.resetAt(sx, 0, sz);
        s.yaw = Math.atan2(-sx, -sz);
      });

      if (!netRoulette) {
        // Solo mode local roulette state
        const chambers = [1, 1, 0, 0, 0, 0];
        for (let i = chambers.length - 1; i > 0; i--) {
          const j = Math.floor(rand() * (i + 1));
          [chambers[i], chambers[j]] = [chambers[j], chambers[i]];
        }
        localRoulette = {
          turnIdx: 0,
          chambers,
          peeked: new Set(),
          aiDelay: 1.5
        };
      }
    }

    // Re-add subject meshes into the fresh arena
    subjects.forEach((s) => {
      s.mesh = World3D.createSubjectMesh(s.name, s.color);
      s.syncMesh(0);
    });
  }

  function isOnSolidFloor(x, z) {
    if (mode === "crusher") {
      for (const t of tiles) {
        if (t.state !== "gone" && Math.abs(x - t.x) <= t.half + 0.35 && Math.abs(z - t.z) <= t.half + 0.35) {
          return true;
        }
      }
      return false;
    }
    if (mode === "laser") return Math.hypot(x, z) <= 8.75;
    if (mode === "hotcore") return Math.abs(x) <= 9.2 && Math.abs(z) <= 9.2;
    return true;
  }

  function resolveArenaCollisions(s) {
    if (mode === "hotcore") {
      s.x = Math.max(-8.7, Math.min(8.7, s.x));
      s.z = Math.max(-8.7, Math.min(8.7, s.z));
      for (const p of pillars) {
        const dx = s.x - p.x, dz = s.z - p.z;
        const lim = p.half + 0.45;
        if (Math.abs(dx) < lim && Math.abs(dz) < lim) {
          if (Math.abs(dx) > Math.abs(dz)) s.x = p.x + Math.sign(dx || 1) * lim;
          else s.z = p.z + Math.sign(dz || 1) * lim;
        }
      }
    }
  }

  function aiSteer(bot, subjects, dt) {
    if (mode === "roulette") return { mx: 0, mz: 0, jump: false, shove: false, sprint: false };
    let mx = 0, mz = 0, jump = false, shove = false, sprint = false;

    if (mode === "crusher") {
      // Find nearest solid (not warning) tile!
      let bestTile = null, bestD = Infinity;
      for (const t of tiles) {
        if (t.state === "solid") {
          const d = Math.hypot(t.x - bot.x, t.z - bot.z);
          if (d < bestD) { bestD = d; bestTile = t; }
        }
      }
      if (bestTile && bestD > 0.7) {
        mx = bestTile.x - bot.x; mz = bestTile.z - bot.z;
        if (!isOnSolidFloor(bot.x + Math.sign(mx) * 0.8, bot.z + Math.sign(mz) * 0.8)) jump = true;
      }
      // Shove nearby rivals off edges!
      for (const o of subjects) {
        if (o !== bot && o.alive && Math.hypot(o.x - bot.x, o.z - bot.z) < 2.1 && Math.random() < 0.04) {
          shove = true;
        }
      }
    } else if (mode === "laser") {
      // Orbit around middle radius & jump when laser arm approaches!
      const r = Math.hypot(bot.x, bot.z);
      if (r > 6.5) { mx = -bot.x; mz = -bot.z; }
      else if (r < 2.8) { mx = bot.x || 1; mz = bot.z; }
      else { mx = -bot.z * 0.5; mz = bot.x * 0.5; }
      const botAng = Math.atan2(bot.z, bot.x);
      const diff1 = Math.abs(Math.sin(botAng - (-laserAngle)));
      const diff2 = Math.abs(Math.cos(botAng - (-laserAngle)));
      if ((diff1 < 0.28 || diff2 < 0.28) && bot.y <= 0.05) jump = true;
    } else if (mode === "hotcore") {
      const isHolder = bot.id === holderId;
      let target = null, bestD = Infinity;
      for (const o of subjects) {
        if (o === bot || !o.alive) continue;
        const d = Math.hypot(o.x - bot.x, o.z - bot.z);
        if (d < bestD) { bestD = d; target = o; }
      }
      if (target) {
        if (isHolder) {
          mx = target.x - bot.x; mz = target.z - bot.z;
          sprint = true;
        } else {
          // Run away from holder!
          const holder = subjects.find((s) => s.id === holderId);
          if (holder) {
            mx = bot.x - holder.x; mz = bot.z - holder.z;
            if (Math.hypot(mx, mz) < 4.5) sprint = true;
            // Avoid getting trapped in corners
            if (Math.abs(bot.x) > 7.2) mx -= Math.sign(bot.x) * 3;
            if (Math.abs(bot.z) > 7.2) mz -= Math.sign(bot.z) * 3;
          }
        }
      }
    }

    const len = Math.hypot(mx, mz) || 1;
    return { mx: mx / len, mz: mz / len, jump, shove, sprint };
  }

  function update(dt, subjects, callbacks) {
    elapsed += dt;
    if (sparkTimer > 0) {
      sparkTimer -= dt;
      if (rigSpark) rigSpark.intensity = Math.max(0, sparkTimer * 18);
    }

    if (mode === "crusher") {
      if (elapsed >= nextDropTime) {
        const solidTiles = tiles.filter((t) => t.state === "solid");
        // Keep dropping all the way down to 1 final tile (and drop even the last tile in sudden death after 26s so stalemates NEVER happen!)
        const minRemain = elapsed > 26 ? 0 : 1;
        const count = Math.min(solidTiles.length - minRemain, Math.max(1, Math.floor(2 + elapsed / 8)));
        for (let i = 0; i < count; i++) {
          if (solidTiles.length <= minRemain) break;
          const idx = Math.floor(rand() * solidTiles.length);
          const pick = solidTiles.splice(idx, 1)[0];
          pick.state = "warn";
          pick.timer = 1.55;
          pick.mat.color.setHex(0xfbbf24);
          pick.mat.emissive.setHex(0xb45309);
          pick.mat.emissiveIntensity = 0.75;
        }
        if (count > 0) ChamberAudio.warn();
        nextDropTime = elapsed + Math.max(1.1, 2.2 - elapsed * 0.04);
      }
      for (const t of tiles) {
        if (t.state === "warn") {
          t.timer -= dt;
          t.mesh.position.x = t.x + (Math.random() - 0.5) * 0.08;
          if (t.timer < 0.55) {
            t.mat.color.setHex(0xff3b30);
            t.mat.emissive.setHex(0xdc2626);
            t.mat.emissiveIntensity = 1.1;
          }
          if (t.timer <= 0) {
            t.state = "falling";
            World3D.burstSparks(t.x, 0.1, t.z, 0xff9f43, 8);
            ChamberAudio.drop();
          }
        } else if (t.state === "falling") {
          t.mesh.position.y -= 16 * dt;
          if (t.mesh.position.y < -12) {
            t.state = "gone";
            t.mesh.visible = false;
          }
        }
      }
    } else if (mode === "laser") {
      // 2.5-second warm-up grace period (beams blink amber harmlessly before igniting!)
      const grace = 2.5;
      const armed = elapsed >= grace;
      if (laserGroup && laserGroup.userData) {
        const ud = laserGroup.userData;
        if (!armed) {
          const blink = 0.25 + Math.abs(Math.sin(elapsed * 8)) * 0.45;
          ud.beamMat1.opacity = blink;
          ud.beamMat2.opacity = blink;
        } else if (!ud.armed) {
          ud.armed = true;
          ud.beamMat1.color.setHex(0xff1e3c);
          ud.beamMat2.color.setHex(0xff7b00);
          ud.beamMat1.opacity = 1.0;
          ud.beamMat2.opacity = 1.0;
          ChamberAudio.warn();
        }
      }

      if (!armed) return;
      const activeTime = elapsed - grace;
      laserSpeed = Math.min(2.8, 0.72 + activeTime * 0.055);
      laserAngle += laserSpeed * dt;
      if (laserGroup) laserGroup.rotation.y = laserAngle;

      // Check laser hits on active local/AI subjects
      for (const s of subjects) {
        if (!s.alive || s.isRemote) continue;
        if (s.y > 0.95) continue; // safely jumped over!
        const r = Math.hypot(s.x, s.z);
        if (r < 1.1 || r > 8.6) continue;
        // Distance to rotating cross beams
        const cos = Math.cos(laserAngle), sin = Math.sin(laserAngle);
        const rx = s.x * cos - s.z * sin;
        const rz = s.x * sin + s.z * cos;
        if (Math.abs(rx) < 0.42 || Math.abs(rz) < 0.42) {
          ChamberAudio.zap();
          World3D.burstSparks(s.x, s.y + 1.0, s.z, 0xff2244, 18);
          World3D.addShake(0.6);
          callbacks.onElim(s, "Zapped by Laser!");
        }
      }
    } else if (mode === "hotcore") {
      if (tagCooldown > 0) tagCooldown -= dt;
      coreFuse -= dt;
      const ceilF = Math.ceil(coreFuse);
      if (ceilF < lastTickInt && ceilF >= 1) {
        lastTickInt = ceilF;
        ChamberAudio.tick(ceilF <= 3);
      }

      // Show carried core on holder
      for (const s of subjects) {
        if (s.mesh && s.mesh.userData.core) {
          s.mesh.userData.core.visible = s.alive && s.id === holderId;
          if (s.mesh.userData.core.visible) {
            const sc = 1 + Math.sin(elapsed * (coreFuse < 3 ? 28 : 12)) * 0.2;
            s.mesh.userData.core.scale.set(sc, sc, sc);
          }
        }
      }

      // Check tag handoff
      const holder = subjects.find((s) => s.id === holderId && s.alive);
      if (holder && tagCooldown <= 0 && !holder.isRemote) {
        for (const o of subjects) {
          if (o === holder || !o.alive) continue;
          if (Math.hypot(o.x - holder.x, o.z - holder.z) < 1.85) {
            holderId = o.id;
            tagCooldown = 0.7;
            ChamberAudio.tag();
            World3D.burstSparks(o.x, o.y + 1.2, o.z, 0xff5a1f, 12);
            callbacks.onTag(o);
            break;
          }
        }
      }

      // Detonate!
      if (coreFuse <= 0) {
        if (holder) {
          ChamberAudio.boom();
          World3D.burstSparks(holder.x, holder.y + 1.2, holder.z, 0xff5a1f, 26);
          World3D.addShake(0.95);
          callbacks.onElim(holder, "Reactor Core Detonated!");
        }
        const rem = subjects.filter((s) => s.alive);
        if (rem.length > 1) {
          holderId = rem[Math.floor(rand() * rem.length)].id;
          coreFuse = 9.5;
          lastTickInt = 10;
        }
      }
    } else if (mode === "roulette") {
      if (rigGroup) {
        const diff = ((rigTargetYaw - rigGroup.rotation.y + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
        rigGroup.rotation.y += diff * Math.min(1, 9 * dt);
      }
      // Solo mode AI bot turns
      if (localRoulette) {
        const alive = subjects.filter((s) => s.alive);
        if (alive.length > 1) {
          const turnSubj = alive[localRoulette.turnIdx % alive.length];
          if (!turnSubj.isPlayer) {
            localRoulette.aiDelay -= dt;
            if (localRoulette.aiDelay <= 0) {
              localRoulette.aiDelay = 1.6;
              const action = Math.random() < 0.35 ? "self" : "target";
              const others = alive.filter((o) => o !== turnSubj);
              const tgt = action === "self" ? turnSubj : others[Math.floor(rand() * others.length)];
              callbacks.onSoloRouletteShot(turnSubj, tgt);
            }
          }
        }
      }
    }
  }

  function pointRigAt(subject) {
    if (subject) rigTargetYaw = Math.atan2(subject.x, subject.z);
  }
  function flashRig() { sparkTimer = 0.35; }
  function setHolder(id) { holderId = id; tagCooldown = 0.65; }

  return {
    setup,
    update,
    isOnSolidFloor,
    resolveArenaCollisions,
    aiSteer,
    pointRigAt,
    flashRig,
    setHolder,
    getMode: () => mode,
    getFuse: () => coreFuse,
    getHolderId: () => holderId,
    getLocalRoulette: () => localRoulette
  };
})();
