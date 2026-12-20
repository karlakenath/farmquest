import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { CONFIG } from './config.js';

function createMaterial(color, roughness = 0.65, metalness = 0.04) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness,
    metalness,
  });
}

const NO_CAST_SHADOW_KEYS = new Set(['egg', 'cash', 'corn', 'milk', 'honey_jar', 'truffle', 'golden_egg']);

function enableShadows(root, cast = true) {
  root.traverse((obj) => {
    if (obj.isMesh) {
      obj.castShadow = cast && obj.userData.noCastShadow !== true;
      obj.receiveShadow = true;
    }
  });
}

/**
 * Normaliza a altura do modelo para `targetHeight` e posiciona sua base exatamente em y = 0.
 */
function normalizeModel(object, targetHeight, castShadow = true) {
  const wrapper = new THREE.Group();
  wrapper.add(object);
  wrapper.updateMatrixWorld(true);

  const box = new THREE.Box3().setFromObject(object);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  if (size.y > 0.0001 && targetHeight) {
    const scale = targetHeight / size.y;
    object.scale.multiplyScalar(scale);
    wrapper.updateMatrixWorld(true);
    box.setFromObject(object);
    box.getCenter(center);
  }

  object.position.x -= center.x;
  object.position.z -= center.z;
  object.position.y -= box.min.y;

  enableShadows(wrapper, castShadow);
  return wrapper;
}

/* ============================================================================
 * Modelos 3D Procedurais Arredondados e Coloridos (Fallbacks)
 * ============================================================================ */

function buildProceduralFarmer() {
  const root = new THREE.Group();
  root.name = 'farmer_procedural';

  const skinMat = createMaterial(0xffcfa8, 0.62);
  const shirtMat = createMaterial(0xef4b4b, 0.72);
  const denimMat = createMaterial(0x366fd9, 0.75);
  const bootMat = createMaterial(0x6e4324, 0.8);
  const hatMat = createMaterial(0xf5c85c, 0.78);
  const hatBandMat = createMaterial(0xd93838, 0.65);
  const eyeMat = createMaterial(0x1f2428, 0.3);
  const cheekMat = createMaterial(0xff9b9b, 0.7);
  const buttonMat = createMaterial(0xffd659, 0.4, 0.25);

  // Pernas articuladas
  const createLeg = (x) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, 0.56, 0);

    const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.28, 6, 12), denimMat);
    leg.position.y = -0.22;
    pivot.add(leg);

    const boot = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 10), bootMat);
    boot.scale.set(1.0, 0.78, 1.32);
    boot.position.set(0, -0.46, 0.04);
    pivot.add(boot);

    return pivot;
  };

  const leftLeg = createLeg(-0.16);
  const rightLeg = createLeg(0.16);
  root.add(leftLeg, rightLeg);

  // Tronco + cabeça
  const bodyGroup = new THREE.Group();
  bodyGroup.position.y = 0.56;
  root.add(bodyGroup);

  // Camisa / Torso superior
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.28, 0.34, 8, 16), shirtMat);
  torso.position.y = 0.36;
  bodyGroup.add(torso);

  // Macacão jeans (parte inferior + peitoral)
  const overallsBase = new THREE.Mesh(new THREE.SphereGeometry(0.3, 16, 12), denimMat);
  overallsBase.scale.set(1.02, 0.88, 0.96);
  overallsBase.position.y = 0.2;
  bodyGroup.add(overallsBase);

  const bib = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.26, 0.16), denimMat);
  bib.position.set(0, 0.42, 0.2);
  bodyGroup.add(bib);

  // Botões dourados do macacão
  [-0.1, 0.1].forEach((bx) => {
    const btn = new THREE.Mesh(new THREE.SphereGeometry(0.032, 8, 8), buttonMat);
    btn.position.set(bx, 0.48, 0.285);
    bodyGroup.add(btn);
  });

  // Braços articulados
  const createArm = (x) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, 0.56, 0);

    const sleeve = new THREE.Mesh(new THREE.CapsuleGeometry(0.095, 0.22, 6, 12), shirtMat);
    sleeve.position.y = -0.16;
    pivot.add(sleeve);

    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.095, 10, 10), skinMat);
    hand.position.y = -0.34;
    pivot.add(hand);

    return pivot;
  };

  const leftArm = createArm(-0.37);
  const rightArm = createArm(0.37);
  bodyGroup.add(leftArm, rightArm);

  // Cabeça
  const headGroup = new THREE.Group();
  headGroup.position.y = 0.88;
  bodyGroup.add(headGroup);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.27, 16, 14), skinMat);
  headGroup.add(head);

  // Olhos e bochechas
  [-0.095, 0.095].forEach((ex) => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.036, 10, 10), eyeMat);
    eye.position.set(ex, 0.03, 0.24);
    headGroup.add(eye);

    const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.042, 8, 8), cheekMat);
    cheek.scale.set(1.2, 0.7, 0.5);
    cheek.position.set(ex * 1.45, -0.04, 0.22);
    headGroup.add(cheek);
  });

  // Chapéu de palha
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.48, 0.06, 20), hatMat);
  brim.position.set(0, 0.19, -0.01);
  brim.rotation.x = -0.08;
  headGroup.add(brim);

  const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.28, 0.22, 18), hatMat);
  crown.position.set(0, 0.31, -0.02);
  crown.rotation.x = -0.08;
  headGroup.add(crown);

  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.268, 0.278, 0.065, 18), hatBandMat);
  band.position.set(0, 0.235, -0.015);
  band.rotation.x = -0.08;
  headGroup.add(band);

  root.userData.rig = {
    bodyGroup,
    headGroup,
    leftLeg,
    rightLeg,
    leftArm,
    rightArm,
  };

  return root;
}

