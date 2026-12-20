import { CONFIG } from './config.js';
import { AssetManager } from './assets.js';
import { GameEngine } from './engine.js';
import {
  Player,
  ChickenNest,
  buildChickenCoopStructure,
  EggPackerMachine,
  MarketCounter,
  HelperHirePad,
  HelperNPC,
  UpgradeTotem,
  FlyingItemSystem,
  ParticleSystem,
  spawnWorldProp,
} from './entities.js';
import {
  AreaUnlockPad,
  CornField,
  ProcessorMachine,
  FeedTrough,
  CowPastureStall,
  BeehiveCluster,
} from './expansions.js';
import {
  BakeryOven,
  VipTruckOrder,
  PigTrufflePasture,
  FoxRaider,
  GoldenEggManager,
} from './endgame.js';
import { WorldCycleManager, CommunityBundlesMonument } from './worldCycle.js';
import {
  SoundManager,
  HUDController,
  UpgradeManager,
  InputController,
  EdgeIndicatorManager,
  SettingsModalController,
  MainMenuController,
} from './ui.js';
import {
  AUTOSAVE_INTERVAL_MS,
  loadFromLocalStorage,
  saveToLocalStorage,
  applySavedState,
  clearLocalStorageSave,
  exportSaveAsJsonFile,
  validateAndStoreImportedJson,
} from './save.js';

