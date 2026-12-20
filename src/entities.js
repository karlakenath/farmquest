import * as THREE from 'three';
import { CONFIG } from './config.js';
import {
  createDashedZoneMesh,
  drawUnlockPadCanvas,
  drawOrderBubbleCanvas,
  drawPackerProgressCanvas,
  drawHelperHirePadCanvas,
  drawUpgradePadCanvas,
  createWaitingIconTexture,
  createHelperVisual,
} from './assets.js';
import {
  rollItemQuality,
  getQualityMultiplier,
  attachQualityGlow,
} from './worldCycle.js';

function lerpAngle(current, target, alpha) {
  let diff = ((target - current + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * alpha;
}

/* ============================================================================
 * Sistema de Itens Voadores (Arco Parabólico Magnético)
 * ============================================================================ */

export class FlyingItemSystem {
  constructor(scene) {
    this.scene = scene;
    this.flights = [];
  }

  spawn({ mesh, from, to, duration = 0.28, arcHeight = 1.6, spin = true, onArrive }) {
    const start = from.clone();
    mesh.position.copy(start);
    this.scene.add(mesh);

    this.flights.push({
      mesh,
      start,
      to,
      duration,
      arcHeight,
      spin,
      elapsed: 0,
      onArrive,
    });
  }

  update(dt) {
    for (let i = this.flights.length - 1; i >= 0; i--) {
      const f = this.flights[i];
      f.elapsed += dt;
      const t = Math.min(1, f.elapsed / f.duration);
      const ease = 1 - Math.pow(1 - t, 2);

      const endPos = typeof f.to === 'function' ? f.to() : f.to;
      f.mesh.position.lerpVectors(f.start, endPos, ease);
      f.mesh.position.y += Math.sin(t * Math.PI) * f.arcHeight;

      if (f.spin) {
        f.mesh.rotation.y += dt * 10;
      }

      if (t >= 1) {
        this.scene.remove(f.mesh);
        this.flights.splice(i, 1);
        if (f.onArrive) f.onArrive();
      }
    }
  }
}

/* ============================================================================
 * Sistema de Partículas 3D (Estilhaços de Gelo e Brilhos)
 * ============================================================================ */

export class ParticleSystem {
  constructor(scene) {
    this.scene = scene;
    this.particles = [];
    this.maxParticles = 90;
    this.iceGeo = new THREE.DodecahedronGeometry(0.18, 0);
    this.sparkGeo = new THREE.OctahedronGeometry(0.12, 0);
    this.smokeGeo = new THREE.SphereGeometry(0.18, 8, 6);
    this.coinGeo = new THREE.CylinderGeometry(0.14, 0.14, 0.04, 10);

    // Materiais compartilhados (sem alocar new Material em spawn)
    this.iceMaterials = [0x9be7ff, 0xc9f3ff, 0x62d0ff, 0xffffff].map(
      (color) =>
        new THREE.MeshStandardMaterial({
          color,
          roughness: 0.2,
          metalness: 0.1,
          transparent: true,
          opacity: 0.85,
        })
    );
    this.smokeMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.95,
      transparent: true,
      opacity: 0.55,
    });
    this.coinMat = new THREE.MeshStandardMaterial({
      color: 0xffd700,
      emissive: 0xd97706,
      emissiveIntensity: 0.3,
      roughness: 0.28,
      metalness: 0.55,
    });
    this.sparkMaterials = new Map();
  }

  _pushParticle(p) {
    if (this.particles.length >= this.maxParticles) {
      const oldest = this.particles.shift();
      this.scene.remove(oldest.mesh);
    }
    this.particles.push(p);
  }

  spawnSmokePuff(origin) {
    const mesh = new THREE.Mesh(this.smokeGeo, this.smokeMat);
    mesh.castShadow = false;
    mesh.position.set(
      origin.x + (Math.random() - 0.5) * 0.3,
      origin.y,
      origin.z + (Math.random() - 0.5) * 0.3
    );
    this.scene.add(mesh);

    this._pushParticle({
      mesh,
      vel: new THREE.Vector3(
        (Math.random() - 0.5) * 0.45,
        1.15 + Math.random() * 0.45,
        (Math.random() - 0.5) * 0.45
      ),
      rotVel: new THREE.Vector3(1, 1.2, 0.8),
      life: 0,
      maxLife: 0.85,
      gravity: -0.25,
      baseScale: 0.7,
      growOut: true,
    });
  }

  spawnCoinBurst(origin, count = 6) {
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(this.coinGeo, this.coinMat);
      mesh.castShadow = false;
      mesh.position.set(origin.x, origin.y + 0.9, origin.z);
      this.scene.add(mesh);

      const angle = (i / count) * Math.PI * 2 + Math.random() * 0.4;
      const speed = 1.4 + Math.random() * 1.6;
      this._pushParticle({
        mesh,
        vel: new THREE.Vector3(
          Math.cos(angle) * speed,
          3.2 + Math.random() * 1.8,
          Math.sin(angle) * speed
        ),
        rotVel: new THREE.Vector3(10, 14, 8),
        life: 0,
        maxLife: 0.55 + Math.random() * 0.2,
        gravity: 12,
        baseScale: 0.95,
      });
    }
  }

  _getSparkMaterial(color) {
    let mat = this.sparkMaterials.get(color);
    if (!mat) {
      mat = new THREE.MeshBasicMaterial({ color });
      this.sparkMaterials.set(color, mat);
    }
    return mat;
  }

  spawnIceShatter(origin) {
    for (let i = 0; i < 18; i++) {
      const mat = this.iceMaterials[i % this.iceMaterials.length];
      const mesh = new THREE.Mesh(this.iceGeo, mat);
      const scale = 0.55 + Math.random() * 0.85;
      mesh.scale.setScalar(scale);
      mesh.position.set(
        origin.x + (Math.random() - 0.5) * 1.1,
        origin.y + 0.35 + Math.random() * 0.9,
        origin.z + (Math.random() - 0.5) * 1.1
      );
      mesh.castShadow = false;
      this.scene.add(mesh);

      const angle = Math.random() * Math.PI * 2;
      const speed = 2.2 + Math.random() * 3.8;
      this._pushParticle({
        mesh,
        vel: new THREE.Vector3(
          Math.cos(angle) * speed,
          3.2 + Math.random() * 4.0,
          Math.sin(angle) * speed
        ),
        rotVel: new THREE.Vector3(
          (Math.random() - 0.5) * 12,
          (Math.random() - 0.5) * 12,
          (Math.random() - 0.5) * 12
        ),
        life: 0,
        maxLife: 0.65 + Math.random() * 0.35,
        gravity: 14,
        baseScale: scale,
      });
    }
  }

  spawnSparkles(origin, color = 0xffe047) {
    const mat = this._getSparkMaterial(color);
    for (let i = 0; i < 10; i++) {
      const mesh = new THREE.Mesh(this.sparkGeo, mat);
      mesh.castShadow = false;
      mesh.position.set(
        origin.x + (Math.random() - 0.5) * 0.8,
        origin.y + 0.8 + Math.random() * 0.5,
        origin.z + (Math.random() - 0.5) * 0.8
      );
      this.scene.add(mesh);

      const angle = Math.random() * Math.PI * 2;
      const speed = 1.2 + Math.random() * 2.2;
      this._pushParticle({
        mesh,
        vel: new THREE.Vector3(
          Math.cos(angle) * speed,
          2.6 + Math.random() * 2.4,
          Math.sin(angle) * speed
        ),
        rotVel: new THREE.Vector3(6, 8, 5),
        life: 0,
        maxLife: 0.5 + Math.random() * 0.25,
        gravity: 5,
        baseScale: 0.85,
      });
    }
  }

  update(dt) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      const ratio = p.life / p.maxLife;
      if (ratio >= 1) {
        this.scene.remove(p.mesh);
        this.particles.splice(i, 1);
        continue;
      }

      p.vel.y -= p.gravity * dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      if (p.mesh.position.y < 0.08) {
        p.mesh.position.y = 0.08;
        p.vel.y *= -0.35;
        p.vel.x *= 0.72;
        p.vel.z *= 0.72;
      }

      p.mesh.rotation.x += p.rotVel.x * dt;
      p.mesh.rotation.y += p.rotVel.y * dt;
      p.mesh.rotation.z += p.rotVel.z * dt;

      const s = p.growOut
        ? p.baseScale * (0.65 + ratio * 1.15) * (1 - ratio * 0.85)
        : p.baseScale * (1 - ratio * ratio);
      p.mesh.scale.setScalar(Math.max(0.01, s));
    }
  }
}

/* ============================================================================
 * Jogador com Pilha 3D Elástica nas Costas
 * ============================================================================ */

export class Player {
  constructor(assetManager, scene) {
    this.assets = assetManager;
    this.scene = scene;
    this.root = new THREE.Group();
    this.root.name = 'player_root';

    this.modelPivot = new THREE.Group();
    this.model = assetManager.instantiate('farmer');
    this.rig = this.model.userData.rig || null;
    this.modelPivot.add(this.model);
    this.root.add(this.modelPivot);

    // Âncora da pilha 3D nas costas do fazendeiro
    this.stackAnchor = new THREE.Group();
    this.stackAnchor.position.set(0, 0.72, -0.44);
    this.modelPivot.add(this.stackAnchor);

    this.carryStack = [];
    this.reservedSlots = 0;
    this.maxCapacity = CONFIG.PHASE1.playerCarryCapacity;
    this.speedMultiplier = 1.0;
    this.magnetRadius = CONFIG.PHASE1.magnetRadius;
    this.fullNotifyCooldown = 0;

    // Estado da mola elástica da pilha (balanço proporcional à velocidade e altura)
    this.swayX = 0;
    this.swayZ = 0;
    this.swayVelX = 0;
    this.swayVelZ = 0;

    // Anel sutil no chão para leitura visual instantânea
    const ringGeo = new THREE.RingGeometry(0.46, 0.62, 24);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.34,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.groundRing = new THREE.Mesh(ringGeo, ringMat);
    this.groundRing.rotation.x = -Math.PI / 2;
    this.groundRing.position.y = 0.04;
    this.root.add(this.groundRing);

    this.velocity = new THREE.Vector3();
    this.facingAngle = 0;
    this.runCycle = 0;
    this.idleTime = 0;

    this.jumpY = 0;
    this.jumpVel = 0;
    this.isGrounded = true;
    this.landingSquash = 0;
    this.actionPop = 0;

    this.unlockedZones = [
      {
        minX: -CONFIG.WORLD.width / 2 + 0.9,
        maxX: CONFIG.WORLD.width / 2 - 0.9,
        minZ: -CONFIG.WORLD.depth / 2 + 0.9,
        maxZ: CONFIG.WORLD.depth / 2 - 0.9,
      },
    ];

    this.root.position.set(0, 0, 1.8);
    this.scene.add(this.root);
  }

  addUnlockedZone(rect) {
    this.unlockedZones.push(rect);
  }

