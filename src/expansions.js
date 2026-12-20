import * as THREE from 'three';
import { CONFIG } from './config.js';
import {
  createDashedZoneMesh,
  drawUnlockPadCanvas,
  drawHelperHirePadCanvas,
  drawPackerProgressCanvas,
} from './assets.js';
import { rollItemQuality, attachQualityGlow } from './worldCycle.js';

/* ============================================================================
 * Pad de Desbloqueio de Nova Área (Derruba Cercas e Expande o Mapa)
 * ============================================================================ */

export class AreaUnlockPad {
  constructor(assetManager, scene, cfg, onUnlocked, initiallyActive = true) {
    this.assets = assetManager;
    this.scene = scene;
    this.cfg = cfg;
    this.onUnlocked = onUnlocked;

    this.totalCost = cfg.cost;
    this.remainingCost = cfg.cost;
    this.unlocked = false;
    this.active = initiallyActive;
    this.position = new THREE.Vector3(cfg.padPos.x, 0, cfg.padPos.z);

    this.confirmTimer = 0;
    this.lastConfirmStep = -1;
    this.drainBillCooldown = 0;
    this.drainSoundCooldown = 0;

    this.canvas = document.createElement('canvas');
    this.canvas.width = 256;
    this.canvas.height = 256;
    this.ctx = this.canvas.getContext('2d');
    drawHelperHirePadCanvas(this.ctx, cfg.icon, cfg.label, this.remainingCost, 0);

    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;

    this.mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(2.15, 2.15),
      new THREE.MeshBasicMaterial({
        map: this.texture,
        transparent: true,
        depthWrite: false,
      })
    );
    this.mesh.rotation.x = -Math.PI / 2;
    this.mesh.position.set(this.position.x, 0.045, this.position.z);
    this.mesh.visible = this.active;
    this.scene.add(this.mesh);
  }

  activate() {
    this.active = true;
    if (!this.unlocked && this.mesh) {
      this.mesh.visible = true;
    }
  }

  _refresh(confirmRatio = 0) {
    const progress = 1 - this.remainingCost / Math.max(1, this.totalCost);
    drawHelperHirePadCanvas(
      this.ctx,
      this.cfg.icon,
      this.cfg.label,
      this.remainingCost,
      progress,
      confirmRatio
    );
    this.texture.needsUpdate = true;
  }

  update(dt, { player, hud, sound, flights, particles, camera, confirmSpeedMult = 1 }) {
    if (this.unlocked || !this.active) return;
    if (this.drainBillCooldown > 0) this.drainBillCooldown -= dt;
    if (this.drainSoundCooldown > 0) this.drainSoundCooldown -= dt;

    const dist = Math.hypot(
      player.position.x - this.position.x,
      player.position.z - this.position.z
    );

    if (dist < 1.5 && hud.money > 0 && this.remainingCost > 0) {
      if (this.confirmTimer < CONFIG.PAD_CONFIRM_SECONDS) {
        this.confirmTimer = Math.min(CONFIG.PAD_CONFIRM_SECONDS, this.confirmTimer + dt * confirmSpeedMult);
        const ratio = this.confirmTimer / CONFIG.PAD_CONFIRM_SECONDS;
        const step = Math.round(ratio * 18);
        if (step !== this.lastConfirmStep) {
          this.lastConfirmStep = step;
          this._refresh(ratio);
        }
        this.mesh.scale.setScalar(1.0 + ratio * 0.05);
        return;
      }

      const drainRate = Math.max(45, this.totalCost / 2.0);
      const spent = hud.spendMoney(Math.min(this.remainingCost, drainRate * dt));

      if (spent > 0) {
        this.remainingCost = Math.max(0, this.remainingCost - spent);
        this._refresh(0);

        const pulse = 1 + Math.sin(performance.now() * 0.022) * 0.06;
        this.mesh.scale.setScalar(pulse);

        if (this.drainSoundCooldown <= 0) {
          sound.playDrainTick();
          this.drainSoundCooldown = 0.085;
        }

        if (this.drainBillCooldown <= 0) {
          this.drainBillCooldown = 0.1;
          const bill = this.assets.instantiate('cash');
          bill.scale.multiplyScalar(0.7);
          flights.spawn({
            mesh: bill,
            from: player.position.clone().setY(1.0),
            to: this.position.clone().setY(0.25),
            duration: 0.22,
            arcHeight: 1.1,
          });
        }

        if (this.remainingCost <= 0.01) {
          this.unlocked = true;
          this.scene.remove(this.mesh);
          this.texture.dispose();
          this.mesh.material.dispose();
          this.mesh.geometry.dispose();

          particles.spawnSparkles(this.position, 0xffe047);
          sound.playUpgrade();
          hud.showFloatingText(
            this.position.clone().setY(2.0),
            camera,
            `${this.cfg.icon} ${this.cfg.label.toUpperCase()} LIBERADA!`,
            'tip'
          );

          if (this.onUnlocked) this.onUnlocked(this.cfg);
        }
      }
    } else {
      if (this.confirmTimer > 0) {
        this.confirmTimer = 0;
        this.lastConfirmStep = -1;
        this._refresh(0);
      }
      this.mesh.scale.lerp(new THREE.Vector3(1, 1, 1), 1 - Math.exp(-10 * dt));
    }
  }
}

/* ============================================================================
 * FASE 2 — Canteiro de Milho (Cresce Periodicamente + Bônus de +35% das Abelhas)
 * ============================================================================ */

export class CornField {
  constructor(assetManager, scene) {
    this.assets = assetManager;
    this.scene = scene;
    const cfg = CONFIG.EXPANSIONS.phase2;

    this.origin = new THREE.Vector3(cfg.cornOrigin.x, 0, cfg.cornOrigin.z);
    this.active = false;
    this.plots = [];
    this.pickupCooldown = 0;

    this._buildVisuals();
  }