function buildProceduralChicken() {
  const g = new THREE.Group();
  const whiteMat = createMaterial(0xffffff, 0.65);
  const beakMat = createMaterial(0xff9f24, 0.5);
  const combMat = createMaterial(0xee3b3b, 0.55);
  const eyeMat = createMaterial(0x1e2226, 0.3);

  const body = new THREE.Mesh(new THREE.SphereGeometry(0.28, 16, 14), whiteMat);
  body.scale.set(0.92, 0.9, 1.15);
  body.position.set(0, 0.34, 0);
  g.add(body);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.16, 14, 12), whiteMat);
  head.position.set(0, 0.58, 0.18);
  g.add(head);

  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.13, 10), beakMat);
  beak.rotation.x = Math.PI / 2;
  beak.position.set(0, 0.57, 0.36);
  g.add(beak);

  const comb = new THREE.Mesh(new THREE.CapsuleGeometry(0.04, 0.08, 4, 8), combMat);
  comb.rotation.z = Math.PI / 2;
  comb.rotation.y = Math.PI / 2;
  comb.position.set(0, 0.74, 0.17);
  g.add(comb);

  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.22, 8), whiteMat);
  tail.rotation.x = -0.7;
  tail.position.set(0, 0.48, -0.28);
  g.add(tail);

  [-0.24, 0.24].forEach((wx) => {
    const wing = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 10), whiteMat);
    wing.scale.set(0.45, 0.85, 1.1);
    wing.position.set(wx, 0.36, -0.02);
    g.add(wing);
  });

  [-0.08, 0.08].forEach((ex) => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.026, 8, 8), eyeMat);
    eye.position.set(ex, 0.62, 0.3);
    g.add(eye);

    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.16, 8), beakMat);
    leg.position.set(ex, 0.08, 0.02);
    g.add(leg);
  });

  return g;
}

function buildProceduralCow() {
  const g = new THREE.Group();
  const whiteMat = createMaterial(0xfaf8f2, 0.72);
  const spotMat = createMaterial(0x3a2d28, 0.75);
  const snoutMat = createMaterial(0xffb4c1, 0.6);
  const hornMat = createMaterial(0xecd9b0, 0.6);
  const eyeMat = createMaterial(0x1f2226, 0.3);

  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.38, 0.56, 8, 16), whiteMat);
  body.rotation.x = Math.PI / 2;
  body.position.set(0, 0.78, 0);
  g.add(body);

  // Manchas fofas
  const spot1 = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 10), spotMat);
  spot1.scale.set(0.6, 0.9, 1.0);
  spot1.position.set(0.28, 0.84, 0.1);
  g.add(spot1);

  const spot2 = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 10), spotMat);
  spot2.scale.set(0.6, 0.85, 1.1);
  spot2.position.set(-0.27, 0.82, -0.18);
  g.add(spot2);

  // Cabeça
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.26, 14, 12), whiteMat);
  head.scale.set(0.95, 0.92, 1.05);
  head.position.set(0, 1.02, 0.56);
  g.add(head);

  const snout = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 10), snoutMat);
  snout.scale.set(1.15, 0.75, 0.85);
  snout.position.set(0, 0.94, 0.78);
  g.add(snout);

  [-0.16, 0.16].forEach((hx) => {
    const horn = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.16, 8), hornMat);
    horn.position.set(hx, 1.25, 0.54);
    horn.rotation.z = hx > 0 ? -0.35 : 0.35;
    g.add(horn);

    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 8), spotMat);
    ear.scale.set(1.4, 0.6, 0.7);
    ear.position.set(hx * 1.55, 1.09, 0.52);
    g.add(ear);
  });

  [-0.11, 0.11].forEach((ex) => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.032, 8, 8), eyeMat);
    eye.position.set(ex, 1.08, 0.76);
    g.add(eye);
  });

  // 4 Pernas
  const legOffsets = [
    [-0.2, -0.32],
    [0.2, -0.32],
    [-0.2, 0.3],
    [0.2, 0.3],
  ];
  legOffsets.forEach(([lx, lz]) => {
    const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.085, 0.34, 6, 10), whiteMat);
    leg.position.set(lx, 0.28, lz);
    g.add(leg);

    const hoof = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.092, 0.08, 10), spotMat);
    hoof.position.set(lx, 0.04, lz);
    g.add(hoof);
  });

  return g;
}

function buildProceduralPig() {
  const g = new THREE.Group();
  const pinkMat = createMaterial(0xff9eb5, 0.65);
  const snoutMat = createMaterial(0xf27d9b, 0.58);
  const hoofMat = createMaterial(0x7c4f59, 0.75);
  const eyeMat = createMaterial(0x1f2226, 0.3);

  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 0.34, 8, 16), pinkMat);
  body.rotation.x = Math.PI / 2;
  body.position.set(0, 0.5, 0);
  g.add(body);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.25, 14, 12), pinkMat);
  head.position.set(0, 0.58, 0.42);
  g.add(head);

  const snout = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.12, 0.1, 14), snoutMat);
  snout.rotation.x = Math.PI / 2;
  snout.position.set(0, 0.54, 0.66);
  g.add(snout);

  [-0.14, 0.14].forEach((ex) => {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.085, 8, 8), snoutMat);
    ear.scale.set(0.8, 1.1, 0.5);
    ear.position.set(ex, 0.78, 0.4);
    ear.rotation.z = ex > 0 ? -0.45 : 0.45;
    g.add(ear);
  });

  [-0.09, 0.09].forEach((ex) => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.028, 8, 8), eyeMat);
    eye.position.set(ex, 0.64, 0.61);
    g.add(eye);
  });

  [
    [-0.16, -0.2],
    [0.16, -0.2],
    [-0.16, 0.2],
    [0.16, 0.2],
  ].forEach(([lx, lz]) => {
    const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.068, 0.16, 6, 10), pinkMat);
    leg.position.set(lx, 0.18, lz);
    g.add(leg);

    const hoof = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.072, 0.06, 8), hoofMat);
    hoof.position.set(lx, 0.03, lz);
    g.add(hoof);
  });

  return g;
}