  _clampToUnlockedZones(x, z) {
    for (let i = 0; i < this.unlockedZones.length; i++) {
      const r = this.unlockedZones[i];
      if (x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ) {
        return { x, z };
      }
    }
    let bestX = x;
    let bestZ = z;
    let bestDistSq = Infinity;
    for (let i = 0; i < this.unlockedZones.length; i++) {
      const r = this.unlockedZones[i];
      const cx = THREE.MathUtils.clamp(x, r.minX, r.maxX);
      const cz = THREE.MathUtils.clamp(z, r.minZ, r.maxZ);
      const dSq = (x - cx) * (x - cx) + (z - cz) * (z - cz);
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestX = cx;
        bestZ = cz;
      }
    }
    return { x: bestX, z: bestZ };
  }

  get position() {
    return this.root.position;
  }

  get totalUsedCapacity() {
    return this.carryStack.length + this.reservedSlots;
  }

  canCarryMore() {
    return this.totalUsedCapacity < this.maxCapacity;
  }

  reserveSlot() {
    if (!this.canCarryMore()) return false;
    this.reservedSlots += 1;
    return true;
  }

  getNextStackWorldPos() {
    const heightStep = 0.29;
    const yOffset = this.carryStack.length * heightStep;
    const localPos = new THREE.Vector3(0, yOffset, 0);
    return this.stackAnchor.localToWorld(localPos);
  }

  commitCarriedItem(type, quality = 'common') {
    this.reservedSlots = Math.max(0, this.reservedSlots - 1);
    const mesh = this.assets.instantiate(type);
    const scaleMap = {
      egg: 0.92,
      corn: 0.88,
      milk: 0.9,
      honey_jar: 0.9,
      feed_bag: 0.8,
      egg_crate: 0.78,
      milk_crate: 0.78,
      cake: 0.8,
    };
    mesh.scale.multiplyScalar(scaleMap[type] || 0.82);
    attachQualityGlow(mesh, quality);
    this.stackAnchor.add(mesh);
    this.carryStack.push({ type, quality, mesh });
    this.triggerActionPop(0.14);
  }

  triggerActionPop(strength = 0.16) {
    this.actionPop = Math.max(this.actionPop, strength);
  }

  hasItemType(type) {
    return this.carryStack.some((item) => item.type === type);
  }

  popItemOfType(type) {
    for (let i = this.carryStack.length - 1; i >= 0; i--) {
      if (this.carryStack[i].type === type) {
        const [removed] = this.carryStack.splice(i, 1);
        const worldPos = new THREE.Vector3();
        removed.mesh.getWorldPosition(worldPos);
        this.stackAnchor.remove(removed.mesh);
        this.triggerActionPop(0.11);
        return { type: removed.type, quality: removed.quality || 'common', mesh: removed.mesh, worldPos };
      }
    }
    return null;
  }

  notifyFull(hud, camera) {
    if (this.fullNotifyCooldown > 0) return;
    this.fullNotifyCooldown = 1.25;
    const pos = this.root.position.clone();
    pos.y += 2.35;
    hud.showFloatingText(pos, camera, 'CHEIO!', 'full');
  }

  applyUpgrades(stats) {
    this.maxCapacity = stats.carryCapacity;
    this.speedMultiplier = stats.playerSpeedMult;
    this.magnetRadius = stats.magnetRadius;
  }

  triggerJump() {
    if (!this.isGrounded) return false;
    this.isGrounded = false;
    this.jumpVel = CONFIG.PLAYER.jumpSpeed;
    return true;
  }

  update(dt, input, engine = null) {
    const P = CONFIG.PLAYER;

    if (this.fullNotifyCooldown > 0) {
      this.fullNotifyCooldown -= dt;
    }

    // 1. Movimento horizontal fluido (respeitando upgrade de velocidade)
    const effectiveMaxSpeed = P.maxSpeed * this.speedMultiplier;
    const targetVx = input.x * effectiveMaxSpeed;
    const targetVz = input.z * effectiveMaxSpeed;
    const rate = input.isMoving ? P.acceleration : P.deceleration;
    const blend = 1 - Math.exp(-rate * dt);

    this.velocity.x += (targetVx - this.velocity.x) * blend;
    this.velocity.z += (targetVz - this.velocity.z) * blend;

    this.root.position.x += this.velocity.x * dt;
    this.root.position.z += this.velocity.z * dt;

    let nextX = this.root.position.x;
    let nextZ = this.root.position.z;
    if (engine && typeof engine.resolvePlayerColliders === 'function') {
      const resolved = engine.resolvePlayerColliders(nextX, nextZ, CONFIG.PLAYER.colliderRadius);
      nextX = resolved.x;
      nextZ = resolved.z;
    }
    const clamped = this._clampToUnlockedZones(nextX, nextZ);
    this.root.position.x = clamped.x;
    this.root.position.z = clamped.z;

    const speed = Math.hypot(this.velocity.x, this.velocity.z);
    const speedRatio = Math.min(1, speed / P.maxSpeed);

    // 2. Rotação suave na direção da caminhada
    if (speed > 0.15) {
      const targetAngle = Math.atan2(this.velocity.x, this.velocity.z);
      const rotAlpha = 1 - Math.exp(-P.rotationSpeed * dt);
      this.facingAngle = lerpAngle(this.facingAngle, targetAngle, rotAlpha);
      this.modelPivot.rotation.y = this.facingAngle;
    }

    // 3. Pulo vertical
    if (!this.isGrounded) {
      this.jumpVel -= P.gravity * dt;
      this.jumpY += this.jumpVel * dt;
      if (this.jumpY <= 0) {
        this.jumpY = 0;
        this.jumpVel = 0;
        this.isGrounded = true;
        this.landingSquash = 1.0;
      }
    }

    if (this.landingSquash > 0) {
      this.landingSquash = Math.max(0, this.landingSquash - dt * 5.5);
    }
    if (this.actionPop > 0) {
      this.actionPop = Math.max(0, this.actionPop - dt * 2.2);
    }

    // 4. Animação de corrida/pulo
    this.idleTime += dt;
    let runHop = 0;
    let leanX = 0;
    let swayZ = 0;

    if (speedRatio > 0.05) {
      this.runCycle += dt * P.runBounceFreq * (0.65 + 0.55 * speedRatio);
      const stepWave = Math.sin(this.runCycle);
      runHop = Math.abs(stepWave) * P.runBounceHeight * speedRatio;
      leanX = 0.14 * speedRatio;
      swayZ = stepWave * 0.06 * speedRatio;

      if (this.rig) {
        const swing = stepWave * 0.78 * speedRatio;
        this.rig.leftLeg.rotation.x = swing;
        this.rig.rightLeg.rotation.x = -swing;
        this.rig.leftArm.rotation.x = -swing * 0.85;
        this.rig.rightArm.rotation.x = swing * 0.85;
        this.rig.headGroup.rotation.z = -stepWave * 0.05 * speedRatio;
      }
    } else {
      const breathe = Math.sin(this.idleTime * 3.0);
      if (this.rig) {
        const relax = 1 - Math.exp(-10 * dt);
        this.rig.leftLeg.rotation.x *= 1 - relax;
        this.rig.rightLeg.rotation.x *= 1 - relax;
        this.rig.leftArm.rotation.x *= 1 - relax;
        this.rig.rightArm.rotation.x *= 1 - relax;
        this.rig.headGroup.rotation.z = breathe * 0.025;
      }
    }

    const totalHeight = this.jumpY + (this.isGrounded ? runHop : 0);
    this.modelPivot.position.y = totalHeight;
    this.modelPivot.rotation.x = THREE.MathUtils.lerp(
      this.modelPivot.rotation.x,
      leanX,
      1 - Math.exp(-12 * dt)
    );
    this.modelPivot.rotation.z = swayZ;

    let stretchY = 1.0;
    if (!this.isGrounded) {
      stretchY = 1.0 + THREE.MathUtils.clamp(this.jumpVel * 0.025, -0.1, 0.14);
    } else if (this.landingSquash > 0) {
      stretchY = 1.0 - this.landingSquash * 0.18;
    } else if (speedRatio > 0.05) {
      stretchY = 1.0 + (runHop / P.runBounceHeight - 0.35) * 0.1 * speedRatio;
    } else {
      stretchY = 1.0 + Math.sin(this.idleTime * 3.0) * 0.02;
    }

    if (this.actionPop > 0) {
      stretchY += Math.sin(this.actionPop * Math.PI * 3.5) * this.actionPop;
    }

    const squashXZ = 1 / Math.sqrt(Math.max(0.75, stretchY));
    this.modelPivot.scale.set(squashXZ, stretchY, squashXZ);

    const ringScale = Math.max(0.65, 1 - totalHeight * 0.14);
    this.groundRing.scale.setScalar(ringScale);

    // 5. Atualiza balanço elástico (mola) da pilha 3D nas costas
    this._updateCarryStackSpring(dt, speedRatio);
  }

  _updateCarryStackSpring(dt, speedRatio) {
    if (this.carryStack.length === 0) return;

    // Velocidade no espaço local do personagem
    const cos = Math.cos(-this.facingAngle);
    const sin = Math.sin(-this.facingAngle);
    const localVx = this.velocity.x * cos - this.velocity.z * sin;
    const localVz = this.velocity.x * sin + this.velocity.z * cos;

    // A pilha inclina para trás ao correr para frente e balança lateralmente nas curvas
    const targetSwayX = THREE.MathUtils.clamp(-localVx * 0.045, -0.45, 0.45);
    const targetSwayZ = THREE.MathUtils.clamp(-localVz * 0.055, -0.55, 0.35);

    const stiffness = 42;
    const damping = 7.5;

    const ax = (targetSwayX - this.swayX) * stiffness - this.swayVelX * damping;
    const az = (targetSwayZ - this.swayZ) * stiffness - this.swayVelZ * damping;

    this.swayVelX += ax * dt;
    this.swayVelZ += az * dt;
    this.swayX += this.swayVelX * dt;
    this.swayZ += this.swayVelZ * dt;

    let yCursor = 0;
    for (let i = 0; i < this.carryStack.length; i++) {
      const item = this.carryStack[i];
      const stepH =
        item.type === 'egg_crate' || item.type === 'milk_crate' || item.type === 'feed_bag'
          ? 0.34
          : 0.27;
      const heightFactor = Math.pow((i + 1) / Math.max(4, this.carryStack.length), 1.35) * (0.25 + i * 0.14);

      const wiggle = Math.sin(this.runCycle + i * 0.35) * 0.02 * speedRatio * (i + 1) * 0.2;
      item.mesh.position.set(
        this.swayX * heightFactor + wiggle,
        yCursor,
        this.swayZ * heightFactor
      );
      item.mesh.rotation.z = -this.swayX * heightFactor * 0.55;
      item.mesh.rotation.x = this.swayZ * heightFactor * 0.45;
      yCursor += stepH;
    }
  }
}

/* ============================================================================
 * Estrutura Coberta do Galinheiro + Fileira de 6 Ninhos
 * ============================================================================ */

export function buildChickenCoopStructure(scene, nestConfigs) {
  if (!nestConfigs || nestConfigs.length === 0) return null;

  const xs = nestConfigs.map((n) => n.x);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const z = nestConfigs[0].z;
  const stallSpacing = nestConfigs.length > 1 ? (maxX - minX) / (nestConfigs.length - 1) : 2.05;
  const totalWidth = stallSpacing * nestConfigs.length;
  const centerX = (minX + maxX) * 0.5;

  const coop = new THREE.Group();
  coop.name = 'chicken_coop_structure';
  coop.position.set(centerX, 0, z);

  const woodWarm = new THREE.MeshStandardMaterial({ color: 0xb97b42, roughness: 0.84 });
  const woodDark = new THREE.MeshStandardMaterial({ color: 0x855027, roughness: 0.88 });
  const woodLight = new THREE.MeshStandardMaterial({ color: 0xd69b5c, roughness: 0.82 });

  // Base de madeira elevada do galinheiro
  const floor = new THREE.Mesh(new THREE.BoxGeometry(totalWidth + 0.24, 0.16, 2.05), woodDark);
  floor.position.set(0, 0.08, 0);
  floor.castShadow = true;
  floor.receiveShadow = true;
  coop.add(floor);

  // Parede traseira de madeira quente (aberta em cima para 100% de visibilidade)
  const backWall = new THREE.Mesh(new THREE.BoxGeometry(totalWidth + 0.16, 1.38, 0.18), woodWarm);
  backWall.position.set(0, 0.8, -0.94);
  backWall.castShadow = true;
  backWall.receiveShadow = true;
  coop.add(backWall);

  // Acabamento superior na parede traseira
  const backTrim = new THREE.Mesh(new THREE.BoxGeometry(totalWidth + 0.3, 0.14, 0.24), woodDark);
  backTrim.position.set(0, 1.52, -0.94);
  backTrim.castShadow = true;
  coop.add(backTrim);

  // Divisórias de madeira entre os 6 ninhos + pequenos postes de acabamento na frente
  const dividerCount = nestConfigs.length + 1;
  const startLocalX = -totalWidth * 0.5;
  const dividerGeo = new THREE.BoxGeometry(0.1, 0.92, 1.82);
  const outerWallGeo = new THREE.BoxGeometry(0.16, 1.12, 1.82);
  const shortPostGeo = new THREE.BoxGeometry(0.14, 1.05, 0.14);

  for (let i = 0; i < dividerCount; i++) {
    const dx = startLocalX + i * stallSpacing;
    const isOuter = i === 0 || i === dividerCount - 1;

    // Parede lateral / divisória
    const divider = new THREE.Mesh(
      isOuter ? outerWallGeo : dividerGeo,
      isOuter ? woodWarm : woodLight
    );
    divider.position.set(dx, isOuter ? 0.66 : 0.56, -0.02);
    divider.castShadow = true;
    divider.receiveShadow = true;
    coop.add(divider);

    // Poste baixo de acabamento frontal em cada divisória
    const post = new THREE.Mesh(shortPostGeo, woodDark);
    post.position.set(dx, 0.62, 0.86);
    post.castShadow = isOuter;
    post.receiveShadow = true;
    coop.add(post);
  }

  // Rampa / bandeja frontal de madeira onde os ovos rolam e ficam acumulados
  const rampSlope = new THREE.Mesh(new THREE.BoxGeometry(totalWidth + 0.12, 0.08, 0.72), woodLight);
  rampSlope.position.set(0, 0.16, 1.24);
  rampSlope.rotation.x = 0.14;
  rampSlope.receiveShadow = true;
  coop.add(rampSlope);

  // Borda frontal retentora da bandeja de ovos
  const frontLip = new THREE.Mesh(new THREE.BoxGeometry(totalWidth + 0.16, 0.18, 0.1), woodDark);
  frontLip.position.set(0, 0.16, 1.6);
  frontLip.receiveShadow = true;
  coop.add(frontLip);

  // Pequenas divisórias na bandeja frontal alinhadas com cada baia
  const trayDivGeo = new THREE.BoxGeometry(0.08, 0.16, 0.74);
  for (let i = 0; i < dividerCount; i++) {
    const dx = startLocalX + i * stallSpacing;
    const trayDiv = new THREE.Mesh(trayDivGeo, woodDark);
    trayDiv.position.set(dx, 0.16, 1.26);
    coop.add(trayDiv);
  }

  scene.add(coop);
  return coop;
}

// Geometrias e materiais compartilhados entre os 6 ninhos e blocos de gelo (leve, sem MeshPhysicalMaterial)
let NEST_SHARED = null;
function getNestSharedResources() {
  if (NEST_SHARED) return NEST_SHARED;
  NEST_SHARED = {
    strawRingGeo: new THREE.TorusGeometry(0.58, 0.16, 8, 16),
    strawBedGeo: new THREE.CylinderGeometry(0.54, 0.58, 0.12, 14),
    strawMat: new THREE.MeshStandardMaterial({ color: 0xe6b95c, roughness: 0.9 }),
    strawInnerMat: new THREE.MeshStandardMaterial({ color: 0xc9973e, roughness: 0.95 }),
    iceGeo: new THREE.BoxGeometry(1.42, 1.28, 1.34),
    iceMat: new THREE.MeshStandardMaterial({
      color: 0x7ad8ff,
      roughness: 0.18,
      metalness: 0.12,
      transparent: true,
      opacity: 0.62,
    }),
    padGeo: new THREE.PlaneGeometry(1.65, 1.65),
  };
  return NEST_SHARED;
}

