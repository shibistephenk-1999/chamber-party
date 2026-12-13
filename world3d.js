// Low-Poly 3D Industrial Test Chamber Renderer (Three.js, Zero External Models/Textures)
const World3D = (() => {
  let renderer, scene, camera;
  let mainLight, alarmLight, arenaGroup;
  let hazardTex, grateTex;
  let shake = 0;

  function makeHazardTexture() {
    const c = document.createElement("canvas");
    c.width = 128; c.height = 128;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#18181b";
    ctx.fillRect(0, 0, 128, 128);
    ctx.fillStyle = "#eab308";
    for (let i = -128; i < 256; i += 32) {
      ctx.beginPath();
      ctx.moveTo(i, 0); ctx.lineTo(i + 16, 0);
      ctx.lineTo(i - 112, 128); ctx.lineTo(i - 128, 128);
      ctx.closePath();
      ctx.fill();
    }
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
  }

  function makeGrateTexture() {
    const c = document.createElement("canvas");
    c.width = 128; c.height = 128;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#27272a";
    ctx.fillRect(0, 0, 128, 128);
    ctx.strokeStyle = "#3f3f46";
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, 124, 124);
    ctx.fillStyle = "#18181b";
    for (let x = 16; x < 120; x += 28) {
      for (let y = 16; y < 120; y += 28) {
        ctx.fillRect(x, y, 16, 16);
      }
    }
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
  }

  function makeNameSprite(text, colorHex) {
    const c = document.createElement("canvas");
    c.width = 256; c.height = 64;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "rgba(10, 12, 15, 0.78)";
    ctx.fillRect(14, 10, 228, 42);
    ctx.strokeStyle = colorHex || "#f59e0b";
    ctx.lineWidth = 3;
    ctx.strokeRect(14, 10, 228, 42);
    ctx.fillStyle = "#f4f4f5";
    ctx.font = "bold 24px monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text.slice(0, 15), 128, 32);
    const tex = new THREE.CanvasTexture(c);
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
    const sp = new THREE.Sprite(mat);
    sp.scale.set(2.4, 0.6, 1);
    return sp;
  }

  function init(container) {
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0b0c0e);
    scene.fog = new THREE.FogExp2(0x0b0c0e, 0.022);

    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || (window.innerHeight - 52);
    camera = new THREE.PerspectiveCamera(54, w / h, 0.1, 140);
    camera.position.set(0, 15, 16);

    renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(1.5, window.devicePixelRatio || 1));
    renderer.setSize(w, h);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.BasicShadowMap;
    container.appendChild(renderer.domElement);

    hazardTex = makeHazardTexture();
    grateTex = makeGrateTexture();

    // Gritty Industrial Chamber Lighting
    scene.add(new THREE.AmbientLight(0x52525b, 0.85));

    mainLight = new THREE.DirectionalLight(0xfff1d6, 1.25);
    mainLight.position.set(10, 24, 12);
    mainLight.castShadow = true;
    mainLight.shadow.mapSize.set(1024, 1024);
    mainLight.shadow.camera.left = -20;
    mainLight.shadow.camera.right = 20;
    mainLight.shadow.camera.top = 20;
    mainLight.shadow.camera.bottom = -20;
    scene.add(mainLight);

    alarmLight = new THREE.PointLight(0xff3333, 1.4, 42);
    alarmLight.position.set(-10, 10, -10);
    scene.add(alarmLight);

    // Distant factory chamber walls & warning pit glow below
    const wallMat = new THREE.MeshStandardMaterial({ color: 0x16181c, roughness: 0.92, metalness: 0.35 });
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(64, 34, 1), wallMat);
    backWall.position.set(0, 4, -24);
    scene.add(backWall);

    const pitGlow = new THREE.Mesh(
      new THREE.PlaneGeometry(70, 70),
      new THREE.MeshBasicMaterial({ color: 0x2b0a08 })
    );
    pitGlow.rotation.x = -Math.PI / 2;
    pitGlow.position.y = -11;
    scene.add(pitGlow);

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
      const obj = arenaGroup.children.pop();
      arenaGroup.remove(obj);
    }
  }

  function createSubjectMesh(name, colorHex) {
    const root = new THREE.Group();
    const suitMat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.55, metalness: 0.2 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x1f2228, roughness: 0.7, metalness: 0.45 });
    const visorMat = new THREE.MeshBasicMaterial({ color: 0x67e8f9 });

    // Torso
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.86, 1.05, 0.54), suitMat);
    torso.position.y = 1.15;
    torso.castShadow = true;
    root.add(torso);

    // Head + Glowing Visor
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.64, 0.64), darkMat);
    head.position.y = 2.02;
    head.castShadow = true;
    root.add(head);

    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.22, 0.08), visorMat);
    visor.position.set(0, 2.04, 0.31);
    root.add(visor);

    // Articulated Limbs
    const legL = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.65, 0.3), darkMat);
    legL.position.set(-0.22, 0.34, 0);
    legL.castShadow = true;
    const legR = legL.clone();
    legR.position.x = 0.22;
    root.add(legL, legR);

    const armL = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.75, 0.24), suitMat);
    armL.position.set(-0.56, 1.18, 0);
    armL.castShadow = true;
    const armR = armL.clone();
    armR.position.x = 0.56;
    root.add(armL, armR);

    // Carried Hot Core orb (hidden unless holding bomb)
    const coreMat = new THREE.MeshBasicMaterial({ color: 0xff3b30 });
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 1), coreMat);
    core.position.set(0, 1.35, 0.72);
    core.visible = false;
    root.add(core);

    const label = makeNameSprite(name, colorHex);
    label.position.set(0, 2.95, 0);
    root.add(label);

    root.userData = { legL, legR, armL, armR, core, visor };
    arenaGroup.add(root);
    return root;
  }

  function render(elapsed, camTarget, camOffset) {
    // Flickering fluorescent industrial ceiling light
    const flick = Math.sin(elapsed * 29) > 0.94 ? 0.65 : 1.25;
    mainLight.intensity = flick;
    alarmLight.intensity = 1.0 + Math.sin(elapsed * 4.5) * 0.6;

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
    camera.lookAt(tx, ty + 0.8, tz);
    renderer.render(scene, camera);
  }

  return {
    init,
    clearArena,
    createSubjectMesh,
    render,
    addShake: (v) => { shake = Math.max(shake, v); },
    getArena: () => arenaGroup,
    getTextures: () => ({ hazardTex, grateTex })
  };
})();