  _buildVisuals() {
    this.root = new THREE.Group();
    this.root.position.copy(this.origin);

    const soilMat = new THREE.MeshStandardMaterial({ color: 0x7b5230, roughness: 0.96 });
    const borderMat = new THREE.MeshStandardMaterial({ color: 0x9c6638, roughness: 0.88 });
    const stalkMat = new THREE.MeshStandardMaterial({ color: 0x4db844, roughness: 0.78 });
    const cobMat = new THREE.MeshStandardMaterial({ color: 0xffd23f, roughness: 0.52 });

    // Canteiro retangular de terra arável
    const bed = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.14, 6.2), soilMat);
    bed.position.y = 0.07;
    bed.receiveShadow = true;
    this.root.add(bed);

    const rimNS = new THREE.BoxGeometry(6.4, 0.22, 0.16);
    [-3.12, 3.12].forEach((z) => {
      const r = new THREE.Mesh(rimNS, borderMat);
      r.position.set(0, 0.11, z);
      this.root.add(r);
    });
    const rimEW = new THREE.BoxGeometry(0.16, 0.22, 6.1);
    [-3.12, 3.12].forEach((x) => {
      const r = new THREE.Mesh(rimEW, borderMat);
      r.position.set(x, 0.11, 0);
      this.root.add(r);
    });

    // Geometrias compartilhadas para os 9 pés de milho mais cheios e vivos (zero castShadow)
    const stalkGeo = new THREE.CylinderGeometry(0.085, 0.115, 1.18, 7);
    const leafGeo = new THREE.ConeGeometry(0.26, 0.68, 6);
    const cobGeo = new THREE.CapsuleGeometry(0.115, 0.28, 5, 8);
    const tasselMat = new THREE.MeshStandardMaterial({ color: 0xe6c767, roughness: 0.8 });
    const tasselGeo = new THREE.ConeGeometry(0.1, 0.24, 5);
    const leafLightMat = new THREE.MeshStandardMaterial({ color: 0x62cb54, roughness: 0.74 });

    for (let row = -1; row <= 1; row++) {
      for (let col = -1; col <= 1; col++) {
        const px = col * 1.85;
        const pz = row * 1.85;

        const plant = new THREE.Group();
        plant.position.set(px, 0.14, pz);

        // 2 caules levemente deslocados para deixar o canteiro bem cheio
        const stalk1 = new THREE.Mesh(stalkGeo, stalkMat);
        stalk1.position.set(-0.1, 0.58, 0.05);
        plant.add(stalk1);

        const stalk2 = new THREE.Mesh(stalkGeo, stalkMat);
        stalk2.position.set(0.14, 0.52, -0.08);
        stalk2.scale.setScalar(0.88);
        plant.add(stalk2);

        const tassel = new THREE.Mesh(tasselGeo, tasselMat);
        tassel.position.set(-0.1, 1.24, 0.05);
        plant.add(tassel);

        // Folhagem viva em 3 direções
        [
          [0.24, 0.52, 0.06, -0.82, 0.2],
          [-0.28, 0.46, -0.08, 0.78, -0.25],
          [0.02, 0.64, 0.26, 0.0, 0.8],
        ].forEach(([lx, ly, lz, rz, rx], li) => {
          const leaf = new THREE.Mesh(leafGeo, li % 2 === 0 ? stalkMat : leafLightMat);
          leaf.position.set(lx, ly, lz);
          leaf.rotation.set(rx, 0, rz);
          plant.add(leaf);
        });

        // Grupo de 2 espigas douradas quando maduro
        const cobGroup = new THREE.Group();
        const cob1 = new THREE.Mesh(cobGeo, cobMat);
        cob1.position.set(-0.22, 0.74, 0.14);
        cob1.rotation.z = 0.38;
        cobGroup.add(cob1);

        const cob2 = new THREE.Mesh(cobGeo, cobMat);
        cob2.position.set(0.24, 0.68, -0.14);
        cob2.rotation.z = -0.35;
        cobGroup.add(cob2);

        cobGroup.visible = false;
        plant.add(cobGroup);

        this.root.add(plant);

        this.plots.push({
          worldPos: new THREE.Vector3(this.origin.x + px, 0.2, this.origin.z + pz),
          plant,
          cob: cobGroup,
          growth: 0.4 + Math.random() * 0.6,
          mature: false,
        });
      }
    }

    this.scene.add(this.root);
  }

  activate() {
    this.active = true;
    // Deixa alguns milhos já prontos ao desbloquear para gratificação imediata
    for (let i = 0; i < this.plots.length; i++) {
      if (i % 2 === 0) {
        this.plots[i].growth = 1;
        this.plots[i].mature = true;
        this.plots[i].cob.visible = true;
        this.plots[i].plant.scale.setScalar(1);
      }
    }
  }

  getMaturePlot() {
    if (!this.active) return null;
    for (let i = 0; i < this.plots.length; i++) {
      if (this.plots[i].mature) return this.plots[i];
    }
    return null;
  }

  harvestPlotForHelper(plot, targetPosFn, flights, onArrive) {
    if (!plot || !plot.mature) return false;
    plot.mature = false;
    plot.growth = 0.08;
    plot.cob.visible = false;

    const cornMesh = this.assets.instantiate('corn');
    flights.spawn({
      mesh: cornMesh,
      from: plot.worldPos.clone().setY(0.8),
      to: targetPosFn,
      duration: 0.24,
      arcHeight: 1.2,
      onArrive,
    });
    return true;
  }

  update(dt, { player, hud, sound, flights, camera, beeSynergyActive, rainCornMult = 1.0 }) {
    if (!this.active) return;
    if (this.pickupCooldown > 0) this.pickupCooldown -= dt;

    const cfg = CONFIG.EXPANSIONS.phase2;
    const beeMult = beeSynergyActive ? 1 + CONFIG.EXPANSIONS.phase4.cornSynergyBonus : 1.0;
    const growthMult = beeMult * rainCornMult;

    for (let i = 0; i < this.plots.length; i++) {
      const p = this.plots[i];
      if (!p.mature) {
        p.growth = Math.min(1, p.growth + (dt / cfg.cornGrowTime) * growthMult);
        const s = 0.25 + p.growth * 0.75;
        p.plant.scale.set(s, s, s);
        if (p.growth >= 1) {
          p.mature = true;
          p.cob.visible = true;
        }
      } else if (this.pickupCooldown <= 0) {
        const dist = Math.hypot(
          player.position.x - p.worldPos.x,
          player.position.z - p.worldPos.z
        );
        if (dist < player.magnetRadius) {
          if (player.reserveSlot()) {
            this.pickupCooldown = CONFIG.PHASE1.transferInterval;
            p.mature = false;
            p.growth = 0.08;
            p.cob.visible = false;
            const cornMesh = this.assets.instantiate('corn');

            flights.spawn({
              mesh: cornMesh,
              from: p.worldPos.clone().setY(0.8),
              to: () => player.getNextStackWorldPos(),
              duration: 0.24,
              arcHeight: 1.25,
              onArrive: () => {
                player.commitCarriedItem('corn');
                sound.playPickup(player.carryStack.length);
              },
            });
          } else {
            player.notifyFull(hud, camera);
          }
        }
      }
    }
  }
}

/* ============================================================================
 * Máquina Processadora Genérica Polida (Usada para Máquina de Ração e Envasadora de Leite)
 * ============================================================================ */