export class ChickenNest {
  constructor(assetManager, scene, { x, z, locked, cost }) {
    this.assets = assetManager;
    this.scene = scene;
    this.position = new THREE.Vector3(x, 0, z);
    this.locked = locked;
    this.totalCost = cost;
    this.remainingCost = cost;

    this.root = new THREE.Group();
    this.root.position.copy(this.position);
    this.scene.add(this.root);

    const res = getNestSharedResources();

    // Ninho de palha arredondado (peça pequena sem castShadow)
    const ring = new THREE.Mesh(res.strawRingGeo, res.strawMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.28;
    ring.receiveShadow = true;
    this.root.add(ring);

    const bed = new THREE.Mesh(res.strawBedGeo, res.strawInnerMat);
    bed.position.y = 0.21;
    bed.receiveShadow = true;
    this.root.add(bed);

    // Galinha no centro do ninho
    this.chicken = assetManager.instantiate('chicken');
    this.chicken.position.y = 0.28;
    this.root.add(this.chicken);

    // Bandeja frontal da rampa onde os ovos acumulam
    this.eggTrayOrigin = new THREE.Vector3(x, 0.18, z + 1.3);
    this.eggs = [];
    this.layTimer = 0.8 + Math.random() * 1.4;
    this.bobPhase = Math.random() * Math.PI * 2;
    this.pickupCooldown = 0;
    this.petCooldown = 0;
    this.petBoostTimer = 0;

    // Bloco de gelo + Pad verde de desbloqueio se congelada
    this.iceBlock = null;
    this.padMesh = null;
    this.padCanvas = null;
    this.padCtx = null;
    this.padTexture = null;
    this.padCenter = new THREE.Vector3(x, 0, z + 2.55);
    this.confirmTimer = 0;
    this.lastConfirmStep = -1;
    this.drainBillCooldown = 0;
    this.drainSoundCooldown = 0;

    if (this.locked) {
      this._buildIceAndPad();
    }
  }

  _buildIceAndPad() {
    const res = getNestSharedResources();

    // Bloco de gelo translúcido leve (MeshStandardMaterial compartilhado, sem custo de transmission)
    this.iceBlock = new THREE.Mesh(res.iceGeo, res.iceMat);
    this.iceBlock.position.y = 0.8;
    this.iceBlock.castShadow = false;
    this.iceBlock.receiveShadow = true;
    this.root.add(this.iceBlock);

    // Pad verde no chão em frente à bandeja da baia
    this.padCanvas = document.createElement('canvas');
    this.padCanvas.width = 256;
    this.padCanvas.height = 256;
    this.padCtx = this.padCanvas.getContext('2d');
    drawUnlockPadCanvas(this.padCtx, this.remainingCost, 0);

    this.padTexture = new THREE.CanvasTexture(this.padCanvas);
    this.padTexture.colorSpace = THREE.SRGBColorSpace;

    this.padMesh = new THREE.Mesh(
      res.padGeo,
      new THREE.MeshBasicMaterial({
        map: this.padTexture,
        transparent: true,
        depthWrite: false,
      })
    );
    this.padMesh.rotation.x = -Math.PI / 2;
    this.padMesh.position.set(0, 0.04, 2.55);
    this.root.add(this.padMesh);
  }

  _refreshPadTexture(confirmRatio = 0) {
    if (!this.padCtx || !this.padTexture) return;
    const progress = 1 - this.remainingCost / Math.max(1, this.totalCost);
    drawUnlockPadCanvas(this.padCtx, this.remainingCost, progress, confirmRatio);
    this.padTexture.needsUpdate = true;
  }

  _spawnEggOnTray(quality = 'common') {
    const idx = this.eggs.length;
    const col = idx % 3;
    const row = Math.floor(idx / 3);
    const eggMesh = this.assets.instantiate('egg');
    attachQualityGlow(eggMesh, quality);
    const pos = new THREE.Vector3(
      this.eggTrayOrigin.x + (col - 1) * 0.34,
      this.eggTrayOrigin.y - row * 0.02,
      this.eggTrayOrigin.z + (row - 0.3) * 0.24
    );
    eggMesh.position.copy(pos);
    eggMesh.scale.setScalar(0.01);
    this.scene.add(eggMesh);
    this.eggs.push({ mesh: eggMesh, quality, grow: 0 });
  }

  update(dt, { player, hud, sound, flights, particles, camera, getTotalLooseEggs, chickenFeedBoost = 1, onEggLaid, goldChanceBonus = 0, confirmSpeedMult = 1 }) {
    if (this.pickupCooldown > 0) this.pickupCooldown -= dt;
    if (this.drainBillCooldown > 0) this.drainBillCooldown -= dt;
    if (this.drainSoundCooldown > 0) this.drainSoundCooldown -= dt;
    if (this.petCooldown > 0) this.petCooldown -= dt;
    if (this.petBoostTimer > 0) this.petBoostTimer -= dt;

    // 1. Estado congelado: confirma 0.6s parado no pad antes de drenar dinheiro
    if (this.locked) {
      const distToPad = Math.hypot(
        player.position.x - this.padCenter.x,
        player.position.z - this.padCenter.z
      );

      if (distToPad < 1.25 && hud.money > 0 && this.remainingCost > 0) {
        if (this.confirmTimer < CONFIG.PAD_CONFIRM_SECONDS) {
          this.confirmTimer = Math.min(CONFIG.PAD_CONFIRM_SECONDS, this.confirmTimer + dt * confirmSpeedMult);
          const ratio = this.confirmTimer / CONFIG.PAD_CONFIRM_SECONDS;
          const step = Math.round(ratio * 18);
          if (step !== this.lastConfirmStep) {
            this.lastConfirmStep = step;
            this._refreshPadTexture(ratio);
          }
          this.padMesh.scale.setScalar(1.0 + ratio * 0.05);
          return;
        }

        const drainRate = Math.max(18, this.totalCost / 1.85);
        const wantSpend = Math.min(this.remainingCost, drainRate * dt);
        const spent = hud.spendMoney(wantSpend);

        if (spent > 0) {
          this.remainingCost = Math.max(0, this.remainingCost - spent);
          this._refreshPadTexture(0);

          // Pulso visual no pad e leve tremor no gelo
          const pulse = 1.0 + Math.sin(performance.now() * 0.022) * 0.06;
          this.padMesh.scale.setScalar(pulse);
          this.iceBlock.rotation.y = Math.sin(performance.now() * 0.035) * 0.06;

          if (this.drainSoundCooldown <= 0) {
            sound.playDrainTick();
            this.drainSoundCooldown = 0.09;
          }

          if (this.drainBillCooldown <= 0) {
            this.drainBillCooldown = 0.11;
            const bill = this.assets.instantiate('cash');
            bill.scale.multiplyScalar(0.7);
            const from = player.position.clone();
            from.y += 1.0;
            flights.spawn({
              mesh: bill,
              from,
              to: this.padCenter.clone().setY(0.25),
              duration: 0.22,
              arcHeight: 1.1,
            });
          }

          // Quebra o gelo ao zerar o custo e limpa memória do pad!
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
            hud.showFloatingText(
              this.position.clone().setY(1.8),
              camera,
              '🐔 LIBERADA!',
              'tip'
            );
            this.layTimer = 0.5;
          }
        }
      } else if (this.padMesh) {
        if (this.confirmTimer > 0) {
          this.confirmTimer = 0;
          this.lastConfirmStep = -1;
          this._refreshPadTexture(0);
        }
        this.padMesh.scale.lerp(new THREE.Vector3(1, 1, 1), 1 - Math.exp(-10 * dt));
      }
      return;
    }

    // 2. Carinho na galinha (+30% produção por 15s, cooldown 30s)
    const distChicken = Math.hypot(
      player.position.x - this.position.x,
      player.position.z - (this.position.z + 1.1)
    );
    if (distChicken < CONFIG.PETTING.radius && this.petCooldown <= 0) {
      this.petCooldown = CONFIG.PETTING.cooldownSec;
      this.petBoostTimer = CONFIG.PETTING.boostDurationSec;
      this.chicken.scale.set(1.22, 0.82, 1.22);
      sound.playHeart();
      hud.showFloatingText(this.position.clone().setY(1.65), camera, '❤️ +30%', 'tip');
    }

    const petMult = this.petBoostTimer > 0 ? 1 + CONFIG.PETTING.boostBonus : 1.0;
    const totalBoost = chickenFeedBoost * petMult;

    // Galinha ativa: animação fofa e postura periódica de ovos (com qualidade Comum/Prata/Ouro)
    this.bobPhase += dt * (4.2 * totalBoost);
    this.chicken.position.y = 0.28 + Math.abs(Math.sin(this.bobPhase)) * 0.05;

    const totalLoose = getTotalLooseEggs ? getTotalLooseEggs() : this.eggs.length;
    if (
      this.eggs.length < CONFIG.PHASE1.maxEggsPerNest &&
      totalLoose < CONFIG.PHASE1.maxTotalLooseEggs
    ) {
      this.layTimer -= dt * totalBoost;
      if (this.layTimer <= 0) {
        this.layTimer = CONFIG.PHASE1.eggLayInterval;
        const quality = rollItemQuality(hud.level, goldChanceBonus);
        this._spawnEggOnTray(quality);
        if (onEggLaid) onEggLaid(this.eggTrayOrigin);
        this.chicken.scale.set(1.12, 0.88, 1.12);
      }
    }
    this.chicken.scale.lerp(new THREE.Vector3(1, 1, 1), 1 - Math.exp(-8 * dt));

    // Crescimento suave dos ovos recém-botados
    for (const egg of this.eggs) {
      if (egg.grow < 1) {
        egg.grow = Math.min(1, egg.grow + dt * 5.5);
        egg.mesh.scale.setScalar(egg.grow);
      }
    }

    // 3. Coleta magnética dos ovos pelo jogador
    if (this.eggs.length > 0 && this.pickupCooldown <= 0) {
      const dist = Math.hypot(
        player.position.x - this.eggTrayOrigin.x,
        player.position.z - this.eggTrayOrigin.z
      );

      if (dist < player.magnetRadius) {
        if (player.reserveSlot()) {
          this.pickupCooldown = CONFIG.PHASE1.transferInterval;
          const popped = this.eggs.pop();
          const from = popped.mesh.position.clone();
          this.scene.remove(popped.mesh);

          flights.spawn({
            mesh: popped.mesh,
            from,
            to: () => player.getNextStackWorldPos(),
            duration: 0.24,
            arcHeight: 1.35,
            onArrive: () => {
              player.commitCarriedItem('egg', popped.quality || 'common');
              sound.playPickup(player.carryStack.length);
            },
          });
        } else {
          player.notifyFull(hud, camera);
        }
      }
    }
  }
  takeEggForHelper(targetPosFn, flights, onArrive) {
    if (this.locked || this.eggs.length === 0) return false;
    const popped = this.eggs.pop();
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
}

/* ============================================================================
 * Máquina Empacotadora Azul (Ovos -> Caixas de Ovos Prontas)
 * ============================================================================ */

export class EggPackerMachine {
  constructor(assetManager, scene) {
    this.assets = assetManager;
    this.scene = scene;
    const cfg = CONFIG.PHASE1.packer;

    this.position = new THREE.Vector3(cfg.position.x, 0, cfg.position.z);
    this.inputCenter = new THREE.Vector3(
      cfg.position.x + cfg.inputOffset.x,
      0,
      cfg.position.z + cfg.inputOffset.z
    );
    this.outputCenter = new THREE.Vector3(
      cfg.position.x + cfg.outputOffset.x,
      0,
      cfg.position.z + cfg.outputOffset.z
    );

    this.bufferedEggs = 0;
    this.processTimer = 0;
    this.outputCrates = [];
    this.inputCooldown = 0;
    this.outputCooldown = 0;
    this.workPulse = 0;
    this.smokeCooldown = 0;
    this.starLevel = 1;
    this.speedMult = 1.0;
    this.maxOutputCrates = cfg.maxOutputCrates;
    this.lastBadgeKey = '';

    this._buildVisuals();
  }

  setStationLevel(level) {
    const stCfg = CONFIG.STATION_UPGRADES.stations.find((s) => s.id === 'packer');
    const lvl = Math.max(1, Math.min(CONFIG.STATION_UPGRADES.maxLevel, Math.floor(level || 1)));
    this.starLevel = lvl;
    this.speedMult = 1 + (lvl - 1) * (stCfg?.speedPerLevel || 0.2);
    this.maxOutputCrates = CONFIG.PHASE1.packer.maxOutputCrates + (lvl - 1) * (stCfg?.capacityPerLevel || 3);
    this.lastBadgeKey = '';
    this._refreshProgressBadge(0);
  }

  _buildVisuals() {
    this.root = new THREE.Group();
    this.root.position.copy(this.position);
    this.scene.add(this.root);

    const blueMain = new THREE.MeshStandardMaterial({ color: 0x2688f2, roughness: 0.38, metalness: 0.12 });
    const blueDark = new THREE.MeshStandardMaterial({ color: 0x1659a8, roughness: 0.44, metalness: 0.18 });
    const navyMat = new THREE.MeshStandardMaterial({ color: 0x1e344d, roughness: 0.65, metalness: 0.2 });
    const metalMat = new THREE.MeshStandardMaterial({ color: 0xdbe6f2, roughness: 0.32, metalness: 0.48 });
    const darkCavityMat = new THREE.MeshStandardMaterial({ color: 0x18212b, roughness: 0.9 });
    const beltMat = new THREE.MeshStandardMaterial({ color: 0x2f3842, roughness: 0.85 });
    const panelMat = new THREE.MeshStandardMaterial({ color: 0xedf4fa, roughness: 0.45 });

    // Base robusta fixa com pés arredondados
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.22, 2.02), navyMat);
    plinth.position.y = 0.11;
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    this.root.add(plinth);

    const footGeo = new THREE.CylinderGeometry(0.16, 0.19, 0.16, 10);
    [
      [-0.92, -0.84],
      [0.92, -0.84],
      [-0.92, 0.84],
      [0.92, 0.84],
    ].forEach(([fx, fz]) => {
      const foot = new THREE.Mesh(footGeo, navyMat);
      foot.position.set(fx, 0.08, fz);
      this.root.add(foot);
    });

    // Corpo principal arredondado (pulsa levemente ao empacotar)
    this.bodyGroup = new THREE.Group();
    this.root.add(this.bodyGroup);

    // Núcleo + 4 cantos cilíndricos suaves (elimina aspecto de bloco quadrado)
    const coreA = new THREE.Mesh(new THREE.BoxGeometry(1.76, 1.24, 2.04), blueMain);
    coreA.position.y = 0.84;
    coreA.castShadow = true;
    coreA.receiveShadow = true;
    this.bodyGroup.add(coreA);

    const coreB = new THREE.Mesh(new THREE.BoxGeometry(2.24, 1.24, 1.56), blueMain);
    coreB.position.y = 0.84;
    coreB.castShadow = true;
    coreB.receiveShadow = true;
    this.bodyGroup.add(coreB);

    const cornerGeo = new THREE.CylinderGeometry(0.24, 0.24, 1.24, 14);
    [
      [-0.88, -0.78],
      [0.88, -0.78],
      [-0.88, 0.78],
      [0.88, 0.78],
    ].forEach(([cx, cz]) => {
      const corner = new THREE.Mesh(cornerGeo, blueMain);
      corner.position.set(cx, 0.84, cz);
      corner.castShadow = true;
      corner.receiveShadow = true;
      this.bodyGroup.add(corner);
    });

    // Faixa metálica decorativa na cintura
    const trimBand = new THREE.Mesh(new THREE.BoxGeometry(2.28, 0.1, 1.62), metalMat);
    trimBand.position.y = 0.86;
    this.bodyGroup.add(trimBand);