function buildProceduralFox() {
  const g = new THREE.Group();
  const orangeMat = createMaterial(0xf26b21, 0.68);
  const creamMat = createMaterial(0xfff5e6, 0.72);
  const darkMat = createMaterial(0x2a2422, 0.65);

  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 0.42, 8, 14), orangeMat);
  body.rotation.x = Math.PI / 2;
  body.position.set(0, 0.46, 0);
  g.add(body);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 14, 12), orangeMat);
  head.position.set(0, 0.64, 0.38);
  g.add(head);

  const muzzle = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.24, 10), creamMat);
  muzzle.rotation.x = Math.PI / 2;
  muzzle.position.set(0, 0.59, 0.58);
  g.add(muzzle);

  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 8), darkMat);
  nose.position.set(0, 0.6, 0.7);
  g.add(nose);

  [-0.12, 0.12].forEach((ex) => {
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.065, 0.18, 8), orangeMat);
    ear.position.set(ex, 0.85, 0.36);
    ear.rotation.z = ex > 0 ? -0.2 : 0.2;
    g.add(ear);

    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 8), darkMat);
    eye.position.set(ex * 0.72, 0.68, 0.53);
    g.add(eye);
  });

  // Cauda fofa com ponta branca
  const tail = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.3, 6, 12), orangeMat);
  tail.rotation.x = 1.0;
  tail.position.set(0, 0.54, -0.44);
  g.add(tail);

  const tailTip = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 10), creamMat);
  tailTip.position.set(0, 0.65, -0.62);
  g.add(tailTip);

  [
    [-0.12, -0.22],
    [0.12, -0.22],
    [-0.12, 0.2],
    [0.12, 0.2],
  ].forEach(([lx, lz]) => {
    const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.24, 6, 8), darkMat);
    leg.position.set(lx, 0.18, lz);
    g.add(leg);
  });

  return g;
}

function buildProceduralEgg() {
  const g = new THREE.Group();
  const eggMat = createMaterial(0xfff7e4, 0.42);
  const egg = new THREE.Mesh(new THREE.SphereGeometry(0.18, 16, 14), eggMat);
  egg.scale.set(0.86, 1.18, 0.86);
  egg.position.y = 0.21;
  g.add(egg);
  return g;
}

function buildProceduralEggCrate() {
  const g = new THREE.Group();
  const woodMat = createMaterial(0xc88848, 0.82);
  const woodDarkMat = createMaterial(0xa46830, 0.84);
  const eggMat = createMaterial(0xfff7e4, 0.42);

  const base = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.12, 0.54), woodDarkMat);
  base.position.y = 0.06;
  g.add(base);

  const sideFB = new THREE.BoxGeometry(0.76, 0.28, 0.06);
  [-0.24, 0.24].forEach((z) => {
    const wall = new THREE.Mesh(sideFB, woodMat);
    wall.position.set(0, 0.2, z);
    g.add(wall);
  });

  const sideLR = new THREE.BoxGeometry(0.06, 0.28, 0.42);
  [-0.35, 0.35].forEach((x) => {
    const wall = new THREE.Mesh(sideLR, woodMat);
    wall.position.set(x, 0.2, 0);
    g.add(wall);
  });

  // 6 ovinhos dentro da caixa (compartilham geometria e não precisam projetar sombra individual)
  const miniEggGeo = new THREE.SphereGeometry(0.085, 8, 8);
  [-0.2, 0, 0.2].forEach((x) => {
    [-0.1, 0.1].forEach((z) => {
      const egg = new THREE.Mesh(miniEggGeo, eggMat);
      egg.scale.set(0.88, 1.2, 0.88);
      egg.position.set(x, 0.24, z);
      egg.userData.noCastShadow = true;
      g.add(egg);
    });
  });

  return g;
}

function buildProceduralCash() {
  const g = new THREE.Group();
  const billMat = createMaterial(0x38b959, 0.55);
  const bandMat = createMaterial(0xffd24c, 0.42, 0.2);

  const stack = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.16, 0.3), billMat);
  stack.position.y = 0.08;
  g.add(stack);

  const band = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.172, 0.312), bandMat);
  band.position.y = 0.08;
  g.add(band);

  return g;
}

function buildProceduralTruck() {
  const g = new THREE.Group();
  const bodyMat = createMaterial(0xe6483d, 0.52, 0.08);
  const cabRoofMat = createMaterial(0xf5f5f5, 0.5);
  const glassMat = createMaterial(0x88dcff, 0.2, 0.1);
  const bedWoodMat = createMaterial(0xb97a3e, 0.82);
  const wheelMat = createMaterial(0x2b2d30, 0.82);
  const rimMat = createMaterial(0xe8edf2, 0.4, 0.25);
  const lightMat = createMaterial(0xfff08a, 0.3);

  // Chassi
  const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.42, 3.6), bodyMat);
  chassis.position.set(0, 0.62, 0);
  g.add(chassis);

  // Capô dianteiro
  const hood = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.46, 1.05), bodyMat);
  hood.position.set(0, 0.92, 1.24);
  g.add(hood);

  // Cabine
  const cab = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.96, 1.18), bodyMat);
  cab.position.set(0, 1.32, 0.34);
  g.add(cab);

  const roof = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.12, 1.24), cabRoofMat);
  roof.position.set(0, 1.84, 0.34);
  g.add(roof);

  // Para-brisa e janelas
  const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.54, 0.08), glassMat);
  windshield.position.set(0, 1.42, 0.92);
  g.add(windshield);

  // Caçamba traseira de madeira
  const bedFloor = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.14, 1.56), bedWoodMat);
  bedFloor.position.set(0, 0.86, -1.04);
  g.add(bedFloor);

  const bedSide = new THREE.BoxGeometry(0.12, 0.48, 1.62);
  [-0.78, 0.78].forEach((x) => {
    const wall = new THREE.Mesh(bedSide, bedWoodMat);
    wall.position.set(x, 1.12, -1.04);
    g.add(wall);
  });

  const tailgate = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.48, 0.12), bedWoodMat);
  tailgate.position.set(0, 1.12, -1.8);
  g.add(tailgate);

  // Faróis
  [-0.56, 0.56].forEach((lx) => {
    const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.08, 12), lightMat);
    lamp.rotation.x = Math.PI / 2;
    lamp.position.set(lx, 0.88, 1.8);
    g.add(lamp);
  });

  // 4 Rodas
  const wheelCoords = [
    [-0.88, 1.12],
    [0.88, 1.12],
    [-0.88, -1.1],
    [0.88, -1.1],
  ];
  wheelCoords.forEach(([wx, wz]) => {
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.28, 16), wheelMat);
    wheel.rotation.z = Math.PI / 2;
    wheel.position.set(wx, 0.42, wz);
    g.add(wheel);

    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.3, 12), rimMat);
    rim.rotation.z = Math.PI / 2;
    rim.position.set(wx, 0.42, wz);
    g.add(rim);
  });

  return g;
}