export class ProcessorMachine {
  constructor(assetManager, scene, options) {
    this.assets = assetManager;
    this.scene = scene;
    this.opts = options;
    this.active = false;

    this.position = new THREE.Vector3(options.position.x, 0, options.position.z);
    this.inputCenter = new THREE.Vector3(
      options.position.x + options.inputOffset.x,
      0,
      options.position.z + options.inputOffset.z
    );
    this.outputCenter = new THREE.Vector3(
      options.position.x + options.outputOffset.x,
      0,
      options.position.z + options.outputOffset.z
    );

    this.buffered = 0;
    this.processTimer = 0;
    this.outputItems = [];
    this.inputCooldown = 0;
    this.outputCooldown = 0;
    this.workPulse = 0;
    this.smokeCooldown = 0;
    this.starLevel = 1;
    this.speedMult = 1.0;
    this.maxOutput = options.maxOutput;
    this.lastBadgeKey = '';

    this._buildVisuals();
  }

  setStationLevel(level, stationId) {
    const stCfg = CONFIG.STATION_UPGRADES.stations.find((s) => s.id === stationId);
    const lvl = Math.max(1, Math.min(CONFIG.STATION_UPGRADES.maxLevel, Math.floor(level || 1)));
    this.starLevel = lvl;
    this.speedMult = 1 + (lvl - 1) * (stCfg?.speedPerLevel || 0.2);
    this.maxOutput = this.opts.maxOutput + (lvl - 1) * (stCfg?.capacityPerLevel || 3);
    this.lastBadgeKey = '';
    this._refreshBadge(0);
  }