    // Tampa superior arredondada
    const topDeck = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.18, 1.72), blueDark);
    topDeck.position.y = 1.54;
    topDeck.castShadow = true;
    this.bodyGroup.add(topDeck);

    const topDome = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.8, 0.22, 18), blueMain);
    topDome.position.set(-0.22, 1.72, -0.1);
    topDome.castShadow = true;
    this.bodyGroup.add(topDome);

    // Funil de entrada metálico encaixado firmemente na lateral direita (sem disco solto)
    const chuteCollar = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 0.62), blueDark);
    chuteCollar.position.set(1.12, 1.12, 0);
    chuteCollar.castShadow = true;
    this.bodyGroup.add(chuteCollar);

    const chuteNeck = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.34, 16), metalMat);
    chuteNeck.position.set(1.24, 1.38, 0);
    chuteNeck.castShadow = true;
    this.bodyGroup.add(chuteNeck);

    const hopper = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.28, 0.42, 18), metalMat);
    hopper.position.set(1.24, 1.68, 0);
    hopper.castShadow = true;
    this.bodyGroup.add(hopper);

    // Abertura escura interna do funil
    const hopperMouth = new THREE.Mesh(
      new THREE.CylinderGeometry(0.47, 0.24, 0.06, 18),
      darkCavityMat
    );
    hopperMouth.position.set(1.24, 1.88, 0);
    this.bodyGroup.add(hopperMouth);

    // Painel frontal esquerdo com botão/luz indicadora vermelha discreta
    const controlPlate = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.42, 0.08), panelMat);
    controlPlate.position.set(-0.62, 1.16, 1.03);
    this.bodyGroup.add(controlPlate);

    const redBtnBase = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.12, 0.06, 14), navyMat);
    redBtnBase.rotation.x = Math.PI / 2;
    redBtnBase.position.set(-0.74, 1.16, 1.08);
    this.bodyGroup.add(redBtnBase);

    this.redLightMat = new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: 0xdc2626,
      emissiveIntensity: 0.45,
      roughness: 0.25,
    });
    const redButton = new THREE.Mesh(new THREE.SphereGeometry(0.085, 12, 10), this.redLightMat);
    redButton.scale.set(1, 1, 0.65);
    redButton.position.set(-0.74, 1.16, 1.11);
    this.bodyGroup.add(redButton);

    // Luz de status verde no topo do domo
    this.statusLightMat = new THREE.MeshStandardMaterial({
      color: 0x4ade80,
      emissive: 0x22c55e,
      emissiveIntensity: 0.4,
      roughness: 0.25,
    });
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 10), this.statusLightMat);
    beacon.position.set(-0.22, 1.9, -0.1);
    this.bodyGroup.add(beacon);

    // Esteira de saída integrada indo da abertura frontal até a borda das caixas de ovos
    const exitHood = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.66, 0.28), blueDark);
    exitHood.position.set(0, 0.66, 1.02);
    exitHood.castShadow = true;
    this.root.add(exitHood);

    const exitOpening = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.48, 0.14), darkCavityMat);
    exitOpening.position.set(0, 0.62, 1.12);
    this.root.add(exitOpening);

    const conveyorFrame = new THREE.Mesh(new THREE.BoxGeometry(1.14, 0.22, 1.38), blueDark);
    conveyorFrame.position.set(0, 0.28, 1.66);
    conveyorFrame.castShadow = true;
    conveyorFrame.receiveShadow = true;
    this.root.add(conveyorFrame);

    const conveyorBelt = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.08, 1.32), beltMat);
    conveyorBelt.position.set(0, 0.41, 1.66);
    conveyorBelt.receiveShadow = true;
    this.root.add(conveyorBelt);

    // Roletes metálicos ao longo da esteira (geometria compartilhada, sem castShadow em detalhe pequeno)
    this.rollers = [];
    const rollerGeo = new THREE.CylinderGeometry(0.055, 0.055, 0.94, 8);
    for (let i = 0; i < 5; i++) {
      const roller = new THREE.Mesh(rollerGeo, metalMat);
      roller.rotation.z = Math.PI / 2;
      roller.position.set(0, 0.42, 1.14 + i * 0.26);
      this.root.add(roller);
      this.rollers.push(roller);
    }

    const exitRamp = new THREE.Mesh(new THREE.BoxGeometry(1.04, 0.08, 0.46), metalMat);
    exitRamp.position.set(0, 0.24, 2.46);
    exitRamp.rotation.x = 0.52;
    exitRamp.receiveShadow = true;
    this.root.add(exitRamp);

    // Zona tracejada de entrada (Ovos)
    this.inputZone = createDashedZoneMesh(2.35, 2.35, '#38bdf8', '🥚');
    this.inputZone.position.set(this.inputCenter.x, 0.035, this.inputCenter.z);
    this.scene.add(this.inputZone);

    // Zona tracejada de saída (Caixas prontas)
    this.outputZone = createDashedZoneMesh(2.45, 2.45, '#4ade80', '📦');
    this.outputZone.position.set(this.outputCenter.x, 0.035, this.outputCenter.z);
    this.scene.add(this.outputZone);

    // Contador/barra discreta acima da máquina mostrando progresso (ex: 2/4 ovos)
    this.badgeCanvas = document.createElement('canvas');
    this.badgeCanvas.width = 256;
    this.badgeCanvas.height = 112;
    this.badgeCtx = this.badgeCanvas.getContext('2d');
    this.badgeTex = new THREE.CanvasTexture(this.badgeCanvas);
    this.badgeTex.colorSpace = THREE.SRGBColorSpace;

    this.badgeSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: this.badgeTex, transparent: true, depthTest: false })
    );
    this.badgeSprite.scale.set(1.85, 0.82, 1);
    this.badgeSprite.position.set(0, 2.62, 0);
    this.badgeSprite.renderOrder = 10;
    this.root.add(this.badgeSprite);

    this._refreshProgressBadge(0);
  }

  _refreshProgressBadge(processRatio = 0) {
    const req = CONFIG.PHASE1.packer.eggsPerCrate;
    const shown = Math.min(req, this.bufferedEggs);
    const quantProc = Math.round(processRatio * 12);
    const key = `${shown}:${req}:${quantProc}:${this.starLevel}`;
    if (key === this.lastBadgeKey) return;
    this.lastBadgeKey = key;

    drawPackerProgressCanvas(this.badgeCtx, shown, req, processRatio, '🥚', this.starLevel);
    this.badgeTex.needsUpdate = true;
  }

  _spawnOutputCrate(quality = 'common') {
    const idx = this.outputCrates.length;
    const col = idx % 2;
    const row = Math.floor(idx / 2) % 2;
    const layer = Math.floor(idx / 4);

    const mesh = this.assets.instantiate('egg_crate');
    attachQualityGlow(mesh, quality);
    const targetPos = new THREE.Vector3(
      this.outputCenter.x + (col === 0 ? -0.46 : 0.46),
      0.02 + layer * 0.42,
      this.outputCenter.z + (row === 0 ? -0.38 : 0.38)
    );
    mesh.position.copy(targetPos);
    this.scene.add(mesh);
    this.outputCrates.push({ mesh, quality });
    return targetPos;
  }

  update(dt, { player, hud, sound, flights, particles, camera }) {
    const cfg = CONFIG.PHASE1.packer;
    if (this.inputCooldown > 0) this.inputCooldown -= dt;
    if (this.outputCooldown > 0) this.outputCooldown -= dt;
    if (this.smokeCooldown > 0) this.smokeCooldown -= dt;

    // 1. Entrada: puxa ovos da pilha do jogador quando ele está na zona tracejada
    const distIn = Math.hypot(
      player.position.x - this.inputCenter.x,
      player.position.z - this.inputCenter.z
    );

    if (distIn < 1.55 && this.inputCooldown <= 0 && player.hasItemType('egg')) {
      const popped = player.popItemOfType('egg');
      if (popped) {
        this.inputCooldown = CONFIG.PHASE1.transferInterval;
        sound.playDrop();
        const funnelPos = this.position.clone().add(new THREE.Vector3(1.24, 1.88, 0));
        flights.spawn({
          mesh: popped.mesh,
          from: popped.worldPos,
          to: funnelPos,
          duration: 0.25,
          arcHeight: 1.2,
          onArrive: () => {
            this.bufferedEggs += 1;
            this._refreshProgressBadge(0);
          },
        });
      }
    }

    // 2. Processamento: transforma ovos em caixas de ovos prontas na saída
    const canProduce =
      this.bufferedEggs >= cfg.eggsPerCrate &&
      this.outputCrates.length < this.maxOutputCrates;

    if (canProduce) {
      const effectiveDuration = cfg.processDuration / this.speedMult;
      this.processTimer += dt;
      this._refreshProgressBadge(this.processTimer / effectiveDuration);
      this.workPulse += dt * 16;
      const squash = 1 + Math.sin(this.workPulse) * 0.045;
      this.bodyGroup.scale.set(1 / Math.sqrt(squash), squash, 1 / Math.sqrt(squash));
      this.statusLightMat.emissiveIntensity = 1.2;
      if (this.redLightMat) {
        this.redLightMat.emissiveIntensity = 0.65 + Math.sin(this.workPulse * 0.8) * 0.45;
      }
      if (this.rollers) {
        for (const r of this.rollers) r.rotation.x += dt * 7;
      }
      if (particles && this.smokeCooldown <= 0) {
        this.smokeCooldown = 0.42;
        particles.spawnSmokePuff(this.position.clone().add(new THREE.Vector3(-0.22, 1.92, -0.1)));
      }

      if (this.processTimer >= effectiveDuration) {
        this.processTimer = 0;
        this.bufferedEggs -= cfg.eggsPerCrate;
        this._refreshProgressBadge(0);
        const crateQuality = rollItemQuality(hud.level + (this.starLevel - 1), 0);
        const crateMesh = this.assets.instantiate('egg_crate');
        attachQualityGlow(crateMesh, crateQuality);
        const beltPos = this.position.clone().add(new THREE.Vector3(0, 0.52, 2.2));
        const destPos = this._spawnOutputCrate(crateQuality);
        // O último item recém-criado fica invisível até o voo terminar
        const spawnedSlot = this.outputCrates[this.outputCrates.length - 1];
        spawnedSlot.mesh.visible = false;

        flights.spawn({
          mesh: crateMesh,
          from: beltPos,
          to: destPos,
          duration: 0.26,
          arcHeight: 0.9,
          onArrive: () => {
            if (spawnedSlot.mesh) spawnedSlot.mesh.visible = true;
          },
        });
      }
    } else {
      this.bodyGroup.scale.lerp(new THREE.Vector3(1, 1, 1), 1 - Math.exp(-10 * dt));
      this.statusLightMat.emissiveIntensity = 0.25;
      if (this.redLightMat) {
        this.redLightMat.emissiveIntensity = 0.35;
      }
      this._refreshProgressBadge(0);
    }

    // 3. Saída: jogador recolhe magneticamente as caixas prontas
    const distOut = Math.hypot(
      player.position.x - this.outputCenter.x,
      player.position.z - this.outputCenter.z
    );

    if (distOut < player.magnetRadius && this.outputCooldown <= 0 && this.outputCrates.length > 0) {
      const topSlot = this.outputCrates[this.outputCrates.length - 1];
      if (!topSlot.mesh.visible) return;

      if (player.reserveSlot()) {
        this.outputCooldown = CONFIG.PHASE1.transferInterval;
        this.outputCrates.pop();
        const from = topSlot.mesh.position.clone();
        this.scene.remove(topSlot.mesh);

        flights.spawn({
          mesh: topSlot.mesh,
          from,
          to: () => player.getNextStackWorldPos(),
          duration: 0.25,
          arcHeight: 1.35,
          onArrive: () => {
            player.commitCarriedItem('egg_crate', topSlot.quality || 'common');
            sound.playPickup(player.carryStack.length);
          },
        });
      } else {
        player.notifyFull(hud, camera);
      }
    }
  }
  canAcceptEggs() {
    return this.bufferedEggs < CONFIG.PHASE1.packer.eggsPerCrate * (2 + this.starLevel);
  }

  acceptEggFromHelper(fromPos, mesh, flights) {
    const funnelPos = this.position.clone().add(new THREE.Vector3(1.24, 1.88, 0));
    flights.spawn({
      mesh,
      from: fromPos,
      to: funnelPos,
      duration: 0.25,
      arcHeight: 1.15,
      onArrive: () => {
        this.bufferedEggs += 1;
        this._refreshProgressBadge(0);
      },
    });
  }

  hasReadyCrate() {
    return this.outputCrates.length > 0 && this.outputCrates[this.outputCrates.length - 1].mesh.visible;
  }

  takeCrateForHelper(targetPosFn, flights, onArrive) {
    if (!this.hasReadyCrate()) return false;
    const topSlot = this.outputCrates.pop();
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
}

/* ============================================================================
 * Balcão do Mercadinho + Fila de Clientes NPCs com Humor e Gorjetas
 * ============================================================================ */

const PRODUCT_ICONS = {
  egg_crate: '📦',
  milk_crate: '🧃',
  honey_jar: '🍯',
  cake: '🎂',
};

class CustomerNPC {
  constructor(assetManager, scene, { spawnPos, orders, maxPatience }) {
    this.assets = assetManager;
    this.scene = scene;
    // Suporta pedidos simples (1 item) e combinados (2 itens no endgame)
    this.orders = orders.map((o) => ({
      type: o.type,
      needed: o.needed,
      remaining: o.needed,
    }));
    this.maxPatience = maxPatience;
    this.patience = maxPatience;

    this.state = 'entering'; // entering | waiting | leaving_happy | leaving_angry
    this.speed = 3.1;
    this.targetPos = spawnPos.clone();
    this.facingAngle = -Math.PI / 2;
    this.hopPhase = Math.random() * Math.PI * 2;
    this.heldCrates = [];
    this.removeReady = false;

    this.root = new THREE.Group();
    this.root.position.copy(spawnPos);
    this.model = assetManager.instantiate('customer');
    this.root.add(this.model);

    // Balão 3D acima da cabeça mostrando pedido e barra de humor
    this.bubbleCanvas = document.createElement('canvas');
    this.bubbleCanvas.width = 256;
    this.bubbleCanvas.height = 160;
    this.bubbleCtx = this.bubbleCanvas.getContext('2d');
    this.bubbleTex = new THREE.CanvasTexture(this.bubbleCanvas);
    this.bubbleTex.colorSpace = THREE.SRGBColorSpace;

    this.bubbleSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: this.bubbleTex, transparent: true, depthTest: false })
    );
    this.bubbleSprite.scale.set(1.9, 1.18, 1);
    this.bubbleSprite.position.set(0, 2.55, 0);
    this.bubbleSprite.renderOrder = 10;
    this.root.add(this.bubbleSprite);

    this.bubbleRedrawTimer = 0;
    this.lastBubbleKey = '';
    this.refreshBubble();

    this.scene.add(this.root);
  }

  get patienceRatio() {
    return Math.max(0, this.patience / this.maxPatience);
  }

  get totalRemaining() {
    let sum = 0;
    for (let i = 0; i < this.orders.length; i++) sum += this.orders[i].remaining;
    return sum;
  }

  getOrderLabel() {
    const parts = [];
    for (let i = 0; i < this.orders.length; i++) {
      const o = this.orders[i];
      if (o.remaining > 0) {
        parts.push(`${PRODUCT_ICONS[o.type] || '📦'}x${o.remaining}`);
      }
    }
    return parts.join('  ');
  }

  refreshBubble() {
    const mode =
      this.state === 'leaving_angry'
        ? 'angry'
        : this.state === 'leaving_happy'
          ? 'happy'
          : 'waiting';
    const quantPatience = Math.round(this.patienceRatio * 16);
    const label = this.getOrderLabel();
    const key = `${mode}:${label}:${quantPatience}`;
    if (key === this.lastBubbleKey) return;
    this.lastBubbleKey = key;

    drawOrderBubbleCanvas(this.bubbleCtx, label, this.patienceRatio, mode);
    this.bubbleTex.needsUpdate = true;
  }

  addHeldCrate(type = 'egg_crate') {
    const mesh = this.assets.instantiate(type);
    mesh.scale.multiplyScalar(type === 'honey_jar' ? 0.85 : 0.7);
    mesh.position.set(0, 0.72 + this.heldCrates.length * 0.28, 0.44);
    this.model.add(mesh);
    this.heldCrates.push(mesh);
  }

  update(dt) {
    const dx = this.targetPos.x - this.root.position.x;
    const dz = this.targetPos.z - this.root.position.z;
    const dist = Math.hypot(dx, dz);

    if (dist > 0.14) {
      const step = Math.min(dist, this.speed * dt);
      this.root.position.x += (dx / dist) * step;
      this.root.position.z += (dz / dist) * step;

      const angle = Math.atan2(dx, dz);
      this.facingAngle = lerpAngle(this.facingAngle, angle, 1 - Math.exp(-10 * dt));
      this.model.rotation.y = this.facingAngle;

      this.hopPhase += dt * 11;
      this.model.position.y = Math.abs(Math.sin(this.hopPhase)) * 0.12;
    } else {
      this.model.position.y = 0;
      if (this.state === 'entering') {
        this.state = 'waiting';
      } else if (this.state === 'waiting') {
        // Olha para o balcão (lado oeste: -X)
        this.facingAngle = lerpAngle(this.facingAngle, -Math.PI / 2, 1 - Math.exp(-8 * dt));
        this.model.rotation.y = this.facingAngle;
      } else if (this.state === 'leaving_happy' || this.state === 'leaving_angry') {
        this.removeReady = true;
      }
    }

    if (this.state === 'waiting') {
      this.patience = Math.max(0, this.patience - dt);
      this.bubbleRedrawTimer += dt;
      if (this.bubbleRedrawTimer >= 0.15) {
        this.bubbleRedrawTimer = 0;
        this.refreshBubble();
      }
    }
  }

  dispose() {
    this.scene.remove(this.root);
    this.bubbleTex.dispose();
    this.bubbleSprite.material.dispose();
  }
}

export class MarketCounter {
  constructor(assetManager, scene) {
    this.assets = assetManager;
    this.scene = scene;
    const cfg = CONFIG.PHASE1.market;

    this.position = new THREE.Vector3(cfg.position.x, 0, cfg.position.z);
    this.dropCenter = new THREE.Vector3(
      cfg.position.x + cfg.dropOffset.x,
      0,
      cfg.position.z + cfg.dropOffset.z
    );
    this.registerCenter = new THREE.Vector3(
      cfg.position.x + cfg.registerOffset.x,
      0,
      cfg.position.z + cfg.registerOffset.z
    );
    this.cashCenter = new THREE.Vector3(
      cfg.position.x + cfg.cashOffset.x,
      0,
      cfg.position.z + cfg.cashOffset.z
    );
    this.milkShelfPos = new THREE.Vector3(cfg.milkShelfPos.x, 0, cfg.milkShelfPos.z);
    this.milkDropCenter = new THREE.Vector3(
      cfg.milkShelfPos.x + cfg.milkDropOffset.x,
      0,
      cfg.milkShelfPos.z + cfg.milkDropOffset.z
    );
    this.honeyShelfPos = new THREE.Vector3(cfg.honeyShelfPos.x, 0, cfg.honeyShelfPos.z);
    this.honeyDropCenter = new THREE.Vector3(
      cfg.honeyShelfPos.x + cfg.honeyDropOffset.x,
      0,
      cfg.honeyShelfPos.z + cfg.honeyDropOffset.z
    );
    this.cakeShelfPos = new THREE.Vector3(cfg.cakeShelfPos.x, 0, cfg.cakeShelfPos.z);
    this.cakeDropCenter = new THREE.Vector3(
      cfg.cakeShelfPos.x + cfg.cakeDropOffset.x,
      0,
      cfg.cakeShelfPos.z + cfg.cakeDropOffset.z
    );

    // Estoques 100% independentes por produto (uma prateleira cheia nunca bloqueia outra!)
    this.shelves = {
      egg_crate: [],
      milk_crate: [],
      honey_jar: [],
      cake: [],
    };
    this.unlockedProducts = ['egg_crate'];
    this.cashPiles = [];
    this.queue = [];
    this.leavingCustomers = [];

    this.dropCooldown = 0;
    this.serveCooldown = 0;
    this.cashCooldown = 0;
    this.spawnTimer = 1.6;
    this.hasCashier = false;
    this.sellValueMult = 1.0;
    this.farmLevel = 1;
    this.shelfStarLevel = 1;
    this.maxShelfPerProduct = cfg.maxShelfPerProduct;
    this.productValueMults = {
      egg_crate: 1.0,
      milk_crate: 1.0,
      honey_jar: 1.0,
      cake: 1.0,
    };

    this._buildVisuals();
  }

  setFarmLevel(level) {
    this.farmLevel = Math.max(1, Math.floor(level || 1));
  }

  get shelfCrates() {
    return this.shelves.egg_crate;
  }

  unlockProduct(productType) {
    if (!this.unlockedProducts.includes(productType)) {
      this.unlockedProducts.push(productType);
    }
    if (productType === 'milk_crate') {
      if (this.milkShelfGroup) this.milkShelfGroup.visible = true;
      if (this.milkDropZone) this.milkDropZone.visible = true;
    } else if (productType === 'honey_jar') {
      if (this.honeyShelfGroup) this.honeyShelfGroup.visible = true;
      if (this.honeyDropZone) this.honeyDropZone.visible = true;
    } else if (productType === 'cake') {
      if (this.cakeShelfGroup) this.cakeShelfGroup.visible = true;
      if (this.cakeDropZone) this.cakeDropZone.visible = true;
    }
  }

