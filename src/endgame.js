import * as THREE from 'three';
import { CONFIG } from './config.js';
import { createDashedZoneMesh } from './assets.js';
import { rollItemQuality, getQualityMultiplier, attachQualityGlow } from './worldCycle.js';

function lerpAngle(current, target, alpha) {
  let diff = ((target - current + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * alpha;
}

/* ============================================================================
 * 1. PADARIA (ENDGAME) — Forno Aberto Sem Teto: Ovo + Leite + Mel -> Bolo de Mel
 * ============================================================================ */

export class BakeryOven {
  constructor(assetManager, scene) {
    this.assets = assetManager;
    this.scene = scene;
    const cfg = CONFIG.EXPANSIONS.bakery;

    this.active = false;
    this.position = new THREE.Vector3(cfg.ovenPos.x, 0, cfg.ovenPos.z);
    this.inputCenter = new THREE.Vector3(
      cfg.ovenPos.x + cfg.inputOffset.x,
      0,
      cfg.ovenPos.z + cfg.inputOffset.z
    );
    this.outputCenter = new THREE.Vector3(
      cfg.ovenPos.x + cfg.outputOffset.x,
      0,
      cfg.ovenPos.z + cfg.outputOffset.z
    );

    this.stock = { egg: 0, milk: 0, honey_jar: 0 };
    this.maxIngredientBuffer = 6;
    this.bakeTimer = 0;
    this.outputCakes = [];
    this.inputCooldown = 0;
    this.outputCooldown = 0;
    this.workPulse = 0;
    this.smokeCooldown = 0;
    this.starLevel = 1;
    this.speedMult = 1.0;
    this.maxOutputCakes = cfg.maxOutputCakes;
    this.lastBadgeKey = '';

    this._buildVisuals();
  }

  setStationLevel(level) {
    const stCfg = CONFIG.STATION_UPGRADES.stations.find((s) => s.id === 'bakeryOven');
    const lvl = Math.max(1, Math.min(CONFIG.STATION_UPGRADES.maxLevel, Math.floor(level || 1)));
    this.starLevel = lvl;
    this.speedMult = 1 + (lvl - 1) * (stCfg?.speedPerLevel || 0.22);
    this.maxOutputCakes = CONFIG.EXPANSIONS.bakery.maxOutputCakes + (lvl - 1) * (stCfg?.capacityPerLevel || 3);
    this.maxIngredientBuffer = 5 + lvl * 2;
    this.lastBadgeKey = '';
    this._refreshBadge(0);
  }

  _buildVisuals() {
    this.root = new THREE.Group();
    this.root.position.copy(this.position);
    this.scene.add(this.root);

    const brickMat = new THREE.MeshStandardMaterial({ color: 0xc95a38, roughness: 0.82 });
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0x8b7e74, roughness: 0.88 });
    const emberMat = new THREE.MeshStandardMaterial({
      color: 0xff8c24,
      emissive: 0xff5a00,
      emissiveIntensity: 0.85,
      roughness: 0.4,
    });
    const woodMat = new THREE.MeshStandardMaterial({ color: 0xb97b42, roughness: 0.82 });

    // Base aberta de pedra e tijolos (sem teto!)
    this.bodyGroup = new THREE.Group();
    this.root.add(this.bodyGroup);

    const hearthBase = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.85, 2.2), stoneMat);
    hearthBase.position.y = 0.425;
    hearthBase.castShadow = true;
    hearthBase.receiveShadow = true;
    this.bodyGroup.add(hearthBase);

    // Parede curva/traseira baixa de tijolos (visão 100% aberta de cima!)
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.72, 0.42), brickMat);
    backWall.position.set(0, 1.18, -0.82);
    backWall.castShadow = true;
    this.bodyGroup.add(backWall);

    [-1.02, 1.02].forEach((sx) => {
      const side = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.56, 1.65), brickMat);
      side.position.set(sx, 1.1, 0.05);
      side.castShadow = true;
      this.bodyGroup.add(side);
    });

    // Brasa dourada/laranja brilhante no centro aberto do forno
    this.emberMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.8, 0.16, 14), emberMat);
    this.emberMesh.position.set(0, 0.9, 0.05);
    this.bodyGroup.add(this.emberMesh);

    // Pequena chaminé apenas na borda traseira
    const chimney = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 1.4, 10), brickMat);
    chimney.position.set(-0.75, 1.9, -0.82);
    chimney.castShadow = true;
    this.bodyGroup.add(chimney);

    // Bancada frontal de resfriamento dos bolos
    const coolingShelf = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.14, 0.75), woodMat);
    coolingShelf.position.set(0, 0.82, 1.38);
    coolingShelf.receiveShadow = true;
    this.bodyGroup.add(coolingShelf);

    // Zonas tracejadas
    this.inputZone = createDashedZoneMesh(2.4, 2.4, '#f59e0b', '🥚🥛🍯');
    this.inputZone.position.set(this.inputCenter.x, 0.035, this.inputCenter.z);
    this.scene.add(this.inputZone);

    this.outputZone = createDashedZoneMesh(2.3, 2.3, '#ec4899', '🎂');
    this.outputZone.position.set(this.outputCenter.x, 0.035, this.outputCenter.z);
    this.scene.add(this.outputZone);

    // Placa flutuante mostrando estoque dos 3 ingredientes e barra de assar
    this.badgeCanvas = document.createElement('canvas');
    this.badgeCanvas.width = 300;
    this.badgeCanvas.height = 112;
    this.badgeCtx = this.badgeCanvas.getContext('2d');
    this.badgeTex = new THREE.CanvasTexture(this.badgeCanvas);
    this.badgeTex.colorSpace = THREE.SRGBColorSpace;

    this.badgeSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: this.badgeTex, transparent: true, depthTest: false })
    );
    this.badgeSprite.scale.set(2.35, 0.88, 1);
    this.badgeSprite.position.set(0, 2.65, 0);
    this.badgeSprite.renderOrder = 10;
    this.root.add(this.badgeSprite);

    this._refreshBadge(0);
  }

  activate() {
    this.active = true;
  }

  _refreshBadge(bakeRatio = 0) {
    const q = Math.round(bakeRatio * 12);
    const key = `${this.stock.egg}:${this.stock.milk}:${this.stock.honey_jar}:${q}:${this.starLevel}`;
    if (key === this.lastBadgeKey) return;
    this.lastBadgeKey = key;

    const ctx = this.badgeCtx;
    ctx.clearRect(0, 0, 300, 112);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.95)';
    ctx.strokeStyle =
      this.starLevel >= 5 ? '#f59e0b' : bakeRatio > 0 ? '#ec4899' : '#c95a38';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.roundRect(12, 10, 276, 92, 26);
    ctx.fill();
    ctx.stroke();

    if (this.starLevel > 1) {
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '700 18px Fredoka, sans-serif';
      ctx.fillStyle = '#f59e0b';
      ctx.fillText('★'.repeat(Math.min(5, this.starLevel)), 150, 23);
    }

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '700 28px Fredoka, sans-serif';
    ctx.fillStyle = '#3b241c';
    ctx.fillText(
      `🥚${this.stock.egg}  🥛${this.stock.milk}  🍯${this.stock.honey_jar}`,
      150,
      this.starLevel > 1 ? 49 : 43
    );

    ctx.fillStyle = '#f3e5df';
    ctx.beginPath();
    ctx.roundRect(34, 70, 232, 16, 8);
    ctx.fill();

    if (bakeRatio > 0) {
      ctx.fillStyle = '#ec4899';
      ctx.beginPath();
      ctx.roundRect(34, 70, Math.max(12, 232 * Math.min(1, bakeRatio)), 16, 8);
      ctx.fill();
    }

    this.badgeTex.needsUpdate = true;
  }

  canAcceptIngredient(type) {
    if (!this.active) return false;
    return (
      (type === 'egg' || type === 'milk' || type === 'honey_jar') &&
      this.stock[type] < this.maxIngredientBuffer
    );
  }

  getMostNeededIngredient() {
    if (!this.active) return null;
    const types = ['honey_jar', 'milk', 'egg'];
    let best = null;
    let lowest = this.maxIngredientBuffer;
    for (let i = 0; i < types.length; i++) {
      const t = types[i];
      if (this.stock[t] < lowest) {
        lowest = this.stock[t];
        best = t;
      }
    }
    return best;
  }

  acceptIngredientFromHelper(type, fromPos, mesh, flights) {
    if (!this.canAcceptIngredient(type)) return false;
    flights.spawn({
      mesh,
      from: fromPos,
      to: this.position.clone().setY(1.1),
      duration: 0.25,
      arcHeight: 1.2,
      onArrive: () => {
        this.stock[type] += 1;
        this._refreshBadge(0);
      },
    });
    return true;
  }

  hasReadyCake() {
    return (
      this.active &&
      this.outputCakes.length > 0 &&
      this.outputCakes[this.outputCakes.length - 1].mesh.visible
    );
  }

  takeCakeForHelper(targetPosFn, flights, onArrive) {
    if (!this.hasReadyCake()) return false;
    const topSlot = this.outputCakes.pop();
    const from = topSlot.mesh.position.clone();
    this.scene.remove(topSlot.mesh);

    flights.spawn({
      mesh: topSlot.mesh,
      from,
      to: targetPosFn,
      duration: 0.25,
      arcHeight: 1.25,
      onArrive,
    });
    return true;
  }

  _spawnOutputCake() {
    const idx = this.outputCakes.length;
    const col = idx % 2;
    const row = Math.floor(idx / 2) % 2;
    const layer = Math.floor(idx / 4);
    const mesh = this.assets.instantiate('cake');
    const pos = new THREE.Vector3(
      this.outputCenter.x + (col === 0 ? -0.44 : 0.44),
      0.03 + layer * 0.42,
      this.outputCenter.z + (row === 0 ? -0.36 : 0.36)
    );
    mesh.position.copy(pos);
    this.scene.add(mesh);
    this.outputCakes.push({ mesh });
    return pos;
  }

  update(dt, { player, hud, sound, flights, particles, camera }) {
    if (!this.active) return;
    if (this.inputCooldown > 0) this.inputCooldown -= dt;
    if (this.outputCooldown > 0) this.outputCooldown -= dt;
    if (this.smokeCooldown > 0) this.smokeCooldown -= dt;

    const cfg = CONFIG.EXPANSIONS.bakery;

    // 1. Entrada do jogador (aceita qualquer um dos 3 ingredientes que ele estiver carregando)
    const distIn = Math.hypot(
      player.position.x - this.inputCenter.x,
      player.position.z - this.inputCenter.z
    );
    if (distIn < 1.65 && this.inputCooldown <= 0) {
      const candidates = ['egg', 'milk', 'honey_jar'];
      for (let i = 0; i < candidates.length; i++) {
        const t = candidates[i];
        if (this.canAcceptIngredient(t) && player.hasItemType(t)) {
          const popped = player.popItemOfType(t);
          if (popped) {
            this.inputCooldown = CONFIG.PHASE1.transferInterval;
            sound.playDrop();
            this.acceptIngredientFromHelper(t, popped.worldPos, popped.mesh, flights);
            break;
          }
        }
      }
    }

    // 2. Assando Bolo de Mel (1 Ovo + 1 Leite + 1 Mel)
    const canBake =
      this.stock.egg >= 1 &&
      this.stock.milk >= 1 &&
      this.stock.honey_jar >= 1 &&
      this.outputCakes.length < this.maxOutputCakes;

    if (canBake) {
      const effectiveDuration = cfg.bakeDuration / this.speedMult;
      this.bakeTimer += dt;
      this._refreshBadge(this.bakeTimer / effectiveDuration);
      this.workPulse += dt * 14;
      const s = 1 + Math.sin(this.workPulse) * 0.035;
      this.bodyGroup.scale.set(1 / Math.sqrt(s), s, 1 / Math.sqrt(s));
      if (particles && this.smokeCooldown <= 0) {
        this.smokeCooldown = 0.35;
        particles.spawnSmokePuff(this.position.clone().add(new THREE.Vector3(-0.75, 2.65, -0.82)));
      }

      if (this.bakeTimer >= effectiveDuration) {
        this.bakeTimer = 0;
        this.stock.egg -= 1;
        this.stock.milk -= 1;
        this.stock.honey_jar -= 1;
        this._refreshBadge(0);

        const flightMesh = this.assets.instantiate('cake');
        const dest = this._spawnOutputCake();
        const slot = this.outputCakes[this.outputCakes.length - 1];
        slot.mesh.visible = false;

        flights.spawn({
          mesh: flightMesh,
          from: this.position.clone().setY(1.05),
          to: dest,
          duration: 0.28,
          arcHeight: 1.0,
          onArrive: () => {
            if (slot.mesh) slot.mesh.visible = true;
          },
        });
      }
    } else {
      this.bodyGroup.scale.lerp(new THREE.Vector3(1, 1, 1), 1 - Math.exp(-10 * dt));
      this._refreshBadge(0);
    }

    // 3. Coleta magnética de Bolos prontos pelo jogador
    const distOut = Math.hypot(
      player.position.x - this.outputCenter.x,
      player.position.z - this.outputCenter.z
    );
    if (distOut < player.magnetRadius && this.outputCooldown <= 0 && this.hasReadyCake()) {
      if (player.reserveSlot()) {
        this.outputCooldown = CONFIG.PHASE1.transferInterval;
        const topSlot = this.outputCakes.pop();
        const from = topSlot.mesh.position.clone();
        this.scene.remove(topSlot.mesh);

        flights.spawn({
          mesh: topSlot.mesh,
          from,
          to: () => player.getNextStackWorldPos(),
          duration: 0.25,
          arcHeight: 1.3,
          onArrive: () => {
            player.commitCarriedItem('cake');
            sound.playPickup(player.carryStack.length);
          },
        });
      } else {
        player.notifyFull(hud, camera);
      }
    }
  }
}