  _buildVisuals() {
    const o = this.opts;
    this.root = new THREE.Group();
    this.root.position.copy(this.position);
    this.scene.add(this.root);

    const mainMat = new THREE.MeshStandardMaterial({ color: o.primaryColor, roughness: 0.4, metalness: 0.12 });
    const darkMat = new THREE.MeshStandardMaterial({ color: o.secondaryColor, roughness: 0.48, metalness: 0.15 });
    const metalMat = new THREE.MeshStandardMaterial({ color: 0xdbe6f2, roughness: 0.34, metalness: 0.45 });
    const darkCavity = new THREE.MeshStandardMaterial({ color: 0x18212b, roughness: 0.9 });

    const plinth = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.2, 2.0), darkMat);
    plinth.position.y = 0.1;
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    this.root.add(plinth);

    this.bodyGroup = new THREE.Group();
    this.root.add(this.bodyGroup);

    const coreA = new THREE.Mesh(new THREE.BoxGeometry(1.7, 1.2, 1.98), mainMat);
    coreA.position.y = 0.8;
    coreA.castShadow = true;
    coreA.receiveShadow = true;
    this.bodyGroup.add(coreA);

    const coreB = new THREE.Mesh(new THREE.BoxGeometry(2.16, 1.2, 1.5), mainMat);
    coreB.position.y = 0.8;
    coreB.castShadow = true;
    coreB.receiveShadow = true;
    this.bodyGroup.add(coreB);

    const cornerGeo = new THREE.CylinderGeometry(0.24, 0.24, 1.2, 12);
    [
      [-0.84, -0.74],
      [0.84, -0.74],
      [-0.84, 0.74],
      [0.84, 0.74],
    ].forEach(([cx, cz]) => {
      const c = new THREE.Mesh(cornerGeo, mainMat);
      c.position.set(cx, 0.8, cz);
      c.castShadow = true;
      this.bodyGroup.add(c);
    });

    // Faixa metálica na cintura + painel frontal com botão indicador
    const trimBand = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.1, 1.56), metalMat);
    trimBand.position.y = 0.84;
    this.bodyGroup.add(trimBand);

    const topCap = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.18, 1.66), darkMat);
    topCap.position.y = 1.48;
    topCap.castShadow = true;
    this.bodyGroup.add(topCap);

    // Funil superior encaixado com colarinho + anel metálico
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.48, 0.18, 14), darkMat);
    collar.position.set(0, 1.62, 0);
    this.bodyGroup.add(collar);

    const hopper = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.32, 0.42, 16), metalMat);
    hopper.position.set(0, 1.88, 0);
    hopper.castShadow = true;
    this.bodyGroup.add(hopper);

    const mouth = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.24, 0.06, 16), darkCavity);
    mouth.position.set(0, 2.08, 0);
    this.bodyGroup.add(mouth);

    // Luz de status discreta na tampa
    const led = new THREE.Mesh(
      new THREE.SphereGeometry(0.11, 10, 8),
      new THREE.MeshStandardMaterial({
        color: 0x4ade80,
        emissive: 0x22c55e,
        emissiveIntensity: 0.5,
        roughness: 0.3,
      })
    );
    led.position.set(-0.68, 1.64, 0.58);
    this.bodyGroup.add(led);

    // Calha / esteira de saída direcionada exatamente para a zona de saída
    const outAngle = Math.atan2(o.outputOffset.x, o.outputOffset.z);
    const chuteGroup = new THREE.Group();
    chuteGroup.rotation.y = outAngle;
    const chuteHood = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.56, 0.35), darkMat);
    chuteHood.position.set(0, 0.58, 1.05);
    chuteHood.castShadow = true;
    chuteGroup.add(chuteHood);

    const chuteHole = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.4, 0.12), darkCavity);
    chuteHole.position.set(0, 0.56, 1.19);
    chuteGroup.add(chuteHole);

    const chuteRamp = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.1, 0.9), metalMat);
    chuteRamp.position.set(0, 0.3, 1.56);
    chuteRamp.rotation.x = 0.32;
    chuteRamp.receiveShadow = true;
    chuteGroup.add(chuteRamp);
    this.root.add(chuteGroup);

    // Zonas tracejadas de entrada e saída
    this.inputZone = createDashedZoneMesh(2.25, 2.25, o.inputZoneColor, o.inputIcon);
    this.inputZone.position.set(this.inputCenter.x, 0.035, this.inputCenter.z);
    this.scene.add(this.inputZone);

    this.outputZone = createDashedZoneMesh(2.25, 2.25, '#4ade80', o.outputIcon);
    this.outputZone.position.set(this.outputCenter.x, 0.035, this.outputCenter.z);
    this.scene.add(this.outputZone);

    // Contador/barra de progresso em cima da máquina
    this.badgeCanvas = document.createElement('canvas');
    this.badgeCanvas.width = 256;
    this.badgeCanvas.height = 112;
    this.badgeCtx = this.badgeCanvas.getContext('2d');
    this.badgeTex = new THREE.CanvasTexture(this.badgeCanvas);
    this.badgeTex.colorSpace = THREE.SRGBColorSpace;

    this.badgeSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: this.badgeTex, transparent: true, depthTest: false })
    );
    this.badgeSprite.scale.set(1.8, 0.8, 1);
    this.badgeSprite.position.set(0, 2.65, 0);
    this.badgeSprite.renderOrder = 10;
    this.root.add(this.badgeSprite);

    this._refreshBadge(0);
  }

  activate() {
    this.active = true;
  }

  _refreshBadge(processRatio = 0) {
    const req = this.opts.inputPerOutput;
    const shown = Math.min(req, this.buffered);
    const quantProc = Math.round(processRatio * 12);
    const key = `${shown}:${req}:${quantProc}:${this.starLevel}`;
    if (key === this.lastBadgeKey) return;
    this.lastBadgeKey = key;

    drawPackerProgressCanvas(this.badgeCtx, shown, req, processRatio, this.opts.inputIcon, this.starLevel);
    this.badgeTex.needsUpdate = true;
  }

  _spawnOutputSlot(quality = 'common') {
    const idx = this.outputItems.length;
    const col = idx % 2;
    const row = Math.floor(idx / 2) % 2;
    const layer = Math.floor(idx / 4);

    const mesh = this.assets.instantiate(this.opts.outputType);
    attachQualityGlow(mesh, quality);
    const pos = new THREE.Vector3(
      this.outputCenter.x + (col === 0 ? -0.44 : 0.44),
      0.03 + layer * 0.42,
      this.outputCenter.z + (row === 0 ? -0.36 : 0.36)
    );
    mesh.position.copy(pos);
    this.scene.add(mesh);
    this.outputItems.push({ mesh, quality });
    return pos;
  }

  canAcceptInput() {
    return this.active && this.buffered < this.opts.inputPerOutput * (2 + this.starLevel);
  }

  acceptInputFromHelper(fromPos, mesh, flights) {
    const funnelPos = this.position.clone().setY(1.96);
    flights.spawn({
      mesh,
      from: fromPos,
      to: funnelPos,
      duration: 0.25,
      arcHeight: 1.15,
      onArrive: () => {
        this.buffered += 1;
        this._refreshBadge(0);
      },
    });
  }

  hasReadyOutput() {
    return this.active && this.outputItems.length > 0 && this.outputItems[this.outputItems.length - 1].mesh.visible;
  }

  takeOutputForHelper(targetPosFn, flights, onArrive) {
    if (!this.hasReadyOutput()) return false;
    const topSlot = this.outputItems.pop();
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

  update(dt, { player, hud, sound, flights, particles, camera }) {
    if (!this.active) return;
    if (this.inputCooldown > 0) this.inputCooldown -= dt;
    if (this.outputCooldown > 0) this.outputCooldown -= dt;
    if (this.smokeCooldown > 0) this.smokeCooldown -= dt;

    // 1. Entrada do jogador
    const distIn = Math.hypot(
      player.position.x - this.inputCenter.x,
      player.position.z - this.inputCenter.z
    );
    if (
      distIn < 1.55 &&
      this.inputCooldown <= 0 &&
      this.canAcceptInput() &&
      player.hasItemType(this.opts.inputType)
    ) {
      const popped = player.popItemOfType(this.opts.inputType);
      if (popped) {
        this.inputCooldown = CONFIG.PHASE1.transferInterval;
        sound.playDrop();
        flights.spawn({
          mesh: popped.mesh,
          from: popped.worldPos,
          to: this.position.clone().setY(1.96),
          duration: 0.25,
          arcHeight: 1.2,
          onArrive: () => {
            this.buffered += 1;
            this._refreshBadge(0);
          },
        });
      }
    }

    // 2. Processamento
    const canProduce =
      this.buffered >= this.opts.inputPerOutput &&
      this.outputItems.length < this.maxOutput;

    if (canProduce) {
      const effectiveDuration = this.opts.processDuration / this.speedMult;
      this.processTimer += dt;
      this._refreshBadge(this.processTimer / effectiveDuration);
      this.workPulse += dt * 15;
      const squash = 1 + Math.sin(this.workPulse) * 0.045;
      this.bodyGroup.scale.set(1 / Math.sqrt(squash), squash, 1 / Math.sqrt(squash));
      if (particles && this.smokeCooldown <= 0) {
        this.smokeCooldown = 0.45;
        particles.spawnSmokePuff(this.position.clone().setY(2.05));
      }

      if (this.processTimer >= effectiveDuration) {
        this.processTimer = 0;
        this.buffered -= this.opts.inputPerOutput;
        this._refreshBadge(0);

        const outQuality =
          this.opts.outputType === 'milk_crate'
            ? rollItemQuality(hud.level + (this.starLevel - 1), 0)
            : 'common';
        const flightMesh = this.assets.instantiate(this.opts.outputType);
        attachQualityGlow(flightMesh, outQuality);
        const dest = this._spawnOutputSlot(outQuality);
        const slot = this.outputItems[this.outputItems.length - 1];
        slot.mesh.visible = false;

        flights.spawn({
          mesh: flightMesh,
          from: this.position.clone().setY(0.85),
          to: dest,
          duration: 0.26,
          arcHeight: 0.95,
          onArrive: () => {
            if (slot.mesh) slot.mesh.visible = true;
          },
        });
      }
    } else {
      this.bodyGroup.scale.lerp(new THREE.Vector3(1, 1, 1), 1 - Math.exp(-10 * dt));
      this._refreshBadge(0);
    }

    // 3. Coleta magnética da saída pelo jogador
    const distOut = Math.hypot(
      player.position.x - this.outputCenter.x,
      player.position.z - this.outputCenter.z
    );
    if (distOut < player.magnetRadius && this.outputCooldown <= 0 && this.hasReadyOutput()) {
      if (player.reserveSlot()) {
        this.outputCooldown = CONFIG.PHASE1.transferInterval;
        const topSlot = this.outputItems.pop();
        const from = topSlot.mesh.position.clone();
        this.scene.remove(topSlot.mesh);

        flights.spawn({
          mesh: topSlot.mesh,
          from,
          to: () => player.getNextStackWorldPos(),
          duration: 0.25,
          arcHeight: 1.3,
          onArrive: () => {
            player.commitCarriedItem(this.opts.outputType, topSlot.quality || 'common');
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
 * Cocho de Ração (Dobra a Velocidade de Produção de Galinhas ou Vacas)
 * ============================================================================ */

export class FeedTrough {
  constructor(scene, position, label = '2x', active = true) {
    this.scene = scene;
    this.position = new THREE.Vector3(position.x, 0, position.z);
    this.label = label;
    this.active = active;
    this.boostTimer = 0;
    this.maxDuration = CONFIG.EXPANSIONS.phase2.feedBoostDuration;
    this.dropCooldown = 0;
    this.lastBarKey = '';

    this._buildVisuals();
  }

  _buildVisuals() {
    this.root = new THREE.Group();
    this.root.position.copy(this.position);

    const woodMat = new THREE.MeshStandardMaterial({ color: 0x8f582b, roughness: 0.86 });
    const feedMat = new THREE.MeshStandardMaterial({
      color: 0xf7c948,
      emissive: 0xd99b16,
      emissiveIntensity: 0.35,
      roughness: 0.65,
    });

    const box = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.42, 0.85), woodMat);
    box.position.y = 0.21;
    box.castShadow = true;
    box.receiveShadow = true;
    this.root.add(box);

    // Ração dourada brilhante dentro do cocho (visível quando abastecido)
    this.feedFill = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.26, 0.66), feedMat);
    this.feedFill.position.y = 0.34;
    this.feedFill.visible = false;
    this.root.add(this.feedFill);

    // Zona tracejada pequena para abastecer ração
    this.zone = createDashedZoneMesh(1.9, 1.9, '#facc15', '🌾');
    this.zone.position.set(0, 0.035, 0);
    this.root.add(this.zone);

    // Barra visual de bônus 2x acima do cocho
    this.barCanvas = document.createElement('canvas');
    this.barCanvas.width = 220;
    this.barCanvas.height = 84;
    this.barCtx = this.barCanvas.getContext('2d');
    this.barTex = new THREE.CanvasTexture(this.barCanvas);
    this.barTex.colorSpace = THREE.SRGBColorSpace;

    this.barSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: this.barTex, transparent: true, depthTest: false })
    );
    this.barSprite.scale.set(1.6, 0.62, 1);
    this.barSprite.position.set(0, 1.45, 0);
    this.barSprite.visible = false;
    this.barSprite.renderOrder = 11;
    this.root.add(this.barSprite);

    this.scene.add(this.root);
  }

  get boostMultiplier() {
    return this.boostTimer > 0 ? CONFIG.EXPANSIONS.phase2.feedBoostMultiplier : 1.0;
  }

  setFeedDurationMultiplier(mult) {
    this.maxDuration = CONFIG.EXPANSIONS.phase2.feedBoostDuration * Math.max(1, mult || 1);
  }

  needsFeed() {
    return this.boostTimer < this.maxDuration * 0.45;
  }

  addFeed() {
    this.boostTimer = this.maxDuration;
    this.feedFill.visible = true;
    this.barSprite.visible = true;
    this._refreshBar();
  }

  _refreshBar() {
    const ratio = Math.max(0, Math.min(1, this.boostTimer / this.maxDuration));
    const quant = Math.round(ratio * 16);
    const key = `${quant}`;
    if (key === this.lastBarKey) return;
    this.lastBarKey = key;

    const ctx = this.barCtx;
    ctx.clearRect(0, 0, 220, 84);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.roundRect(10, 8, 200, 68, 22);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '700 28px Fredoka, sans-serif';
    ctx.fillStyle = '#b45309';
    ctx.fillText(`⚡ ${this.label}`, 110, 31);

    ctx.fillStyle = '#fef3c7';
    ctx.beginPath();
    ctx.roundRect(28, 52, 164, 14, 7);
    ctx.fill();

    if (ratio > 0) {
      ctx.fillStyle = '#f59e0b';
      ctx.beginPath();
      ctx.roundRect(28, 52, Math.max(10, 164 * ratio), 14, 7);
      ctx.fill();
    }

    this.barTex.needsUpdate = true;
  }

  acceptFeedFromHelper(fromPos, mesh, flights, particles) {
    flights.spawn({
      mesh,
      from: fromPos,
      to: this.position.clone().setY(0.45),
      duration: 0.24,
      arcHeight: 1.1,
      onArrive: () => {
        this.addFeed();
        if (particles) particles.spawnSparkles(this.position, 0xfacc15);
      },
    });
  }

  update(dt, { player, sound, flights, particles, hud, camera }) {
    if (!this.active) return;
    if (this.dropCooldown > 0) this.dropCooldown -= dt;

    if (this.boostTimer > 0) {
      this.boostTimer = Math.max(0, this.boostTimer - dt);
      const scaleY = 0.35 + (this.boostTimer / this.maxDuration) * 0.65;
      this.feedFill.scale.y = scaleY;
      this._refreshBar();

      if (this.boostTimer <= 0) {
        this.feedFill.visible = false;
        this.barSprite.visible = false;
      }
    }

    const dist = Math.hypot(
      player.position.x - this.position.x,
      player.position.z - this.position.z
    );
    if (dist < 1.5 && this.dropCooldown <= 0 && player.hasItemType('feed_bag')) {
      const popped = player.popItemOfType('feed_bag');
      if (popped) {
        this.dropCooldown = 0.25;
        sound.playDrop();
        flights.spawn({
          mesh: popped.mesh,
          from: popped.worldPos,
          to: this.position.clone().setY(0.45),
          duration: 0.24,
          arcHeight: 1.1,
          onArrive: () => {
            this.addFeed();
            particles.spawnSparkles(this.position, 0xfacc15);
            hud.showFloatingText(
              this.position.clone().setY(1.6),
              camera,
              `⚡ ${this.label} ATIVO!`,
              'tip'
            );
          },
        });
      }
    }
  }
}

