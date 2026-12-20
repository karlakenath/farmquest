import { CONFIG } from './config.js';

export const SAVE_STORAGE_KEY = 'farmquest_save_v1';
export const AUTOSAVE_INTERVAL_MS = 5000;

export function serializeGameState(ctx) {
  const {
    hud,
    sound,
    nests,
    cowStalls,
    areaPads,
    hirePads,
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
  } = ctx;

  const areas = {};
  for (const pad of areaPads) {
    areas[pad.cfg.id] = {
      unlocked: Boolean(pad.unlocked),
      remainingCost: Math.ceil(pad.remainingCost),
    };
  }

  const helpers = {};
  for (const pad of hirePads) {
    helpers[pad.cfg.id] = {
      hired: Boolean(pad.hired),
      remainingCost: Math.ceil(pad.remainingCost),
    };
  }

  let uncollectedCash = 0;
  for (const pile of market.cashPiles) {
    uncollectedCash += pile.value || 0;
  }

  return {
    version: 1,
    savedAt: Date.now(),
    money: Math.floor(hud.money),
    farmLevel: hud.level,
    muted: Boolean(sound.muted),
    upgrades: { ...upgrades.levels },
    stationLevels: { ...upgrades.stationLevels },
    worldCycle: worldCycle ? worldCycle.serialize() : null,
    bundles: bundlesMonument ? bundlesMonument.serialize() : null,
    areas,
    helpers,
    nests: nests.map((n) => ({
      locked: Boolean(n.locked),
      remainingCost: Math.ceil(n.remainingCost),
      eggs: n.eggs.length,
    })),
    cowStalls: cowStalls.map((c) => ({
      locked: Boolean(c.locked),
      remainingCost: Math.ceil(c.remainingCost),
      milks: c.milks.length,
    })),
    production: {
      packer: {
        buffered: packer.bufferedEggs,
        output: packer.outputCrates.length,
      },
      feedMill: {
        buffered: feedMill.buffered,
        output: feedMill.outputItems.length,
      },
      milkBottler: {
        buffered: milkBottler.buffered,
        output: milkBottler.outputItems.length,
      },
      bakeryOven: {
        stock: { ...bakeryOven.stock },
        output: bakeryOven.outputCakes.length,
      },
      marketShelves: {
        egg_crate: market.shelves.egg_crate.length,
        milk_crate: market.shelves.milk_crate.length,
        honey_jar: market.shelves.honey_jar.length,
        cake: market.shelves.cake.length,
        uncollectedCash,
      },
      troughs: {
        chickenBoostTimer: Math.max(0, chickenTrough.boostTimer),
        cowBoostTimer: Math.max(0, cowTrough.boostTimer),
      },
    },
  };
}

export function saveToLocalStorage(ctx) {
  try {
    const data = serializeGameState(ctx);
    localStorage.setItem(SAVE_STORAGE_KEY, JSON.stringify(data));
    return data;
  } catch (err) {
    console.warn('[FarmQuest] Falha ao salvar no localStorage:', err);
    return null;
  }
}

