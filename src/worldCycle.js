import * as THREE from 'three';
import { CONFIG } from './config.js';
import { createDashedZoneMesh } from './assets.js';

/* ============================================================================
 * 1. QUALIDADE DOS PRODUTOS (Comum / Prata 1.5x / Ouro 2.0x)
 * ============================================================================ */

let QUALITY_RING_SHARED = null;
function getQualityRingShared() {
  if (!QUALITY_RING_SHARED) {
    QUALITY_RING_SHARED = {
      geo: new THREE.RingGeometry(0.18, 0.28, 12),
      silverMat: new THREE.MeshBasicMaterial({
        color: CONFIG.QUALITY.silver.color,
        transparent: true,
        opacity: 0.82,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
      goldMat: new THREE.MeshBasicMaterial({
        color: CONFIG.QUALITY.gold.color,
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    };
  }
  return QUALITY_RING_SHARED;
}

export function rollItemQuality(farmLevel = 1, extraGoldChance = 0) {
  const Q = CONFIG.QUALITY;
  const lvlBonus = Math.max(0, farmLevel - 1);
  const goldChance = Math.min(0.45, Q.gold.baseChance + lvlBonus * Q.gold.bonusPerLevel + extraGoldChance);
  const silverChance = Math.min(0.45, Q.silver.baseChance + lvlBonus * Q.silver.bonusPerLevel);

  const r = Math.random();
  if (r < goldChance) return 'gold';
  if (r < goldChance + silverChance) return 'silver';
  return 'common';
}

export function getQualityMultiplier(quality) {
  if (quality === 'gold') return CONFIG.QUALITY.gold.mult;
  if (quality === 'silver') return CONFIG.QUALITY.silver.mult;
  return 1.0;
}

export function attachQualityGlow(mesh, quality) {
  if (!mesh || (quality !== 'silver' && quality !== 'gold')) return;
  const shared = getQualityRingShared();
  const ring = new THREE.Mesh(
    shared.geo,
    quality === 'gold' ? shared.goldMat : shared.silverMat
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.05;
  mesh.add(ring);
}

/* ============================================================================
 * 2. CICLO DIA/NOITE, ESTAÇÕES E CLIMA (CHUVA)
 * ============================================================================ */

export class WorldCycleManager {
  constructor(engine, hud, sound) {
    this.engine = engine;
    this.hud = hud;
    this.sound = sound;

    this.day = 1;
    this.dayTime = 0.14; // Começa de manhã clara
    this.seasonIndex = 0; // 0: Primavera, 1: Verão, 2: Outono, 3: Inverno
    this.isRaining = false;

    // Cores pré-alocadas para interpolação suave sem GC
    this._cDaySun = new THREE.Color(0xfff2d2);
    this._cSunsetSun = new THREE.Color(0xff9a44);
    this._cNightSun = new THREE.Color(0x7aa4e8);

    this._cDayHemi = new THREE.Color(0x9ee0ff);
    this._cSunsetHemi = new THREE.Color(0xffb88c);
    this._cNightHemi = new THREE.Color(0x3a548a);

    this._cDayFog = new THREE.Color(0xb6ecff);
    this._cSunsetFog = new THREE.Color(0xffcfa6);
    this._cNightFog = new THREE.Color(0x283a63);
    this._cRainFog = new THREE.Color(0x8ba8bc);

    this._tmpSun = new THREE.Color();
    this._tmpHemi = new THREE.Color();
    this._tmpFog = new THREE.Color();

    // Partículas simples de chuva em 1 único draw call (LineSegments)
    this._initRainSystem();

    // Som opcional suave de chuva via Web Audio
    this._rainNode = null;
    this._rainGain = null;

    this._applySeasonNow();
    this._syncHud();
  }

  get currentSeason() {
    const seasons = CONFIG.WORLD_CYCLE.seasons;
    return seasons[this.seasonIndex % seasons.length];
  }

  getSeasonalSellMultiplier(productType) {
    const s = this.currentSeason;
    if (s.bonusProducts && s.bonusProducts.includes(productType)) {
      return s.bonusMult || 1.25;
    }
    return 1.0;
  }

  getRainCornMultiplier() {
    return this.isRaining ? 1 + CONFIG.WORLD_CYCLE.rainCornGrowthBonus : 1.0;
  }

  _initRainSystem() {
    const dropCount = 150;
    const positions = new Float32Array(dropCount * 6);
    this._rainDrops = [];

    for (let i = 0; i < dropCount; i++) {
      const x = (Math.random() - 0.5) * 24;
      const y = Math.random() * 14;
      const z = (Math.random() - 0.5) * 24;
      this._rainDrops.push({ x, y, z, speed: 12 + Math.random() * 5 });
      const idx = i * 6;
      positions[idx] = x;
      positions[idx + 1] = y;
      positions[idx + 2] = z;
      positions[idx + 3] = x - 0.14;
      positions[idx + 4] = y - 0.65;
      positions[idx + 5] = z;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.LineBasicMaterial({
      color: 0xcbeeff,
      transparent: true,
      opacity: 0.48,
    });
    this.rainLines = new THREE.LineSegments(geo, mat);
    this.rainLines.visible = false;
    this.rainLines.frustumCulled = false;
    this.engine.scene.add(this.rainLines);
  }

  _updateRainAudio() {
    const shouldPlay = this.isRaining && !this.sound.muted && this.sound.ctx && this.sound.ctx.state === 'running';
    if (!shouldPlay) {
      if (this._rainGain && this.sound.ctx) {
        this._rainGain.gain.setTargetAtTime(0.0001, this.sound.ctx.currentTime, 0.25);
      }
      return;
    }

    if (!this._rainNode) {
      const ctx = this.sound.ctx;
      const bufSize = ctx.sampleRate * 2;
      const buffer = ctx.createBuffer(1, bufSize, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufSize; i++) {
        data[i] = (Math.random() * 2 - 1) * 0.35;
      }
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 850;

      const gain = ctx.createGain();
      gain.gain.value = 0.0001;

      source.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      source.start();

      this._rainNode = source;
      this._rainGain = gain;
    }

    this._rainGain.gain.setTargetAtTime(0.035, this.sound.ctx.currentTime, 0.35);
  }

  _applySeasonNow() {
    this.engine.applySeasonPalette(this.currentSeason);
  }

  _syncHud() {
    const s = this.currentSeason;
    let icon = '☀️';
    if (this.isRaining) icon = '🌧️';
    else if (this.dayTime >= 0.74 && this.dayTime < 0.94) icon = '🌙';
    else if (this.dayTime >= 0.58 && this.dayTime < 0.74) icon = '🌅';

    this.hud.setWorldCycle({
      weatherIcon: icon,
      day: this.day,
      seasonText: `${s.icon} ${s.bonusLabel}`,
    });
  }

  restoreState(saved) {
    if (!saved || typeof saved !== 'object') return;
    if (typeof saved.day === 'number' && saved.day >= 1) this.day = Math.floor(saved.day);
    if (typeof saved.dayTime === 'number') this.dayTime = Math.max(0, Math.min(0.99, saved.dayTime));
    if (typeof saved.seasonIndex === 'number') {
      this.seasonIndex = Math.max(0, Math.floor(saved.seasonIndex)) % CONFIG.WORLD_CYCLE.seasons.length;
    }
    if (typeof saved.isRaining === 'boolean') this.isRaining = saved.isRaining;
    this._applySeasonNow();
    this._syncHud();
  }

  serialize() {
    return {
      day: this.day,
      dayTime: Number(this.dayTime.toFixed(3)),
      seasonIndex: this.seasonIndex,
      isRaining: this.isRaining,
    };
  }

  update(dt, playerPos) {
    const cfg = CONFIG.WORLD_CYCLE;
    this.dayTime += dt / cfg.dayDurationSec;

    if (this.dayTime >= 1.0) {
      this.dayTime -= 1.0;
      this.day += 1;

      const newSeasonIdx =
        Math.floor((this.day - 1) / cfg.daysPerSeason) % cfg.seasons.length;
      if (newSeasonIdx !== this.seasonIndex) {
        this.seasonIndex = newSeasonIdx;
        this._applySeasonNow();
      }

      // Rola chance de chuva no novo dia
      this.isRaining = Math.random() < this.currentSeason.rainChance;
    }

    // Interpolação suave de iluminação: Manhã/Dia -> Pôr do Sol -> Noite -> Amanhecer
    const t = this.dayTime;
    let sunIntensity = CONFIG.LIGHTING.sunIntensity;
    let hemiIntensity = CONFIG.LIGHTING.hemiIntensity;
    let nightFactor = 0;

    if (t < 0.58) {
      this._tmpSun.copy(this._cDaySun);
      this._tmpHemi.copy(this._cDayHemi);
      this._tmpFog.copy(this._cDayFog);
    } else if (t < 0.74) {
      const k = (t - 0.58) / 0.16;
      this._tmpSun.lerpColors(this._cDaySun, this._cSunsetSun, k);
      this._tmpHemi.lerpColors(this._cDayHemi, this._cSunsetHemi, k);
      this._tmpFog.lerpColors(this._cDayFog, this._cSunsetFog, k);
      sunIntensity = THREE.MathUtils.lerp(1.85, 1.25, k);
      hemiIntensity = THREE.MathUtils.lerp(0.92, 0.72, k);
      nightFactor = Math.max(0, (k - 0.5) * 1.2);
    } else if (t < 0.92) {
      const k = Math.min(1, (t - 0.74) / 0.08);
      this._tmpSun.lerpColors(this._cSunsetSun, this._cNightSun, k);
      this._tmpHemi.lerpColors(this._cSunsetHemi, this._cNightHemi, k);
      this._tmpFog.lerpColors(this._cSunsetFog, this._cNightFog, k);
      sunIntensity = THREE.MathUtils.lerp(1.25, 0.65, k);
      hemiIntensity = THREE.MathUtils.lerp(0.72, 0.58, k);
      nightFactor = 1.0;
    } else {
      const k = (t - 0.92) / 0.08;
      this._tmpSun.lerpColors(this._cNightSun, this._cDaySun, k);
      this._tmpHemi.lerpColors(this._cNightHemi, this._cDayHemi, k);
      this._tmpFog.lerpColors(this._cNightFog, this._cDayFog, k);
      sunIntensity = THREE.MathUtils.lerp(0.65, 1.85, k);
      hemiIntensity = THREE.MathUtils.lerp(0.58, 0.92, k);
      nightFactor = 1.0 - k;
    }

    if (this.isRaining) {
      this._tmpFog.lerp(this._cRainFog, 0.45);
      sunIntensity *= 0.78;
    }

    this.engine.sunLight.color.copy(this._tmpSun);
    this.engine.sunLight.intensity = sunIntensity;
    this.engine.hemiLight.color.copy(this._tmpHemi);
    this.engine.hemiLight.intensity = hemiIntensity;
    if (this.engine.scene.fog) {
      this.engine.scene.fog.color.copy(this._tmpFog);
    }
    this.engine.scene.background.copy(this._tmpFog);
    this.engine.setNightLanternFactor(nightFactor);

    // Atualiza chuva se ativa
    this.rainLines.visible = this.isRaining;
    if (this.isRaining && playerPos) {
      this.rainLines.position.set(playerPos.x, 0, playerPos.z);
      const attr = this.rainLines.geometry.attributes.position;
      const arr = attr.array;
      for (let i = 0; i < this._rainDrops.length; i++) {
        const d = this._rainDrops[i];
        d.y -= d.speed * dt;
        if (d.y < 0.1) d.y = 13 + Math.random() * 2;
        const idx = i * 6;
        arr[idx] = d.x;
        arr[idx + 1] = d.y;
        arr[idx + 2] = d.z;
        arr[idx + 3] = d.x - 0.14;
        arr[idx + 4] = d.y - 0.65;
        arr[idx + 5] = d.z;
      }
      attr.needsUpdate = true;
    }

    this._updateRainAudio();
    this._syncHud();
  }
}

/* ============================================================================
 * 3. CENTRO COMUNITÁRIO (BUNDLES — Monumento Aberto perto da Entrada Principal)
 * ============================================================================ */

const BUNDLE_ITEM_ICONS = {
  egg: '🥚',
  milk: '🥛',
  corn: '🌽',
  egg_crate: '📦',
  milk_crate: '🧃',
  honey_jar: '🍯',
  cake: '🎂',
};

export class CommunityBundlesMonument {
  constructor(scene, onBundleCompleted) {
    this.scene = scene;
    this.onBundleCompleted = onBundleCompleted;
    const cfg = CONFIG.BUNDLES;

    this.position = new THREE.Vector3(cfg.monumentPos.x, 0, cfg.monumentPos.z);
    this.dropCenter = new THREE.Vector3(
      cfg.monumentPos.x + cfg.dropOffset.x,
      0,
      cfg.monumentPos.z + cfg.dropOffset.z
    );

    this.state = cfg.list.map((b) => ({
      id: b.id,
      name: b.name,
      requirements: { ...b.requirements },
      delivered: Object.fromEntries(Object.keys(b.requirements).map((k) => [k, 0])),
      rewardLabel: b.rewardLabel,
      reward: { ...b.reward },
      completed: false,
    }));

    this.confirmTimer = 0;
    this.lastConfirmStep = -1;
    this.dropCooldown = 0;
    this.lastBoardKey = '';

    this._buildVisuals();
  }

  _buildVisuals() {
    const group = new THREE.Group();
    group.position.copy(this.position);

    const stoneMat = new THREE.MeshStandardMaterial({ color: 0xd6cfc2, roughness: 0.85 });
    const woodMat = new THREE.MeshStandardMaterial({ color: 0xa46b39, roughness: 0.82 });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.35, metalness: 0.35 });

    // Mesa/monumento aberto de pedra e madeira (sem teto!)
    const base = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.22, 1.5), stoneMat);
    base.position.y = 0.11;
    base.castShadow = true;
    base.receiveShadow = true;
    group.add(base);

    const table = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.74, 1.15), woodMat);
    table.position.y = 0.58;
    table.castShadow = true;
    table.receiveShadow = true;
    group.add(table);

    // Estrela dourada comunitária flutuando discretamente
    this.star = new THREE.Mesh(new THREE.OctahedronGeometry(0.26, 0), goldMat);
    this.star.position.set(0, 1.42, 0);
    group.add(this.star);

    this.scene.add(group);

    // Zona de depósito com confirmação de ~0.6s
    this.padCanvas = document.createElement('canvas');
    this.padCanvas.width = 256;
    this.padCanvas.height = 256;
    this.padCtx = this.padCanvas.getContext('2d');
    this.padTex = new THREE.CanvasTexture(this.padCanvas);
    this.padTex.colorSpace = THREE.SRGBColorSpace;
    this.padMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(2.0, 2.0),
      new THREE.MeshBasicMaterial({ map: this.padTex, transparent: true, depthWrite: false })
    );
    this.padMesh.rotation.x = -Math.PI / 2;
    this.padMesh.position.set(this.dropCenter.x, 0.04, this.dropCenter.z);
    this.scene.add(this.padMesh);
    this._refreshPad(0);

    // Placa 3D mostrando pacote atual e itens faltantes
    this.boardCanvas = document.createElement('canvas');
    this.boardCanvas.width = 360;
    this.boardCanvas.height = 148;
    this.boardCtx = this.boardCanvas.getContext('2d');
    this.boardTex = new THREE.CanvasTexture(this.boardCanvas);
    this.boardTex.colorSpace = THREE.SRGBColorSpace;

    this.boardSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: this.boardTex, transparent: true, depthTest: false })
    );
    this.boardSprite.scale.set(3.0, 1.24, 1);
    this.boardSprite.position.set(this.position.x, 2.55, this.position.z);
    this.boardSprite.renderOrder = 12;
    this.scene.add(this.boardSprite);

    this._refreshBoard();
  }

  _refreshPad(confirmRatio = 0) {
    const ctx = this.padCtx;
    ctx.clearRect(0, 0, 256, 256);

    ctx.fillStyle = 'rgba(245, 158, 11, 0.22)';
    ctx.beginPath();
    ctx.roundRect(14, 14, 228, 228, 32);
    ctx.fill();

    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 10;
    ctx.setLineDash([20, 14]);
    ctx.beginPath();
    ctx.roundRect(14, 14, 228, 228, 32);
    ctx.stroke();
    ctx.setLineDash([]);

    if (confirmRatio > 0 && confirmRatio < 1) {
      ctx.strokeStyle = '#ffe047';
      ctx.lineWidth = 14;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(128, 128, 98, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * confirmRatio);
      ctx.stroke();
    }

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '700 44px Fredoka, sans-serif';
    ctx.fillText('🎁', 128, 102);
    ctx.font = '700 28px Fredoka, sans-serif';
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = 'rgba(84, 48, 8, 0.78)';
    ctx.lineWidth = 6;
    ctx.strokeText('PACOTES', 128, 162);
    ctx.fillText('PACOTES', 128, 162);

    this.padTex.needsUpdate = true;
  }

  getActiveBundle() {
    return this.state.find((b) => !b.completed) || null;
  }

  getRewardsSummary() {
    let playerSpeedBonus = 0;
    let sellValueBonus = 0;
    let goldChanceBonus = 0;
    for (let i = 0; i < this.state.length; i++) {
      const b = this.state[i];
      if (!b.completed) continue;
      playerSpeedBonus += b.reward.playerSpeedBonus || 0;
      sellValueBonus += b.reward.sellValueBonus || 0;
      goldChanceBonus += b.reward.goldChanceBonus || 0;
    }
    return { playerSpeedBonus, sellValueBonus, goldChanceBonus };
  }

  _refreshBoard() {
    const active = this.getActiveBundle();
    const key = active
      ? `${active.id}:${Object.entries(active.delivered)
          .map(([k, v]) => `${k}=${v}`)
          .join(',')}`
      : 'ALL_DONE';
    if (key === this.lastBoardKey) return;
    this.lastBoardKey = key;

    const ctx = this.boardCtx;
    ctx.clearRect(0, 0, 360, 148);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.95)';
    ctx.strokeStyle = active ? '#f59e0b' : '#22c55e';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.roundRect(10, 8, 340, 132, 26);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    if (!active) {
      ctx.font = '700 32px Fredoka, sans-serif';
      ctx.fillStyle = '#15803d';
      ctx.fillText('🏆 CENTRO COMPLETO!', 180, 56);
      ctx.font = '600 22px Fredoka, sans-serif';
      ctx.fillStyle = '#4b5563';
      ctx.fillText('Todos os bônus ativos ✨', 180, 102);
      this.boardTex.needsUpdate = true;
      return;
    }

    ctx.font = '700 26px Fredoka, sans-serif';
    ctx.fillStyle = '#92400e';
    ctx.fillText(`📜 ${active.name}`, 180, 36);

    const reqParts = Object.entries(active.requirements).map(([type, need]) => {
      const done = active.delivered[type] || 0;
      const rem = Math.max(0, need - done);
      return `${BUNDLE_ITEM_ICONS[type] || '📦'} ${rem > 0 ? rem : '✅'}`;
    });
    ctx.font = '700 34px Fredoka, sans-serif';
    ctx.fillStyle = '#1f2937';
    ctx.fillText(reqParts.join('   '), 180, 78);

    ctx.font = '700 20px Fredoka, sans-serif';
    ctx.fillStyle = '#15803d';
    ctx.fillText(`Recompensa: ${active.rewardLabel}`, 180, 118);

    this.boardTex.needsUpdate = true;
  }

  serialize() {
    const out = {};
    for (const b of this.state) {
      out[b.id] = {
        completed: b.completed,
        delivered: { ...b.delivered },
      };
    }
    return out;
  }

  restoreState(saved) {
    if (!saved || typeof saved !== 'object') return;
    for (const b of this.state) {
      const sb = saved[b.id];
      if (!sb) continue;
      b.completed = Boolean(sb.completed);
      if (sb.delivered && typeof sb.delivered === 'object') {
        for (const k of Object.keys(b.requirements)) {
          if (typeof sb.delivered[k] === 'number') {
            b.delivered[k] = Math.max(0, Math.min(b.requirements[k], Math.floor(sb.delivered[k])));
          }
        }
      }
    }
    this.lastBoardKey = '';
    this._refreshBoard();
  }

  update(dt, { player, flights, particles, sound, hud, camera, confirmSpeedMult = 1 }) {
    this.star.rotation.y += dt * 1.8;
    this.star.position.y = 1.42 + Math.sin(performance.now() * 0.004) * 0.08;
    if (this.dropCooldown > 0) this.dropCooldown -= dt;

    const active = this.getActiveBundle();
    if (!active) return;

    const dist = Math.hypot(
      player.position.x - this.dropCenter.x,
      player.position.z - this.dropCenter.z
    );

    const hasNeededItem = Object.entries(active.requirements).some(
      ([type, need]) => (active.delivered[type] || 0) < need && player.hasItemType(type)
    );

    if (dist < 1.5 && hasNeededItem) {
      if (this.confirmTimer < CONFIG.PAD_CONFIRM_SECONDS) {
        this.confirmTimer = Math.min(CONFIG.PAD_CONFIRM_SECONDS, this.confirmTimer + dt * confirmSpeedMult);
        const ratio = this.confirmTimer / CONFIG.PAD_CONFIRM_SECONDS;
        const step = Math.round(ratio * 16);
        if (step !== this.lastConfirmStep) {
          this.lastConfirmStep = step;
          this._refreshPad(ratio);
        }
        return;
      }

      if (this.dropCooldown <= 0) {
        for (const [type, need] of Object.entries(active.requirements)) {
          if ((active.delivered[type] || 0) < need && player.hasItemType(type)) {
            const popped = player.popItemOfType(type);
            if (popped) {
              this.dropCooldown = CONFIG.PHASE1.transferInterval;
              active.delivered[type] = (active.delivered[type] || 0) + 1;
              sound.playDrop();
              this._refreshBoard();

              flights.spawn({
                mesh: popped.mesh,
                from: popped.worldPos,
                to: this.position.clone().setY(1.1),
                duration: 0.25,
                arcHeight: 1.25,
              });

              // Verifica se concluiu o pacote!
              const isDone = Object.entries(active.requirements).every(
                ([k, req]) => (active.delivered[k] || 0) >= req
              );
              if (isDone) {
                active.completed = true;
                this.confirmTimer = 0;
                this.lastConfirmStep = -1;
                this._refreshPad(0);
                this._refreshBoard();
                sound.playUpgrade();
                particles.spawnSparkles(this.position, 0xffd700);
                particles.spawnCoinBurst(this.position, 8);
                player.triggerActionPop(0.25);
                hud.showFloatingText(
                  this.position.clone().setY(2.4),
                  camera,
                  `🎉 ${active.rewardLabel}!`,
                  'tip'
                );
                if (this.onBundleCompleted) this.onBundleCompleted(active);
              }
              break;
            }
          }
        }
      }
    } else if (this.confirmTimer > 0) {
      this.confirmTimer = 0;
      this.lastConfirmStep = -1;
      this._refreshPad(0);
    }
  }
}