/* ============================================================================
 * FASE 3 — Pasto de Vacas (4 Vagas Sem Teto: 1 Ativa + 3 no Gelo)
 * ============================================================================ */

let COW_ICE_SHARED = null;
function getCowIceShared() {
  if (!COW_ICE_SHARED) {
    COW_ICE_SHARED = {
      iceGeo: new THREE.BoxGeometry(2.15, 1.75, 2.25),
      iceMat: new THREE.MeshStandardMaterial({
        color: 0x7ad8ff,
        roughness: 0.18,
        metalness: 0.12,
        transparent: true,
        opacity: 0.62,
      }),
      padGeo: new THREE.PlaneGeometry(1.75, 1.75),
      postGeo: new THREE.BoxGeometry(0.22, 1.08, 0.22),
      railGeo: new THREE.BoxGeometry(0.14, 0.16, 2.25),
      backRailGeo: new THREE.BoxGeometry(2.9, 0.16, 0.14),
      woodMat: new THREE.MeshStandardMaterial({ color: 0x9c6234, roughness: 0.86 }),
      woodDarkMat: new THREE.MeshStandardMaterial({ color: 0x7a4a24, roughness: 0.88 }),
    };
  }
  return COW_ICE_SHARED;
}

export class CowPastureStall {
  constructor(assetManager, scene, { x, z, locked, cost }) {
    this.assets = assetManager;
    this.scene = scene;
    this.position = new THREE.Vector3(x, 0, z);
    this.locked = locked;
    this.totalCost = cost;
    this.remainingCost = cost;
    this.areaUnlocked = false;

    this.root = new THREE.Group();
    this.root.position.copy(this.position);
    this.scene.add(this.root);

    const shared = getCowIceShared();

    // Divisórias de madeira reforçadas (sem teto!) com 2 travessas laterais e travessa traseira
    [-1.45, 1.45].forEach((sx) => {
      const postF = new THREE.Mesh(shared.postGeo, shared.woodDarkMat);
      postF.position.set(sx, 0.54, 1.08);
      postF.castShadow = true;
      this.root.add(postF);

      const postB = new THREE.Mesh(shared.postGeo, shared.woodDarkMat);
      postB.position.set(sx, 0.54, -1.08);
      postB.castShadow = true;
      this.root.add(postB);

      [0.4, 0.82].forEach((ry) => {
        const rail = new THREE.Mesh(shared.railGeo, shared.woodMat);
        rail.position.set(sx, ry, 0);
        rail.castShadow = true;
        this.root.add(rail);
      });
    });

    [0.42, 0.84].forEach((ry) => {
      const backRail = new THREE.Mesh(shared.backRailGeo, shared.woodMat);
      backRail.position.set(0, ry, -1.08);
      this.root.add(backRail);
    });

    this.cow = assetManager.instantiate('cow');
    this.cow.position.set(0, 0, 0);
    this.root.add(this.cow);

    this.milkTrayOrigin = new THREE.Vector3(x, 0.02, z + 1.65);
    this.milks = [];
    this.produceTimer = 1.2 + Math.random() * 1.5;
    this.bobPhase = Math.random() * Math.PI * 2;
    this.pickupCooldown = 0;
    this.petCooldown = 0;
    this.petBoostTimer = 0;

    this.iceBlock = null;
    this.padMesh = null;
    this.padCanvas = null;
    this.padCtx = null;
    this.padTexture = null;
    this.padCenter = new THREE.Vector3(x, 0, z + 2.45);
    this.confirmTimer = 0;
    this.lastConfirmStep = -1;
    this.drainBillCooldown = 0;
    this.drainSoundCooldown = 0;

    if (this.locked) {
      this._buildIceAndPad();
    }
  }