/* ============================================================================
 * 2. CAMINHÃO VIP (Pedido Urgente com Cronômetro + Pagamento 3x + Chuva de Notas)
 * ============================================================================ */

const VIP_ICONS = {
  egg_crate: '📦',
  milk_crate: '🧃',
  honey_jar: '🍯',
  cake: '🎂',
};

export class VipTruckOrder {
  constructor(assetManager, scene) {
    this.assets = assetManager;
    this.scene = scene;
    const cfg = CONFIG.EVENTS.vipTruck;

    this.parkPos = new THREE.Vector3(cfg.parkPos.x, 0, cfg.parkPos.z);
    this.offscreenPos = new THREE.Vector3(cfg.offscreenPos.x, 0, cfg.offscreenPos.z);
    this.dropCenter = new THREE.Vector3(cfg.dropCenter.x, 0, cfg.dropCenter.z);

    this.state = 'away'; // away | arriving | active | leaving
    this.cooldown = cfg.firstArrivalDelay;
    this.orderTimer = 0;
    this.requirements = []; // [{ type, needed, delivered }]
    this.dropCooldown = 0;
    this.lastBadgeKey = '';

    this.truck = assetManager.instantiate('truck');
    this.truck.rotation.y = -Math.PI / 2;
    this.truck.position.copy(this.offscreenPos);
    this.scene.add(this.truck);

    this.dropZone = createDashedZoneMesh(2.5, 2.5, '#facc15', '🚚 VIP');
    this.dropZone.position.set(this.dropCenter.x, 0.04, this.dropCenter.z);
    this.dropZone.visible = false;
    this.scene.add(this.dropZone);

    // Balão de pedido urgente + cronômetro acima do caminhão
    this.badgeCanvas = document.createElement('canvas');
    this.badgeCanvas.width = 320;
    this.badgeCanvas.height = 132;
    this.badgeCtx = this.badgeCanvas.getContext('2d');
    this.badgeTex = new THREE.CanvasTexture(this.badgeCanvas);
    this.badgeTex.colorSpace = THREE.SRGBColorSpace;

    this.badgeSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: this.badgeTex, transparent: true, depthTest: false })
    );
    this.badgeSprite.scale.set(2.9, 1.2, 1);
    this.badgeSprite.position.set(0, 3.25, 0);
    this.badgeSprite.visible = false;
    this.badgeSprite.renderOrder = 14;
    this.truck.add(this.badgeSprite);
  }

  _startOrder(unlockedProducts) {
    const cfg = CONFIG.EVENTS.vipTruck;
    this.state = 'arriving';
    this.orderTimer = cfg.orderDurationSec;
    this.requirements = [];

    // Escolhe 1 ou 2 tipos dentre os produtos já desbloqueados
    const pool = [...unlockedProducts];
    const pickCount = Math.min(pool.length, Math.random() < 0.55 ? 2 : 1);
    for (let i = 0; i < pickCount; i++) {
      const idx = Math.floor(Math.random() * pool.length);
      const [type] = pool.splice(idx, 1);
      const qty = type === 'cake' ? 1 : 2 + Math.floor(Math.random() * 2);
      this.requirements.push({ type, needed: qty, delivered: 0 });
    }
    this.lastBadgeKey = '';
  }

  _refreshBadge() {
    const sec = Math.ceil(this.orderTimer);
    const reqKey = this.requirements.map((r) => `${r.type}:${r.needed - r.delivered}`).join('|');
    const key = `${sec}:${reqKey}`;
    if (key === this.lastBadgeKey) return;
    this.lastBadgeKey = key;

    const ctx = this.badgeCtx;
    ctx.clearRect(0, 0, 320, 132);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.96)';
    ctx.strokeStyle = sec <= 10 ? '#ef4444' : '#f59e0b';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.roundRect(12, 10, 296, 112, 28);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '700 30px Fredoka, sans-serif';
    ctx.fillStyle = sec <= 10 ? '#dc2626' : '#b45309';
    ctx.fillText(`🚚 VIP 3x • ${sec}s`, 160, 44);

    const line = this.requirements
      .filter((r) => r.delivered < r.needed)
      .map((r) => `${VIP_ICONS[r.type] || '📦'} ${r.needed - r.delivered}`)
      .join('   ');
    ctx.font = '700 36px Fredoka, sans-serif';
    ctx.fillStyle = '#1f2937';
    ctx.fillText(line || '✅', 160, 88);

    this.badgeTex.needsUpdate = true;
  }

  getActiveIndicator() {
    if (this.state !== 'active' && this.state !== 'arriving') return null;
    return {
      id: 'vip_truck',
      worldPos: this.dropCenter,
      icon: '🚚',
      label: `${Math.ceil(this.orderTimer)}s`,
      color: '#f59e0b',
    };
  }

  update(dt, { player, market, hud, sound, flights, particles, camera, rumble }) {
    const cfg = CONFIG.EVENTS.vipTruck;
    if (this.dropCooldown > 0) this.dropCooldown -= dt;

    if (this.state === 'away') {
      this.cooldown -= dt;
      if (this.cooldown <= 0) {
        this._startOrder(market.unlockedProducts);
      }
      return;
    }

    if (this.state === 'arriving') {
      this.truck.position.lerp(this.parkPos, 1 - Math.exp(-3.2 * dt));
      if (this.truck.position.distanceTo(this.parkPos) < 0.25) {
        this.truck.position.copy(this.parkPos);
        this.state = 'active';
        this.dropZone.visible = true;
        this.badgeSprite.visible = true;
        this._refreshBadge();
        sound.playTruckHorn();
        hud.showFloatingText(
          this.dropCenter.clone().setY(2.2),
          camera,
          '🚚 PEDIDO VIP 3x!',
          'tip'
        );
      }
      return;
    }

    if (this.state === 'leaving') {
      this.truck.position.lerp(this.offscreenPos, 1 - Math.exp(-2.8 * dt));
      if (this.truck.position.distanceTo(this.offscreenPos) < 0.4) {
        this.truck.position.copy(this.offscreenPos);
        this.state = 'away';
        this.cooldown = cfg.cooldownSec;
      }
      return;
    }

    // Estado ativo: contagem regressiva + entrega do jogador
    this.orderTimer -= dt;
    this._refreshBadge();

    if (this.orderTimer <= 0) {
      this.state = 'leaving';
      this.dropZone.visible = false;
      this.badgeSprite.visible = false;
      sound.playAngry();
      return;
    }

    const dist = Math.hypot(
      player.position.x - this.dropCenter.x,
      player.position.z - this.dropCenter.z
    );

    if (dist < 1.9 && this.dropCooldown <= 0) {
      for (let i = 0; i < this.requirements.length; i++) {
        const req = this.requirements[i];
        if (req.delivered < req.needed && player.hasItemType(req.type)) {
          const popped = player.popItemOfType(req.type);
          if (popped) {
            this.dropCooldown = CONFIG.PHASE1.transferInterval;
            req.delivered += 1;
            sound.playDrop();
            this._refreshBadge();

            flights.spawn({
              mesh: popped.mesh,
              from: popped.worldPos,
              to: this.parkPos.clone().setY(1.3),
              duration: 0.26,
              arcHeight: 1.4,
            });
            break;
          }
        }
      }

      // Verifica se completou todo o pedido VIP!
      const allDone = this.requirements.every((r) => r.delivered >= r.needed);
      if (allDone) {
        let baseTotal = 0;
        for (let i = 0; i < this.requirements.length; i++) {
          baseTotal += this.requirements[i].needed * market.getUnitPrice(this.requirements[i].type);
        }
        const totalReward = Math.round(baseTotal * cfg.rewardMultiplier);

        // Chuva de notas verdes voando do caminhão até o jogador + pagamento 3x!
        for (let b = 0; b < 10; b++) {
          const bill = this.assets.instantiate('cash');
          const start = this.parkPos
            .clone()
            .add(new THREE.Vector3((Math.random() - 0.5) * 2.2, 1.5 + Math.random() * 1.2, (Math.random() - 0.5) * 2.2));
          flights.spawn({
            mesh: bill,
            from: start,
            to: () => player.position.clone().setY(1.2),
            duration: 0.35 + b * 0.045,
            arcHeight: 1.8 + Math.random() * 0.9,
          });
        }

        hud.addMoney(totalReward);
        sound.playUpgrade();
        if (rumble) rumble(220, 0.45, 0.3);
        particles.spawnSparkles(this.dropCenter, 0x4ade80);
        particles.spawnSparkles(player.position, 0xffe047);
        hud.showFloatingText(
          this.dropCenter.clone().setY(2.4),
          camera,
          `🚚 VIP 3x! +$${totalReward}`,
          'tip'
        );

        this.state = 'leaving';
        this.dropZone.visible = false;
        this.badgeSprite.visible = false;
      }
    }
  }
}