function buildProceduralBarn() {
  const g = new THREE.Group();
  const redMat = createMaterial(0xd93c36, 0.76);
  const trimMat = createMaterial(0xfbfaf6, 0.72);
  const roofMat = createMaterial(0x5d4438, 0.8);
  const doorMat = createMaterial(0x9a2c28, 0.78);

  const walls = new THREE.Mesh(new THREE.BoxGeometry(5.2, 3.0, 4.4), redMat);
  walls.position.y = 1.5;
  g.add(walls);

  // Telhado estilo celeiro
  const roofShape = new THREE.Shape();
  roofShape.moveTo(-2.9, 0);
  roofShape.lineTo(-2.0, 1.25);
  roofShape.lineTo(0, 2.05);
  roofShape.lineTo(2.0, 1.25);
  roofShape.lineTo(2.9, 0);
  roofShape.closePath();

  const roofGeo = new THREE.ExtrudeGeometry(roofShape, {
    depth: 4.8,
    bevelEnabled: false,
  });
  roofGeo.translate(0, 2.95, -2.4);
  const roof = new THREE.Mesh(roofGeo, roofMat);
  g.add(roof);

  // Porta com moldura branca
  const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(1.85, 2.1, 0.14), trimMat);
  doorFrame.position.set(0, 1.05, 2.2);
  g.add(doorFrame);

  const doorInner = new THREE.Mesh(new THREE.BoxGeometry(1.56, 1.88, 0.18), doorMat);
  doorInner.position.set(0, 0.98, 2.21);
  g.add(doorInner);

  // Detalhe em X branco na porta
  [0.68, -0.68].forEach((rot) => {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.05, 0.22), trimMat);
    bar.position.set(0, 1.0, 2.22);
    bar.rotation.z = rot;
    g.add(bar);
  });

  // Janela superior redonda
  const loftWindow = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.18, 16), trimMat);
  loftWindow.rotation.x = Math.PI / 2;
  loftWindow.position.set(0, 3.65, 2.38);
  g.add(loftWindow);

  return g;
}

// Geometrias e materiais compartilhados para clientes NPCs (zero alocação em spawn)
let CUSTOMER_SHARED = null;
function getCustomerSharedResources() {
  if (CUSTOMER_SHARED) return CUSTOMER_SHARED;
  CUSTOMER_SHARED = {
    legGeo: new THREE.CapsuleGeometry(0.1, 0.28, 4, 8),
    torsoGeo: new THREE.CapsuleGeometry(0.25, 0.34, 6, 10),
    armGeo: new THREE.CapsuleGeometry(0.08, 0.24, 4, 8),
    headGeo: new THREE.SphereGeometry(0.24, 12, 10),
    hairGeo: new THREE.SphereGeometry(0.25, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.58),
    eyeGeo: new THREE.SphereGeometry(0.032, 6, 6),
    skinMat: createMaterial(0xffd3b0, 0.62),
    eyeMat: createMaterial(0x1f2428, 0.3),
    shirtMats: [0x3ca6ff, 0xff7b47, 0x9b5de5, 0x2ec4b6, 0xf15bb5, 0xffbe0b].map((c) =>
      createMaterial(c, 0.7)
    ),
    pantsMats: [0x33415c, 0x4a5759, 0x5c4742, 0x2b3a4a].map((c) => createMaterial(c, 0.78)),
    hairMats: [0x3b271c, 0x6f4518, 0xd4a359, 0x222222].map((c) => createMaterial(c, 0.75)),
  };
  return CUSTOMER_SHARED;
}

function buildProceduralCustomer() {
  const res = getCustomerSharedResources();
  const g = new THREE.Group();
  const shirtMat = res.shirtMats[Math.floor(Math.random() * res.shirtMats.length)];
  const pantsMat = res.pantsMats[Math.floor(Math.random() * res.pantsMats.length)];
  const hairMat = res.hairMats[Math.floor(Math.random() * res.hairMats.length)];

  [-0.14, 0.14].forEach((lx) => {
    const leg = new THREE.Mesh(res.legGeo, pantsMat);
    leg.position.set(lx, 0.28, 0);
    g.add(leg);
  });

  const torso = new THREE.Mesh(res.torsoGeo, shirtMat);
  torso.position.set(0, 0.84, 0);
  g.add(torso);

  [-0.33, 0.33].forEach((ax) => {
    const arm = new THREE.Mesh(res.armGeo, shirtMat);
    arm.position.set(ax, 0.82, 0);
    g.add(arm);
  });

  const head = new THREE.Mesh(res.headGeo, res.skinMat);
  head.position.set(0, 1.32, 0);
  g.add(head);

  const hair = new THREE.Mesh(res.hairGeo, hairMat);
  hair.position.set(0, 1.35, -0.02);
  hair.userData.noCastShadow = true;
  g.add(hair);

  [-0.085, 0.085].forEach((ex) => {
    const eye = new THREE.Mesh(res.eyeGeo, res.eyeMat);
    eye.position.set(ex, 1.34, 0.21);
    eye.userData.noCastShadow = true;
    g.add(eye);
  });

  return g;
}