async function initGame() {
  const container = document.getElementById('game-container');
  const sound = new SoundManager(CONFIG.GAME_DEFAULTS.muted);
  const hud = new HUDController(sound);
  const engine = new GameEngine(container);
  const assets = new AssetManager();

  // Pré-carrega todos os modelos (.glb se existirem, senão fallback procedural leve)
  await assets.loadAll();

  const flights = new FlyingItemSystem(engine.scene);
  const particles = new ParticleSystem(engine.scene);
  const edgeIndicators = new EdgeIndicatorManager();
  const worldCycle = new WorldCycleManager(engine, hud, sound);

  const player = new Player(assets, engine.scene);
  engine.followTarget(player.position, 0, true);

  // ============================================================================
  // FASE 1 — GRANJA
  // ============================================================================
  buildChickenCoopStructure(engine.scene, CONFIG.PHASE1.nests);
  const nests = CONFIG.PHASE1.nests.map(
    (nestCfg) => new ChickenNest(assets, engine.scene, nestCfg)
  );
  const packer = new EggPackerMachine(assets, engine.scene);
  const market = new MarketCounter(assets, engine.scene);

  // Colisores AABB justos aos modelos 3D de TODAS as estruturas sólidas (sem fechar corredores)
  engine.addCollider({
    id: 'chicken_coop',
    minX: -0.45,
    maxX: 11.95,
    minZ: -7.25,
    maxZ: -4.65,
    kind: 'structure',
  });
  engine.addCollider({
    id: 'upgrade_totem',
    minX: CONFIG.UPGRADES.totemPos.x - 0.78,
    maxX: CONFIG.UPGRADES.totemPos.x + 0.78,
    minZ: CONFIG.UPGRADES.totemPos.z - 0.78,
    maxZ: CONFIG.UPGRADES.totemPos.z + 0.78,
    kind: 'structure',
  });
  engine.addCollider({
    id: 'machine_packer',
    minX: packer.position.x - 1.15,
    maxX: packer.position.x + 1.15,
    minZ: packer.position.z - 1.05,
    maxZ: packer.position.z + 1.05,
    kind: 'machine',
  });
  engine.addCollider({
    id: 'machine_packer_conveyor',
    minX: packer.position.x - 0.62,
    maxX: packer.position.x + 0.62,
    minZ: packer.position.z + 1.05,
    maxZ: packer.position.z + 2.15,
    kind: 'machine',
  });
  engine.addCollider({
    id: 'market_counter_main',
    minX: market.position.x - 0.88,
    maxX: market.position.x + 0.88,
    minZ: market.position.z - 1.92,
    maxZ: market.position.z + 1.92,
    kind: 'counter',
  });

  // ============================================================================
  // FASES 2, 3, 4 E ENDGAME (Padaria + Porcos/Trufas)
  // ============================================================================

  // Fase 2 — Lavoura e Ração
  const p2 = CONFIG.EXPANSIONS.phase2;
  const cornField = new CornField(assets, engine.scene);
  const feedMill = new ProcessorMachine(assets, engine.scene, {
    position: p2.feedMill.position,
    inputOffset: p2.feedMill.inputOffset,
    outputOffset: p2.feedMill.outputOffset,
    inputType: 'corn',
    outputType: 'feed_bag',
    inputIcon: '🌽',
    outputIcon: '🌾',
    inputZoneColor: '#facc15',
    primaryColor: 0xe69524,
    secondaryColor: 0x9c5a12,
    inputPerOutput: p2.feedMill.cornPerBag,
    processDuration: p2.feedMill.processDuration,
    maxOutput: p2.feedMill.maxOutputBags,
  });
  const chickenTrough = new FeedTrough(engine.scene, p2.chickenTroughPos, '2x Ovos', false);

  // Fase 3 — Laticínios (Vacas)
  const p3 = CONFIG.EXPANSIONS.phase3;
  const cowStalls = p3.cowStalls.map(
    (stallCfg) => new CowPastureStall(assets, engine.scene, stallCfg)
  );
  const cowTrough = new FeedTrough(engine.scene, p3.cowTroughPos, '2x Leite', false);
  const milkBottler = new ProcessorMachine(assets, engine.scene, {
    position: p3.milkBottler.position,
    inputOffset: p3.milkBottler.inputOffset,
    outputOffset: p3.milkBottler.outputOffset,
    inputType: 'milk',
    outputType: 'milk_crate',
    inputIcon: '🥛',
    outputIcon: '🧃',
    inputZoneColor: '#38bdf8',
    primaryColor: 0xf1f7fc,
    secondaryColor: 0x0ea5e9,
    inputPerOutput: p3.milkBottler.milkPerCrate,
    processDuration: p3.milkBottler.processDuration,
    maxOutput: p3.milkBottler.maxOutputCrates,
  });

  // Fase 4 — Abelhas (Sinergia +35% no Milho)
  const p4 = CONFIG.EXPANSIONS.phase4;
  const beehives = new BeehiveCluster(assets, engine.scene);

  // Endgame — Padaria (Forno aberto: Ovo + Leite + Mel -> Bolo de Mel)
  const bakeryCfg = CONFIG.EXPANSIONS.bakery;
  const bakeryOven = new BakeryOven(assets, engine.scene);

  // Endgame — Porcos / Trufas (Cercado aberto ao Sul)
  const pigsCfg = CONFIG.EXPANSIONS.pigs;
  const pigPasture = new PigTrufflePasture(assets, engine.scene);

  // Eventos Dinâmicos: Caminhão VIP, Raposa Ladrã e Ovo Dourado
  const vipTruck = new VipTruckOrder(assets, engine.scene);
  const foxRaider = new FoxRaider(assets, engine.scene);
  const goldenEggs = new GoldenEggManager(assets, engine.scene);

  const troughs = [chickenTrough, cowTrough];
  let input = null;
  let unlockedAreasCount = 1;
  let phase3Unlocked = false;
  let phase4Unlocked = false;

  // Pad da Padaria só aparece após liberar Vacas (Fase 3) E Abelhas (Fase 4)
  const unlockBakeryPad = new AreaUnlockPad(
    assets,
    engine.scene,
    bakeryCfg,
    () => {
      engine.dropFenceDivider('bakery');
      player.addUnlockedZone(bakeryCfg.bounds);
      engine.expandCameraBounds(bakeryCfg.bounds);
      engine.addCollider({
        id: 'machine_bakery_oven',
        minX: bakeryOven.position.x - 1.25,
        maxX: bakeryOven.position.x + 1.25,
        minZ: bakeryOven.position.z - 1.1,
        maxZ: bakeryOven.position.z + 1.1,
        kind: 'machine',
      });
      engine.addCollider({
        id: 'market_shelf_cake',
        minX: market.cakeShelfPos.x - 0.86,
        maxX: market.cakeShelfPos.x + 0.86,
        minZ: market.cakeShelfPos.z - 0.98,
        maxZ: market.cakeShelfPos.z + 0.98,
        kind: 'counter',
      });
      bakeryOven.activate();
      market.unlockProduct('cake');
      upgrades.unlockPhase('bakery');
      activatePhaseHelpers('bakery');
      unlockedAreasCount += 1;
      hud.setLevel(unlockedAreasCount);
      market.setFarmLevel(unlockedAreasCount);
      player.triggerActionPop(0.24);
      if (input) input.rumble(180, 0.4, 0.25);
      if (engine.debugCollidersVisible) engine.rebuildColliderDebug(player.unlockedZones);
    },
    false
  );

  const checkBakeryPadReveal = () => {
    if (phase3Unlocked && phase4Unlocked) {
      unlockBakeryPad.activate();
    }
  };

  const unlockPhase2Pad = new AreaUnlockPad(assets, engine.scene, p2, () => {
    engine.dropFenceDivider('phase2');
    player.addUnlockedZone(p2.bounds);
    engine.expandCameraBounds(p2.bounds);
    engine.addCollider({
      id: 'machine_feedmill',
      minX: feedMill.position.x - 1.05,
      maxX: feedMill.position.x + 1.05,
      minZ: feedMill.position.z - 1.0,
      maxZ: feedMill.position.z + 1.0,
      kind: 'machine',
    });
    cornField.activate();
    feedMill.activate();
    chickenTrough.active = true;
    upgrades.unlockPhase('phase2');
    activatePhaseHelpers('phase2');
    unlockedAreasCount += 1;
    hud.setLevel(unlockedAreasCount);
    market.setFarmLevel(unlockedAreasCount);
    player.triggerActionPop(0.24);
    if (input) input.rumble(180, 0.4, 0.25);
    if (engine.debugCollidersVisible) engine.rebuildColliderDebug(player.unlockedZones);
  });

  const unlockPhase3Pad = new AreaUnlockPad(assets, engine.scene, p3, () => {
    phase3Unlocked = true;
    engine.dropFenceDivider('phase3');
    player.addUnlockedZone(p3.bounds);
    engine.expandCameraBounds(p3.bounds);
    engine.addCollider({
      id: 'machine_milkbottler',
      minX: milkBottler.position.x - 1.05,
      maxX: milkBottler.position.x + 1.05,
      minZ: milkBottler.position.z - 1.0,
      maxZ: milkBottler.position.z + 1.0,
      kind: 'machine',
    });
    engine.addCollider({
      id: 'market_shelf_milk',
      minX: market.milkShelfPos.x - 0.86,
      maxX: market.milkShelfPos.x + 0.86,
      minZ: market.milkShelfPos.z - 1.02,
      maxZ: market.milkShelfPos.z + 1.02,
      kind: 'counter',
    });
    engine.addCollider({
      id: 'cow_stalls_block',
      minX: -2.65,
      maxX: 10.45,
      minZ: -20.35,
      maxZ: -18.1,
      kind: 'structure',
    });
    cowStalls.forEach((s) => s.activateArea());
    cowTrough.active = true;
    milkBottler.activate();
    market.unlockProduct('milk_crate');
    upgrades.unlockPhase('phase3');
    activatePhaseHelpers('phase3');
    checkBakeryPadReveal();
    unlockedAreasCount += 1;
    hud.setLevel(unlockedAreasCount);
    market.setFarmLevel(unlockedAreasCount);
    player.triggerActionPop(0.24);
    if (input) input.rumble(180, 0.4, 0.25);
    if (engine.debugCollidersVisible) engine.rebuildColliderDebug(player.unlockedZones);
  });

  const unlockPhase4Pad = new AreaUnlockPad(assets, engine.scene, p4, () => {
    phase4Unlocked = true;
    engine.dropFenceDivider('phase4');
    player.addUnlockedZone(p4.bounds);
    engine.expandCameraBounds(p4.bounds);
    engine.addCollider({
      id: 'market_shelf_honey',
      minX: market.honeyShelfPos.x - 0.86,
      maxX: market.honeyShelfPos.x + 0.86,
      minZ: market.honeyShelfPos.z - 0.95,
      maxZ: market.honeyShelfPos.z + 0.95,
      kind: 'counter',
    });
    p4.hives.forEach((h, idx) => {
      engine.addCollider({
        id: `beehive_${idx}`,
        minX: h.x - 0.6,
        maxX: h.x + 0.6,
        minZ: h.z - 0.6,
        maxZ: h.z + 0.6,
        kind: 'structure',
      });
    });
    beehives.activate();
    market.unlockProduct('honey_jar');
    upgrades.unlockPhase('phase4');
    activatePhaseHelpers('phase4');
    checkBakeryPadReveal();
    unlockedAreasCount += 1;
    hud.setLevel(unlockedAreasCount);
    market.setFarmLevel(unlockedAreasCount);
    player.triggerActionPop(0.24);
    if (input) input.rumble(180, 0.4, 0.25);
    if (engine.debugCollidersVisible) engine.rebuildColliderDebug(player.unlockedZones);
  });

  const unlockPigsPad = new AreaUnlockPad(assets, engine.scene, pigsCfg, () => {
    engine.dropFenceDivider('pigs');
    player.addUnlockedZone(pigsCfg.bounds);
    engine.expandCameraBounds(pigsCfg.bounds);
    pigPasture.activate();
    unlockedAreasCount += 1;
    hud.setLevel(unlockedAreasCount);
    market.setFarmLevel(unlockedAreasCount);
    player.triggerActionPop(0.24);
    if (input) input.rumble(180, 0.4, 0.25);
    if (engine.debugCollidersVisible) engine.rebuildColliderDebug(player.unlockedZones);
  });

  const areaPads = [
    unlockPhase2Pad,
    unlockPhase3Pad,
    unlockPhase4Pad,
    unlockBakeryPad,
    unlockPigsPad,
  ];

  // ============================================================================
  // AUTOMAÇÃO (Ajudantes Dedicados por Etapa) & UPGRADES
  // ============================================================================
  const helpers = [];
  const helperObstacles = [
    { x: packer.position.x, z: packer.position.z, r: 1.9 },
    { x: market.position.x, z: market.position.z, r: 1.75 },
    { x: feedMill.position.x, z: feedMill.position.z, r: 1.85 },
    { x: milkBottler.position.x, z: milkBottler.position.z, r: 1.85 },
    { x: bakeryOven.position.x, z: bakeryOven.position.z, r: 1.95 },
  ];

  const applyAllUpgrades = (stats) => {
    const bundleBonuses = bundlesMonument ? bundlesMonument.getRewardsSummary() : {
      playerSpeedBonus: 0,
      sellValueBonus: 0,
      goldChanceBonus: 0,
    };

    const boostedStats = {
      ...stats,
      playerSpeedMult: stats.playerSpeedMult + bundleBonuses.playerSpeedBonus,
      sellValueMult: stats.sellValueMult + bundleBonuses.sellValueBonus,
    };

    player.applyUpgrades(boostedStats);
    market.applyUpgrades(boostedStats);
    const st = stats.stationLevels || {};
    packer.setStationLevel(st.packer || 1);
    feedMill.setStationLevel(st.feedMill || 1, 'feedMill');
    milkBottler.setStationLevel(st.milkBottler || 1, 'milkBottler');
    bakeryOven.setStationLevel(st.bakeryOven || 1);

    const feedCfg = CONFIG.STATION_UPGRADES.stations.find((s) => s.id === 'feedMill');
    const feedDurMult = 1 + ((st.feedMill || 1) - 1) * (feedCfg?.durationPerLevel || 0.2);
    chickenTrough.setFeedDurationMultiplier(feedDurMult);
    cowTrough.setFeedDurationMultiplier(feedDurMult);

    for (let i = 0; i < helpers.length; i++) {
      helpers[i].applyUpgrades(boostedStats);
    }
  };

  // Centro Comunitário (Pacotes / Bundles perto da entrada principal)
  const bundlesMonument = new CommunityBundlesMonument(engine.scene, () => {
    applyAllUpgrades(upgrades.getStats());
  });
  engine.addCollider({
    id: 'community_bundles',
    minX: CONFIG.BUNDLES.monumentPos.x - 1.2,
    maxX: CONFIG.BUNDLES.monumentPos.x + 1.2,
    minZ: CONFIG.BUNDLES.monumentPos.z - 0.85,
    maxZ: CONFIG.BUNDLES.monumentPos.z + 0.85,
    kind: 'structure',
  });

  const upgrades = new UpgradeManager(hud, sound, (stats) => {
    applyAllUpgrades(stats);
    particles.spawnSparkles(player.position, 0xffe047);
  });

  const upgradeTotem = new UpgradeTotem(engine.scene);

  applyAllUpgrades(upgrades.getStats());
  market.setFarmLevel(unlockedAreasCount);

  const hirePads = Object.values(CONFIG.HELPERS).map(
    (helperCfg) =>
      new HelperHirePad(assets, engine.scene, helperCfg, (hiredCfg) => {
        const npc = new HelperNPC(assets, engine.scene, hiredCfg);
        npc.applyUpgrades(upgrades.getStats());
        helpers.push(npc);
      })
  );

  const activatePhaseHelpers = (phaseId) => {
    for (let i = 0; i < hirePads.length; i++) {
      if (hirePads[i].cfg.phase === phaseId) {
        hirePads[i].activate();
      }
    }
  };

  // Celeiro decorativo fora do cercado ao fundo Noroeste
  spawnWorldProp(assets, engine.scene, {
    type: 'barn',
    x: -29.8,
    z: -24.5,
    rotY: 0.45,
  });

  // ============================================================================
  // PERSISTÊNCIA LOCAL (localStorage + Autosave a cada 5s + Menu Configurações)
  // ============================================================================
  const saveCtx = {
    hud,
    sound,
    assets,
    scene: engine.scene,
    player,
    nests,
    cowStalls,
    areaPads,
    hirePads,
    helpers,
    upgrades,
    packer,
    feedMill,
    milkBottler,
    bakeryOven,
    market,
    chickenTrough,
    cowTrough,
    worldCycle,
    bundlesMonument,
    applyAllUpgrades,
  };

  // Restaura progresso salvo antes de liberar a tela (ou entra em modo ?showcase=1..7 sem alterar o save)
  const showcaseParam = Number(new URLSearchParams(window.location.search).get('showcase') || 0);
  const isShowcase = showcaseParam >= 1 && showcaseParam <= 7;

  let autoStart = false;
  try {
    if (sessionStorage.getItem('farmquest_autostart') === '1') {
      autoStart = true;
      sessionStorage.removeItem('farmquest_autostart');
    }
  } catch {
    // Ignora se sessionStorage não estiver disponível
  }

  const skipMenu = isShowcase || autoStart;
  let gameState = skipMenu ? 'playing' : 'menu';
  let savedData = null;

  if (!isShowcase) {
    savedData = loadFromLocalStorage();
    if (savedData) {
      applySavedState(savedData, saveCtx);
    }
  } else {
    // Modo demonstração: libera todas as áreas, animais, ajudantes e estoques sem tocar no localStorage
    for (const pad of areaPads) {
      if (!pad.unlocked) {
        pad.unlocked = true;
        pad.remainingCost = 0;
        if (pad.mesh) engine.scene.remove(pad.mesh);
        if (pad.onUnlocked) pad.onUnlocked(pad.cfg);
      }
    }
    for (const n of nests) {
      if (n.locked) {
        n.locked = false;
        n.remainingCost = 0;
        if (n.iceBlock) n.root.remove(n.iceBlock);
        if (n.padMesh) n.root.remove(n.padMesh);
      }
      while (n.eggs.length < 3) {
        n._spawnEggOnTray();
        const last = n.eggs[n.eggs.length - 1];
        last.grow = 1;
        last.mesh.scale.setScalar(1);
      }
    }
    for (const c of cowStalls) {
      if (c.locked) {
        c.locked = false;
        c.remainingCost = 0;
        if (c.iceBlock) c.root.remove(c.iceBlock);
        if (c.padMesh) c.root.remove(c.padMesh);
      }
      while (c.milks.length < 2) {
        c._spawnMilkBottle();
        const last = c.milks[c.milks.length - 1];
        last.grow = 1;
        last.mesh.scale.setScalar(1);
      }
    }
    for (const hp of hirePads) {
      if (!hp.hired) {
        hp.hired = true;
        hp.remainingCost = 0;
        if (hp.mesh) engine.scene.remove(hp.mesh);
        if (hp.onHired) hp.onHired(hp.cfg);
      }
    }
    // Abastece prateleiras do Mercadinho, cochos e trufas para visual vivo
    ['egg_crate', 'milk_crate', 'honey_jar', 'cake'].forEach((type) => {
      for (let i = 0; i < 4; i++) {
        const mesh = assets.instantiate(type);
        const pos = market._getSlotPosForType(type, market.shelves[type].length);
        mesh.position.copy(pos);
        engine.scene.add(mesh);
        market.shelves[type].push({ type, mesh, ready: true });
      }
    });
    chickenTrough.addFeed();
    cowTrough.addFeed();
    bakeryOven.stock.egg = 2;
    bakeryOven.stock.milk = 2;
    bakeryOven.stock.honey_jar = 2;
    bakeryOven._refreshBadge(0.5);
    bakeryOven._spawnOutputCake();
    bakeryOven._spawnOutputCake();
    pigPasture._spawnTruffleAt({ x: -6.8, z: 15.8 });
    pigPasture._spawnTruffleAt({ x: -4.6, z: 17.2 });
    hud.setMoney(2500, false);
    hud.hideHint();

    const shotCoords = {
      1: [1.0, -2.5],
      2: [3.0, 7.2],
      3: [-19.5, 3.0],
      4: [0.5, -17.5],
      5: [-19.8, -10.8],
      6: [-18.5, -19.5],
      7: [-6.0, 16.0],
    };
    const [sx, sz] = shotCoords[showcaseParam];
    engine.cameraBounds = { minX: -30, maxX: 20, minZ: -28, maxZ: 22 };
    player.root.position.set(sx, 0, sz);
    engine.followTarget(player.position, 0, true);
  }

  let isResetting = isShowcase;
  let mainMenu = null;
  let isPaused = !skipMenu;

  setInterval(() => {
    if (!isResetting && gameState === 'playing') saveToLocalStorage(saveCtx);
  }, AUTOSAVE_INTERVAL_MS);

  window.addEventListener('beforeunload', () => {
    if (!isResetting && gameState === 'playing') saveToLocalStorage(saveCtx);
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden' && !isResetting && gameState === 'playing') {
      saveToLocalStorage(saveCtx);
    }
  });

  const settingsModal = new SettingsModalController(sound, {
    onExport: () => exportSaveAsJsonFile(saveCtx),
    onImport: (jsonText) => {
      const ok = validateAndStoreImportedJson(jsonText);
      if (ok) {
        isResetting = true;
        try {
          sessionStorage.setItem('farmquest_autostart', '1');
        } catch {
          // ignora
        }
        window.location.reload();
      } else if (gameState === 'menu' && mainMenu && !settingsModal.isOpen) {
        mainMenu.showStatus('Arquivo de save inválido.', true);
      }
      return ok;
    },
    onReset: () => {
      isResetting = true;
      clearLocalStorageSave();
      window.location.reload();
    },
    onToggleMute: () => {
      sound.toggleMute();
      hud._syncMuteUI();
      worldCycle._updateRainAudio();
    },
    onMainMenu: () => {
      if (!isShowcase && gameState === 'playing') {
        saveToLocalStorage(saveCtx);
      }
      upgrades.close();
      gameState = 'menu';
      input.setMenuActive(true);
      settingsModal.setInGame(false);
      mainMenu.show(isShowcase ? null : loadFromLocalStorage());
    },
  });

  mainMenu = new MainMenuController(sound, {
    onContinue: () => {
      sound.unlock();
      gameState = 'playing';
      mainMenu.hide();
      input.setMenuActive(false);
      settingsModal.setInGame(true);
    },
    onNewGameConfirmed: () => {
      sound.unlock();
      if (loadFromLocalStorage()) {
        isResetting = true;
        clearLocalStorageSave();
        try {
          sessionStorage.setItem('farmquest_autostart', '1');
        } catch {
          // ignora
        }
        window.location.reload();
        return;
      }
      gameState = 'playing';
      mainMenu.hide();
      input.setMenuActive(false);
      settingsModal.setInGame(true);
    },
    onLoadSave: () => {
      settingsModal.triggerImportPicker();
    },
    onOpenSettings: () => {
      settingsModal.open();
    },
  });

  // Tecla F2: alterna modo debug desenhando zonas liberadas (verde) e colisores AABB ativos (vermelho)
  window.addEventListener('keydown', (e) => {
    if (e.code === 'F2') {
      e.preventDefault();
      engine.toggleColliderDebug(player.unlockedZones);
    }
  });

  const syncPauseState = () => {
    const nextPaused = gameState === 'menu' || settingsModal.isOpen || upgrades.isOpen;
    if (nextPaused !== isPaused) {
      isPaused = nextPaused;
      input.setMenuActive(isPaused);
    }
  };

  // Controles (Joystick virtual + Teclado + Controle físico Web Gamepad API)
  input = new InputController(engine.renderer.domElement, {
    onJump: () => {
      if (isPaused) return;
      if (player.triggerJump()) {
        sound.playJump();
      }
    },
    onFirstMove: () => {
      hud.hideHint();
    },
    onActionA: () => {
      sound.unlock();
      if (settingsModal.isOpen) {
        settingsModal.confirmFocused();
        return;
      }
      if (upgrades.isOpen) {
        upgrades.confirmFocused();
        return;
      }
      if (gameState === 'menu') {
        mainMenu.confirmFocused();
        return;
      }
      if (player.triggerJump()) {
        sound.playJump();
      }
    },
    onActionB: () => {
      sound.unlock();
      if (settingsModal.isOpen) {
        if (!settingsModal.cancelSubstate()) settingsModal.close();
      } else if (upgrades.isOpen) {
        upgrades.close();
      } else if (gameState === 'menu') {
        mainMenu.cancelSubstate();
      }
    },
    onActionY: () => {
      sound.unlock();
      sound.toggleMute();
      hud._syncMuteUI();
      settingsModal.syncMuteUI();
      worldCycle._updateRainAudio();
      hud.showTopToast(sound.muted ? '🔇 Som desligado' : '🔊 Som ligado', 1400);
    },
    onActionStart: () => {
      sound.unlock();
      if (gameState === 'menu') {
        if (settingsModal.isOpen) settingsModal.close();
        else settingsModal.open();
        return;
      }
      if (upgrades.isOpen) {
        upgrades.close();
      } else if (settingsModal.isOpen) {
        settingsModal.close();
      } else {
        settingsModal.open();
      }
    },
    onMenuNav: (dir) => {
      if (settingsModal.isOpen) {
        settingsModal.navigate(dir);
      } else if (upgrades.isOpen) {
        upgrades.navigate(dir);
      } else if (gameState === 'menu') {
        mainMenu.navigate(dir);
      }
    },
    onMenuNavX: (dirX) => {
      if (settingsModal.isOpen) {
        if (settingsModal.confirmBox && !settingsModal.confirmBox.hidden) {
          settingsModal.navigate(dirX);
        }
      } else if (upgrades.isOpen) {
        upgrades.handleHorizontalNav(dirX);
      }
    },
    onMenuTab: (dir) => {
      if (upgrades.isOpen && !settingsModal.isOpen) {
        upgrades.toggleTab(dir);
      }
    },
    onZoom: (delta) => {
      engine.adjustCameraZoom(delta);
    },
    onGamepadStatus: (connected) => {
      hud.showTopToast(connected ? '🎮 Controle conectado' : '🎮 Controle desconectado');
    },
  });

  // Estado inicial da tela de Menu Principal vs partida direta (?showcase= / autostart)
  if (skipMenu) {
    mainMenu.hide();
    input.setMenuActive(false);
    settingsModal.setInGame(true);
  } else {
    mainMenu.show(savedData);
    input.setMenuActive(true);
    settingsModal.setInGame(false);
    engine.updateMenuCamera(0, true);
  }

  window.FarmQuest = {
    engine,
    assets,
    player,
    nests,
    packer,
    market,
    cornField,
    feedMill,
    chickenTrough,
    cowStalls,
    cowTrough,
    milkBottler,
    beehives,
    bakeryOven,
    pigPasture,
    vipTruck,
    foxRaider,
    goldenEggs,
    worldCycle,
    bundlesMonument,
    areaPads,
    helpers,
    hirePads,
    upgrades,
    upgradeTotem,
    flights,
    particles,
    hud,
    sound,
    settingsModal,
    mainMenu,
    get isPaused() {
      return isPaused;
    },
    saveNow: () => saveToLocalStorage(saveCtx),
  };

  hud.hideLoading();

  const updateCtx = {
    engine,
    player,
    hud,
    sound,
    flights,
    particles,
    upgrades,
    nests,
    packer,
    market,
    cornField,
    feedMill,
    cowStalls,
    milkBottler,
    beehives,
    bakeryOven,
    troughs,
    worldCycle,
    bundlesMonument,
    bakeryStock: null,
    vipTruck,
    helpers,
    obstacles: helperObstacles,
    camera: engine.camera,
    chickenFeedBoost: 1,
    cowFeedBoost: 1,
    beeSynergyActive: false,
    rainCornMult: 1,
    goldChanceBonus: 0,
    confirmSpeedMult: 1,
    rumble: (dur, strong, weak) => input.rumble(dur, strong, weak),
    onEggLaid: (pos) => {
      goldenEggs.trySpawnNear(pos);
    },
    getTotalLooseEggs: () => {
      let total = 0;
      for (let i = 0; i < nests.length; i++) total += nests[i].eggs.length;
      return total;
    },
    getTotalLooseMilk: () => {
      let total = 0;
      for (let i = 0; i < cowStalls.length; i++) total += cowStalls[i].milks.length;
      return total;
    },
  };

  const activeIndicators = [];
  let lastTime = performance.now();

  function animate(now) {
    requestAnimationFrame(animate);
    const dt = Math.min((now - lastTime) / 1000, 0.05);
    lastTime = now;

    // 1. Sincroniza pausa central e lê controle físico (sempre ativo para navegar nos menus)
    syncPauseState();
    input.pollGamepad(dt);
    syncPauseState();

    // Pausa global: congela simulação, timers de eventos, clientes, máquinas e ciclo dia/noite
    if (isPaused) {
      if (gameState === 'menu') {
        engine.updateMenuCamera(dt);
      }
      engine.render();
      return;
    }

    updateCtx.confirmSpeedMult = input.confirmAccelerate ? 2.5 : 1.0;

    const screenInput = input.getMovement();
    const worldMovement = engine.screenInputToWorld(screenInput);
    player.update(dt, worldMovement, engine);

    // 2. Ciclo Dia/Noite, Estação, Clima e multiplicadores de bônus
    worldCycle.update(dt, player.position);
    chickenTrough.update(dt, updateCtx);
    cowTrough.update(dt, updateCtx);
    updateCtx.chickenFeedBoost = chickenTrough.boostMultiplier;
    updateCtx.cowFeedBoost = cowTrough.boostMultiplier;
    updateCtx.beeSynergyActive = beehives.active;
    updateCtx.rainCornMult = worldCycle.getRainCornMultiplier();
    updateCtx.goldChanceBonus = bundlesMonument.getRewardsSummary().goldChanceBonus;

    // 3. Core loop da Fase 1 (Granja)
    for (let i = 0; i < nests.length; i++) nests[i].update(dt, updateCtx);
    packer.update(dt, updateCtx);
    market.update(dt, updateCtx);

    // 4. Fases 2, 3, 4 e Endgame (Lavoura, Laticínios, Abelhas, Padaria e Porcos)
    for (let i = 0; i < areaPads.length; i++) areaPads[i].update(dt, updateCtx);
    cornField.update(dt, updateCtx);
    feedMill.update(dt, updateCtx);
    for (let i = 0; i < cowStalls.length; i++) cowStalls[i].update(dt, updateCtx);
    milkBottler.update(dt, updateCtx);
    beehives.update(dt, updateCtx);
    bakeryOven.update(dt, updateCtx);
    pigPasture.update(dt, updateCtx);

    // 5. Eventos Dinâmicos (Caminhão VIP, Raposa Ladrã e Ovo Dourado)
    vipTruck.update(dt, updateCtx);
    foxRaider.update(dt, updateCtx);
    goldenEggs.update(dt, updateCtx);

    // 6. Automação, Upgrades e Centro Comunitário (Bundles)
    for (let i = 0; i < hirePads.length; i++) hirePads[i].update(dt, updateCtx);
    for (let i = 0; i < helpers.length; i++) helpers[i].update(dt, updateCtx);
    upgradeTotem.update(dt, updateCtx);
    bundlesMonument.update(dt, updateCtx);

    // 7. Efeitos, câmera e indicadores na borda da tela para eventos fora da câmera
    flights.update(dt);
    particles.update(dt);
    engine.updateEnvironment(dt);
    engine.followTarget(player.position, dt);

    activeIndicators.length = 0;
    const vipInd = vipTruck.getActiveIndicator();
    if (vipInd) activeIndicators.push(vipInd);
    const foxInd = foxRaider.getActiveIndicator();
    if (foxInd) activeIndicators.push(foxInd);
    const eggInds = goldenEggs.getActiveIndicators();
    for (let i = 0; i < eggInds.length; i++) activeIndicators.push(eggInds[i]);
    const truffleInds = pigPasture.getActiveIndicators();
    for (let i = 0; i < truffleInds.length; i++) activeIndicators.push(truffleInds[i]);
    edgeIndicators.update(activeIndicators, engine.camera);

    engine.render();
  }

  requestAnimationFrame(animate);
}

initGame().catch((err) => {
  console.error('[FarmQuest] Erro ao inicializar o jogo:', err);
});