/* ============================================================================
 * 3. PORCOS / TRUFAS (Evento Ativo de Alto Lucro — Trufas Brilham e Somem em 15s)
 * ============================================================================ */

export class PigTrufflePasture {
  constructor(assetManager, scene) {
    this.assets = assetManager;
    this.scene = scene;
    const cfg = CONFIG.EXPANSIONS.pigs;

    this.active = false;
    this.center = new THREE.Vector3(cfg.pastureCenter.x, 0, cfg.pastureCenter.z);
    this.pigs = [];
    this.truffles = [];
    this.spawnTimer = 2.0;

    this._buildVisuals();
  }

  _buildVisuals() {
    const cfg = CONFIG.EXPANSIONS.pigs;

    // Poça de lama orgânica com borda irregular, variação de tons, pedrinhas e tufos de grama
    const mudOuterMat = new THREE.MeshStandardMaterial({ color: 0x8f6642, roughness: 0.96 });
    const mudMidMat = new THREE.MeshStandardMaterial({ color: 0x764f2f, roughness: 0.92 });
    const mudWetMat = new THREE.MeshStandardMaterial({ color: 0x5d3c22, roughness: 0.68 });
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.88 });
    const tuftMat = new THREE.MeshStandardMaterial({ color: 0x4db844, roughness: 0.82 });

    const lobes = [
      { ox: 0.0, oz: 0.0, rx: 3.8, rz: 2.8, mat: mudOuterMat, y: 0.015 },
      { ox: -1.7, oz: 0.9, rx: 2.3, rz: 1.8, mat: mudOuterMat, y: 0.016 },
      { ox: 1.9, oz: -0.7, rx: 2.2, rz: 1.9, mat: mudOuterMat, y: 0.016 },
      { ox: -0.4, oz: 0.2, rx: 2.7, rz: 2.0, mat: mudMidMat, y: 0.024 },
      { ox: 1.1, oz: -0.3, rx: 1.5, rz: 1.2, mat: mudMidMat, y: 0.025 },
      { ox: -0.6, oz: 0.4, rx: 1.5, rz: 1.1, mat: mudWetMat, y: 0.032 },
    ];
    const lobeGeo = new THREE.CylinderGeometry(1, 1.06, 0.04, 14);
    lobes.forEach((l) => {
      const m = new THREE.Mesh(lobeGeo, l.mat);
      m.scale.set(l.rx, 1, l.rz);
      m.position.set(this.center.x + l.ox, l.y, this.center.z + l.oz);
      m.receiveShadow = true;
      this.scene.add(m);
    });

    // Pequenas pedras e tufos de grama ao redor da poça (geometrias compartilhadas, sem sombra)
    const pebbleGeo = new THREE.DodecahedronGeometry(0.22, 0);
    const tuftGeo = new THREE.ConeGeometry(0.22, 0.36, 5);
    const pebbleOffsets = [
      [-3.9, -1.2, 1.0], [-2.8, 2.6, 0.85], [3.6, 1.6, 1.1],
      [2.8, -2.5, 0.9], [0.4, 2.9, 0.8], [-4.2, 1.8, 0.75],
    ];
    pebbleOffsets.forEach(([px, pz, s]) => {
      const p = new THREE.Mesh(pebbleGeo, stoneMat);
      p.scale.set(s * 1.2, s * 0.65, s);
      p.position.set(this.center.x + px, 0.09, this.center.z + pz);
      this.scene.add(p);
    });

    const tuftOffsets = [
      [-4.1, 0.3], [-1.2, -2.9], [4.1, -0.4], [1.6, 2.7], [-3.4, -2.4], [3.5, -2.1],
    ];
    tuftOffsets.forEach(([tx, tz]) => {
      const t = new THREE.Mesh(tuftGeo, tuftMat);
      t.position.set(this.center.x + tx, 0.17, this.center.z + tz);
      this.scene.add(t);
    });

    // Anel brilhante compartilhado para as trufas raras
    this.ringGeo = new THREE.RingGeometry(0.35, 0.56, 18);
    this.ringMat = new THREE.MeshBasicMaterial({
      color: 0xc084fc,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    for (let i = 0; i < cfg.pigCount; i++) {
      const root = new THREE.Group();
      const model = this.assets.instantiate('pig');
      root.add(model);
      const startPos = new THREE.Vector3(
        this.center.x + (i - 1) * 2.4,
        0,
        this.center.z + (i % 2 === 0 ? -1.0 : 1.2)
      );
      root.position.copy(startPos);
      this.scene.add(root);

      this.pigs.push({
        root,
        model,
        target: startPos.clone(),
        waitTimer: 0.6 + Math.random() * 1.6,
        facingAngle: Math.random() * Math.PI * 2,
        hopPhase: Math.random() * Math.PI * 2,
        petCooldown: 0,
        petBoostTimer: 0,
      });
    }
  }

  activate() {
    this.active = true;
    this.spawnTimer = 1.2;
  }

  _spawnTruffleAt(pos, quality = 'common') {
    const mesh = this.assets.instantiate('truffle');
    attachQualityGlow(mesh, quality);
    mesh.position.set(pos.x, 0.05, pos.z);
    this.scene.add(mesh);

    const ring = new THREE.Mesh(this.ringGeo, this.ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(pos.x, 0.06, pos.z);
    this.scene.add(ring);

    this.truffles.push({
      mesh,
      ring,
      quality,
      pos: new THREE.Vector3(pos.x, 0.1, pos.z),
      life: CONFIG.EXPANSIONS.pigs.truffleLifetimeSec,
      phase: Math.random() * Math.PI * 2,
    });
  }

  getActiveIndicators() {
    if (!this.active || this.truffles.length === 0) return [];
    const t = this.truffles[0];
    return [
      {
        id: 'truffle_event',
        worldPos: t.pos,
        icon: '🍄',
        label: `${Math.ceil(t.life)}s`,
        color: '#a855f7',
      },
    ];
  }

  update(dt, { player, market, hud, sound, particles, camera, worldCycle, goldChanceBonus = 0 }) {
    const cfg = CONFIG.EXPANSIONS.pigs;
    let pigBoostMult = 1.0;

    // Movimentação fofa dos porcos farejando + Carinho nos Porcos (+30% por 15s)
    for (let i = 0; i < this.pigs.length; i++) {
      const p = this.pigs[i];
      if (p.petCooldown > 0) p.petCooldown -= dt;
      if (p.petBoostTimer > 0) {
        p.petBoostTimer -= dt;
        pigBoostMult = 1 + CONFIG.PETTING.boostBonus;
      }

      if (this.active && p.petCooldown <= 0) {
        const dp = Math.hypot(
          player.position.x - p.root.position.x,
          player.position.z - p.root.position.z
        );
        if (dp < CONFIG.PETTING.radius) {
          p.petCooldown = CONFIG.PETTING.cooldownSec;
          p.petBoostTimer = CONFIG.PETTING.boostDurationSec;
          sound.playHeart();
          hud.showFloatingText(p.root.position.clone().setY(1.5), camera, '❤️ +30%', 'tip');
        }
      }
      if (p.waitTimer > 0) {
        p.waitTimer -= dt;
        p.model.position.y = 0;
        if (p.waitTimer <= 0) {
          p.target.set(
            this.center.x + (Math.random() - 0.5) * cfg.pastureHalfW * 1.6,
            0,
            this.center.z + (Math.random() - 0.5) * cfg.pastureHalfD * 1.6
          );
        }
        continue;
      }

      const dx = p.target.x - p.root.position.x;
      const dz = p.target.z - p.root.position.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.25) {
        p.waitTimer = 1.2 + Math.random() * 2.0;
        continue;
      }

      const step = Math.min(dist, 1.8 * dt);
      p.root.position.x += (dx / dist) * step;
      p.root.position.z += (dz / dist) * step;
      p.facingAngle = lerpAngle(p.facingAngle, Math.atan2(dx, dz), 1 - Math.exp(-8 * dt));
      p.model.rotation.y = p.facingAngle;
      p.hopPhase += dt * 10;
      p.model.position.y = Math.abs(Math.sin(p.hopPhase)) * 0.08;
    }

    if (!this.active) return;

    // Desenterra novas trufas periodicamente perto de um porco aleatório (com qualidade Prata/Ouro)
    if (this.truffles.length < cfg.maxActiveTruffles) {
      this.spawnTimer -= dt * pigBoostMult;
      if (this.spawnTimer <= 0) {
        this.spawnTimer = cfg.truffleSpawnInterval;
        const pig = this.pigs[Math.floor(Math.random() * this.pigs.length)];
        const quality = rollItemQuality(hud.level, goldChanceBonus);
        this._spawnTruffleAt(pig.root.position, quality);
      }
    }

    // Atualiza brilho, tempo de vida (15s) e coleta direta de alto lucro pelo jogador
    for (let i = this.truffles.length - 1; i >= 0; i--) {
      const t = this.truffles[i];
      t.life -= dt;
      t.phase += dt * 6;
      t.mesh.rotation.y += dt * 2.4;
      t.mesh.position.y = 0.08 + Math.sin(t.phase) * 0.08;
      const ringScale = 0.9 + Math.sin(t.phase) * 0.18;
      t.ring.scale.setScalar(ringScale);

      const dist = Math.hypot(player.position.x - t.pos.x, player.position.z - t.pos.z);
      if (dist < player.magnetRadius) {
        const qMult = getQualityMultiplier(t.quality || 'common');
        const seasonMult = worldCycle ? worldCycle.getSeasonalSellMultiplier('truffle') : 1.0;
        const reward = Math.round(cfg.truffleBaseReward * market.sellValueMult * qMult * seasonMult);
        const qTag = t.quality === 'gold' ? '✨ OURO' : t.quality === 'silver' ? '⭐ PRATA' : '';
        hud.addMoney(reward);
        sound.playTip();
        particles.spawnSparkles(t.pos, t.quality === 'gold' ? 0xffd700 : 0xc084fc);
        hud.showFloatingText(
          t.pos.clone().setY(1.6),
          camera,
          `🍄 TRUFA ${qTag} +$${reward}`.trim(),
          'tip'
        );
        this.scene.remove(t.mesh);
        this.scene.remove(t.ring);
        this.truffles.splice(i, 1);
        continue;
      }

      if (t.life <= 0) {
        this.scene.remove(t.mesh);
        this.scene.remove(t.ring);
        this.truffles.splice(i, 1);
      }
    }
  }
}