  _buildIceAndPad() {
    const shared = getCowIceShared();
    this.iceBlock = new THREE.Mesh(shared.iceGeo, shared.iceMat);
    this.iceBlock.position.y = 0.88;
    this.iceBlock.receiveShadow = true;
    this.root.add(this.iceBlock);

    this.padCanvas = document.createElement('canvas');
    this.padCanvas.width = 256;
    this.padCanvas.height = 256;
    this.padCtx = this.padCanvas.getContext('2d');
    drawUnlockPadCanvas(this.padCtx, this.remainingCost, 0);

    this.padTexture = new THREE.CanvasTexture(this.padCanvas);
    this.padTexture.colorSpace = THREE.SRGBColorSpace;

    this.padMesh = new THREE.Mesh(
      shared.padGeo,
      new THREE.MeshBasicMaterial({
        map: this.padTexture,
        transparent: true,
        depthWrite: false,
      })
    );
    this.padMesh.rotation.x = -Math.PI / 2;
    this.padMesh.position.set(0, 0.04, 2.45);
    this.root.add(this.padMesh);
  }

  activateArea() {
    this.areaUnlocked = true;
  }

  _refreshPad(confirmRatio = 0) {
    if (!this.padCtx || !this.padTexture) return;
    const progress = 1 - this.remainingCost / Math.max(1, this.totalCost);
    drawUnlockPadCanvas(this.padCtx, this.remainingCost, progress, confirmRatio);
    this.padTexture.needsUpdate = true;
  }

  _spawnMilkBottle(quality = 'common') {
    const idx = this.milks.length;
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const mesh = this.assets.instantiate('milk');
    attachQualityGlow(mesh, quality);
    mesh.position.set(
      this.milkTrayOrigin.x + (col === 0 ? -0.32 : 0.32),
      0.02,
      this.milkTrayOrigin.z + row * 0.34
    );
    mesh.scale.setScalar(0.01);
    this.scene.add(mesh);
    this.milks.push({ mesh, quality, grow: 0 });
  }

  takeMilkForHelper(targetPosFn, flights, onArrive) {
    if (!this.areaUnlocked || this.locked || this.milks.length === 0) return false;
    const popped = this.milks.pop();
    const from = popped.mesh.position.clone();
    this.scene.remove(popped.mesh);

    flights.spawn({
      mesh: popped.mesh,
      from,
      to: targetPosFn,
      duration: 0.24,
      arcHeight: 1.25,
      onArrive,
    });
    return true;
  }