function buildProceduralCorn() {
  const g = new THREE.Group();
  const cobMat = createMaterial(0xffd23f, 0.52);
  const huskMat = createMaterial(0x52b748, 0.72);

  const cob = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.28, 6, 10), cobMat);
  cob.position.y = 0.24;
  cob.rotation.z = 0.25;
  g.add(cob);

  const leafL = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.26, 6), huskMat);
  leafL.position.set(-0.08, 0.14, 0);
  leafL.rotation.z = 0.6;
  g.add(leafL);

  const leafR = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.26, 6), huskMat);
  leafR.position.set(0.09, 0.12, 0.04);
  leafR.rotation.z = -0.35;
  g.add(leafR);

  return g;
}

function buildProceduralFeedBag() {
  const g = new THREE.Group();
  const sackMat = createMaterial(0xdcb47a, 0.85);
  const bandMat = createMaterial(0x4caf50, 0.65);

  const body = new THREE.Mesh(new THREE.SphereGeometry(0.26, 12, 10), sackMat);
  body.scale.set(1.05, 1.18, 0.82);
  body.position.y = 0.28;
  g.add(body);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.09, 0.14, 10), sackMat);
  neck.position.y = 0.56;
  g.add(neck);

  const tie = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.032, 6, 12), bandMat);
  tie.rotation.x = Math.PI / 2;
  tie.position.y = 0.5;
  tie.userData.noCastShadow = true;
  g.add(tie);

  return g;
}

function buildProceduralMilk() {
  const g = new THREE.Group();
  const bottleMat = createMaterial(0xf8fbff, 0.32);
  const capMat = createMaterial(0x38bdf8, 0.45);

  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 0.3, 12), bottleMat);
  body.position.y = 0.15;
  g.add(body);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.12, 0.1, 10), bottleMat);
  neck.position.y = 0.35;
  g.add(neck);

  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.082, 0.06, 10), capMat);
  cap.position.y = 0.42;
  g.add(cap);

  return g;
}

function buildProceduralMilkCrate() {
  const g = new THREE.Group();
  const crateMat = createMaterial(0x38bdf8, 0.55);
  const crateDark = createMaterial(0x0284c7, 0.6);
  const bottleMat = createMaterial(0xf8fbff, 0.35);

  const base = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.1, 0.56), crateDark);
  base.position.y = 0.05;
  g.add(base);

  const wallFB = new THREE.BoxGeometry(0.74, 0.26, 0.06);
  [-0.25, 0.25].forEach((z) => {
    const w = new THREE.Mesh(wallFB, crateMat);
    w.position.set(0, 0.18, z);
    g.add(w);
  });

  const wallLR = new THREE.BoxGeometry(0.06, 0.26, 0.44);
  [-0.34, 0.34].forEach((x) => {
    const w = new THREE.Mesh(wallLR, crateMat);
    w.position.set(x, 0.18, 0);
    g.add(w);
  });

  const miniBottleGeo = new THREE.CylinderGeometry(0.08, 0.09, 0.28, 8);
  [-0.17, 0.17].forEach((x) => {
    [-0.1, 0.1].forEach((z) => {
      const b = new THREE.Mesh(miniBottleGeo, bottleMat);
      b.position.set(x, 0.24, z);
      b.userData.noCastShadow = true;
      g.add(b);
    });
  });

  return g;
}

function buildProceduralHoneyJar() {
  const g = new THREE.Group();
  const honeyMat = createMaterial(0xf59e0b, 0.28, 0.06);
  const lidMat = createMaterial(0xef4444, 0.55);
  const labelMat = createMaterial(0xfffbeb, 0.7);

  const jar = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.17, 0.34, 10), honeyMat);
  jar.position.y = 0.17;
  g.add(jar);

  const label = new THREE.Mesh(new THREE.CylinderGeometry(0.168, 0.168, 0.12, 10), labelMat);
  label.position.y = 0.17;
  g.add(label);

  const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.155, 0.08, 10), lidMat);
  lid.position.y = 0.37;
  g.add(lid);

  return g;
}

function buildProceduralCake() {
  const g = new THREE.Group();
  const spongeMat = createMaterial(0xf3c26b, 0.7);
  const glazeMat = createMaterial(0xf59e0b, 0.32, 0.08);
  const creamMat = createMaterial(0xfffbeb, 0.55);
  const berryMat = createMaterial(0xef4444, 0.4);

  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.3, 0.24, 14), spongeMat);
  base.position.y = 0.12;
  g.add(base);

  const glaze = new THREE.Mesh(new THREE.CylinderGeometry(0.29, 0.29, 0.1, 14), glazeMat);
  glaze.position.y = 0.26;
  g.add(glaze);

  const cream = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), creamMat);
  cream.scale.set(1, 0.65, 1);
  cream.position.y = 0.35;
  cream.userData.noCastShadow = true;
  g.add(cream);

  const berry = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 8), berryMat);
  berry.position.y = 0.43;
  berry.userData.noCastShadow = true;
  g.add(berry);

  return g;
}

function buildProceduralTruffle() {
  const g = new THREE.Group();
  const truffleMat = new THREE.MeshStandardMaterial({
    color: 0x5b3424,
    emissive: 0x3b1d52,
    emissiveIntensity: 0.35,
    roughness: 0.48,
  });
  const body = new THREE.Mesh(new THREE.DodecahedronGeometry(0.2, 1), truffleMat);
  body.scale.set(1.1, 0.85, 1.0);
  body.position.y = 0.19;
  g.add(body);
  return g;
}

function buildProceduralGoldenEgg() {
  const g = new THREE.Group();
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xffd700,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.45,
    roughness: 0.22,
    metalness: 0.55,
  });
  const egg = new THREE.Mesh(new THREE.SphereGeometry(0.2, 14, 12), goldMat);
  egg.scale.set(0.86, 1.18, 0.86);
  egg.position.y = 0.24;
  g.add(egg);
  return g;
}

function buildGenericFallback() {
  const g = new THREE.Group();
  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(0.35, 16, 14),
    createMaterial(0xffb84d, 0.6)
  );
  mesh.position.y = 0.35;
  g.add(mesh);
  return g;
}

