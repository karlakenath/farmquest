import * as THREE from 'three';
import { CONFIG } from './config.js';
import { createStylizedGrassTexture } from './assets.js';

export class GameEngine {
  constructor(container) {
    this.container = container;
    this.clouds = [];
    this.cameraTarget = new THREE.Vector3(0, 0, 0);
    this.desiredCameraPos = new THREE.Vector3();
    this.desiredLookAt = new THREE.Vector3();
    this.currentCameraOffset = new THREE.Vector3();
    this.cameraZoom = 1.0;
    this.menuOrbitAngle = 0.65;
    this.cameraForwardXZ = new THREE.Vector3(0, 0, -1);
    this.cameraRightXZ = new THREE.Vector3(1, 0, 0);
    this.fenceDividers = new Map();
    this.colliders = [];
    this.debugCollidersVisible = false;
    this.debugCollidersGroup = new THREE.Group();
    this.debugCollidersGroup.visible = false;
    this.cameraBounds = {
      minX: -CONFIG.WORLD.width / 2 + CONFIG.CAMERA.boundsPaddingX,
      maxX: CONFIG.WORLD.width / 2 - CONFIG.CAMERA.boundsPaddingX,
      minZ: -CONFIG.WORLD.depth / 2 + CONFIG.CAMERA.boundsPaddingZ,
      maxZ: CONFIG.WORLD.depth / 2 - CONFIG.CAMERA.boundsPaddingZ,
    };

    this._initRenderer();
    this._initScene();
    this._initCamera();
    this._initLighting();
    this._buildEnvironment();
    this.scene.add(this.debugCollidersGroup);

    this._onResize = this._onResize.bind(this);
    window.addEventListener('resize', this._onResize);
  }

  _getTargetPixelRatio() {
    const isMobile =
      window.innerWidth < 768 ||
      (window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
    const cap = isMobile
      ? CONFIG.RENDERER.maxPixelRatioMobile
      : CONFIG.RENDERER.maxPixelRatioDesktop;
    return Math.min(window.devicePixelRatio || 1, cap);
  }

  _initRenderer() {
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });

    // Limita devicePixelRatio a 1.5 em mobile e 2 no desktop
    this.renderer.setPixelRatio(this._getTargetPixelRatio());
    this.renderer.setSize(this.container.clientWidth, this.container.clientHeight);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = CONFIG.RENDERER.exposure;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.container.appendChild(this.renderer.domElement);
  }

  _initScene() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(CONFIG.WORLD.skyBottomColor);
    this.scene.fog = new THREE.Fog(
      CONFIG.WORLD.fogColor,
      CONFIG.WORLD.fogNear,
      CONFIG.WORLD.fogFar
    );

    // Céu claro vibrante com gradiente suave
    const skyCanvas = document.createElement('canvas');
    skyCanvas.width = 32;
    skyCanvas.height = 256;
    const ctx = skyCanvas.getContext('2d');
    const grad = ctx.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0.0, '#44b4ff');
    grad.addColorStop(0.55, '#8ad9ff');
    grad.addColorStop(1.0, '#d8f5ff');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 32, 256);

    const skyTex = new THREE.CanvasTexture(skyCanvas);
    skyTex.colorSpace = THREE.SRGBColorSpace;
    const skyDome = new THREE.Mesh(
      new THREE.SphereGeometry(120, 24, 16),
      new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false })
    );
    this.scene.add(skyDome);
  }

  _initCamera() {
    const aspect = this.container.clientWidth / Math.max(1, this.container.clientHeight);
    this.camera = new THREE.PerspectiveCamera(
      CONFIG.CAMERA.fovLandscape,
      aspect,
      CONFIG.CAMERA.near,
      CONFIG.CAMERA.far
    );

    this._updateCameraProfile(aspect);

    const { lookAtOffset } = CONFIG.CAMERA;
    this.camera.position.copy(this.currentCameraOffset);
    this.camera.lookAt(lookAtOffset.x, lookAtOffset.y, lookAtOffset.z);
    this._updateCameraBasis();
  }

  /**
   * Adapta FOV e distância da câmera automaticamente entre retrato (mobile) e paisagem (PC).
   */
  _updateCameraProfile(aspect) {
    const C = CONFIG.CAMERA;
    const isPortrait = aspect < 1.0;

    // Interpola suavemente conforme o aspect ratio (0.55 portrait -> 1.35+ landscape)
    const t = THREE.MathUtils.clamp((aspect - 0.55) / (1.35 - 0.55), 0, 1);

    this.camera.fov = THREE.MathUtils.lerp(C.fovPortrait, C.fovLandscape, t);
    this.camera.updateProjectionMatrix();

    // Em telas portrait muito estreitas, afasta um pouco mais para manter legibilidade
    const narrowBoost = isPortrait ? THREE.MathUtils.clamp(0.75 / Math.max(aspect, 0.45), 1.0, 1.2) : 1.0;

    this.currentCameraOffset.set(
      THREE.MathUtils.lerp(C.offsetPortrait.x, C.offsetLandscape.x, t) * narrowBoost,
      THREE.MathUtils.lerp(C.offsetPortrait.y, C.offsetLandscape.y, t) * narrowBoost,
      THREE.MathUtils.lerp(C.offsetPortrait.z, C.offsetLandscape.z, t) * narrowBoost
    );
  }

  _updateCameraBasis() {
    this.camera.getWorldDirection(this.cameraForwardXZ);
    this.cameraForwardXZ.y = 0;
    if (this.cameraForwardXZ.lengthSq() > 0.0001) {
      this.cameraForwardXZ.normalize();
    } else {
      this.cameraForwardXZ.set(0, 0, -1);
    }
    this.cameraRightXZ.set(-this.cameraForwardXZ.z, 0, this.cameraForwardXZ.x).normalize();
  }

  /**
   * Converte o vetor 2D da tela (joystick/teclado) para direção no plano XZ alinhada à câmera diagonal.
   */
  screenInputToWorld(input) {
    if (!input.isMoving) {
      return input;
    }
    // input.x = direita na tela, input.z = baixo na tela (-forward)
    const wx = this.cameraRightXZ.x * input.x - this.cameraForwardXZ.x * input.z;
    const wz = this.cameraRightXZ.z * input.x - this.cameraForwardXZ.z * input.z;
    return {
      x: wx,
      z: wz,
      magnitude: input.magnitude,
      isMoving: true,
    };
  }

  _initLighting() {
    const L = CONFIG.LIGHTING;

    // Luz hemisférica para preencher sombras com azul do céu e verde da grama
    this.hemiLight = new THREE.HemisphereLight(
      L.hemiSkyColor,
      L.hemiGroundColor,
      L.hemiIntensity
    );
    this.hemiLight.position.set(0, 30, 0);
    this.scene.add(this.hemiLight);

    // Luz solar quente direcional com sombras otimizadas (1024x1024 e frustum justo ao mapa)
    this.sunLight = new THREE.DirectionalLight(L.sunColor, L.sunIntensity);
    this.sunLight.position.set(L.sunPosition.x, L.sunPosition.y, L.sunPosition.z);
    this.sunLight.castShadow = true;

    const mapSize = L.shadowMapSize;
    this.sunLight.shadow.mapSize.set(mapSize, mapSize);
    this.sunLight.shadow.camera.near = 6;
    this.sunLight.shadow.camera.far = 54;

    const d = L.shadowBounds;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.03;

    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);
  }

  _buildEnvironment() {
    const { width, depth, outerGroundSize } = CONFIG.WORLD;

    // 1. Gramado externo contínuo
    this.outerGroundMat = new THREE.MeshStandardMaterial({
      color: CONFIG.WORLD.outerGroundColor,
      roughness: 0.94,
      metalness: 0.0,
    });
    const outerGround = new THREE.Mesh(
      new THREE.PlaneGeometry(outerGroundSize, outerGroundSize),
      this.outerGroundMat
    );
    outerGround.rotation.x = -Math.PI / 2;
    outerGround.position.y = -0.04;
    outerGround.receiveShadow = true;
    this.scene.add(outerGround);

    // 2. Solo principal da fazenda expandido para cobrir todas as áreas (incluindo Padaria e Porcos)
    const grassTex = createStylizedGrassTexture();
    grassTex.repeat.set(16, 16);
    this.farmGroundMat = new THREE.MeshStandardMaterial({
      map: grassTex,
      roughness: 0.9,
      metalness: 0.0,
    });
    const farmGround = new THREE.Mesh(
      new THREE.PlaneGeometry(58, 56),
      this.farmGroundMat
    );
    farmGround.rotation.x = -Math.PI / 2;
    farmGround.position.set(-5, 0, -1);
    farmGround.receiveShadow = true;
    this.scene.add(farmGround);

    // 3. Rede de caminhos de terra batida conectando organicamente todas as áreas
    const dirtMat = new THREE.MeshStandardMaterial({
      color: CONFIG.WORLD.dirtColor,
      roughness: 0.95,
      metalness: 0.0,
    });

    const roadGroup = new THREE.Group();
    roadGroup.name = 'farm_roads';
    const roadWidth = 2.4;

    const addRoadNode = (x, z, r = roadWidth * 0.5) => {
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(r, r + 0.08, 0.05, 16), dirtMat);
      disc.position.set(x, 0.012, z);
      disc.receiveShadow = true;
      roadGroup.add(disc);
    };

    const addRoadSegment = (x1, z1, x2, z2, w = roadWidth) => {
      const dx = x2 - x1;
      const dz = z2 - z1;
      const len = Math.hypot(dx, dz);
      if (len < 0.05) return;
      const seg = new THREE.Mesh(new THREE.BoxGeometry(w, 0.05, len), dirtMat);
      seg.position.set((x1 + x2) * 0.5, 0.012, (z1 + z2) * 0.5);
      seg.rotation.y = Math.atan2(dx, dz);
      seg.receiveShadow = true;
      roadGroup.add(seg);
      addRoadNode(x1, z1, w * 0.5);
      addRoadNode(x2, z2, w * 0.5);
    };

    // Rotatória central da fazenda
    addRoadNode(-1.2, 1.4, 2.2);

    // Portão Leste -> Mercadinho -> Centro
    addRoadSegment(14.5, 2.2, 1.0, 2.2);
    addRoadSegment(1.0, 2.2, -1.2, 1.4);

    // Centro -> Prateleiras do Mercadinho -> Cercado dos Porcos (Sul, curva suave a 90° alinhada ao portão)
    addRoadSegment(-1.2, 1.4, -1.2, 8.6);
    addRoadSegment(-1.2, 8.6, 0.6, 8.6);
    addRoadSegment(-1.2, 8.6, -5.8, 8.6);
    addRoadSegment(-5.8, 8.6, -5.8, 14.4);

    // Centro -> Galinheiro (Fase 1) -> Pasto de Vacas e Envasadora (Fase 3)
    addRoadSegment(-1.2, 1.4, -1.2, -3.2);
    addRoadSegment(-1.2, -3.2, 10.6, -3.2, 1.9); // Corredor em frente aos 6 ninhos
    addRoadSegment(-1.2, -3.2, -1.2, -15.4);
    addRoadSegment(-1.2, -15.4, 8.6, -15.4, 1.9); // Corredor do Pasto das Vacas
    addRoadSegment(-1.2, -15.4, -4.4, -15.4); // Entrada da Envasadora de Leite

    // Centro -> Empacotadora -> Lavoura e Máquina de Ração (Fase 2)
    addRoadSegment(-1.2, 1.4, -3.8, 2.2);
    addRoadSegment(-3.8, 2.2, -14.8, 2.2);
    addRoadSegment(-14.8, 2.2, -18.2, 2.2); // Acesso ao canteiro de milho
    addRoadSegment(-14.8, 2.2, -14.8, 6.0); // Acesso à Máquina de Ração

    // Lavoura -> Colmeias (Fase 4) -> Padaria (Endgame)
    addRoadSegment(-14.8, 2.2, -14.8, -9.2);
    addRoadSegment(-14.8, -9.2, -22.5, -9.2, 1.9); // Corredor das Colmeias
    addRoadSegment(-14.8, -9.2, -14.8, -20.2);
    addRoadSegment(-14.8, -20.2, -16.8, -20.2); // Entrada do Forno da Padaria

    this.scene.add(roadGroup);

    // 4. Cercas de madeira grossas ao redor da fazenda
    this._buildFences(width, depth);

    // 5. Decoração externa estilizada (árvores, arbustos, flores, lanternas noturnas e nuvens)
    this._buildDecorations(width, depth);
    this._buildNightLanterns();
    this._buildClouds();
  }

  _buildNightLanterns() {
    const postMat = new THREE.MeshStandardMaterial({ color: 0x5c3d24, roughness: 0.88 });
    const capMat = new THREE.MeshStandardMaterial({ color: 0x38281c, roughness: 0.8 });
    this.lanternBulbMat = new THREE.MeshStandardMaterial({
      color: 0xfff3c4,
      emissive: 0xffa733,
      emissiveIntensity: 0.0,
      roughness: 0.3,
    });

    const postGeo = new THREE.CylinderGeometry(0.08, 0.1, 2.35, 8);
    const armGeo = new THREE.BoxGeometry(0.45, 0.08, 0.08);
    const bulbGeo = new THREE.SphereGeometry(0.18, 10, 8);
    const roofGeo = new THREE.ConeGeometry(0.24, 0.18, 6);

    // Postes com lanternas quentes no Mercadinho, Centro, Galinheiro, Padaria e Portão
    const lanternSpots = [
      { x: 4.4, z: 3.1 }, // Mercadinho
      { x: -2.8, z: -1.4 }, // Centro
      { x: 11.4, z: -2.2 }, // Portão / Galinheiro
      { x: -16.8, z: -17.4 }, // Padaria
      { x: -13.2, z: 4.0 }, // Lavoura
    ];

    lanternSpots.forEach(({ x, z }) => {
      const grp = new THREE.Group();
      grp.position.set(x, 0, z);

      const post = new THREE.Mesh(postGeo, postMat);
      post.position.y = 1.18;
      grp.add(post);

      const arm = new THREE.Mesh(armGeo, postMat);
      arm.position.set(0.18, 2.24, 0);
      grp.add(arm);

      const bulb = new THREE.Mesh(bulbGeo, this.lanternBulbMat);
      bulb.position.set(0.36, 2.04, 0);
      grp.add(bulb);

      const cap = new THREE.Mesh(roofGeo, capMat);
      cap.position.set(0.36, 2.24, 0);
      grp.add(cap);

      this.scene.add(grp);
    });

    // Apenas 2 PointLights leves (Mercadinho e Centro) para aconchego noturno sem lag
    this.nightLights = [
      new THREE.PointLight(0xffb84d, 0, 14, 1.6),
      new THREE.PointLight(0xffb84d, 0, 14, 1.6),
    ];
    this.nightLights[0].position.set(3.2, 2.6, 5.0);
    this.nightLights[1].position.set(-2.5, 2.6, -1.2);
    this.scene.add(this.nightLights[0], this.nightLights[1]);
  }

  setNightLanternFactor(factor) {
    const f = THREE.MathUtils.clamp(factor, 0, 1);
    if (this.lanternBulbMat) {
      this.lanternBulbMat.emissiveIntensity = f * 2.2;
    }
    if (this.nightLights) {
      for (let i = 0; i < this.nightLights.length; i++) {
        this.nightLights[i].intensity = f * 2.4;
      }
    }
  }

  applySeasonPalette(seasonCfg) {
    if (!seasonCfg) return;
    if (this.farmGroundMat) {
      this.farmGroundMat.color.setHex(seasonCfg.grassTint);
    }
    if (this.outerGroundMat) {
      this.outerGroundMat.color.setHex(CONFIG.WORLD.outerGroundColor).multiply(
        new THREE.Color(seasonCfg.grassTint)
      );
    }
    if (this.treeLeafMatA) this.treeLeafMatA.color.setHex(seasonCfg.treeColorA);
    if (this.treeLeafMatB) this.treeLeafMatB.color.setHex(seasonCfg.treeColorB);
    if (this.bushMat) this.bushMat.color.setHex(seasonCfg.treeColorA);
  }

  _buildFences(width, depth) {
    const fenceGroup = new THREE.Group();
    fenceGroup.name = 'wooden_fences';

    const halfW = width / 2;
    const halfD = depth / 2;

    const postMat = new THREE.MeshStandardMaterial({
      color: CONFIG.WORLD.fenceWoodDark,
      roughness: 0.86,
    });
    const railMat = new THREE.MeshStandardMaterial({
      color: CONFIG.WORLD.fenceWoodColor,
      roughness: 0.84,
    });

    const postGeo = new THREE.BoxGeometry(0.38, 1.38, 0.38);
    const postCapGeo = new THREE.SphereGeometry(0.24, 10, 8);

    const addPost = (x, z, targetGroup = fenceGroup) => {
      const post = new THREE.Mesh(postGeo, postMat);
      post.position.set(x, 0.69, z);
      post.castShadow = true;
      post.receiveShadow = true;
      targetGroup.add(post);

      const cap = new THREE.Mesh(postCapGeo, postMat);
      cap.scale.set(1, 0.48, 1);
      cap.position.set(x, 1.4, z);
      cap.castShadow = false;
      targetGroup.add(cap);
    };

    const addSegment = (x1, z1, x2, z2, targetGroup = fenceGroup) => {
      const dx = x2 - x1;
      const dz = z2 - z1;
      const len = Math.hypot(dx, dz);
      const angle = Math.atan2(dx, dz);
      const cx = (x1 + x2) * 0.5;
      const cz = (z1 + z2) * 0.5;

      // Duas travessas grossas de madeira
      [0.45, 0.96].forEach((ry) => {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.22, len), railMat);
        rail.position.set(cx, ry, cz);
        rail.rotation.y = angle;
        rail.castShadow = true;
        rail.receiveShadow = true;
        targetGroup.add(rail);
      });
    };

    const buildEdge = (x1, z1, x2, z2, spacing = 3.2, gapRange = null, targetGroup = fenceGroup) => {
      const dist = Math.hypot(x2 - x1, z2 - z1);
      const steps = Math.max(2, Math.round(dist / spacing));
      const pts = [];

      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        pts.push({
          x: x1 + (x2 - x1) * t,
          z: z1 + (z2 - z1) * t,
          t,
        });
      }

      for (let i = 0; i < pts.length; i++) {
        const p = pts[i];
        const inGap = gapRange && p.t > gapRange[0] && p.t < gapRange[1];
        if (!inGap) {
          addPost(p.x, p.z, targetGroup);
        }

        if (i < pts.length - 1) {
          const next = pts[i + 1];
          const midT = (p.t + next.t) * 0.5;
          const segInGap = gapRange && midT > gapRange[0] && midT < gapRange[1];
          if (!segInGap) {
            addSegment(p.x, p.z, next.x, next.z, targetGroup);
          }
        }
      }
    };

    // Perímetro principal da Fase 1 (Sul tem divisória derrubável para Porcos/Trufas)
    buildEdge(-halfW, halfD, -12.4, halfD, 2.0);
    buildEdge(0.4, halfD, halfW, halfD, 3.2);
    buildEdge(halfW, -halfD, halfW, halfD, 3.0, [0.46, 0.72]);

    // Divisória Porcos / Trufas (Sul: x de -12.4 até +0.4 em z = +12)
    const divPigs = new THREE.Group();
    buildEdge(-12.4, halfD, 0.4, halfD, 3.2, null, divPigs);
    this.scene.add(divPigs);
    this.fenceDividers.set('pigs', divPigs);
    this.addCollider({ id: 'fence_pigs', minX: -12.4, maxX: 0.4, minZ: halfD - 0.35, maxZ: halfD + 0.35, kind: 'fence' });

    // Divisória Fase 2 (Oeste: z de -5.5 até +10.5)
    const divPhase2 = new THREE.Group();
    buildEdge(-halfW, -5.5, -halfW, 10.5, 3.2, null, divPhase2);
    this.scene.add(divPhase2);
    this.fenceDividers.set('phase2', divPhase2);
    this.addCollider({ id: 'fence_phase2', minX: -halfW - 0.35, maxX: -halfW + 0.35, minZ: -5.5, maxZ: 10.5, kind: 'fence' });
    // Pequeno trecho fixo ao sul da divisória Oeste
    buildEdge(-halfW, 10.5, -halfW, halfD, 2.0);

    // Divisória Fase 4 (Oeste-Norte: z de -12 até -5.5 + divisória entre Lavoura e Abelhas)
    const divPhase4 = new THREE.Group();
    buildEdge(-halfW, -halfD, -halfW, -5.5, 3.2, null, divPhase4);
    buildEdge(-26.5, -5.5, -halfW, -5.5, 3.2, null, divPhase4);
    this.scene.add(divPhase4);
    this.fenceDividers.set('phase4', divPhase4);
    this.addCollider({ id: 'fence_phase4_e', minX: -halfW - 0.35, maxX: -halfW + 0.35, minZ: -halfD, maxZ: -5.5, kind: 'fence' });
    this.addCollider({ id: 'fence_phase4_s', minX: -26.5, maxX: -halfW, minZ: -5.85, maxZ: -5.15, kind: 'fence' });

    // Divisória Fase 3 (Norte: x de -12 até +13.5)
    const divPhase3 = new THREE.Group();
    buildEdge(-12.0, -halfD, 13.5, -halfD, 3.2, null, divPhase3);
    this.scene.add(divPhase3);
    this.fenceDividers.set('phase3', divPhase3);
    this.addCollider({ id: 'fence_phase3', minX: -12.0, maxX: 13.5, minZ: -halfD - 0.35, maxZ: -halfD + 0.35, kind: 'fence' });
    buildEdge(-halfW, -halfD, -12.0, -halfD, 2.0);

    // Divisória Padaria (entre Vacas e Padaria + entre Abelhas e Padaria)
    const divBakery = new THREE.Group();
    buildEdge(-12.0, -24.2, -12.0, -16.5, 3.0, null, divBakery);
    buildEdge(-26.5, -16.5, -12.0, -16.5, 3.2, null, divBakery);
    this.scene.add(divBakery);
    this.fenceDividers.set('bakery', divBakery);
    this.addCollider({ id: 'fence_bakery_e', minX: -12.35, maxX: -11.65, minZ: -24.2, maxZ: -16.5, kind: 'fence' });
    this.addCollider({ id: 'fence_bakery_s', minX: -26.5, maxX: -12.0, minZ: -16.85, maxZ: -16.15, kind: 'fence' });

    // Cercas externas das áreas expansíveis (Lavoura, Abelhas, Padaria, Vacas e Porcos)
    buildEdge(-26.5, -24.2, -26.5, 10.5, 3.4); // Borda oeste externa (Fases 2, 4 e Padaria)
    buildEdge(-26.5, 10.5, -halfW, 10.5, 3.2); // Borda sul da Fase 2
    buildEdge(-26.5, -24.2, halfW, -24.2, 3.4); // Borda norte externa (Padaria + Pasto Vacas)
    buildEdge(-12.0, -16.5, -12.0, -12.0, 2.5); // Pequeno trecho oeste da Fase 3
    buildEdge(halfW, -24.2, halfW, -halfD, 3.2); // Borda leste da Fase 3 (Pasto Vacas)

    // Cercas externas do Cercado de Porcos / Trufas (Sul, aberto sem teto)
    buildEdge(-12.4, halfD, -12.4, 21.5, 3.2);
    buildEdge(0.4, halfD, 0.4, 21.5, 3.2);
    buildEdge(-12.4, 21.5, 0.4, 21.5, 3.2);

    this.scene.add(fenceGroup);
  }

  addCollider({ id, minX, maxX, minZ, maxZ, kind = 'prop', active = true }) {
    this.colliders.push({ id, minX, maxX, minZ, maxZ, kind, active });
  }

  deactivateCollider(idPrefix) {
    for (let i = 0; i < this.colliders.length; i++) {
      const c = this.colliders[i];
      if (c.id === idPrefix || c.id.startsWith(`${idPrefix}_`)) {
        c.active = false;
      }
    }
  }

  resolvePlayerColliders(x, z, radius = 0.45) {
    let rx = x;
    let rz = z;
    for (let i = 0; i < this.colliders.length; i++) {
      const c = this.colliders[i];
      if (!c.active) continue;

      const closestX = THREE.MathUtils.clamp(rx, c.minX, c.maxX);
      const closestZ = THREE.MathUtils.clamp(rz, c.minZ, c.maxZ);
      const dx = rx - closestX;
      const dz = rz - closestZ;
      const distSq = dx * dx + dz * dz;

      if (distSq < radius * radius) {
        if (distSq > 0.00001) {
          const dist = Math.sqrt(distSq);
          const push = radius - dist;
          rx += (dx / dist) * push;
          rz += (dz / dist) * push;
        } else {
          // Dentro do AABB: empurra pela menor distância até uma borda
          const left = rx - c.minX;
          const right = c.maxX - rx;
          const top = rz - c.minZ;
          const bottom = c.maxZ - rz;
          const m = Math.min(left, right, top, bottom);
          if (m === left) rx = c.minX - radius;
          else if (m === right) rx = c.maxX + radius;
          else if (m === top) rz = c.minZ - radius;
          else rz = c.maxZ + radius;
        }
      }
    }
    return { x: rx, z: rz };
  }

  dropFenceDivider(phaseId) {
    const group = this.fenceDividers.get(phaseId);
    if (group) {
      this.scene.remove(group);
      this.fenceDividers.delete(phaseId);
    }
    this.deactivateCollider(`fence_${phaseId}`);
    if (this.debugCollidersVisible && this._lastDebugZones) {
      this.rebuildColliderDebug(this._lastDebugZones);
    }
  }

  toggleColliderDebug(unlockedZones) {
    this.debugCollidersVisible = !this.debugCollidersVisible;
    this.debugCollidersGroup.visible = this.debugCollidersVisible;
    this._lastDebugZones = unlockedZones;
    if (this.debugCollidersVisible) {
      this.rebuildColliderDebug(unlockedZones);
      console.log('[FarmQuest F2 Debug] Zonas liberadas:', unlockedZones);
      console.log(
        '[FarmQuest F2 Debug] Colisores ativos:',
        this.colliders.filter((c) => c.active)
      );
    }
    return this.debugCollidersVisible;
  }

  rebuildColliderDebug(unlockedZones = []) {
    this._lastDebugZones = unlockedZones;
    while (this.debugCollidersGroup.children.length > 0) {
      const child = this.debugCollidersGroup.children.pop();
      if (child.geometry) child.geometry.dispose();
      if (child.material) child.material.dispose();
    }

    const addRect = (r, color, y) => {
      const w = Math.max(0.1, r.maxX - r.minX);
      const d = Math.max(0.1, r.maxZ - r.minZ);
      const mesh = new THREE.Mesh(
        new THREE.PlaneGeometry(w, d),
        new THREE.MeshBasicMaterial({
          color,
          transparent: true,
          opacity: 0.25,
          depthWrite: false,
          side: THREE.DoubleSide,
        })
      );
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set((r.minX + r.maxX) * 0.5, y, (r.minZ + r.maxZ) * 0.5);
      this.debugCollidersGroup.add(mesh);
    };

    for (let i = 0; i < unlockedZones.length; i++) {
      addRect(unlockedZones[i], 0x22c55e, 0.06);
    }
    for (let i = 0; i < this.colliders.length; i++) {
      const c = this.colliders[i];
      if (c.active) addRect(c, 0xef4444, 0.09);
    }
  }

  expandCameraBounds(rect) {
    const padX = CONFIG.CAMERA.boundsPaddingX * 0.65;
    const padZ = CONFIG.CAMERA.boundsPaddingZ * 0.65;
    this.cameraBounds.minX = Math.min(this.cameraBounds.minX, rect.minX + padX);
    this.cameraBounds.maxX = Math.max(this.cameraBounds.maxX, rect.maxX - padX);
    this.cameraBounds.minZ = Math.min(this.cameraBounds.minZ, rect.minZ + padZ);
    this.cameraBounds.maxZ = Math.max(this.cameraBounds.maxZ, rect.maxZ - padZ);
  }

  _buildDecorations(width, depth) {
    const decoGroup = new THREE.Group();
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x8a542d, roughness: 0.9 });
    this.treeLeafMatA = new THREE.MeshStandardMaterial({ color: 0x3eb849, roughness: 0.78 });
    this.treeLeafMatB = new THREE.MeshStandardMaterial({ color: 0x57cc4d, roughness: 0.76 });
    this.bushMat = new THREE.MeshStandardMaterial({ color: 0x45bd4a, roughness: 0.82 });
    const leafMatA = this.treeLeafMatA;
    const leafMatB = this.treeLeafMatB;
    const bushMat = this.bushMat;

    const createTree = (x, z, scale = 1) => {
      const tree = new THREE.Group();
      tree.position.set(x, 0, z);
      tree.scale.setScalar(scale);

      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.42, 1.8, 10), trunkMat);
      trunk.position.y = 0.9;
      trunk.castShadow = true;
      trunk.receiveShadow = true;
      tree.add(trunk);

      const crown1 = new THREE.Mesh(new THREE.SphereGeometry(1.35, 14, 12), leafMatA);
      crown1.position.set(0, 2.45, 0);
      crown1.castShadow = true;
      crown1.receiveShadow = true;
      tree.add(crown1);

      const crown2 = new THREE.Mesh(new THREE.SphereGeometry(1.0, 12, 10), leafMatB);
      crown2.position.set(0.65, 3.15, 0.35);
      crown2.castShadow = true;
      tree.add(crown2);

      const crown3 = new THREE.Mesh(new THREE.SphereGeometry(0.92, 12, 10), leafMatB);
      crown3.position.set(-0.6, 2.95, -0.35);
      crown3.castShadow = true;
      tree.add(crown3);

      decoGroup.add(tree);
    };

    const halfW = width / 2;
    const halfD = depth / 2;

    // Árvores arredondadas ao redor do perímetro externo (todas fora das áreas jogáveis, sem encostar no forno!)
    const treePositions = [
      [-30.5, -24.5, 1.15],
      [-31.2, -3.5, 1.05],
      [-30.2, 11.2, 1.1],
      [-19.2, -27.8, 1.08],
      [-5.5, -28.0, 1.15],
      [7.8, -28.2, 1.2],
      [halfW + 4.2, -23.5, 1.05],
      [halfW + 4.8, -8.5, 0.95],
      [halfW + 4.5, halfD + 1.5, 1.12],
      [-5.2, halfD + 13.4, 0.9],
      [5.6, halfD + 5.8, 1.05],
    ];
    treePositions.forEach(([x, z, s], idx) => {
      createTree(x, z, s);
      this.addCollider({
        id: `tree_${idx}`,
        minX: x - 0.65 * s,
        maxX: x + 0.65 * s,
        minZ: z - 0.65 * s,
        maxZ: z + 0.65 * s,
        kind: 'tree',
      });
    });

    // Arbustos fofos próximos às bordas externas
    const bushCoords = [
      [-28.2, 5.5],
      [-28.2, -12.0],
      [halfW + 1.6, -18.0],
      [halfW + 1.6, 9.2],
      [-8.5, -26.0],
      [9.5, -26.0],
    ];
    bushCoords.forEach(([bx, bz]) => {
      const bush = new THREE.Mesh(new THREE.SphereGeometry(0.85, 12, 10), bushMat);
      bush.scale.set(1.2, 0.78, 1.05);
      bush.position.set(bx, 0.45, bz);
      bush.castShadow = true;
      bush.receiveShadow = true;
      decoGroup.add(bush);
    });

    // Flores coloridas pontuais nos cantos do gramado
    const flowerColors = [0xffe047, 0xff6e8a, 0xffffff, 0xffa63d];
    const flowerCoords = [
      [-11.2, 8.6],
      [-10.4, 9.1],
      [10.8, -8.9],
      [11.4, -8.3],
      [-11.5, -7.8],
      [8.2, 9.6],
      [-3.4, 9.8],
    ];
    flowerCoords.forEach(([fx, fz], idx) => {
      const mat = new THREE.MeshStandardMaterial({
        color: flowerColors[idx % flowerColors.length],
        roughness: 0.55,
      });
      const flower = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8), mat);
      flower.scale.set(1, 0.45, 1);
      flower.position.set(fx, 0.08, fz);
      decoGroup.add(flower);
    });

    this.scene.add(decoGroup);
  }

  _buildClouds() {
    const cloudMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.95,
      metalness: 0.0,
    });

    const cloudConfigs = [
      { x: -24, y: 18, z: -26, s: 1.3, speed: 0.45 },
      { x: 6, y: 20, z: -32, s: 1.55, speed: 0.35 },
      { x: 28, y: 17, z: -20, s: 1.15, speed: 0.52 },
      { x: -12, y: 19, z: -38, s: 1.4, speed: 0.4 },
    ];

    cloudConfigs.forEach((cfg) => {
      const group = new THREE.Group();
      const puffs = [
        [0, 0, 0, 1.6],
        [-1.35, -0.2, 0.1, 1.15],
        [1.35, -0.15, -0.1, 1.2],
        [0.45, 0.55, 0.15, 1.05],
      ];
      puffs.forEach(([px, py, pz, r]) => {
        const mesh = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 10), cloudMat);
        mesh.position.set(px, py, pz);
        group.add(mesh);
      });
      group.position.set(cfg.x, cfg.y, cfg.z);
      group.scale.setScalar(cfg.s);
      group.userData.speed = cfg.speed;

      this.scene.add(group);
      this.clouds.push(group);
    });
  }

  /**
   * Move a câmera suavemente seguindo o alvo (jogador) em ângulo diagonal isométrico,
   * respeitando os limites do mapa para não mostrar vazio excessivo fora das cercas.
   */
  adjustCameraZoom(delta) {
    this.cameraZoom = THREE.MathUtils.clamp(this.cameraZoom + delta, 0.78, 1.35);
  }

  updateMenuCamera(dt, instant = false) {
    this.menuOrbitAngle += dt * 0.14;
    const aspect = this.container.clientWidth / Math.max(1, this.container.clientHeight);
    const isPortrait = aspect < 1;
    const radius = isPortrait ? 21 : 17.5;
    const height = isPortrait ? 15.5 : 12.8;

    this.desiredLookAt.set(0, 1.0, 0.5);
    this.desiredCameraPos.set(
      Math.cos(this.menuOrbitAngle) * radius,
      height,
      Math.sin(this.menuOrbitAngle) * radius + 0.5
    );

    if (instant) {
      this.camera.position.copy(this.desiredCameraPos);
      this.cameraTarget.copy(this.desiredLookAt);
    } else {
      const alpha = 1 - Math.exp(-3.5 * dt);
      this.camera.position.lerp(this.desiredCameraPos, alpha);
      this.cameraTarget.lerp(this.desiredLookAt, alpha);
    }

    this.camera.lookAt(this.cameraTarget);
    this._updateCameraBasis();

    const sunOff = CONFIG.LIGHTING.sunPosition;
    this.sunLight.position.set(sunOff.x, sunOff.y, sunOff.z);
    this.sunLight.target.position.set(0, 0, 0);
    this.sunLight.target.updateMatrixWorld();
  }

  followTarget(targetPos, dt, instant = false) {
    const { lookAtOffset, followLerp } = CONFIG.CAMERA;
    const clampedX = THREE.MathUtils.clamp(
      targetPos.x,
      this.cameraBounds.minX,
      this.cameraBounds.maxX
    );
    const clampedZ = THREE.MathUtils.clamp(
      targetPos.z,
      this.cameraBounds.minZ,
      this.cameraBounds.maxZ
    );

    this.desiredCameraPos.set(
      clampedX + this.currentCameraOffset.x * this.cameraZoom,
      targetPos.y + this.currentCameraOffset.y * this.cameraZoom,
      clampedZ + this.currentCameraOffset.z * this.cameraZoom
    );
    this.desiredLookAt.set(
      clampedX + lookAtOffset.x,
      targetPos.y + lookAtOffset.y,
      clampedZ + lookAtOffset.z
    );

    if (instant) {
      this.camera.position.copy(this.desiredCameraPos);
      this.cameraTarget.copy(this.desiredLookAt);
    } else {
      const alpha = 1 - Math.exp(-followLerp * dt);
      this.camera.position.lerp(this.desiredCameraPos, alpha);
      this.cameraTarget.lerp(this.desiredLookAt, alpha);
    }

    this.camera.lookAt(this.cameraTarget);
    this._updateCameraBasis();

    // Acompanha o frustum da sombra do sol em torno do jogador mantendo 1024x1024 nítido em toda a fazenda
    const sunOff = CONFIG.LIGHTING.sunPosition;
    this.sunLight.position.set(clampedX + sunOff.x, sunOff.y, clampedZ + sunOff.z);
    this.sunLight.target.position.set(clampedX, 0, clampedZ);
    this.sunLight.target.updateMatrixWorld();
  }

  updateEnvironment(dt) {
    for (const cloud of this.clouds) {
      cloud.position.x += cloud.userData.speed * dt;
      if (cloud.position.x > 46) {
        cloud.position.x = -46;
      }
    }
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }

  _onResize() {
    const width = this.container.clientWidth;
    const height = Math.max(1, this.container.clientHeight);
    const aspect = width / height;
    this.camera.aspect = aspect;
    this._updateCameraProfile(aspect);
    this.renderer.setPixelRatio(this._getTargetPixelRatio());
    this.renderer.setSize(width, height);
  }

  dispose() {
    window.removeEventListener('resize', this._onResize);
    this.renderer.dispose();
  }
}