export function loadFromLocalStorage() {
  try {
    const raw = localStorage.getItem(SAVE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || parsed.version !== 1) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function clearLocalStorageSave() {
  try {
    localStorage.removeItem(SAVE_STORAGE_KEY);
  } catch {
    // ignora
  }
}

export function exportSaveAsJsonFile(ctx) {
  const data = saveToLocalStorage(ctx) || serializeGameState(ctx);
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `farmquest-save-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function validateAndStoreImportedJson(jsonText) {
  try {
    const parsed = JSON.parse(jsonText);
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      parsed.version !== 1 ||
      typeof parsed.money !== 'number'
    ) {
      return false;
    }
    localStorage.setItem(SAVE_STORAGE_KEY, JSON.stringify(parsed));
    return true;
  } catch {
    return false;
  }
}

/**
 * Restaura o estado salvo em todas as entidades já construídas.
 */
export function applySavedState(data, ctx) {
  if (!data) return;
  const {
    hud,
    sound,
    assets,
    scene,
    player,
    nests,
    cowStalls,
    areaPads,
    hirePads,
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
  } = ctx;

  // 1. Áudio, dinheiro e nível
  if (typeof data.muted === 'boolean') {
    sound.muted = data.muted;
    hud._syncMuteUI();
  }
  if (typeof data.money === 'number' && Number.isFinite(data.money)) {
    hud.setMoney(data.money, false);
  }

  // 2. Upgrades (globais + níveis de estrelas das estações com fallback seguro para saves antigos)
  if (data.upgrades && typeof data.upgrades === 'object') {
    for (const item of CONFIG.UPGRADES.items) {
      const savedLvl = data.upgrades[item.id];
      if (typeof savedLvl === 'number') {
        upgrades.levels[item.id] = Math.max(0, Math.min(item.maxLevel, Math.floor(savedLvl)));
      }
    }
  }
  if (data.stationLevels && typeof data.stationLevels === 'object') {
    for (const st of CONFIG.STATION_UPGRADES.stations) {
      const savedStLvl = data.stationLevels[st.id];
      if (typeof savedStLvl === 'number') {
        upgrades.stationLevels[st.id] = Math.max(
          1,
          Math.min(CONFIG.STATION_UPGRADES.maxLevel, Math.floor(savedStLvl))
        );
      }
    }
  }
  upgrades.refreshUI();

  // 3. Áreas desbloqueadas (ordem: phase2, phase3, phase4, bakery, pigs)
  if (data.areas && typeof data.areas === 'object') {
    for (const pad of areaPads) {
      const saved = data.areas[pad.cfg.id];
      if (!saved) continue;
      if (saved.unlocked && !pad.unlocked) {
        pad.unlocked = true;
        pad.remainingCost = 0;
        if (pad.mesh) {
          scene.remove(pad.mesh);
          pad.texture?.dispose();
          pad.mesh.material?.dispose();
          pad.mesh.geometry?.dispose();
        }
        if (pad.onUnlocked) pad.onUnlocked(pad.cfg);
      } else if (!saved.unlocked && typeof saved.remainingCost === 'number') {
        pad.remainingCost = Math.max(1, Math.min(pad.totalCost, saved.remainingCost));
        pad._refresh(0);
      }
    }
  }

  // 4. Ninhos de galinhas
  if (Array.isArray(data.nests)) {
    data.nests.forEach((sn, idx) => {
      const nest = nests[idx];
      if (!nest || !sn) return;
      if (!sn.locked && nest.locked) {
        nest.locked = false;
        nest.remainingCost = 0;
        if (nest.iceBlock) nest.root.remove(nest.iceBlock);
        if (nest.padMesh) {
          nest.root.remove(nest.padMesh);
          nest.padTexture?.dispose();
          nest.padMesh.material?.dispose();
        }
        nest.iceBlock = null;
        nest.padMesh = null;
      } else if (sn.locked && nest.locked && typeof sn.remainingCost === 'number') {
        nest.remainingCost = Math.max(1, Math.min(nest.totalCost, sn.remainingCost));
        nest._refreshPadTexture(0);
      }
      if (!nest.locked && typeof sn.eggs === 'number') {
        const count = Math.min(CONFIG.PHASE1.maxEggsPerNest, Math.max(0, Math.floor(sn.eggs)));
        for (let e = 0; e < count; e++) {
          nest._spawnEggOnTray();
          const last = nest.eggs[nest.eggs.length - 1];
          last.grow = 1;
          last.mesh.scale.setScalar(1);
        }
      }
    });
  }

  // 5. Vagas de vacas
  if (Array.isArray(data.cowStalls)) {
    data.cowStalls.forEach((sc, idx) => {
      const stall = cowStalls[idx];
      if (!stall || !sc) return;
      if (!sc.locked && stall.locked) {
        stall.locked = false;
        stall.remainingCost = 0;
        if (stall.iceBlock) stall.root.remove(stall.iceBlock);
        if (stall.padMesh) {
          stall.root.remove(stall.padMesh);
          stall.padTexture?.dispose();
          stall.padMesh.material?.dispose();
        }
        stall.iceBlock = null;
        stall.padMesh = null;
      } else if (sc.locked && stall.locked && typeof sc.remainingCost === 'number') {
        stall.remainingCost = Math.max(1, Math.min(stall.totalCost, sc.remainingCost));
        stall._refreshPad(0);
      }
      if (stall.areaUnlocked && !stall.locked && typeof sc.milks === 'number') {
        const count = Math.min(CONFIG.EXPANSIONS.phase3.maxMilkPerStall, Math.max(0, Math.floor(sc.milks)));
        for (let m = 0; m < count; m++) {
          stall._spawnMilkBottle();
          const last = stall.milks[stall.milks.length - 1];
          last.grow = 1;
          last.mesh.scale.setScalar(1);
        }
      }
    });
  }

  // 6. Ajudantes contratados
  if (data.helpers && typeof data.helpers === 'object') {
    for (const pad of hirePads) {
      const sh = data.helpers[pad.cfg.id];
      if (!sh) continue;
      if (sh.hired && !pad.hired) {
        pad.hired = true;
        pad.remainingCost = 0;
        if (pad.mesh) {
          scene.remove(pad.mesh);
          pad.texture?.dispose();
          pad.mesh.material?.dispose();
          pad.mesh.geometry?.dispose();
        }
        if (pad.onHired) pad.onHired(pad.cfg);
      } else if (!sh.hired && typeof sh.remainingCost === 'number') {
        pad.remainingCost = Math.max(1, Math.min(pad.totalCost, sh.remainingCost));
        pad._refresh(0);
      }
    }
  }

  // 7. Estado de produção e estoques do Mercadinho
  const prod = data.production;
  if (prod) {
    if (prod.packer) {
      packer.bufferedEggs = Math.max(0, Math.floor(prod.packer.buffered || 0));
      packer._refreshProgressBadge(0);
      const out = Math.min(CONFIG.PHASE1.packer.maxOutputCrates, Math.max(0, Math.floor(prod.packer.output || 0)));
      for (let i = 0; i < out; i++) packer._spawnOutputCrate();
    }
    if (prod.feedMill && feedMill.active) {
      feedMill.buffered = Math.max(0, Math.floor(prod.feedMill.buffered || 0));
      feedMill._refreshBadge(0);
      const out = Math.min(feedMill.opts.maxOutput, Math.max(0, Math.floor(prod.feedMill.output || 0)));
      for (let i = 0; i < out; i++) feedMill._spawnOutputSlot();
    }
    if (prod.milkBottler && milkBottler.active) {
      milkBottler.buffered = Math.max(0, Math.floor(prod.milkBottler.buffered || 0));
      milkBottler._refreshBadge(0);
      const out = Math.min(milkBottler.opts.maxOutput, Math.max(0, Math.floor(prod.milkBottler.output || 0)));
      for (let i = 0; i < out; i++) milkBottler._spawnOutputSlot();
    }
    if (prod.bakeryOven && bakeryOven.active) {
      const st = prod.bakeryOven.stock || {};
      bakeryOven.stock.egg = Math.max(0, Math.floor(st.egg || 0));
      bakeryOven.stock.milk = Math.max(0, Math.floor(st.milk || 0));
      bakeryOven.stock.honey_jar = Math.max(0, Math.floor(st.honey_jar || 0));
      bakeryOven._refreshBadge(0);
      const out = Math.min(CONFIG.EXPANSIONS.bakery.maxOutputCakes, Math.max(0, Math.floor(prod.bakeryOven.output || 0)));
      for (let i = 0; i < out; i++) bakeryOven._spawnOutputCake();
    }
    if (prod.marketShelves) {
      ['egg_crate', 'milk_crate', 'honey_jar', 'cake'].forEach((type) => {
        if (!market.unlockedProducts.includes(type)) return;
        const count = Math.min(
          CONFIG.PHASE1.market.maxShelfPerProduct,
          Math.max(0, Math.floor(prod.marketShelves[type] || 0))
        );
        const shelf = market.shelves[type];
        for (let i = 0; i < count; i++) {
          const mesh = assets.instantiate(type);
          const pos = market._getSlotPosForType(type, shelf.length);
          mesh.position.copy(pos);
          scene.add(mesh);
          shelf.push({ type, mesh, ready: true });
        }
      });
      if (prod.marketShelves.uncollectedCash > 0) {
        market._spawnCashStack(Math.floor(prod.marketShelves.uncollectedCash));
      }
    }
    if (prod.troughs) {
      if (chickenTrough.active && prod.troughs.chickenBoostTimer > 0) {
        chickenTrough.addFeed();
        chickenTrough.boostTimer = Math.min(chickenTrough.maxDuration, prod.troughs.chickenBoostTimer);
      }
      if (cowTrough.active && prod.troughs.cowBoostTimer > 0) {
        cowTrough.addFeed();
        cowTrough.boostTimer = Math.min(cowTrough.maxDuration, prod.troughs.cowBoostTimer);
      }
    }
  }

  // 7b. Restaura ciclo Dia/Noite, Estação e Pacotes do Centro Comunitário (seguro para saves antigos)
  if (worldCycle && data.worldCycle) {
    worldCycle.restoreState(data.worldCycle);
  }
  if (bundlesMonument && data.bundles) {
    bundlesMonument.restoreState(data.bundles);
  }

  // 8. Reaplica stats finais dos upgrades/estações e restaura nível da fazenda
  const finalStats = upgrades.getStats();
  if (ctx.applyAllUpgrades) {
    ctx.applyAllUpgrades(finalStats);
  } else {
    player.applyUpgrades(finalStats);
    market.applyUpgrades(finalStats);
    for (const h of ctx.helpers) h.applyUpgrades(finalStats);
  }

  if (typeof data.farmLevel === 'number' && data.farmLevel >= 1) {
    hud.setLevel(data.farmLevel, false);
    market.setFarmLevel(data.farmLevel);
  }
}