const PROCEDURAL_BUILDERS = {
  farmer: buildProceduralFarmer,
  chicken: buildProceduralChicken,
  cow: buildProceduralCow,
  pig: buildProceduralPig,
  fox: buildProceduralFox,
  egg: buildProceduralEgg,
  egg_crate: buildProceduralEggCrate,
  cash: buildProceduralCash,
  truck: buildProceduralTruck,
  barn: buildProceduralBarn,
  customer: buildProceduralCustomer,
  corn: buildProceduralCorn,
  feed_bag: buildProceduralFeedBag,
  milk: buildProceduralMilk,
  milk_crate: buildProceduralMilkCrate,
  honey_jar: buildProceduralHoneyJar,
  cake: buildProceduralCake,
  truffle: buildProceduralTruffle,
  golden_egg: buildProceduralGoldenEgg,
};

/* ============================================================================
 * Helpers Visuais 2D/3D (Zonas Tracejadas, Pads de Desbloqueio e Balões 3D)
 * ============================================================================ */

export function createDashedZoneMesh(width, depth, colorHex = '#ffffff', label = '') {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  ctx.clearRect(0, 0, 256, 256);

  // Fundo translúcido suave
  ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.beginPath();
  ctx.roundRect(14, 14, 228, 228, 28);
  ctx.fill();

  // Borda tracejada vibrante
  ctx.strokeStyle = colorHex;
  ctx.lineWidth = 10;
  ctx.setLineDash([22, 14]);
  ctx.beginPath();
  ctx.roundRect(14, 14, 228, 228, 28);
  ctx.stroke();

  if (label) {
    ctx.setLineDash([]);
    ctx.font = 'bold 34px Fredoka, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(20, 42, 26, 0.55)';
    ctx.fillText(label, 128, 132);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(label, 128, 128);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(width, depth),
    new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      depthWrite: false,
    })
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.035;
  return mesh;
}

function drawPadConfirmRing(ctx, confirmRatio) {
  if (confirmRatio <= 0 || confirmRatio >= 1) return;
  const cx = 128;
  const cy = 128;
  const radius = 104;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineWidth = 14;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = '#ffe047';
  ctx.beginPath();
  ctx.arc(cx, cy, radius, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * confirmRatio);
  ctx.stroke();
  ctx.restore();
}

export function drawUnlockPadCanvas(ctx, remainingCost, progress, confirmRatio = 0) {
  const w = 256;
  const h = 256;
  ctx.clearRect(0, 0, w, h);

  // Base verde estilo arcade idle
  ctx.fillStyle = '#2ecc71';
  ctx.beginPath();
  ctx.roundRect(16, 16, w - 32, h - 32, 36);
  ctx.fill();

  // Barra de preenchimento conforme o dinheiro é drenado
  if (progress > 0) {
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(22, 22, w - 44, h - 44, 30);
    ctx.clip();
    ctx.fillStyle = '#ffe047';
    const fillH = (h - 44) * Math.min(1, progress);
    ctx.fillRect(22, h - 22 - fillH, w - 44, fillH);
    ctx.restore();
  }

  // Borda branca grossa
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.roundRect(16, 16, w - 32, h - 32, 36);
  ctx.stroke();

  // Anel de confirmação (~0.6s) antes de começar a descontar dinheiro
  drawPadConfirmRing(ctx, confirmRatio);

  // Texto do custo restante
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 42px Fredoka, sans-serif';
  ctx.fillStyle = 'rgba(18, 56, 26, 0.35)';
  ctx.fillText('❄️', w / 2, 86);

  ctx.font = '700 62px Fredoka, sans-serif';
  const label = `$${Math.ceil(remainingCost)}`;
  ctx.strokeStyle = 'rgba(20, 62, 30, 0.72)';
  ctx.lineWidth = 10;
  ctx.strokeText(label, w / 2, 162);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(label, w / 2, 162);
}

export function drawOrderBubbleCanvas(ctx, orderLabelOrCount, patienceRatio, state = 'waiting', itemIcon = '📦') {
  const w = 256;
  const h = 160;
  ctx.clearRect(0, 0, w, h);

  // Balão arredondado com pontinha embaixo
  ctx.fillStyle = 'rgba(255, 255, 255, 0.96)';
  ctx.strokeStyle = state === 'angry' ? '#ef4444' : state === 'happy' ? '#22c55e' : '#2f4534';
  ctx.lineWidth = 7;

  ctx.beginPath();
  ctx.roundRect(14, 10, w - 28, 114, 28);
  ctx.fill();
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(w / 2 - 16, 122);
  ctx.lineTo(w / 2, 148);
  ctx.lineTo(w / 2 + 16, 122);
  ctx.closePath();
  ctx.fill();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  if (state === 'angry') {
    ctx.font = '700 64px Fredoka, sans-serif';
    ctx.fillText('😠', w / 2, 68);
    return;
  }

  if (state === 'happy') {
    ctx.font = '700 60px Fredoka, sans-serif';
    ctx.fillText('😄✨', w / 2, 68);
    return;
  }

  // Pedido simples ou combinado (ex: "📦x2  🧃x1")
  const text =
    typeof orderLabelOrCount === 'string'
      ? orderLabelOrCount
      : `${itemIcon} x${orderLabelOrCount}`;
  ctx.font = text.length > 8 ? '700 32px Fredoka, sans-serif' : '700 44px Fredoka, sans-serif';
  ctx.fillStyle = '#253328';
  ctx.fillText(text, w / 2, 54);

  // Barra de humor / paciência
  const barX = 36;
  const barY = 92;
  const barW = w - 72;
  const barH = 18;
  ctx.fillStyle = '#e5ece7';
  ctx.beginPath();
  ctx.roundRect(barX, barY, barW, barH, 9);
  ctx.fill();

  const clamped = Math.max(0, Math.min(1, patienceRatio));
  let barColor = '#2ecc71';
  if (clamped < 0.28) barColor = '#ef4444';
  else if (clamped < 0.58) barColor = '#f59e0b';

  if (clamped > 0) {
    ctx.fillStyle = barColor;
    ctx.beginPath();
    ctx.roundRect(barX, barY, Math.max(12, barW * clamped), barH, 9);
    ctx.fill();
  }
}