/* ============================================================================
 * 4. RAPOSA LADRÃ (Tenta roubar ovos; correr perto espanta e solta recompensa!)
 * ============================================================================ */

export class FoxRaider {
  constructor(assetManager, scene) {
    this.assets = assetManager;
    this.scene = scene;
    const cfg = CONFIG.EVENTS.foxRaider;

    this.spawnPos = new THREE.Vector3(cfg.spawnPos.x, 0, cfg.spawnPos.z);
    this.state = 'idle'; // idle | raiding | fleeing
    this.cooldown = cfg.firstRaidDelay;
    this.targetNest = null;
    this.facingAngle = 0;
    this.hopPhase = 0;

    this.root = new THREE.Group();
    this.model = assetManager.instantiate('fox');
    this.root.add(this.model);
    this.root.position.copy(this.spawnPos);
    this.root.visible = false;

    // Ícone de alerta acima da raposa
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#ef4444';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(64, 64, 48, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '700 54px Fredoka, sans-serif';
    ctx.fillStyle = '#ffffff';
    ctx.fillText('🦊!', 64, 68);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.alertSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false })
    );
    this.alertSprite.scale.set(0.95, 0.95, 1);
    this.alertSprite.position.set(0, 1.85, 0);
    this.alertSprite.renderOrder = 14;
    this.root.add(this.alertSprite);

    this.scene.add(this.root);
  }

  getActiveIndicator() {
    if (this.state !== 'raiding') return null;
    return {
      id: 'fox_raider',
      worldPos: this.root.position,
      icon: '🦊',
      label: '!',
      color: '#ef4444',
    };
  }

  update(dt, { player, nests, market, hud, sound, particles, camera }) {
    const cfg = CONFIG.EVENTS.foxRaider;

    if (this.state === 'idle') {
      this.cooldown -= dt;
      if (this.cooldown <= 0) {
        const candidate = nests.find((n) => !n.locked && n.eggs.length > 0);
        if (candidate) {
          this.targetNest = candidate;
          this.root.position.copy(this.spawnPos);
          this.root.visible = true;
          this.alertSprite.visible = true;
          this.state = 'raiding';
          sound.playFoxAlert();
          hud.showFloatingText(
            this.root.position.clone().setY(1.8),
            camera,
            '🦊 RAPOSA NO GALINHEIRO!',
            'angry'
          );
        } else {
          this.cooldown = 6;
        }
      }
      return;
    }

    if (this.state === 'raiding') {
      // Jogador corre perto -> espanta a raposa e ganha recompensa!
      const distPlayer = Math.hypot(
        player.position.x - this.root.position.x,
        player.position.z - this.root.position.z
      );
      if (distPlayer < cfg.scareRadius) {
        const reward = Math.round(cfg.scareReward * market.sellValueMult);
        hud.addMoney(reward);
        sound.playTip();
        particles.spawnSparkles(this.root.position, 0xffe047);
        hud.showFloatingText(
          this.root.position.clone().setY(2.0),
          camera,
          `🦊 ESPANTADA! +$${reward}`,
          'tip'
        );
        this.state = 'fleeing';
        this.alertSprite.visible = false;
        return;
      }

      const target = this.targetNest
        ? this.targetNest.eggTrayOrigin
        : this.spawnPos;
      const dx = target.x - this.root.position.x;
      const dz = target.z - this.root.position.z;
      const dist = Math.hypot(dx, dz);

      if (dist < 0.75) {
        // Chegou no ninho: rouba até 2 ovos e foge!
        if (this.targetNest) {
          for (let k = 0; k < 2 && this.targetNest.eggs.length > 0; k++) {
            const stolen = this.targetNest.eggs.pop();
            this.scene.remove(stolen.mesh);
          }
        }
        sound.playAngry();
        hud.showFloatingText(
          this.root.position.clone().setY(2.0),
          camera,
          '🦊 ROUBOU OVOS!',
          'angry'
        );
        this.state = 'fleeing';
        this.alertSprite.visible = false;
        return;
      }

      const step = Math.min(dist, cfg.runSpeed * dt);
      this.root.position.x += (dx / dist) * step;
      this.root.position.z += (dz / dist) * step;
      this.facingAngle = lerpAngle(this.facingAngle, Math.atan2(dx, dz), 1 - Math.exp(-10 * dt));
      this.model.rotation.y = this.facingAngle;
      this.hopPhase += dt * 15;
      this.model.position.y = Math.abs(Math.sin(this.hopPhase)) * 0.16;
      return;
    }

    if (this.state === 'fleeing') {
      const dx = this.spawnPos.x - this.root.position.x;
      const dz = this.spawnPos.z - this.root.position.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.6) {
        this.root.visible = false;
        this.state = 'idle';
        this.cooldown = cfg.cooldownSec;
        return;
      }
      const step = Math.min(dist, cfg.fleeSpeed * dt);
      this.root.position.x += (dx / dist) * step;
      this.root.position.z += (dz / dist) * step;
      this.facingAngle = lerpAngle(this.facingAngle, Math.atan2(dx, dz), 1 - Math.exp(-12 * dt));
      this.model.rotation.y = this.facingAngle;
      this.hopPhase += dt * 18;
      this.model.position.y = Math.abs(Math.sin(this.hopPhase)) * 0.22;
    }
  }
}

