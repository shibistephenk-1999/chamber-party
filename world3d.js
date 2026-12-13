// High-Contrast Gritty Low-Poly 3D Industrial Renderer (Three.js + Synthetic Reflections + Volumetric Cones + Sparks)
const World3D = (() => {
  let renderer, scene, camera;
  let mainSpot, rimLight, beaconLight, beaconMesh, pitLight, arenaGroup;
  let hazardTex, grateTex, grateBump, concreteTex;
  let bgGears = [];
  let sparks = [];
  let ambientMotes = null;
  let shake = 0;

  function makeHazardTexture() {
    const c = document.createElement("canvas");
    c.width = 256; c.height = 256;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#141416";
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = "#f59e0b";
    for (let i = -256; i < 512; i += 48) {
      ctx.beginPath();
      ctx.moveTo(i, 0); ctx.lineTo(i + 24, 0);
      ctx.lineTo(i - 232, 256); ctx.lineTo(i - 256, 256);
      ctx.closePath();
      ctx.fill();
    }
    // Gritty rust/wear scratches
    for (let i = 0; i < 180; i++) {
      ctx.fillStyle = i % 2 ? "rgba(0,0,0,0.28)" : "rgba(180,83,9,0.22)";
      ctx.fillRect((i * 47) % 256, (i * 83) % 256, 4 + (i % 9), 2 + (i % 5));
    }
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  function makeGrateTextures() {
    const c = document.createElement("canvas");
    c.width = 256; c.height = 256;
    const ctx = c.getContext("2d");

    // Brushed industrial riveted steel plate
    const g = ctx.createLinearGradient(0, 0, 256, 256);
    g.addColorStop(0, "#4b5563");
    g.addColorStop(0.5, "#333942");
    g.addColorStop(1, "#272c35");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);

    // Beveled frame + inner recessed grate slots
    ctx.strokeStyle = "#6b7280";
    ctx.lineWidth = 8;
    ctx.strokeRect(4, 4, 248, 248);
    ctx.strokeStyle = "#111827";
    ctx.lineWidth = 4;
    ctx.strokeRect(12, 12, 232, 232);

    // Diamond tread / grate cutouts
    for (let x = 28; x < 224; x += 38) {
      for (let y = 28; y < 224; y += 38) {
        ctx.fillStyle = "#181c22";
        ctx.fillRect(x, y, 22, 22);
        ctx.strokeStyle = "#525b68";
        ctx.lineWidth = 2;
        ctx.strokeRect(x, y, 22, 22);
      }
    }

    // Corner metallic bolts + rust patina
    ctx.fillStyle = "#9ca3af";
    [[18, 18], [238, 18], [18, 238], [238, 238]].forEach(([bx, by]) => {
      ctx.beginPath(); ctx.arc(bx, by, 5, 0, Math.PI * 2); ctx.fill();
    });
    for (let i = 0; i < 240; i++) {
      ctx.fillStyle = i % 3 === 0 ? "rgba(180,83,9,0.16)" : "rgba(0,0,0,0.18)";
      ctx.fillRect((i * 71) % 256, (i * 53) % 256, 3 + (i % 7), 2 + (i % 4));
    }

    const col = new THREE.CanvasTexture(c);
    col.wrapS = col.wrapT = THREE.RepeatWrapping;
    col.colorSpace = THREE.SRGBColorSpace;
    const bump = new THREE.CanvasTexture(c);
    bump.wrapS = bump.wrapT = THREE.RepeatWrapping;
    return [col, bump];
  }

  function makeConcreteTexture() {
    const c = document.createElement("canvas");
    c.width = 256; c.height = 256;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#1e2228";
    ctx.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y += 64) {
      ctx.fillStyle = "rgba(0,0,0,0.35)";
      ctx.fillRect(0, y, 256, 3);
      ctx.fillStyle = "rgba(255,255,255,0.05)";
      ctx.fillRect(0, y + 3, 256, 2);
    }
    for (let i = 0; i < 600; i++) {
      const v = 22 + (i % 34);
      ctx.fillStyle = `rgba(${v},${v + 2},${v + 6},0.28)`;
      ctx.fillRect((i * 37) % 256, (i * 91) % 256, 4, 4);
    }
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(4, 2);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  function makeCrtMonitorTexture(line1, line2, accent = "#f59e0b") {
    const c = document.createElement("canvas");
    c.width = 256; c.height = 128;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#081214";
    ctx.fillRect(0, 0, 256, 128);
    ctx.strokeStyle = accent;
    ctx.lineWidth = 6;
    ctx.strokeRect(6, 6, 244, 116);
    ctx.fillStyle = accent;
    ctx.font = "bold 24px monospace";
    ctx.textAlign = "center";
    ctx.fillText(line1, 128, 52);
    ctx.fillStyle = "#e4e4e7";
    ctx.font = "bold 18px monospace";
    ctx.fillText(line2, 128, 92);
    // Scanlines
    ctx.fillStyle = "rgba(0,0,0,0.28)";
    for (let y = 0; y < 128; y += 4) ctx.fillRect(0, y, 256, 2);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  function makeNameSprite(text, colorHex) {
    const c = document.createElement("canvas");
    c.width = 256; c.height = 64;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "rgba(8, 10, 14, 0.85)";
    ctx.fillRect(10, 10, 236, 44);
    ctx.strokeStyle = colorHex || "#f59e0b";
    ctx.lineWidth = 4;
    ctx.strokeRect(10, 10, 236, 44);
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 24px monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text.slice(0, 14), 128, 32);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
    const sp = new THREE.Sprite(mat);
    sp.scale.set(2.5, 0.62, 1);
    return sp;
  }

  function buildSyntheticEnvMap() {
    // Gives metallic steel REAL dramatic warm/cool industrial reflections with zero external HDRIs!
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color(0x10141c);
    const stripWarm = new THREE.Mesh(
      new THREE.PlaneGeometry(18, 4),
      new THREE.MeshBasicMaterial({ color: 0xffc978, side: THREE.DoubleSide })
    );
    stripWarm.position.set(0, 9, 4);
    stripWarm.rotation.x = Math.PI / 2;
    envScene.add(stripWarm);

    const stripCool = new THREE.Mesh(
      new THREE.PlaneGeometry(14, 6),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, side: THREE.DoubleSide })
    );
    stripCool.position.set(-10, 4, -8);
    stripCool.lookAt(0, 0, 0);
    envScene.add(stripCool);

    const floorLava = new THREE.Mesh(
      new THREE.PlaneGeometry(24, 24),
      new THREE.MeshBasicMaterial({ color: 0x9a2414, side: THREE.DoubleSide })
    );
    floorLava.position.set(0, -8, 0);
    floorLava.rotation.x = -Math.PI / 2;
    envScene.add(floorLava);

    const rt = pmrem.fromScene(envScene, 0.04);
    pmrem.dispose();
    return rt.texture;
  }

  function buildChamberArchitecture() {
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x374151, roughness: 0.45, metalness: 0.78 });
    const rustMat = new THREE.MeshStandardMaterial({ color: 0x5c3424, roughness: 0.75, metalness: 0.55 });
    const wallMat = new THREE.MeshStandardMaterial({ map: concreteTex, roughness: 0.88, metalness: 0.15 });
    const hazardMat = new THREE.MeshStandardMaterial({ map: hazardTex, roughness: 0.5, metalness: 0.35 });

    // Enclosing industrial warehouse walls (back, left, right)
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(58, 34, 1.5), wallMat);
    backWall.position.set(0, 6, -18);
    scene.add(backWall);

    const leftWall = new THREE.Mesh(new THREE.BoxGeometry(1.5, 34, 48), wallMat);
    leftWall.position.set(-22, 6, 0);
    scene.add(leftWall);

    const rightWall = leftWall.clone();
    rightWall.position.x = 22;
    scene.add(rightWall);

    // Hazard stripe wainscot trim along back wall
    const trim = new THREE.Mesh(new THREE.BoxGeometry(56, 1.4, 1.8), hazardMat);
    trim.position.set(0, 1.8, -17.4);
    scene.add(trim);

    // Massive vertical industrial I-beam columns + overhead steel trusses
    for (let x = -16; x <= 16; x += 8) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(1.4, 30, 1.8), steelMat);
      col.position.set(x, 6, -16.8);
      scene.add(col);
    }
    const overheadBeam = new THREE.Mesh(new THREE.BoxGeometry(46, 1.2, 1.4), steelMat);
    overheadBeam.position.set(0, 14.5, -10);
    scene.add(overheadBeam);

    // Glowing overhead fluorescent light fixtures + volumetric light cone!
    [-8, 0, 8].forEach((lx) => {
      const tube = new THREE.Mesh(
        new THREE.BoxGeometry(4.2, 0.28, 0.5),
        new THREE.MeshBasicMaterial({ color: 0xfff3d1 })
      );
      tube.position.set(lx, 13.7, -9.8);
      scene.add(tube);

      const cone = new THREE.Mesh(
        new THREE.ConeGeometry(5.5, 16, 16, 1, true),
        new THREE.MeshBasicMaterial({
          color: 0xffd58a, transparent: true, opacity: 0.045, side: THREE.DoubleSide, depthWrite: false
        })
      );
      cone.position.set(lx, 5.8, -9.8);
      scene.add(cone);
    });

    // Huge industrial exhaust pipes along left & right walls
    [-19.5, 19.5].forEach((px) => {
      const pipe = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 32, 12), rustMat);
      pipe.position.set(px, 6, -6);
      scene.add(pipe);
    });

    // Giant Glowing Wall CRT Monitors ("CHAMBER 04 // LIVE TEST" & "SURVIVAL RATE: 12%")
    const crt1 = new THREE.Mesh(
      new THREE.BoxGeometry(7.2, 3.6, 0.6),
      new THREE.MeshBasicMaterial({ map: makeCrtMonitorTexture("CHAMBER // 04", "TEST PROTOCOL LIVE", "#f59e0b") })
    );
    crt1.position.set(-7.5, 7.6, -16.6);
    scene.add(crt1);

    const crt2 = new THREE.Mesh(
      new THREE.BoxGeometry(7.2, 3.6, 0.6),
      new THREE.MeshBasicMaterial({ map: makeCrtMonitorTexture("HAZARD LEVEL", "EXTREME // OBEY", "#ef4444") })
    );
    crt2.position.set(7.5, 7.6, -16.6);
    scene.add(crt2);

    // Giant Rotating Factory Gears mounted on the back wall!
    bgGears = [];
    [[-14, 10.5, -16.2, 3.4, 0.4], [14, 10.5, -16.2, 2.9, -0.55], [0, 11.2, -16.3, 2.2, 0.7]].forEach(([gx, gy, gz, rad, spd]) => {
      const gGroup = new THREE.Group();
      const ring = new THREE.Mesh(new THREE.TorusGeometry(rad, 0.42, 8, 16), rustMat);
      gGroup.add(ring);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const tooth = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.9, 0.55), steelMat);
        tooth.position.set(Math.cos(a) * (rad + 0.45), Math.sin(a) * (rad + 0.45), 0);
        tooth.rotation.z = a;
        gGroup.add(tooth);
      }
      gGroup.position.set(gx, gy, gz);
      gGroup.userData.spd = spd;
      scene.add(gGroup);
      bgGears.push(gGroup);
    });

    // Spinning Red Hazard Beacon on overhead truss
    beaconMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.45, 0.55, 0.8, 10),
      new THREE.MeshBasicMaterial({ color: 0xff2233 })
    );
    beaconMesh.position.set(0, 13.6, -9.8);
    scene.add(beaconMesh);

    // Molten glowing furnace pit floor below the arena
    const pit = new THREE.Mesh(
      new THREE.PlaneGeometry(56, 56),
      new THREE.MeshBasicMaterial({ color: 0x5c140a })
    );
    pit.rotation.x = -Math.PI / 2;
    pit.position.y = -9.5;
    scene.add(pit);

    // Drifting glowing embers / industrial dust motes
    const moteCount = 90;
    const pos = new Float32Array(moteCount * 3);
    for (let i = 0; i < moteCount; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 34;
      pos[i * 3 + 1] = -8 + Math.random() * 20;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 28;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    ambientMotes = new THREE.Points(
      geo,
      new THREE.PointsMaterial({ color: 0xffa94d, size: 0.16, transparent: true, opacity: 0.72 })
    );
    scene.add(ambientMotes);
  }

  function init(container) {
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0c0e13);
    scene.fog = new THREE.FogExp2(0x0c0e13, 0.017);

    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || (window.innerHeight - 52);
    camera = new THREE.PerspectiveCamera(52, w / h, 0.1, 140);
    camera.position.set(0, 14, 15);

    renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(1.5, window.devicePixelRatio || 1));
    renderer.setSize(w, h);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.32;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    // Real metallic reflections so industrial steel shines dramatically!
    scene.environment = buildSyntheticEnvMap();

    hazardTex = makeHazardTexture();
    [grateTex, grateBump] = makeGrateTextures();
    concreteTex = makeConcreteTexture();

    // High-contrast 4-light industrial rig (Warm Sodium Key + Cold Cyan Rim + Red Beacon + Molten Pit Up-light)
    scene.add(new THREE.HemisphereLight(0x94a3b8, 0x451a03, 0.85));

    mainSpot = new THREE.DirectionalLight(0xffe0a8, 1.85);
    mainSpot.position.set(8, 22, 12);
    mainSpot.castShadow = true;
    mainSpot.shadow.mapSize.set(1024, 1024);
    mainSpot.shadow.camera.left = -18; mainSpot.shadow.camera.right = 18;
    mainSpot.shadow.camera.top = 18; mainSpot.shadow.camera.bottom = -18;
    mainSpot.shadow.bias = -0.001;
    scene.add(mainSpot);

    rimLight = new THREE.DirectionalLight(0x38bdf8, 0.95);
    rimLight.position.set(-14, 12, -10);
    scene.add(rimLight);

    beaconLight = new THREE.PointLight(0xff2a3c, 2.8, 38);
    beaconLight.position.set(0, 11, -6);
    scene.add(beaconLight);

    pitLight = new THREE.PointLight(0xff5a1f, 2.6, 36);
    pitLight.position.set(0, -6.5, 0);
    scene.add(pitLight);

    buildChamberArchitecture();

    arenaGroup = new THREE.Group();
    scene.add(arenaGroup);

    window.addEventListener("resize", () => {
      const nw = container.clientWidth || window.innerWidth;
      const nh = container.clientHeight || (window.innerHeight - 52);
      camera.aspect = nw / nh;
      camera.updateProjectionMatrix();
      renderer.setSize(nw, nh);
    });
  }

  function clearArena() {
    while (arenaGroup.children.length) {
      arenaGroup.remove(arenaGroup.children.pop());
    }
    sparks = [];
  }

  function burstSparks(x, y, z, colorHex = 0xffa94d, count = 14) {
    const mat = new THREE.MeshBasicMaterial({ color: colorHex });
    const geo = new THREE.BoxGeometry(0.16, 0.16, 0.16);
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      arenaGroup.add(m);
      const a = Math.random() * Math.PI * 2;
      const sp = 2.5 + Math.random() * 5.5;
      sparks.push({ mesh: m, vx: Math.cos(a) * sp, vy: 2.5 + Math.random() * 5, vz: Math.sin(a) * sp, life: 0.45 + Math.random() * 0.35 });
    }
  }

  function createSubjectMesh(name, colorHex) {
    const root = new THREE.Group();
    const suitMat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.38, metalness: 0.25 });
    const armorMat = new THREE.MeshStandardMaterial({ color: 0x272b33, roughness: 0.35, metalness: 0.78 });
    const visorMat = new THREE.MeshBasicMaterial({ color: 0x7dd3fc });
    const glowMat = new THREE.MeshBasicMaterial({ color: colorHex });

    // Ground contact shadow ring (makes 3D jumping & platform alignment crystal clear!)
    const shadowRing = new THREE.Mesh(
      new THREE.RingGeometry(0.42, 0.62, 16),
      new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.55, side: THREE.DoubleSide })
    );
    shadowRing.rotation.x = -Math.PI / 2;
    shadowRing.position.y = 0.04;
    root.add(shadowRing);

    // Armored Torso + Glowing Chest Core + Backpack Oxygen Tank
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.92, 1.04, 0.58), suitMat);
    torso.position.y = 1.16;
    torso.castShadow = true;
    root.add(torso);

    const chestPlate = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.46, 0.62), armorMat);
    chestPlate.position.set(0, 1.24, 0);
    root.add(chestPlate);

    const chestLed = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.16, 0.06), glowMat);
    chestLed.position.set(0, 1.24, 0.32);
    root.add(chestLed);

    const pack = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.72, 0.32), armorMat);
    pack.position.set(0, 1.22, -0.4);
    pack.castShadow = true;
    root.add(pack);

    // Chunky Industrial Helmet + Bright Visor + Antenna
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.68, 0.72), armorMat);
    head.position.y = 2.04;
    head.castShadow = true;
    root.add(head);

    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.60, 0.26, 0.08), visorMat);
    visor.position.set(0, 2.05, 0.36);
    root.add(visor);

    const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.38, 6), armorMat);
    antenna.position.set(0.24, 2.52, -0.1);
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.07, 6, 6), glowMat);
    tip.position.set(0.24, 2.72, -0.1);
    root.add(antenna, tip);

    // Articulated Legs & Shoulder-Padded Arms
    const legL = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.68, 0.34), armorMat);
    legL.position.set(-0.24, 0.35, 0);
    legL.castShadow = true;
    const legR = legL.clone(); legR.position.x = 0.24;
    root.add(legL, legR);

    const armL = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.78, 0.28), suitMat);
    armL.position.set(-0.62, 1.18, 0);
    armL.castShadow = true;
    const armR = armL.clone(); armR.position.x = 0.62;
    root.add(armL, armR);

    // Glowing Carried Reactor Core (Hot Core mode)
    const core = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.46, 1),
      new THREE.MeshBasicMaterial({ color: 0xff3b30 })
    );
    core.position.set(0, 1.38, 0.78);
    core.visible = false;
    root.add(core);

    const label = makeNameSprite(name, colorHex);
    label.position.set(0, 3.15, 0);
    root.add(label);

    root.userData = { legL, legR, armL, armR, core, visor };
    arenaGroup.add(root);
    return root;
  }

  function render(elapsed, camTarget, camOffset) {
    // Rotate background industrial gears & pulsing beacon
    for (const g of bgGears) g.rotation.z = elapsed * g.userData.spd;

    const beaconAngle = elapsed * 3.2;
    beaconLight.position.x = Math.cos(beaconAngle) * 7;
    beaconLight.position.z = -5 + Math.sin(beaconAngle) * 5;
    beaconLight.intensity = 2.0 + Math.sin(elapsed * 6.5) * 1.1;
    pitLight.intensity = 2.2 + Math.sin(elapsed * 4.0) * 0.6;
    mainSpot.intensity = Math.sin(elapsed * 31) > 0.96 ? 1.1 : 1.85;

    // Rising embers from molten pit
    if (ambientMotes) {
      const arr = ambientMotes.geometry.attributes.position.array;
      for (let i = 1; i < arr.length; i += 3) {
        arr[i] += 0.03;
        if (arr[i] > 12) arr[i] = -8;
      }
      ambientMotes.geometry.attributes.position.needsUpdate = true;
    }

    // Update 3D spark bursts
    for (let i = sparks.length - 1; i >= 0; i--) {
      const sp = sparks[i];
      sp.vy -= 14 * 0.016;
      sp.mesh.position.x += sp.vx * 0.016;
      sp.mesh.position.y += sp.vy * 0.016;
      sp.mesh.position.z += sp.vz * 0.016;
      sp.life -= 0.016;
      if (sp.life <= 0) {
        arenaGroup.remove(sp.mesh);
        sparks.splice(i, 1);
      }
    }

    const tx = camTarget.x, ty = camTarget.y, tz = camTarget.z;
    const ox = camOffset.x, oy = camOffset.y, oz = camOffset.z;
    camera.position.x += (tx + ox - camera.position.x) * 0.1;
    camera.position.y += (ty + oy - camera.position.y) * 0.1;
    camera.position.z += (tz + oz - camera.position.z) * 0.1;

    if (shake > 0.02) {
      camera.position.x += (Math.random() - 0.5) * shake;
      camera.position.y += (Math.random() - 0.5) * shake;
      shake *= 0.86;
    }
    camera.lookAt(tx, ty + 0.9, tz);
    renderer.render(scene, camera);
  }

  return {
    init,
    clearArena,
    createSubjectMesh,
    burstSparks,
    render,
    addShake: (v) => { shake = Math.max(shake, v); },
    getArena: () => arenaGroup,
    getTextures: () => ({ hazardTex, grateTex, grateBump })
  };
})();