export function drawPackerProgressCanvas(ctx, currentItems, requiredItems, processRatio = 0, itemIcon = '🥚', starLevel = 1) {
  const w = 256;
  const h = 112;
  ctx.clearRect(0, 0, w, h);

  // Pílula arredondada discreta acima da máquina (borda dourada em níveis altos!)
  ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
  ctx.strokeStyle =
    starLevel >= 5 ? '#f59e0b' : processRatio > 0 ? '#22c55e' : '#2688f2';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.roundRect(14, 10, w - 28, h - 20, 26);
  ctx.fill();
  ctx.stroke();

  // Estrelas discretas no topo quando evoluída (★..★★★★★)
  if (starLevel > 1) {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '700 18px Fredoka, sans-serif';
    ctx.fillStyle = '#f59e0b';
    ctx.fillText('★'.repeat(Math.min(5, starLevel)), w / 2, 23);
  }

  const shownItems = Math.min(requiredItems, currentItems);
  const textY = starLevel > 1 ? 51 : 44;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 36px Fredoka, sans-serif';
  ctx.fillStyle = '#1e344d';

  if (itemIcon === '🥛') {
    // Ícone vetorial azul de alto contraste para o leite contra o fundo branco
    ctx.fillStyle = '#0284c7';
    ctx.beginPath();
    ctx.arc(84, textY - 2, 20, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.roundRect(77, textY - 7, 14, 16, 4);
    ctx.fill();
    ctx.fillRect(80, textY - 13, 8, 7);

    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(79, textY - 16, 10, 4);

    ctx.fillStyle = '#0c4a6e';
    ctx.fillText(`${shownItems}/${requiredItems}`, 152, textY);
  } else {
    ctx.fillText(`${itemIcon} ${shownItems}/${requiredItems}`, w / 2, textY);
  }

  // Barra de progresso discreta
  const barX = 36;
  const barY = 72;
  const barW = w - 72;
  const barH = 16;
  ctx.fillStyle = '#e2ebf3';
  ctx.beginPath();
  ctx.roundRect(barX, barY, barW, barH, 8);
  ctx.fill();

  const fillRatio =
    processRatio > 0
      ? Math.min(1, processRatio)
      : Math.min(1, shownItems / Math.max(1, requiredItems));

  if (fillRatio > 0) {
    ctx.fillStyle = processRatio > 0 ? '#22c55e' : '#38bdf8';
    ctx.beginPath();
    ctx.roundRect(barX, barY, Math.max(12, barW * fillRatio), barH, 8);
    ctx.fill();
  }
}

export function drawHelperHirePadCanvas(ctx, icon, label, remainingCost, progress, confirmRatio = 0) {
  const w = 256;
  const h = 256;
  ctx.clearRect(0, 0, w, h);

  ctx.fillStyle = '#26a69a';
  ctx.beginPath();
  ctx.roundRect(14, 14, w - 28, h - 28, 36);
  ctx.fill();

  if (progress > 0) {
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(20, 20, w - 40, h - 40, 30);
    ctx.clip();
    ctx.fillStyle = '#ffe047';
    const fillH = (h - 40) * Math.min(1, progress);
    ctx.fillRect(20, h - 20 - fillH, w - 40, fillH);
    ctx.restore();
  }

  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.roundRect(14, 14, w - 28, h - 28, 36);
  ctx.stroke();

  // Anel de confirmação (~0.6s) antes de começar a descontar dinheiro
  drawPadConfirmRing(ctx, confirmRatio);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  ctx.font = '700 44px Fredoka, sans-serif';
  ctx.fillText(icon, w / 2, 68);

  ctx.font = '700 32px Fredoka, sans-serif';
  ctx.strokeStyle = 'rgba(18, 52, 46, 0.72)';
  ctx.lineWidth = 7;
  ctx.strokeText(label, w / 2, 124);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(label, w / 2, 124);

  const costText = `$${Math.ceil(remainingCost)}`;
  ctx.font = '700 50px Fredoka, sans-serif';
  ctx.strokeText(costText, w / 2, 182);
  ctx.fillText(costText, w / 2, 182);
}

export function drawUpgradePadCanvas(ctx) {
  const w = 256;
  const h = 256;
  ctx.clearRect(0, 0, w, h);

  ctx.fillStyle = '#f59e0b';
  ctx.beginPath();
  ctx.roundRect(14, 14, w - 28, h - 28, 38);
  ctx.fill();

  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.roundRect(14, 14, w - 28, h - 28, 38);
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 62px Fredoka, sans-serif';
  ctx.fillText('⬆️', w / 2, 92);

  ctx.font = '700 36px Fredoka, sans-serif';
  ctx.strokeStyle = 'rgba(92, 52, 8, 0.75)';
  ctx.lineWidth = 7;
  ctx.strokeText('UPGRADES', w / 2, 174);
  ctx.fillStyle = '#ffffff';
  ctx.fillText('UPGRADES', w / 2, 174);
}

export function createWaitingIconTexture(symbol = '⏳') {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(64, 64, 48, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 54px Fredoka, sans-serif';
  ctx.fillText(symbol, 64, 68);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Construtor leve de ajudante NPC usando geometrias compartilhadas
export function createHelperVisual(shirtColor, hatColor) {
  const res = getCustomerSharedResources();
  const root = new THREE.Group();

  const shirtMat = createMaterial(shirtColor, 0.65);
  const hatMat = createMaterial(hatColor, 0.62);
  const pantsMat = res.pantsMats[0];

  [-0.14, 0.14].forEach((lx) => {
    const leg = new THREE.Mesh(res.legGeo, pantsMat);
    leg.position.set(lx, 0.28, 0);
    leg.castShadow = true;
    root.add(leg);
  });

  const torso = new THREE.Mesh(res.torsoGeo, shirtMat);
  torso.position.set(0, 0.84, 0);
  torso.castShadow = true;
  root.add(torso);

  [-0.33, 0.33].forEach((ax) => {
    const arm = new THREE.Mesh(res.armGeo, shirtMat);
    arm.position.set(ax, 0.82, 0);
    arm.castShadow = true;
    root.add(arm);
  });

  const head = new THREE.Mesh(res.headGeo, res.skinMat);
  head.position.set(0, 1.32, 0);
  head.castShadow = true;
  root.add(head);

  // Boné colorido do ajudante
  const capDome = new THREE.Mesh(res.hairGeo, hatMat);
  capDome.position.set(0, 1.38, 0);
  root.add(capDome);

  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.05, 0.2), hatMat);
  visor.position.set(0, 1.41, 0.22);
  root.add(visor);

  [-0.085, 0.085].forEach((ex) => {
    const eye = new THREE.Mesh(res.eyeGeo, res.eyeMat);
    eye.position.set(ex, 1.34, 0.21);
    root.add(eye);
  });

  return root;
}

/* ============================================================================
 * Textura Procedural de Grama Vibrante
 * ============================================================================ */

export function createStylizedGrassTexture() {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  // Base vibrante natural
  ctx.fillStyle = CONFIG.WORLD.grassPrimary;
  ctx.fillRect(0, 0, size, size);

  // Quadriculado bem suave (tons muito próximos para evitar aspecto de tabuleiro)
  const tile = size / 4;
  ctx.fillStyle = CONFIG.WORLD.grassSecondary;
  for (let y = 0; y < 4; y++) {
    for (let x = 0; x < 4; x++) {
      if ((x + y) % 2 === 0) {
        ctx.fillRect(x * tile, y * tile, tile, tile);
      }
    }
  }

  // Tufos sutis de grama natural com baixa opacidade
  ctx.globalAlpha = 0.45;
  ctx.fillStyle = CONFIG.WORLD.grassHighlight;
  for (let i = 0; i < 110; i++) {
    const gx = (i * 73) % size;
    const gy = (i * 139) % size;
    ctx.beginPath();
    ctx.ellipse(gx, gy, 6, 2.4, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1.0;

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(8, 7);
  texture.anisotropy = 4;
  return texture;
}

/* ============================================================================
 * AssetManager com GLTFLoader + Fallback Automático
 * ============================================================================ */

export class AssetManager {
  constructor() {
    this.loader = new GLTFLoader();
    this.cache = new Map();
    this.sources = new Map();
  }

  async loadAll(keys = Object.keys(CONFIG.MODELS)) {
    await Promise.all(keys.map((key) => this.loadModel(key)));
    return this.cache;
  }

  async loadModel(key) {
    if (this.cache.has(key)) {
      return this.cache.get(key);
    }

    const meta = CONFIG.MODELS[key] || { file: `${key}.glb`, targetHeight: 1.0 };
    const url = `${CONFIG.MODELS_BASE_PATH}${meta.file}`;

    const shouldCastShadow = !NO_CAST_SHADOW_KEYS.has(key);

    try {
      // Verifica rapidamente se o arquivo .glb existe para evitar erros ruidosos no parser
      const headRes = await fetch(url, { method: 'HEAD' });
      if (!headRes.ok) {
        throw new Error(`Modelo ${url} não encontrado (${headRes.status})`);
      }

      const gltf = await this.loader.loadAsync(url);
      const normalized = normalizeModel(gltf.scene, meta.targetHeight, shouldCastShadow);
      normalized.userData.assetKey = key;
      normalized.userData.isProcedural = false;
      normalized.userData.animations = gltf.animations || [];

      this.cache.set(key, normalized);
      this.sources.set(key, 'glb');
      return normalized;
    } catch {
      const builder = PROCEDURAL_BUILDERS[key] || buildGenericFallback;
      const rawProcedural = builder();
      const rigRef = rawProcedural.userData.rig || null;

      const normalized = normalizeModel(rawProcedural, meta.targetHeight, shouldCastShadow);
      normalized.userData.assetKey = key;
      normalized.userData.isProcedural = true;
      normalized.userData.hasProceduralRig = Boolean(rigRef);

      this.cache.set(key, normalized);
      this.sources.set(key, 'procedural');
      return normalized;
    }
  }

  /**
   * Retorna uma cópia pronta para inserir na cena reutilizando geometrias e materiais do cache.
   */
  instantiate(key) {
    const shouldCastShadow = !NO_CAST_SHADOW_KEYS.has(key);
    let template = this.cache.get(key);
    if (!template) {
      const builder = PROCEDURAL_BUILDERS[key] || buildGenericFallback;
      const meta = CONFIG.MODELS[key] || { targetHeight: 1.0 };
      template = normalizeModel(builder(), meta.targetHeight, shouldCastShadow);
      template.userData.assetKey = key;
      template.userData.isProcedural = true;
      this.cache.set(key, template);
      this.sources.set(key, 'procedural');
    }

    // Se for o fazendeiro procedural, construímos uma nova instância para preservar as referências do rig
    if (key === 'farmer' && template.userData.isProcedural) {
      const raw = buildProceduralFarmer();
      const rig = raw.userData.rig;
      const wrapped = normalizeModel(raw, CONFIG.MODELS.farmer.targetHeight, true);
      wrapped.userData.rig = rig;
      wrapped.userData.isProcedural = true;
      return wrapped;
    }

    // Se for cliente procedural, reutiliza geometrias e paleta de materiais compartilhadas
    if (key === 'customer' && template.userData.isProcedural) {
      const raw = buildProceduralCustomer();
      const wrapped = normalizeModel(raw, CONFIG.MODELS.customer.targetHeight, true);
      wrapped.userData.isProcedural = true;
      return wrapped;
    }

    const clone = template.clone(true);
    enableShadows(clone, shouldCastShadow);
    clone.userData = { ...template.userData };
    return clone;
  }
}