  _getCustomerScaling() {
    const S = CONFIG.CUSTOMER_SCALING;
    const lvl = this.farmLevel;
    const patience = Math.max(S.minPatienceSec, S.basePatienceSec - (lvl - 1) * S.patienceDecayPerLevel);
    const spawnInterval = Math.max(
      S.minSpawnIntervalSec,
      S.baseSpawnIntervalSec - (lvl - 1) * S.spawnSpeedupPerLevel
    );
    let tier = S.tiers[0];
    for (let i = 0; i < S.tiers.length; i++) {
      if (lvl >= S.tiers[i].minLevel) tier = S.tiers[i];
    }
    return { patience, spawnInterval, tier };
  }

  getUnitPrice(productType, quality = 'common', seasonalMult = 1.0) {
    const cfg = CONFIG.PHASE1.market;
    let base = cfg.cratePrice;
    if (productType === 'milk_crate') base = cfg.milkCratePrice;
    else if (productType === 'honey_jar') base = cfg.honeyJarPrice;
    else if (productType === 'cake') base = cfg.cakePrice;
    const stationMult = this.productValueMults[productType] || 1.0;
    const qualityMult = getQualityMultiplier(quality);
    return Math.round(base * this.sellValueMult * stationMult * qualityMult * seasonalMult);
  }

  setCashierActive(active) {
    this.hasCashier = Boolean(active);
  }

  applyUpgrades(stats) {
    const st = stats.stationLevels || {};
    const mLvl = Math.max(1, st.marketShelves || 1);
    const findSt = (id) => CONFIG.STATION_UPGRADES.stations.find((s) => s.id === id);

    this.shelfStarLevel = mLvl;
    this.maxShelfPerProduct =
      CONFIG.PHASE1.market.maxShelfPerProduct + (mLvl - 1) * (findSt('marketShelves')?.capacityPerLevel || 4);
    const marketMult = 1 + (mLvl - 1) * (findSt('marketShelves')?.valuePerLevel || 0.12);
    this.sellValueMult = stats.sellValueMult * marketMult;

    this.productValueMults.egg_crate =
      1 + ((st.packer || 1) - 1) * (findSt('packer')?.valuePerLevel || 0.15);
    this.productValueMults.milk_crate =
      1 + ((st.milkBottler || 1) - 1) * (findSt('milkBottler')?.valuePerLevel || 0.15);
    this.productValueMults.cake =
      1 + ((st.bakeryOven || 1) - 1) * (findSt('bakeryOven')?.valuePerLevel || 0.18);

    this._refreshMarketStars();
  }

  _refreshMarketStars() {
    if (!this.marketStarSprite) return;
    if (this.shelfStarLevel <= 1) {
      this.marketStarSprite.visible = false;
      return;
    }
    this.marketStarSprite.visible = true;
    const ctx = this.marketStarCtx;
    ctx.clearRect(0, 0, 220, 64);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.roundRect(8, 8, 204, 48, 20);
    ctx.fill();
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '700 28px Fredoka, sans-serif';
    ctx.fillStyle = '#f59e0b';
    ctx.fillText('★'.repeat(Math.min(5, this.shelfStarLevel)), 110, 33);
    this.marketStarTex.needsUpdate = true;
  }

  canAcceptCrate(type = 'egg_crate') {
    if (!this.unlockedProducts.includes(type)) return false;
    const shelf = this.shelves[type];
    return Boolean(shelf) && shelf.length < this.maxShelfPerProduct;
  }

  getDropCenterForType(type) {
    if (type === 'milk_crate') return this.milkDropCenter;
    if (type === 'honey_jar') return this.honeyDropCenter;
    if (type === 'cake') return this.cakeDropCenter;
    return this.dropCenter;
  }

  _getSlotPosForType(type, index) {
    const col = index % 2;
    const row = Math.floor(index / 2) % 2;
    const layer = Math.floor(index / 4);
    if (type === 'milk_crate') {
      return new THREE.Vector3(
        this.milkShelfPos.x + (col === 0 ? -0.34 : 0.34),
        1.14 + layer * 0.4,
        this.milkShelfPos.z + (row === 0 ? -0.45 : 0.45)
      );
    }
    if (type === 'honey_jar') {
      return new THREE.Vector3(
        this.honeyShelfPos.x + (col === 0 ? -0.34 : 0.34),
        1.14 + layer * 0.36,
        this.honeyShelfPos.z + (row === 0 ? -0.4 : 0.4)
      );
    }
    if (type === 'cake') {
      return new THREE.Vector3(
        this.cakeShelfPos.x + (col === 0 ? -0.38 : 0.38),
        1.14 + layer * 0.4,
        this.cakeShelfPos.z + (row === 0 ? -0.4 : 0.4)
      );
    }
    return this._getShelfSlotPos(index);
  }

  acceptCrateFromHelper(fromPos, mesh, flights, type = 'egg_crate', quality = 'common') {
    if (!this.canAcceptCrate(type)) return false;
    const shelf = this.shelves[type];
    const dest = this._getSlotPosForType(type, shelf.length);
    const slotObj = { type, quality, mesh, ready: false };
    shelf.push(slotObj);

    flights.spawn({
      mesh,
      from: fromPos,
      to: dest,
      duration: 0.24,
      arcHeight: 1.2,
      onArrive: () => {
        mesh.position.copy(dest);
        mesh.rotation.set(0, 0, 0);
        this.scene.add(mesh);
        slotObj.ready = true;
      },
    });
    return true;
  }

  _buildVisuals() {
    const group = new THREE.Group();
    group.position.copy(this.position);
    this.scene.add(group);

    const woodLight = new THREE.MeshStandardMaterial({ color: 0xc98b4b, roughness: 0.8 });
    const woodDark = new THREE.MeshStandardMaterial({ color: 0x8f592a, roughness: 0.85 });
    const awningRed = new THREE.MeshStandardMaterial({ color: 0xe84c3d, roughness: 0.65 });
    const awningWhite = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.65 });

    // Base do balcão aberto de madeira (totalmente legível de cima/diagonal)
    const counter = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.96, 3.6), woodLight);
    counter.position.y = 0.48;
    counter.castShadow = true;
    counter.receiveShadow = true;
    group.add(counter);

    // Friso decorativo na frente do balcão (lado dos clientes)
    const frontTrim = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.16, 3.66), woodDark);
    frontTrim.position.set(0.76, 0.86, 0);
    group.add(frontTrim);

    // Tampo de madeira aberto onde as bandejas/caixas ficam totalmente visíveis
    const counterTop = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.12, 3.78), woodDark);
    counterTop.position.y = 1.02;
    counterTop.castShadow = true;
    counterTop.receiveShadow = true;
    group.add(counterTop);

    // Pequena placa lateral/traseira na borda norte (fora da linha de visão da câmera)
    const signPost = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 2.25, 10), woodDark);
    signPost.position.set(-0.58, 1.12, -1.78);
    signPost.castShadow = true;
    group.add(signPost);

    const signBoard = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.48, 0.12), awningRed);
    signBoard.position.set(-0.08, 2.02, -1.78);
    signBoard.castShadow = true;
    group.add(signBoard);

    const signStripe = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.14, 0.14), awningWhite);
    signStripe.position.set(-0.08, 2.02, -1.78);
    group.add(signStripe);

    // Indicador de estrelas do Mercadinho acima da placa (visível a partir de 2★)
    this.marketStarCanvas = document.createElement('canvas');
    this.marketStarCanvas.width = 220;
    this.marketStarCanvas.height = 64;
    this.marketStarCtx = this.marketStarCanvas.getContext('2d');
    this.marketStarTex = new THREE.CanvasTexture(this.marketStarCanvas);
    this.marketStarTex.colorSpace = THREE.SRGBColorSpace;
    this.marketStarSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: this.marketStarTex, transparent: true, depthTest: false })
    );
    this.marketStarSprite.scale.set(1.65, 0.48, 1);
    this.marketStarSprite.position.set(-0.08, 2.62, -1.78);
    this.marketStarSprite.visible = false;
    this.marketStarSprite.renderOrder = 10;
    group.add(this.marketStarSprite);

    // Zona tracejada de entrega do jogador (Estoque Prateleira 1 — NÃO vende diretamente)
    const dropZone = createDashedZoneMesh(2.2, 2.4, '#fbbf24', '📦');
    dropZone.position.set(this.dropCenter.x, 0.035, this.dropCenter.z);
    this.scene.add(dropZone);

    // Zona tracejada do Caixa / Atendimento (Jogador ou Ajudante Caixa atende a fila aqui)
    const registerZone = createDashedZoneMesh(2.0, 2.0, '#ffffff', '🧾');
    registerZone.position.set(this.registerCenter.x, 0.035, this.registerCenter.z);
    this.scene.add(registerZone);

    // Zona tracejada de dinheiro (Notas verdes)
    const cashZone = createDashedZoneMesh(2.2, 2.2, '#4ade80', '💵');
    cashZone.position.set(this.cashCenter.x, 0.035, this.cashCenter.z);
    this.scene.add(cashZone);

    // Prateleira 2 independente (Leite — visível ao liberar Fase 3)
    const buildExtraShelf = (pos, accentColor, lengthZ) => {
      const grp = new THREE.Group();
      grp.position.copy(pos);
      const b = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.96, lengthZ), woodLight);
      b.position.y = 0.48;
      b.castShadow = true;
      b.receiveShadow = true;
      grp.add(b);
      const t = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.12, lengthZ + 0.14), woodDark);
      t.position.y = 1.02;
      t.castShadow = true;
      t.receiveShadow = true;
      grp.add(t);
      const acc = new THREE.Mesh(
        new THREE.BoxGeometry(0.08, 0.16, lengthZ + 0.04),
        new THREE.MeshStandardMaterial({ color: accentColor, roughness: 0.6 })
      );
      acc.position.set(0.75, 0.86, 0);
      grp.add(acc);
      grp.visible = false;
      this.scene.add(grp);
      return grp;
    };

    this.milkShelfGroup = buildExtraShelf(this.milkShelfPos, 0x38bdf8, 1.9);
    this.milkDropZone = createDashedZoneMesh(2.0, 1.9, '#38bdf8', '🧃');
    this.milkDropZone.position.set(this.milkDropCenter.x, 0.035, this.milkDropCenter.z);
    this.milkDropZone.visible = false;
    this.scene.add(this.milkDropZone);

    // Prateleira 3 independente (Mel — visível ao liberar Fase 4)
    this.honeyShelfGroup = buildExtraShelf(this.honeyShelfPos, 0xf59e0b, 1.75);
    this.honeyDropZone = createDashedZoneMesh(2.0, 1.8, '#f59e0b', '🍯');
    this.honeyDropZone.position.set(this.honeyDropCenter.x, 0.035, this.honeyDropCenter.z);
    this.honeyDropZone.visible = false;
    this.scene.add(this.honeyDropZone);

    // Prateleira VIP dedicada para Bolos de Mel (visível ao liberar Padaria)
    this.cakeShelfGroup = buildExtraShelf(this.cakeShelfPos, 0xec4899, 1.85);
    this.cakeDropZone = createDashedZoneMesh(2.0, 1.9, '#ec4899', '🎂 VIP');
    this.cakeDropZone.position.set(this.cakeDropCenter.x, 0.035, this.cakeDropCenter.z);
    this.cakeDropZone.visible = false;
    this.scene.add(this.cakeDropZone);
  }

  _getShelfSlotPos(index) {
    const col = index % 2;
    const row = Math.floor(index / 2) % 3;
    const layer = Math.floor(index / 6);
    return new THREE.Vector3(
      this.position.x + (col === 0 ? -0.34 : 0.34),
      1.14 + layer * 0.4,
      this.position.z + (row - 1) * 1.05
    );
  }

  _spawnCashStack(value) {
    // Limite máximo de notas soltas no chão: agrupa o valor na pilha do topo se passar de 18
    if (this.cashPiles.length >= 18) {
      const topPile = this.cashPiles[this.cashPiles.length - 1];
      topPile.value += value;
      return topPile.mesh.position.clone();
    }

    const idx = this.cashPiles.length;
    const col = idx % 3;
    const row = Math.floor(idx / 3) % 3;
    const layer = Math.floor(idx / 9);

    const mesh = this.assets.instantiate('cash');
    const pos = new THREE.Vector3(
      this.cashCenter.x + (col - 1) * 0.52,
      0.03 + layer * 0.22,
      this.cashCenter.z + (row - 1) * 0.48
    );
    mesh.position.copy(pos);
    mesh.rotation.y = (Math.random() - 0.5) * 0.3;
    this.scene.add(mesh);
    this.cashPiles.push({ mesh, value });
    return pos;
  }

  _getQueueSlotPos(index) {
    return new THREE.Vector3(this.position.x + 2.35 + index * 1.55, 0, this.position.z);
  }

  _syncQueueTargets() {
    for (let i = 0; i < this.queue.length; i++) {
      this.queue[i].targetPos.copy(this._getQueueSlotPos(i));
    }
  }

  _getShelfStockCount(productType) {
    const shelf = this.shelves[productType];
    return shelf ? shelf.length : 0;
  }

  _computeProductWeight(productType, hasAnyStockedProduct) {
    const S = CONFIG.CUSTOMER_SCALING;
    const base = S.productBaseWeights?.[productType] ?? 1.0;
    const stock = this._getShelfStockCount(productType);
    const maxStock = Math.max(1, this.maxShelfPerProduct);

    if (stock <= 0) {
      return hasAnyStockedProduct ? base * (S.emptyShelfWeightFactor ?? 0.08) : base;
    }

    const ratio = Math.min(1, stock / maxStock);
    return base * (1 + (S.stockWeightBoost ?? 1.5) * ratio);
  }

  _pickWeightedProduct(candidates, hasAnyStockedProduct) {
    if (!candidates || candidates.length === 0) return 'egg_crate';
    if (candidates.length === 1) return candidates[0];

    let totalWeight = 0;
    const weights = new Array(candidates.length);
    for (let i = 0; i < candidates.length; i++) {
      const w = Math.max(0.0001, this._computeProductWeight(candidates[i], hasAnyStockedProduct));
      weights[i] = w;
      totalWeight += w;
    }

    let roll = Math.random() * totalWeight;
    for (let i = 0; i < candidates.length; i++) {
      roll -= weights[i];
      if (roll <= 0) return candidates[i];
    }
    return candidates[candidates.length - 1];
  }

  _spawnCustomer() {
    const cfg = CONFIG.PHASE1.market;
    const { patience, tier } = this._getCustomerScaling();
    const totalQty =
      tier.minQty + Math.floor(Math.random() * (tier.maxQty - tier.minQty + 1));

    const stockedProducts = this.unlockedProducts.filter(
      (t) => this._getShelfStockCount(t) > 0
    );
    const hasAnyStocked = stockedProducts.length > 0;

    const orders = [];
    const canCombo =
      this.unlockedProducts.length >= 2 &&
      totalQty >= 2 &&
      Math.random() < tier.comboChance &&
      (!hasAnyStocked || stockedProducts.length >= 2);

    if (canCombo) {
      const comboPool =
        stockedProducts.length >= 2 ? [...stockedProducts] : [...this.unlockedProducts];
      const typeA = this._pickWeightedProduct(comboPool, hasAnyStocked);
      const idxA = comboPool.indexOf(typeA);
      if (idxA !== -1) comboPool.splice(idxA, 1);
      const typeB = this._pickWeightedProduct(comboPool, hasAnyStocked);
      const qtyA = Math.max(1, Math.floor(totalQty / 2));
      const qtyB = Math.max(1, totalQty - qtyA);
      orders.push({ type: typeA, needed: qtyA });
      orders.push({ type: typeB, needed: qtyB });
    } else {
      const typeA = this._pickWeightedProduct(this.unlockedProducts, hasAnyStocked);
      orders.push({ type: typeA, needed: totalQty });
    }

    const customer = new CustomerNPC(this.assets, this.scene, {
      spawnPos: new THREE.Vector3(cfg.spawnPoint.x, 0, cfg.spawnPoint.z),
      orders,
      maxPatience: patience,
    });
    this.queue.push(customer);
    this._syncQueueTargets();
  }

  update(dt, { player, hud, sound, flights, particles, camera, worldCycle }) {
    const cfg = CONFIG.PHASE1.market;
    if (this.dropCooldown > 0) this.dropCooldown -= dt;
    if (this.serveCooldown > 0) this.serveCooldown -= dt;
    if (this.cashCooldown > 0) this.cashCooldown -= dt;

    // 1. Jogador entrega qualquer produto compatível nas prateleiras independentes
    // (Mesmo se uma prateleira estiver cheia, nunca bloqueia o descarregamento de outros itens da pilha!)
    if (this.dropCooldown <= 0) {
      const dropPairs = [
        { type: 'egg_crate', center: this.dropCenter },
        { type: 'milk_crate', center: this.milkDropCenter },
        { type: 'honey_jar', center: this.honeyDropCenter },
        { type: 'cake', center: this.cakeDropCenter },
      ];
      // Verifica se o jogador está perto de qualquer zona de entrega do Mercadinho
      const nearAnyDrop = dropPairs.some(
        (p) =>
          this.unlockedProducts.includes(p.type) &&
          Math.hypot(player.position.x - p.center.x, player.position.z - p.center.z) < 1.85
      );

      if (nearAnyDrop) {
        for (let i = 0; i < dropPairs.length; i++) {
          const { type } = dropPairs[i];
          if (this.canAcceptCrate(type) && player.hasItemType(type)) {
            const popped = player.popItemOfType(type);
            if (popped) {
              this.dropCooldown = CONFIG.PHASE1.transferInterval;
              sound.playDrop();
              this.acceptCrateFromHelper(popped.worldPos, popped.mesh, flights, type, popped.quality || 'common');
              break;
            }
          }
        }
      }
    }

    // 2. Spawn de novos clientes na fila (frequência dinâmica pelo Nível da Fazenda)
    if (this.queue.length < cfg.maxQueue) {
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0) {
        this.spawnTimer = this._getCustomerScaling().spawnInterval;
        this._spawnCustomer();
      }
    }

    // 3. Atualiza clientes na fila e verifica impaciência (Caixa reduz desgaste na frente da fila)
    for (let i = this.queue.length - 1; i >= 0; i--) {
      const c = this.queue[i];
      const patienceDt = this.hasCashier && i === 0 ? dt * 0.65 : dt;
      c.update(patienceDt);

      if (c.state === 'waiting' && c.patience <= 0) {
        c.state = 'leaving_angry';
        c.refreshBubble();
        c.targetPos.set(cfg.exitPoint.x, 0, cfg.exitPoint.z);
        this.queue.splice(i, 1);
        this.leavingCustomers.push(c);
        this._syncQueueTargets();
        sound.playAngry();
        hud.showFloatingText(
          c.root.position.clone().setY(2.2),
          camera,
          'Demorou! 😠',
          'angry'
        );
      }
    }

    // 4. Atendimento do cliente na frente da fila:
    // SÓ vende quando o JOGADOR estiver na zona do Caixa (🧾) ou o ajudante Caixa estiver contratado!
    const playerAtRegister =
      Math.hypot(
        player.position.x - this.registerCenter.x,
        player.position.z - this.registerCenter.z
      ) < 1.45;
    const canServeNow = this.hasCashier || playerAtRegister;

    const front = this.queue[0];
    if (
      canServeNow &&
      front &&
      front.state === 'waiting' &&
      this.serveCooldown <= 0 &&
      front.totalRemaining > 0
    ) {
      // Procura qualquer item do pedido (simples ou combinado) que tenha estoque pronto
      let servedOrder = null;
      let sourceShelf = null;
      let readyIdx = -1;

      for (let oi = 0; oi < front.orders.length; oi++) {
        const ord = front.orders[oi];
        if (ord.remaining <= 0) continue;
        const shelf = this.shelves[ord.type];
        if (!shelf) continue;
        const idx = shelf.findIndex((s) => s.ready);
        if (idx !== -1) {
          servedOrder = ord;
          sourceShelf = shelf;
          readyIdx = idx;
          break;
        }
      }

      if (readyIdx !== -1 && servedOrder && sourceShelf) {
        const [itemSlot] = sourceShelf.splice(readyIdx, 1);
        const from = itemSlot.mesh.position.clone();
        this.scene.remove(itemSlot.mesh);

        servedOrder.remaining -= 1;
        servedOrder.accumulatedPay =
          (servedOrder.accumulatedPay || 0) +
          this.getUnitPrice(
            servedOrder.type,
            itemSlot.quality || 'common',
            worldCycle ? worldCycle.getSeasonalSellMultiplier(servedOrder.type) : 1.0
          );
        front.refreshBubble();
        this.serveCooldown = this.hasCashier ? cfg.serveCooldownCashier : cfg.serveCooldownBase;
        sound.playPickup(2);

        const customerRef = front;
        const servedType = servedOrder.type;
        const isFinalCrate = customerRef.totalRemaining <= 0;

        flights.spawn({
          mesh: itemSlot.mesh,
          from,
          to: () => customerRef.root.position.clone().setY(1.1),
          duration: 0.24,
          arcHeight: 1.0,
          onArrive: () => {
            customerRef.addHeldCrate(servedType);
          },
        });

        if (isFinalCrate) {
          const isFast = customerRef.patienceRatio >= cfg.fastPatienceThreshold;
          let basePay = 0;
          let totalUnits = 0;
          for (let oi = 0; oi < customerRef.orders.length; oi++) {
            const ord = customerRef.orders[oi];
            basePay +=
              ord.accumulatedPay ||
              ord.needed *
                this.getUnitPrice(
                  ord.type,
                  'common',
                  worldCycle ? worldCycle.getSeasonalSellMultiplier(ord.type) : 1.0
                );
            totalUnits += ord.needed;
          }
          const tip = isFast ? Math.round(cfg.fastTipBonus * this.sellValueMult) : 0;

          // Gera pilhas de notas verdes proporcionais ao pedido
          const stackCount = Math.min(4, totalUnits);
          const perStackVal = Math.max(1, Math.round(basePay / stackCount));
          for (let k = 0; k < stackCount; k++) {
            const val = k === stackCount - 1 ? basePay - perStackVal * (stackCount - 1) : perStackVal;
            const billFlight = this.assets.instantiate('cash');
            const cashDest = this._spawnCashStack(val);
            const pileRef = this.cashPiles[this.cashPiles.length - 1];
            pileRef.mesh.visible = false;

            flights.spawn({
              mesh: billFlight,
              from: customerRef.root.position.clone().setY(1.2),
              to: cashDest,
              duration: 0.28 + k * 0.05,
              arcHeight: 1.4,
              onArrive: () => {
                if (pileRef.mesh) pileRef.mesh.visible = true;
              },
            });
          }

          if (tip > 0) {
            const tipFlight = this.assets.instantiate('cash');
            const tipDest = this._spawnCashStack(tip);
            const tipRef = this.cashPiles[this.cashPiles.length - 1];
            tipRef.mesh.visible = false;

            flights.spawn({
              mesh: tipFlight,
              from: customerRef.root.position.clone().setY(1.4),
              to: tipDest,
              duration: 0.34,
              arcHeight: 1.75,
              onArrive: () => {
                if (tipRef.mesh) tipRef.mesh.visible = true;
              },
            });

            sound.playTip();
            particles.spawnSparkles(customerRef.root.position, 0xffe047);
            hud.showFloatingText(
              customerRef.root.position.clone().setY(2.3),
              camera,
              `GORJETA! +$${tip}`,
              'tip'
            );
          } else {
            hud.showFloatingText(
              customerRef.root.position.clone().setY(2.1),
              camera,
              `+$${basePay}`,
              'cash'
            );
          }

          customerRef.state = 'leaving_happy';
          customerRef.refreshBubble();
          customerRef.targetPos.set(cfg.exitPoint.x, 0, cfg.exitPoint.z);
          this.queue.shift();
          this.leavingCustomers.push(customerRef);
          this._syncQueueTargets();
        }
      }
    }

    // 5. Atualiza clientes indo embora e remove ao chegar na saída
    for (let i = this.leavingCustomers.length - 1; i >= 0; i--) {
      const c = this.leavingCustomers[i];
      c.update(dt);
      if (c.removeReady) {
        c.dispose();
        this.leavingCustomers.splice(i, 1);
      }
    }

    // 6. Coleta magnética das pilhas de dinheiro no balcão/chão
    const distCash = Math.hypot(
      player.position.x - this.cashCenter.x,
      player.position.z - this.cashCenter.z
    );

    if (distCash < player.magnetRadius && this.cashCooldown <= 0 && this.cashPiles.length > 0) {
      const pile = this.cashPiles[this.cashPiles.length - 1];
      if (!pile.mesh.visible) return;

      this.cashPiles.pop();
      this.cashCooldown = 0.065;
      const from = pile.mesh.position.clone();
      this.scene.remove(pile.mesh);

      flights.spawn({
        mesh: pile.mesh,
        from,
        to: () => player.position.clone().setY(1.1),
        duration: 0.22,
        arcHeight: 1.1,
        onArrive: () => {
          hud.addMoney(pile.value);
          sound.playCash();
          particles.spawnCoinBurst(player.position, 4);
          player.triggerActionPop(0.14);
          hud.showFloatingText(
            player.position.clone().setY(2.15),
            camera,
            `+$${pile.value}`,
            'cash'
          );
        },
      });
    }
  }
}