/* ============================================================================
 * 5. OVO DOURADO (Chance Baixa, 10x Valor, Desaparece em 10s)
 * ============================================================================ */

export class GoldenEggManager {
  constructor(assetManager, scene) {
    this.assets = assetManager;
    this.scene = scene;
    this.items = [];

    this.ringGeo = new THREE.RingGeometry(0.32, 0.52, 18);
    this.ringMat = new THREE.MeshBasicMaterial({
      color: 0xffd700,
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
  }

  trySpawnNear(pos) {
    if (this.items.length >= 2) return false;
    if (Math.random() > CONFIG.EVENTS.goldenEgg.chance) return false;

    const mesh = this.assets.instantiate('golden_egg');
    const spawnPos = new THREE.Vector3(pos.x, 0.2, pos.z + 0.55);
    mesh.position.copy(spawnPos);
    this.scene.add(mesh);

    const ring = new THREE.Mesh(this.ringGeo, this.ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(spawnPos.x, 0.07, spawnPos.z);
    this.scene.add(ring);

    this.items.push({
      mesh,
      ring,
      pos: spawnPos,
      life: CONFIG.EVENTS.goldenEgg.lifetimeSec,
      phase: 0,
    });
    return true;
  }

  getActiveIndicators() {
    if (this.items.length === 0) return [];
    const g = this.items[0];
    return [
      {
        id: 'golden_egg',
        worldPos: g.pos,
        icon: '🥚✨',
        label: `${Math.ceil(g.life)}s`,
        color: '#eab308',
      },
    ];
  }

  update(dt, { player, market, hud, sound, particles, camera }) {
    const cfg = CONFIG.EVENTS.goldenEgg;

    for (let i = this.items.length - 1; i >= 0; i--) {
      const g = this.items[i];
      g.life -= dt;
      g.phase += dt * 7;
      g.mesh.rotation.y += dt * 3.2;
      g.mesh.position.y = 0.24 + Math.sin(g.phase) * 0.1;
      g.ring.scale.setScalar(0.92 + Math.sin(g.phase) * 0.18);

      const dist = Math.hypot(player.position.x - g.pos.x, player.position.z - g.pos.z);
      if (dist < player.magnetRadius) {
        const reward = Math.round(cfg.baseReward * market.sellValueMult);
        hud.addMoney(reward);
        sound.playUpgrade();
        particles.spawnSparkles(g.pos, 0xffd700);
        hud.showFloatingText(
          g.pos.clone().setY(1.8),
          camera,
          `✨ OVO DOURADO! +$${reward}`,
          'tip'
        );
        this.scene.remove(g.mesh);
        this.scene.remove(g.ring);
        this.items.splice(i, 1);
        continue;
      }

      if (g.life <= 0) {
        this.scene.remove(g.mesh);
        this.scene.remove(g.ring);
        this.items.splice(i, 1);
      }
    }
  }
}