  update(dt, { player, hud, sound, flights, particles, camera, cowFeedBoost = 1, getTotalLooseMilk, goldChanceBonus = 0, confirmSpeedMult = 1 }) {
    if (!this.areaUnlocked) return;
    if (this.pickupCooldown > 0) this.pickupCooldown -= dt;
    if (this.drainBillCooldown > 0) this.drainBillCooldown -= dt;
    if (this.drainSoundCooldown > 0) this.drainSoundCooldown -= dt;
    if (this.petCooldown > 0) this.petCooldown -= dt;
    if (this.petBoostTimer > 0) this.petBoostTimer -= dt;

    if (this.locked) {
      const distToPad = Math.hypot(
        player.position.x - this.padCenter.x,
        player.position.z - this.padCenter.z
      );

      if (distToPad < 1.35 && hud.money > 0 && this.remainingCost > 0) {
        if (this.confirmTimer < CONFIG.PAD_CONFIRM_SECONDS) {
          this.confirmTimer = Math.min(CONFIG.PAD_CONFIRM_SECONDS, this.confirmTimer + dt * confirmSpeedMult);
          const ratio = this.confirmTimer / CONFIG.PAD_CONFIRM_SECONDS;
          const step = Math.round(ratio * 18);
          if (step !== this.lastConfirmStep) {
            this.lastConfirmStep = step;
            this._refreshPad(ratio);
          }
          this.padMesh.scale.setScalar(1.0 + ratio * 0.05);
          return;
        }

        const drainRate = Math.max(35, this.totalCost / 1.9);
        const spent = hud.spendMoney(Math.min(this.remainingCost, drainRate * dt));
        if (spent > 0) {
          this.remainingCost = Math.max(0, this.remainingCost - spent);
          this._refreshPad(0);

          const pulse = 1 + Math.sin(performance.now() * 0.022) * 0.06;
          this.padMesh.scale.setScalar(pulse);
          this.iceBlock.rotation.y = Math.sin(performance.now() * 0.035) * 0.05;

          if (this.drainSoundCooldown <= 0) {
            sound.playDrainTick();
            this.drainSoundCooldown = 0.09;
          }
          if (this.drainBillCooldown <= 0) {
            this.drainBillCooldown = 0.11;
            const bill = this.assets.instantiate('cash');
            bill.scale.multiplyScalar(0.7);
            flights.spawn({
              mesh: bill,
              from: player.position.clone().setY(1.0),
              to: this.padCenter.clone().setY(0.25),
              duration: 0.22,
              arcHeight: 1.1,
            });
          }

          if (this.remainingCost <= 0.01) {
            this.locked = false;
            this.remainingCost = 0;
            this.root.remove(this.iceBlock);
            this.root.remove(this.padMesh);
            if (this.padTexture) this.padTexture.dispose();
            if (this.padMesh?.material) this.padMesh.material.dispose();
            this.iceBlock = null;
            this.padMesh = null;
            this.padTexture = null;
            particles.spawnIceShatter(this.position);
            particles.spawnSparkles(this.position, 0x7ad8ff);
            sound.playIceBreak();
            hud.showFloatingText(this.position.clone().setY(2.0), camera, '🐄 LIBERADA!', 'tip');
            this.produceTimer = 0.6;
          }
        }
      } else if (this.padMesh) {
        if (this.confirmTimer > 0) {
          this.confirmTimer = 0;
          this.lastConfirmStep = -1;
          this._refreshPad(0);
        }
        this.padMesh.scale.lerp(new THREE.Vector3(1, 1, 1), 1 - Math.exp(-10 * dt));
      }
      return;
    }

    // Carinho na vaca (+30% produção por 15s, cooldown 30s)
    const distCow = Math.hypot(
      player.position.x - this.position.x,
      player.position.z - (this.position.z + 1.3)
    );
    if (distCow < CONFIG.PETTING.radius && this.petCooldown <= 0) {
      this.petCooldown = CONFIG.PETTING.cooldownSec;
      this.petBoostTimer = CONFIG.PETTING.boostDurationSec;
      sound.playHeart();
      hud.showFloatingText(this.position.clone().setY(2.0), camera, '❤️ +30%', 'tip');
    }

    const petMult = this.petBoostTimer > 0 ? 1 + CONFIG.PETTING.boostBonus : 1.0;
    const totalCowBoost = cowFeedBoost * petMult;

    // Vaca ativa produzindo leite (com qualidade Comum/Prata/Ouro)
    this.bobPhase += dt * (2.8 * totalCowBoost);
    this.cow.scale.y = 1 + Math.sin(this.bobPhase) * 0.025;

    const totalMilk = getTotalLooseMilk ? getTotalLooseMilk() : this.milks.length;
    if (
      this.milks.length < CONFIG.EXPANSIONS.phase3.maxMilkPerStall &&
      totalMilk < CONFIG.EXPANSIONS.phase3.maxTotalLooseMilk
    ) {
      this.produceTimer -= dt * totalCowBoost;
      if (this.produceTimer <= 0) {
        this.produceTimer = CONFIG.EXPANSIONS.phase3.milkProduceInterval;
        const quality = rollItemQuality(hud.level, goldChanceBonus);
        this._spawnMilkBottle(quality);
      }
    }

    for (let i = 0; i < this.milks.length; i++) {
      const m = this.milks[i];
      if (m.grow < 1) {
        m.grow = Math.min(1, m.grow + dt * 5.5);
        m.mesh.scale.setScalar(m.grow);
      }
    }

    if (this.milks.length > 0 && this.pickupCooldown <= 0) {
      const dist = Math.hypot(
        player.position.x - this.milkTrayOrigin.x,
        player.position.z - this.milkTrayOrigin.z
      );
      if (dist < player.magnetRadius) {
        if (player.reserveSlot()) {
          this.pickupCooldown = CONFIG.PHASE1.transferInterval;
          const popped = this.milks.pop();
          const from = popped.mesh.position.clone();
          this.scene.remove(popped.mesh);

          flights.spawn({
            mesh: popped.mesh,
            from,
            to: () => player.getNextStackWorldPos(),
            duration: 0.24,
            arcHeight: 1.35,
            onArrive: () => {
              player.commitCarriedItem('milk', popped.quality || 'common');
              sound.playPickup(player.carryStack.length);
            },
          });
        } else {
          player.notifyFull(hud, camera);
        }
      }
    }
  }
}

/* ============================================================================
 * FASE 4 — Colmeias de Abelhas (Potes de Mel + Sinergia +35% no Milho)
 * ============================================================================ */

export class BeehiveCluster {
  constructor(assetManager, scene) {
    this.assets = assetManager;
    this.scene = scene;
    this.active = false;
    this.hives = [];
    this.bees = [];
    this.pickupCooldown = 0;

    this._buildVisuals();
  }