/* ============================================================================
 * Automação por NPCs: Pads de Contratação e Ajudantes (Coletor, Repositor, Caixa)
 * ============================================================================ */

let WAITING_ICON_TEX = null;
function getWaitingIconTexture() {
  if (!WAITING_ICON_TEX) {
    WAITING_ICON_TEX = createWaitingIconTexture('⏳');
  }
  return WAITING_ICON_TEX;
}

export class HelperHirePad {
  constructor(assetManager, scene, helperCfg, onHired) {
    this.assets = assetManager;
    this.scene = scene;
    this.cfg = helperCfg;
    this.onHired = onHired;

    this.totalCost = helperCfg.cost;
    this.remainingCost = helperCfg.cost;
    this.hired = false;
    this.active = helperCfg.phase === 'phase1';
    this.position = new THREE.Vector3(helperCfg.padPos.x, 0, helperCfg.padPos.z);

    this.confirmTimer = 0;
    this.lastConfirmStep = -1;
    this.drainBillCooldown = 0;
    this.drainSoundCooldown = 0;

    this.canvas = document.createElement('canvas');
    this.canvas.width = 256;
    this.canvas.height = 256;
    this.ctx = this.canvas.getContext('2d');
    drawHelperHirePadCanvas(this.ctx, helperCfg.icon, helperCfg.label, this.remainingCost, 0);

    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;

    this.mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(1.9, 1.9),
      new THREE.MeshBasicMaterial({
        map: this.texture,
        transparent: true,
        depthWrite: false,
      })
    );
    this.mesh.rotation.x = -Math.PI / 2;
    this.mesh.position.set(this.position.x, 0.04, this.position.z);
    this.mesh.visible = this.active;
    this.scene.add(this.mesh);
  }

  activate() {
    this.active = true;
    if (!this.hired && this.mesh) {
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
    if (this.hired || !this.active) return;
    if (this.drainBillCooldown > 0) this.drainBillCooldown -= dt;
    if (this.drainSoundCooldown > 0) this.drainSoundCooldown -= dt;

    const dist = Math.hypot(
      player.position.x - this.position.x,
      player.position.z - this.position.z
    );

    if (dist < 1.35 && hud.money > 0 && this.remainingCost > 0) {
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

      const drainRate = Math.max(25, this.totalCost / 1.7);
      const spent = hud.spendMoney(Math.min(this.remainingCost, drainRate * dt));

      if (spent > 0) {
        this.remainingCost = Math.max(0, this.remainingCost - spent);
        this._refresh(0);

        const pulse = 1 + Math.sin(performance.now() * 0.022) * 0.06;
        this.mesh.scale.setScalar(pulse);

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
            to: this.position.clone().setY(0.25),
            duration: 0.22,
            arcHeight: 1.05,
          });
        }

        if (this.remainingCost <= 0.01) {
          this.hired = true;
          this.scene.remove(this.mesh);
          this.texture.dispose();
          this.mesh.material.dispose();
          this.mesh.geometry.dispose();

          particles.spawnSparkles(this.position, 0xffe047);
          sound.playUpgrade();
          hud.showFloatingText(
            this.position.clone().setY(1.8),
            camera,
            `${this.cfg.icon} ${this.cfg.label.toUpperCase()}!`,
            'tip'
          );

          if (this.onHired) this.onHired(this.cfg);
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

export class HelperNPC {
  constructor(assetManager, scene, cfg) {
    this.assets = assetManager;
    this.scene = scene;
    this.cfg = cfg;
    this.role = cfg.id;

    this.root = new THREE.Group();
    this.root.position.set(cfg.padPos.x, 0, cfg.padPos.z);

    this.modelPivot = new THREE.Group();
    this.model = createHelperVisual(cfg.shirtColor, cfg.hatColor);
    this.modelPivot.add(this.model);
    this.root.add(this.modelPivot);

    // Pilha 3D nas costas com balanço elástico (mola)
    this.stackAnchor = new THREE.Group();
    this.stackAnchor.position.set(0, 0.72, -0.4);
    this.modelPivot.add(this.stackAnchor);

    this.carryStack = [];
    this.reservedSlots = 0;
    this.capacity = cfg.carryCapacity || 0;
    this.speedMultiplier = 1.0;
    this.taskState = 'collecting'; // 'collecting' | 'delivering'

    // Balanço elástico da pilha
    this.swayX = 0;
    this.swayZ = 0;
    this.swayVelX = 0;
    this.swayVelZ = 0;

    this.velocity = new THREE.Vector3();
    this.facingAngle = 0;
    this.hopPhase = Math.random() * Math.PI * 2;
    this.actionCooldown = 0;

    // Ícone discreto de espera (quando aguardando espaço livre na máquina/prateleira)
    this.waitSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: getWaitingIconTexture(),
        transparent: true,
        depthTest: false,
      })
    );
    this.waitSprite.scale.set(0.72, 0.72, 1);
    this.waitSprite.position.set(0, 2.35, 0);
    this.waitSprite.visible = false;
    this.waitSprite.renderOrder = 12;
    this.root.add(this.waitSprite);

    this.scene.add(this.root);
  }

  applyUpgrades(stats) {
    this.speedMultiplier = stats.helperSpeedMult;
  }

  get totalUsed() {
    return this.carryStack.length + this.reservedSlots;
  }

  _getNextStackWorldPos() {
    const localPos = new THREE.Vector3(0, this.carryStack.length * 0.28, 0);
    return this.stackAnchor.localToWorld(localPos);
  }

  _commitItem(type) {
    this.reservedSlots = Math.max(0, this.reservedSlots - 1);
    const mesh = this.assets.instantiate(type);
    const scaleMap = {
      egg: 0.88,
      corn: 0.84,
      milk: 0.86,
      honey_jar: 0.86,
      feed_bag: 0.76,
      egg_crate: 0.74,
      milk_crate: 0.74,
    };
    mesh.scale.multiplyScalar(scaleMap[type] || 0.78);
    this.stackAnchor.add(mesh);
    this.carryStack.push({ type, mesh });
    this.triggerActionPop(0.14);
  }

  triggerActionPop(strength = 0.16) {
    this.actionPop = Math.max(this.actionPop, strength);
  }

  _popItemOfType(type) {
    for (let i = this.carryStack.length - 1; i >= 0; i--) {
      if (this.carryStack[i].type === type) {
        const [removed] = this.carryStack.splice(i, 1);
        const worldPos = new THREE.Vector3();
        removed.mesh.getWorldPosition(worldPos);
        this.stackAnchor.remove(removed.mesh);
        this.triggerActionPop(0.11);
        return { type: removed.type, quality: removed.quality || 'common', mesh: removed.mesh, worldPos };
      }
    }
    return null;
  }

  /**
   * Movimento suave com desvio tangencial de obstáculos (empacotadora, balcão e outros ajudantes)
   * para garantir que nenhum NPC trave em colisões.
   */
  _moveTowards(targetPos, dt, obstacles, helpers, engine = null) {
    const dx = targetPos.x - this.root.position.x;
    const dz = targetPos.z - this.root.position.z;
    const dist = Math.hypot(dx, dz);

    if (dist < 0.28) {
      this.velocity.multiplyScalar(Math.exp(-14 * dt));
      this.modelPivot.position.y = 0;
      return true;
    }

    let dirX = dx / dist;
    let dirZ = dz / dist;

    // Desvio suave de máquinas e balcões
    for (let i = 0; i < obstacles.length; i++) {
      const obs = obstacles[i];
      const ox = this.root.position.x - obs.x;
      const oz = this.root.position.z - obs.z;
      const od = Math.hypot(ox, oz);
      if (od > 0.001 && od < obs.r) {
        const push = ((obs.r - od) / obs.r) * 1.65;
        const nx = ox / od;
        const nz = oz / od;
        // Componente radial + tangencial suave para contornar sem travar
        dirX += (nx - nz * 0.65) * push;
        dirZ += (nz + nx * 0.65) * push;
      }
    }

    // Separação suave entre ajudantes
    for (let i = 0; i < helpers.length; i++) {
      const other = helpers[i];
      if (other === this) continue;
      const ox = this.root.position.x - other.root.position.x;
      const oz = this.root.position.z - other.root.position.z;
      const od = Math.hypot(ox, oz);
      if (od > 0.001 && od < 1.05) {
        const push = (1.05 - od) * 1.1;
        dirX += (ox / od) * push;
        dirZ += (oz / od) * push;
      }
    }

    const dirLen = Math.hypot(dirX, dirZ);
    if (dirLen > 0.001) {
      dirX /= dirLen;
      dirZ /= dirLen;
    }

    const speed = this.cfg.baseSpeed * this.speedMultiplier;
    const desiredVx = dirX * speed;
    const desiredVz = dirZ * speed;
    const blend = 1 - Math.exp(-10 * dt);

    this.velocity.x += (desiredVx - this.velocity.x) * blend;
    this.velocity.z += (desiredVz - this.velocity.z) * blend;

    let nextX = THREE.MathUtils.clamp(this.root.position.x + this.velocity.x * dt, -25.4, 12.6);
    let nextZ = THREE.MathUtils.clamp(this.root.position.z + this.velocity.z * dt, -23.2, 10.5);
    const eng = engine || this._currentEngine;
    if (eng && typeof eng.resolvePlayerColliders === 'function') {
      const res = eng.resolvePlayerColliders(nextX, nextZ, 0.42);
      nextX = res.x;
      nextZ = res.z;
    }
    this.root.position.x = nextX;
    this.root.position.z = nextZ;

    const targetAngle = Math.atan2(this.velocity.x, this.velocity.z);
    this.facingAngle = lerpAngle(this.facingAngle, targetAngle, 1 - Math.exp(-10 * dt));
    this.modelPivot.rotation.y = this.facingAngle;

    this.hopPhase += dt * 12;
    this.modelPivot.position.y = Math.abs(Math.sin(this.hopPhase)) * 0.14;
    return false;
  }

  _updateStackSpring(dt) {
    if (this.carryStack.length === 0) return;

    const cos = Math.cos(-this.facingAngle);
    const sin = Math.sin(-this.facingAngle);
    const localVx = this.velocity.x * cos - this.velocity.z * sin;
    const localVz = this.velocity.x * sin + this.velocity.z * cos;

    const targetSwayX = THREE.MathUtils.clamp(-localVx * 0.045, -0.4, 0.4);
    const targetSwayZ = THREE.MathUtils.clamp(-localVz * 0.055, -0.5, 0.3);

    const ax = (targetSwayX - this.swayX) * 40 - this.swayVelX * 7.5;
    const az = (targetSwayZ - this.swayZ) * 40 - this.swayVelZ * 7.5;
    this.swayVelX += ax * dt;
    this.swayVelZ += az * dt;
    this.swayX += this.swayVelX * dt;
    this.swayZ += this.swayVelZ * dt;

    let yCursor = 0;
    for (let i = 0; i < this.carryStack.length; i++) {
      const item = this.carryStack[i];
      const stepH =
        item.type === 'egg_crate' || item.type === 'milk_crate' || item.type === 'feed_bag'
          ? 0.32
          : 0.25;
      const heightFactor = Math.pow((i + 1) / Math.max(3, this.carryStack.length), 1.35) * (0.24 + i * 0.14);
      item.mesh.position.set(this.swayX * heightFactor, yCursor, this.swayZ * heightFactor);
      item.mesh.rotation.z = -this.swayX * heightFactor * 0.5;
      item.mesh.rotation.x = this.swayZ * heightFactor * 0.42;
      yCursor += stepH;
    }
  }

  update(dt, ctx) {
    this._currentEngine = ctx.engine || null;
    if (this.actionCooldown > 0) this.actionCooldown -= dt;
    let isWaitingForSpace = false;

    if (this.role === 'egg_collector') {
      isWaitingForSpace = this._updateEggCollector(dt, ctx);
    } else if (this.role === 'egg_restocker') {
      isWaitingForSpace = this._updateEggRestocker(dt, ctx);
    } else if (this.role === 'cashier') {
      isWaitingForSpace = this._updateCashier(dt, ctx);
    } else if (this.role === 'feed_helper') {
      isWaitingForSpace = this._updateFeedHelper(dt, ctx);
    } else if (this.role === 'milk_helper') {
      isWaitingForSpace = this._updateMilkHelper(dt, ctx);
    } else if (this.role === 'honey_helper') {
      isWaitingForSpace = this._updateHoneyHelper(dt, ctx);
    } else if (this.role === 'bakery_helper') {
      isWaitingForSpace = this._updateBakeryHelper(dt, ctx);
    }

    this.waitSprite.visible = isWaitingForSpace;
    if (isWaitingForSpace) {
      this.waitSprite.position.y = 2.35 + Math.sin(performance.now() * 0.006) * 0.08;
    }

    this._updateStackSpring(dt);
  }

  // 1. GRANJA — Coletor de Ovos (apenas Galinheiro -> Empacotadora)
  _updateEggCollector(dt, { nests, packer, flights, obstacles, helpers }) {
    if (this.taskState === 'delivering') {
      if (this.carryStack.length === 0 && this.reservedSlots === 0) {
        this.taskState = 'collecting';
      } else if (this.carryStack.length > 0) {
        const arrived = this._moveTowards(packer.inputCenter, dt, obstacles, helpers);
        if (arrived) {
          if (!packer.canAcceptEggs()) return true;
          if (this.actionCooldown <= 0) {
            const popped = this._popItemOfType('egg');
            if (popped) {
              this.actionCooldown = this.cfg.transferInterval;
              packer.acceptEggFromHelper(popped.worldPos, popped.mesh, flights);
            }
          }
        }
        return false;
      } else {
        return false;
      }
    }

    if (this.totalUsed >= this.capacity) {
      this.taskState = 'delivering';
      return false;
    }

    let bestNest = null;
    for (let i = 0; i < nests.length; i++) {
      const n = nests[i];
      if (!n.locked && n.eggs.length > 0 && (!bestNest || n.eggs.length > bestNest.eggs.length)) {
        bestNest = n;
      }
    }

    if (bestNest) {
      const spot = new THREE.Vector3(bestNest.eggTrayOrigin.x, 0, bestNest.eggTrayOrigin.z + 0.85);
      const arrived = this._moveTowards(spot, dt, obstacles, helpers);
      if (arrived && this.actionCooldown <= 0 && this.totalUsed < this.capacity) {
        this.reservedSlots += 1;
        if (bestNest.takeEggForHelper(() => this._getNextStackWorldPos(), flights, () => this._commitItem('egg'))) {
          this.actionCooldown = this.cfg.transferInterval;
        } else {
          this.reservedSlots = Math.max(0, this.reservedSlots - 1);
        }
      }
      return false;
    }

    if (this.carryStack.length > 0 && this.reservedSlots === 0) {
      this.taskState = 'delivering';
      return false;
    }

    this._moveTowards(new THREE.Vector3(this.cfg.padPos.x, 0, this.cfg.padPos.z), dt, obstacles, helpers);
    return false;
  }

  // 2. GRANJA — Repositor de Ovos (apenas Empacotadora -> Prateleira 1 do Mercadinho)
  _updateEggRestocker(dt, { packer, market, flights, obstacles, helpers }) {
    if (this.taskState === 'delivering') {
      if (this.carryStack.length === 0 && this.reservedSlots === 0) {
        this.taskState = 'collecting';
      } else if (this.carryStack.length > 0) {
        const arrived = this._moveTowards(market.dropCenter, dt, obstacles, helpers);
        if (arrived) {
          if (!market.canAcceptCrate('egg_crate')) return true;
          if (this.actionCooldown <= 0) {
            const popped = this._popItemOfType('egg_crate');
            if (popped) {
              this.actionCooldown = this.cfg.transferInterval;
              market.acceptCrateFromHelper(popped.worldPos, popped.mesh, flights, 'egg_crate');
            }
          }
        }
        return false;
      } else {
        return false;
      }
    }

    if (this.totalUsed >= this.capacity) {
      this.taskState = 'delivering';
      return false;
    }

    if (packer.hasReadyCrate()) {
      const arrived = this._moveTowards(packer.outputCenter, dt, obstacles, helpers);
      if (arrived && this.actionCooldown <= 0 && this.totalUsed < this.capacity) {
        this.reservedSlots += 1;
        if (packer.takeCrateForHelper(() => this._getNextStackWorldPos(), flights, () => this._commitItem('egg_crate'))) {
          this.actionCooldown = this.cfg.transferInterval;
        } else {
          this.reservedSlots = Math.max(0, this.reservedSlots - 1);
        }
      }
      return false;
    }

    if (this.carryStack.length > 0 && this.reservedSlots === 0) {
      this.taskState = 'delivering';
      return false;
    }

    this._moveTowards(new THREE.Vector3(-3.0, 0, 6.2), dt, obstacles, helpers);
    return false;
  }

  // 3. LAVOURA — Ajudante de Ração (Milho -> Máquina de Ração -> Cochos)
  _updateFeedHelper(dt, { cornField, feedMill, troughs, flights, particles, obstacles, helpers }) {
    if (this.taskState === 'delivering') {
      if (this.carryStack.length === 0 && this.reservedSlots === 0) {
        this.taskState = 'collecting';
      } else if (this.carryStack.length > 0) {
        const topType = this.carryStack[this.carryStack.length - 1].type;
        if (topType === 'corn') {
          const arrived = this._moveTowards(feedMill.inputCenter, dt, obstacles, helpers);
          if (arrived) {
            if (!feedMill.canAcceptInput()) return true;
            if (this.actionCooldown <= 0) {
              const popped = this._popItemOfType('corn');
              if (popped) {
                this.actionCooldown = this.cfg.transferInterval;
                feedMill.acceptInputFromHelper(popped.worldPos, popped.mesh, flights);
              }
            }
          }
          return false;
        }
        // topType === 'feed_bag': abastece cocho ativo que precisa de ração
        const trough = troughs.find((t) => t.active && t.needsFeed()) || troughs.find((t) => t.active);
        if (!trough) return true;
        const arrived = this._moveTowards(trough.position, dt, obstacles, helpers);
        if (arrived && this.actionCooldown <= 0) {
          const popped = this._popItemOfType('feed_bag');
          if (popped) {
            this.actionCooldown = this.cfg.transferInterval;
            trough.acceptFeedFromHelper(popped.worldPos, popped.mesh, flights, particles);
          }
        }
        return false;
      } else {
        return false;
      }
    }

    if (this.totalUsed >= this.capacity) {
      this.taskState = 'delivering';
      return false;
    }

    const carryingType = this.carryStack.length > 0 ? this.carryStack[0].type : null;
    const needyTrough = troughs.find((t) => t.active && t.needsFeed());

    // Prioriza levar sacos de ração prontos quando algum cocho precisa
    if ((!carryingType || carryingType === 'feed_bag') && feedMill.hasReadyOutput() && needyTrough) {
      const arrived = this._moveTowards(feedMill.outputCenter, dt, obstacles, helpers);
      if (arrived && this.actionCooldown <= 0 && this.totalUsed < this.capacity) {
        this.reservedSlots += 1;
        if (feedMill.takeOutputForHelper(() => this._getNextStackWorldPos(), flights, () => this._commitItem('feed_bag'))) {
          this.actionCooldown = this.cfg.transferInterval;
        } else {
          this.reservedSlots = Math.max(0, this.reservedSlots - 1);
        }
      }
      return false;
    }

    // Colhe milho do canteiro
    const matureCorn = !carryingType || carryingType === 'corn' ? cornField.getMaturePlot() : null;
    if (matureCorn) {
      const arrived = this._moveTowards(matureCorn.worldPos, dt, obstacles, helpers);
      if (arrived && this.actionCooldown <= 0 && this.totalUsed < this.capacity) {
        this.reservedSlots += 1;
        if (cornField.harvestPlotForHelper(matureCorn, () => this._getNextStackWorldPos(), flights, () => this._commitItem('corn'))) {
          this.actionCooldown = this.cfg.transferInterval;
        } else {
          this.reservedSlots = Math.max(0, this.reservedSlots - 1);
        }
      }
      return false;
    }

    if (this.carryStack.length > 0 && this.reservedSlots === 0) {
      this.taskState = 'delivering';
      return false;
    }

    this._moveTowards(new THREE.Vector3(-21.5, 0, 6.2), dt, obstacles, helpers);
    return false;
  }

  // 4. LATICÍNIOS — Coletor/Repositor de Leite (Vacas -> Envasadora -> Prateleira 2 do Mercadinho)
  _updateMilkHelper(dt, { cowStalls, milkBottler, market, flights, obstacles, helpers }) {
    if (this.taskState === 'delivering') {
      if (this.carryStack.length === 0 && this.reservedSlots === 0) {
        this.taskState = 'collecting';
      } else if (this.carryStack.length > 0) {
        const topType = this.carryStack[this.carryStack.length - 1].type;
        if (topType === 'milk') {
          const arrived = this._moveTowards(milkBottler.inputCenter, dt, obstacles, helpers);
          if (arrived) {
            if (!milkBottler.canAcceptInput()) return true;
            if (this.actionCooldown <= 0) {
              const popped = this._popItemOfType('milk');
              if (popped) {
                this.actionCooldown = this.cfg.transferInterval;
                milkBottler.acceptInputFromHelper(popped.worldPos, popped.mesh, flights);
              }
            }
          }
          return false;
        }
        // topType === 'milk_crate'
        const arrived = this._moveTowards(market.getDropCenterForType('milk_crate'), dt, obstacles, helpers);
        if (arrived) {
          if (!market.canAcceptCrate('milk_crate')) return true;
          if (this.actionCooldown <= 0) {
            const popped = this._popItemOfType('milk_crate');
            if (popped) {
              this.actionCooldown = this.cfg.transferInterval;
              market.acceptCrateFromHelper(popped.worldPos, popped.mesh, flights, 'milk_crate');
            }
          }
        }
        return false;
      } else {
        return false;
      }
    }

    if (this.totalUsed >= this.capacity) {
      this.taskState = 'delivering';
      return false;
    }

    const carryingType = this.carryStack.length > 0 ? this.carryStack[0].type : null;

    // Prioriza entregar caixas de leite prontas quando a prateleira 2 tem espaço
    if ((!carryingType || carryingType === 'milk_crate') && milkBottler.hasReadyOutput() && market.canAcceptCrate('milk_crate')) {
      const arrived = this._moveTowards(milkBottler.outputCenter, dt, obstacles, helpers);
      if (arrived && this.actionCooldown <= 0 && this.totalUsed < this.capacity) {
        this.reservedSlots += 1;
        if (milkBottler.takeOutputForHelper(() => this._getNextStackWorldPos(), flights, () => this._commitItem('milk_crate'))) {
          this.actionCooldown = this.cfg.transferInterval;
        } else {
          this.reservedSlots = Math.max(0, this.reservedSlots - 1);
        }
      }
      return false;
    }

    // Coleta garrafas de leite nas vagas das vacas
    let bestCow = null;
    if (!carryingType || carryingType === 'milk') {
      for (let i = 0; i < cowStalls.length; i++) {
        const c = cowStalls[i];
        if (c.areaUnlocked && !c.locked && c.milks.length > 0 && (!bestCow || c.milks.length > bestCow.milks.length)) {
          bestCow = c;
        }
      }
    }

    if (bestCow) {
      const spot = new THREE.Vector3(bestCow.milkTrayOrigin.x, 0, bestCow.milkTrayOrigin.z + 0.85);
      const arrived = this._moveTowards(spot, dt, obstacles, helpers);
      if (arrived && this.actionCooldown <= 0 && this.totalUsed < this.capacity) {
        this.reservedSlots += 1;
        if (bestCow.takeMilkForHelper(() => this._getNextStackWorldPos(), flights, () => this._commitItem('milk'))) {
          this.actionCooldown = this.cfg.transferInterval;
        } else {
          this.reservedSlots = Math.max(0, this.reservedSlots - 1);
        }
      }
      return false;
    }

    if (this.carryStack.length > 0 && this.reservedSlots === 0) {
      this.taskState = 'delivering';
      return false;
    }

    this._moveTowards(new THREE.Vector3(-4.0, 0, -12.8), dt, obstacles, helpers);
    return false;
  }

  // 5. ABELHAS — Coletor de Mel (Colmeias -> Prateleira 2 do Mercadinho ou Estoque da Padaria)
  _updateHoneyHelper(dt, { beehives, market, bakeryStock, flights, obstacles, helpers }) {
    if (this.taskState === 'delivering') {
      if (this.carryStack.length === 0 && this.reservedSlots === 0) {
        this.taskState = 'collecting';
      } else if (this.carryStack.length > 0) {
        const useBakery =
          bakeryStock &&
          typeof bakeryStock.canAcceptHoney === 'function' &&
          bakeryStock.canAcceptHoney();
        const destSpot = useBakery ? bakeryStock.dropCenter : market.getDropCenterForType('honey_jar');
        const arrived = this._moveTowards(destSpot, dt, obstacles, helpers);
        if (arrived) {
          const canDrop = useBakery ? bakeryStock.canAcceptHoney() : market.canAcceptCrate('honey_jar');
          if (!canDrop) return true;
          if (this.actionCooldown <= 0) {
            const popped = this._popItemOfType('honey_jar');
            if (popped) {
              this.actionCooldown = this.cfg.transferInterval;
              if (useBakery) {
                bakeryStock.acceptHoneyFromHelper(popped.worldPos, popped.mesh, flights);
              } else {
                market.acceptCrateFromHelper(popped.worldPos, popped.mesh, flights, 'honey_jar');
              }
            }
          }
        }
        return false;
      } else {
        return false;
      }
    }

    if (this.totalUsed >= this.capacity) {
      this.taskState = 'delivering';
      return false;
    }

    const readyHive = beehives.getHiveWithHoney();
    if (readyHive) {
      const spot = new THREE.Vector3(readyHive.trayOrigin.x, 0, readyHive.trayOrigin.z + 0.75);
      const arrived = this._moveTowards(spot, dt, obstacles, helpers);
      if (arrived && this.actionCooldown <= 0 && this.totalUsed < this.capacity) {
        this.reservedSlots += 1;
        if (beehives.takeHoneyForHelper(readyHive, () => this._getNextStackWorldPos(), flights, () => this._commitItem('honey_jar'))) {
          this.actionCooldown = this.cfg.transferInterval;
        } else {
          this.reservedSlots = Math.max(0, this.reservedSlots - 1);
        }
      }
      return false;
    }

    if (this.carryStack.length > 0 && this.reservedSlots === 0) {
      this.taskState = 'delivering';
      return false;
    }

    this._moveTowards(new THREE.Vector3(-16.6, 0, -8.2), dt, obstacles, helpers);
    return false;
  }

  // 6. PADARIA — Padeiro (Abastece Forno com Ovo/Leite/Mel e leva Bolos para Prateleira VIP)
  _updateBakeryHelper(dt, { bakeryOven, nests, cowStalls, beehives, market, flights, obstacles, helpers }) {
    if (!bakeryOven || !bakeryOven.active) return false;

    if (this.taskState === 'delivering') {
      if (this.carryStack.length === 0 && this.reservedSlots === 0) {
        this.taskState = 'collecting';
      } else if (this.carryStack.length > 0) {
        const topType = this.carryStack[this.carryStack.length - 1].type;
        if (topType === 'cake') {
          const arrived = this._moveTowards(market.getDropCenterForType('cake'), dt, obstacles, helpers);
          if (arrived) {
            if (!market.canAcceptCrate('cake')) return true;
            if (this.actionCooldown <= 0) {
              const popped = this._popItemOfType('cake');
              if (popped) {
                this.actionCooldown = this.cfg.transferInterval;
                market.acceptCrateFromHelper(popped.worldPos, popped.mesh, flights, 'cake');
              }
            }
          }
          return false;
        }
        // Ingrediente (egg, milk ou honey_jar) -> entrega no forno da padaria
        const arrived = this._moveTowards(bakeryOven.inputCenter, dt, obstacles, helpers);
        if (arrived) {
          if (!bakeryOven.canAcceptIngredient(topType)) return true;
          if (this.actionCooldown <= 0) {
            const popped = this._popItemOfType(topType);
            if (popped) {
              this.actionCooldown = this.cfg.transferInterval;
              bakeryOven.acceptIngredientFromHelper(topType, popped.worldPos, popped.mesh, flights);
            }
          }
        }
        return false;
      } else {
        return false;
      }
    }

    if (this.totalUsed >= this.capacity) {
      this.taskState = 'delivering';
      return false;
    }

    const carryingType = this.carryStack.length > 0 ? this.carryStack[0].type : null;

    // 1. Prioriza levar Bolos prontos para a Prateleira VIP do Mercadinho
    if ((!carryingType || carryingType === 'cake') && bakeryOven.hasReadyCake() && market.canAcceptCrate('cake')) {
      const arrived = this._moveTowards(bakeryOven.outputCenter, dt, obstacles, helpers);
      if (arrived && this.actionCooldown <= 0 && this.totalUsed < this.capacity) {
        this.reservedSlots += 1;
        if (bakeryOven.takeCakeForHelper(() => this._getNextStackWorldPos(), flights, () => this._commitItem('cake'))) {
          this.actionCooldown = this.cfg.transferInterval;
        } else {
          this.reservedSlots = Math.max(0, this.reservedSlots - 1);
        }
      }
      return false;
    }

    // 2. Busca o ingrediente que o forno mais precisa (mel, leite ou ovo)
    const needed = carryingType || bakeryOven.getMostNeededIngredient();
    if (needed === 'honey_jar' && beehives) {
      const hive = beehives.getHiveWithHoney();
      if (hive) {
        const spot = new THREE.Vector3(hive.trayOrigin.x, 0, hive.trayOrigin.z + 0.75);
        const arrived = this._moveTowards(spot, dt, obstacles, helpers);
        if (arrived && this.actionCooldown <= 0 && this.totalUsed < this.capacity) {
          this.reservedSlots += 1;
          if (beehives.takeHoneyForHelper(hive, () => this._getNextStackWorldPos(), flights, () => this._commitItem('honey_jar'))) {
            this.actionCooldown = this.cfg.transferInterval;
          } else {
            this.reservedSlots = Math.max(0, this.reservedSlots - 1);
          }
        }
        return false;
      }
    } else if (needed === 'milk' && cowStalls) {
      const cow = cowStalls.find((c) => c.areaUnlocked && !c.locked && c.milks.length > 0);
      if (cow) {
        const spot = new THREE.Vector3(cow.milkTrayOrigin.x, 0, cow.milkTrayOrigin.z + 0.85);
        const arrived = this._moveTowards(spot, dt, obstacles, helpers);
        if (arrived && this.actionCooldown <= 0 && this.totalUsed < this.capacity) {
          this.reservedSlots += 1;
          if (cow.takeMilkForHelper(() => this._getNextStackWorldPos(), flights, () => this._commitItem('milk'))) {
            this.actionCooldown = this.cfg.transferInterval;
          } else {
            this.reservedSlots = Math.max(0, this.reservedSlots - 1);
          }
        }
        return false;
      }
    } else if (needed === 'egg') {
      const nest = nests.find((n) => !n.locked && n.eggs.length > 0);
      if (nest) {
        const spot = new THREE.Vector3(nest.eggTrayOrigin.x, 0, nest.eggTrayOrigin.z + 0.85);
        const arrived = this._moveTowards(spot, dt, obstacles, helpers);
        if (arrived && this.actionCooldown <= 0 && this.totalUsed < this.capacity) {
          this.reservedSlots += 1;
          if (nest.takeEggForHelper(() => this._getNextStackWorldPos(), flights, () => this._commitItem('egg'))) {
            this.actionCooldown = this.cfg.transferInterval;
          } else {
            this.reservedSlots = Math.max(0, this.reservedSlots - 1);
          }
        }
        return false;
      }
    }

    if (this.carryStack.length > 0 && this.reservedSlots === 0) {
      this.taskState = 'delivering';
      return false;
    }

    this._moveTowards(new THREE.Vector3(-14.0, 0, -18.2), dt, obstacles, helpers);
    return false;
  }

  _updateCashier(dt, { market, obstacles, helpers }) {
    const arrived = this._moveTowards(market.registerCenter, dt, obstacles, helpers);
    if (arrived) {
      market.setCashierActive(true);
      // Olha para os clientes na fila (+X)
      this.facingAngle = lerpAngle(this.facingAngle, Math.PI / 2, 1 - Math.exp(-8 * dt));
      this.modelPivot.rotation.y = this.facingAngle;

      // Mostra ícone discreto se há cliente esperando e nenhum item do pedido está em estoque
      const front = market.queue[0];
      const customerWaiting = front && front.state === 'waiting';
      if (!customerWaiting) return false;
      const hasAnyStock = front.orders.some(
        (ord) => ord.remaining > 0 && (market.shelves[ord.type]?.length || 0) > 0
      );
      return !hasAnyStock;
    }
    return false;
  }
}