  _buildVisuals() {
    const cfg = CONFIG.EXPANSIONS.phase4;
    const woodMat = new THREE.MeshStandardMaterial({ color: 0xe6a832, roughness: 0.72 });
    const roofMat = new THREE.MeshStandardMaterial({ color: 0xc27820, roughness: 0.78 });
    const darkHoleMat = new THREE.MeshStandardMaterial({ color: 0x2a1f16, roughness: 0.9 });
    const beeMat = new THREE.MeshBasicMaterial({ color: 0xffdf36 });

    const tierGeoA = new THREE.BoxGeometry(1.05, 0.42, 1.05);
    const tierGeoB = new THREE.BoxGeometry(0.95, 0.38, 0.95);
    const roofGeo = new THREE.ConeGeometry(0.86, 0.45, 4);
    const holeGeo = new THREE.BoxGeometry(0.32, 0.14, 0.08);
    const beeGeo = new THREE.SphereGeometry(0.085, 6, 6);

    cfg.hives.forEach((hPos, idx) => {
      const group = new THREE.Group();
      group.position.set(hPos.x, 0, hPos.z);

      const base = new THREE.Mesh(tierGeoA, woodMat);
      base.position.y = 0.21;
      base.castShadow = true;
      base.receiveShadow = true;
      group.add(base);

      const mid = new THREE.Mesh(tierGeoB, woodMat);
      mid.position.y = 0.6;
      mid.castShadow = true;
      group.add(mid);

      const roof = new THREE.Mesh(roofGeo, roofMat);
      roof.position.y = 1.02;
      roof.rotation.y = Math.PI / 4;
      roof.castShadow = true;
      group.add(roof);

      const hole = new THREE.Mesh(holeGeo, darkHoleMat);
      hole.position.set(0, 0.24, 0.52);
      group.add(hole);

      this.scene.add(group);

      // 2 abelhinhas orbitando cada colmeia (super leve, sem sombra)
      for (let b = 0; b < 2; b++) {
        const bee = new THREE.Mesh(beeGeo, beeMat);
        bee.position.set(hPos.x, 1.1, hPos.z);
        this.scene.add(bee);
        this.bees.push({
          mesh: bee,
          cx: hPos.x,
          cz: hPos.z,
          angle: idx * 1.4 + b * Math.PI,
          radius: 0.85 + b * 0.3,
          speed: 2.6 + b * 0.7,
        });
      }

      this.hives.push({
        trayOrigin: new THREE.Vector3(hPos.x, 0.02, hPos.z + 1.35),
        jars: [],
        timer: 1.5 + idx * 0.8,
      });
    });

    // Flores coloridas simples ao redor das colmeias para dar vida à área (geometrias compartilhadas, sem sombra)
    const flowerStemGeo = new THREE.CylinderGeometry(0.03, 0.03, 0.22, 5);
    const flowerHeadGeo = new THREE.SphereGeometry(0.14, 7, 6);
    const stemMat = new THREE.MeshStandardMaterial({ color: 0x3da842, roughness: 0.85 });
    const petalMats = [0xffe047, 0xff6e97, 0xffffff, 0xc084fc, 0xff9f43].map(
      (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.55 })
    );
    const flowerSpots = [
      [-24.4, -12.4], [-24.0, -10.4], [-21.6, -12.6], [-21.2, -10.3],
      [-18.4, -12.5], [-18.1, -10.5], [-15.2, -12.2], [-15.4, -10.4],
      [-23.2, -13.2], [-19.6, -13.3], [-16.8, -13.0], [-22.1, -11.4],
    ];
    flowerSpots.forEach(([fx, fz], fi) => {
      const stem = new THREE.Mesh(flowerStemGeo, stemMat);
      stem.position.set(fx, 0.11, fz);
      this.scene.add(stem);

      const head = new THREE.Mesh(flowerHeadGeo, petalMats[fi % petalMats.length]);
      head.scale.set(1.15, 0.55, 1.15);
      head.position.set(fx, 0.24, fz);
      this.scene.add(head);
    });

    // Placa flutuante discreta indicando bônus +35% no milho quando ativo
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 84;
    const ctx = c.getContext('2d');
    ctx.fillStyle = 'rgba(255, 251, 235, 0.94)';
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.roundRect(10, 8, 236, 68, 22);
    ctx.fill();
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '700 30px Fredoka, sans-serif';
    ctx.fillStyle = '#b45309';
    ctx.fillText('🐝 +35% Milho', 128, 42);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.synergySprite = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false })
    );
    this.synergySprite.scale.set(2.1, 0.7, 1);
    this.synergySprite.position.set(-19.8, 2.35, -11.2);
    this.synergySprite.visible = false;
    this.synergySprite.renderOrder = 10;
    this.scene.add(this.synergySprite);
  }

  activate() {
    this.active = true;
    this.synergySprite.visible = true;
  }

  getHiveWithHoney() {
    if (!this.active) return null;
    for (let i = 0; i < this.hives.length; i++) {
      if (this.hives[i].jars.length > 0) return this.hives[i];
    }
    return null;
  }

  takeHoneyForHelper(hive, targetPosFn, flights, onArrive) {
    if (!hive || hive.jars.length === 0) return false;
    const popped = hive.jars.pop();
    const from = popped.mesh.position.clone();
    this.scene.remove(popped.mesh);

    flights.spawn({
      mesh: popped.mesh,
      from,
      to: targetPosFn,
      duration: 0.24,
      arcHeight: 1.25,
      onArrive,
    });
    return true;
  }

  update(dt, { player, hud, sound, flights, camera, goldChanceBonus = 0 }) {
    // Abelhas orbitando suavemente
    for (let i = 0; i < this.bees.length; i++) {
      const b = this.bees[i];
      b.angle += dt * b.speed;
      b.mesh.position.set(
        b.cx + Math.cos(b.angle) * b.radius,
        1.15 + Math.sin(b.angle * 2.2) * 0.22,
        b.cz + Math.sin(b.angle) * b.radius
      );
    }

    if (!this.active) return;
    if (this.pickupCooldown > 0) this.pickupCooldown -= dt;

    const cfg = CONFIG.EXPANSIONS.phase4;

    for (let i = 0; i < this.hives.length; i++) {
      const h = this.hives[i];
      if (h.jars.length < cfg.maxHoneyPerHive) {
        h.timer -= dt;
        if (h.timer <= 0) {
          h.timer = cfg.honeyProduceInterval;
          const quality = rollItemQuality(hud.level, goldChanceBonus);
          const jar = this.assets.instantiate('honey_jar');
          attachQualityGlow(jar, quality);
          const idx = h.jars.length;
          jar.position.set(h.trayOrigin.x + (idx - 1) * 0.42, 0.02, h.trayOrigin.z);
          jar.scale.setScalar(0.01);
          this.scene.add(jar);
          h.jars.push({ mesh: jar, quality, grow: 0 });
        }
      }

      for (let j = 0; j < h.jars.length; j++) {
        const item = h.jars[j];
        if (item.grow < 1) {
          item.grow = Math.min(1, item.grow + dt * 5.5);
          item.mesh.scale.setScalar(item.grow);
        }
      }

      if (h.jars.length > 0 && this.pickupCooldown <= 0) {
        const dist = Math.hypot(
          player.position.x - h.trayOrigin.x,
          player.position.z - h.trayOrigin.z
        );
        if (dist < player.magnetRadius) {
          if (player.reserveSlot()) {
            this.pickupCooldown = CONFIG.PHASE1.transferInterval;
            const popped = h.jars.pop();
            const from = popped.mesh.position.clone();
            this.scene.remove(popped.mesh);

            flights.spawn({
              mesh: popped.mesh,
              from,
              to: () => player.getNextStackWorldPos(),
              duration: 0.24,
              arcHeight: 1.3,
              onArrive: () => {
                player.commitCarriedItem('honey_jar', popped.quality || 'common');
                sound.playPickup(player.carryStack.length);
              },
            });
          } else {
            player.notifyFull(hud, camera);
          }
        }
      }
    }
  }
}