/* ============================================================================
 * Área / Totem de Upgrades
 * ============================================================================ */

export class UpgradeTotem {
  constructor(scene) {
    this.scene = scene;
    const cfg = CONFIG.UPGRADES;
    this.totemPos = new THREE.Vector3(cfg.totemPos.x, 0, cfg.totemPos.z);
    this.padPos = new THREE.Vector3(cfg.padPos.x, 0, cfg.padPos.z);
    this.playerOnPad = false;

    this._buildVisuals();
  }

  _buildVisuals() {
    const group = new THREE.Group();
    group.position.copy(this.totemPos);

    const woodMat = new THREE.MeshStandardMaterial({ color: 0x8f582c, roughness: 0.84 });
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xffc83d,
      roughness: 0.35,
      metalness: 0.3,
    });
    const boardMat = new THREE.MeshStandardMaterial({ color: 0x2589f5, roughness: 0.5 });

    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.85, 0.32, 14), woodMat);
    base.position.y = 0.16;
    base.castShadow = true;
    base.receiveShadow = true;
    group.add(base);

    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 1.85, 12), woodMat);
    pillar.position.y = 1.05;
    pillar.castShadow = true;
    group.add(pillar);

    // Placa azul com rótulo legível "UPGRADES" virada para a câmera diagonal
    const signCanvas = document.createElement('canvas');
    signCanvas.width = 256;
    signCanvas.height = 160;
    const sctx = signCanvas.getContext('2d');
    sctx.fillStyle = '#2589f5';
    sctx.fillRect(0, 0, 256, 160);
    sctx.strokeStyle = '#ffffff';
    sctx.lineWidth = 12;
    sctx.strokeRect(8, 8, 240, 144);
    sctx.textAlign = 'center';
    sctx.textBaseline = 'middle';
    sctx.font = '700 46px Fredoka, sans-serif';
    sctx.fillStyle = '#ffe047';
    sctx.fillText('⬆️', 128, 56);
    sctx.font = '700 34px Fredoka, sans-serif';
    sctx.fillStyle = '#ffffff';
    sctx.fillText('UPGRADES', 128, 114);

    const signTex = new THREE.CanvasTexture(signCanvas);
    signTex.colorSpace = THREE.SRGBColorSpace;
    const signFaceMat = new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.45 });

    const sign = new THREE.Mesh(
      new THREE.BoxGeometry(1.52, 1.0, 0.22),
      [boardMat, boardMat, boardMat, boardMat, signFaceMat, boardMat]
    );
    sign.position.set(0, 1.82, 0);
    sign.rotation.y = 0.52;
    sign.castShadow = true;
    group.add(sign);

    // Seta dourada flutuante no topo do totem
    this.star = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 0), goldMat);
    this.star.position.set(0, 2.75, 0);
    group.add(this.star);

    this.scene.add(group);

    // Pad dourado no chão
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    drawUpgradePadCanvas(canvas.getContext('2d'));
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;

    this.padMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(1.95, 1.95),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false })
    );
    this.padMesh.rotation.x = -Math.PI / 2;
    this.padMesh.position.set(this.padPos.x, 0.04, this.padPos.z);
    this.scene.add(this.padMesh);
  }

  update(dt, { player, upgrades }) {
    this.star.rotation.y += dt * 2.0;
    this.star.position.y = 2.75 + Math.sin(performance.now() * 0.004) * 0.1;

    const dist = Math.hypot(
      player.position.x - this.padPos.x,
      player.position.z - this.padPos.z
    );
    const inside = dist < 1.35;

    if (inside && !this.playerOnPad) {
      this.playerOnPad = true;
      upgrades.open();
    } else if (!inside && this.playerOnPad) {
      this.playerOnPad = false;
      upgrades.close();
    }

    const targetScale = inside ? 1.06 : 1.0;
    this.padMesh.scale.lerp(
      new THREE.Vector3(targetScale, targetScale, targetScale),
      1 - Math.exp(-10 * dt)
    );
  }
}

/* ============================================================================
 * Animais Decorativos (Ambiente Vivo) e Props
 * ============================================================================ */

export class FarmAnimal {
  constructor(assetManager, scene, { type, homePos, roamRadius = 3.2, speed = 1.5 }) {
    this.type = type;
    this.homePos = new THREE.Vector3(homePos.x, 0, homePos.z);
    this.roamRadius = roamRadius;
    this.speed = speed;

    this.root = new THREE.Group();
    this.model = assetManager.instantiate(type);
    this.root.add(this.model);

    this.root.position.copy(this.homePos);
    this.facingAngle = Math.random() * Math.PI * 2;
    this.model.rotation.y = this.facingAngle;

    this.targetPos = this.homePos.clone();
    this.waitTimer = 0.6 + Math.random() * 2.4;
    this.hopPhase = Math.random() * Math.PI * 2;

    scene.add(this.root);
  }

  _pickNewTarget() {
    const angle = Math.random() * Math.PI * 2;
    const dist = Math.random() * this.roamRadius;
    this.targetPos.set(
      this.homePos.x + Math.cos(angle) * dist,
      0,
      this.homePos.z + Math.sin(angle) * dist
    );
  }

  update(dt) {
    if (this.waitTimer > 0) {
      this.waitTimer -= dt;
      this.hopPhase += dt * 2.5;
      this.model.position.y = 0;
      this.model.scale.y = 1 + Math.sin(this.hopPhase) * 0.025;
      if (this.waitTimer <= 0) {
        this._pickNewTarget();
      }
      return;
    }

    const dx = this.targetPos.x - this.root.position.x;
    const dz = this.targetPos.z - this.root.position.z;
    const dist = Math.hypot(dx, dz);

    if (dist < 0.2) {
      this.waitTimer = 1.4 + Math.random() * 2.8;
      this.model.position.y = 0;
      return;
    }

    const step = Math.min(dist, this.speed * dt);
    this.root.position.x += (dx / dist) * step;
    this.root.position.z += (dz / dist) * step;

    const targetAngle = Math.atan2(dx, dz);
    this.facingAngle = lerpAngle(this.facingAngle, targetAngle, 1 - Math.exp(-7 * dt));
    this.model.rotation.y = this.facingAngle;

    this.hopPhase += dt * (this.type === 'chicken' ? 14 : 9);
    const hopHeight = this.type === 'chicken' ? 0.14 : 0.08;
    this.model.position.y = Math.abs(Math.sin(this.hopPhase)) * hopHeight;
    this.model.scale.y = 1.0;
  }
}

export function spawnWorldProp(assetManager, scene, { type, x, y = 0, z, rotY = 0, scale = 1 }) {
  const obj = assetManager.instantiate(type);
  obj.position.set(x, y, z);
  obj.rotation.y = rotY;
  obj.scale.multiplyScalar(scale);
  scene.add(obj);
  return obj;
}
