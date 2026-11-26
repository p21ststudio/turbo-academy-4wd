import * as THREE from 'three';
import { getPartById } from '../../data/partsCatalog';
import { CarSetup } from '../../types/game';
import { createCowlDecalTexture } from './threeUtils';

export interface ExplodeTarget {
  object: THREE.Object3D;
  restPos: THREE.Vector3;
  explodeOffset: THREE.Vector3;
}

export interface BuiltMini4WD {
  root: THREE.Group;
  explodeTargets: ExplodeTarget[];
  spinParts: (delta: number, speedKmh: number) => void;
  dispose: () => void;
}

function createSpurGearGeometry(
  outerRadius: number,
  teethCount: number,
  thickness: number
): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  const innerRadius = outerRadius * 0.82;
  const step = (Math.PI * 2) / teethCount;

  for (let i = 0; i < teethCount; i++) {
    const a0 = i * step;
    const a1 = a0 + step * 0.22;
    const a2 = a0 + step * 0.35;
    const a3 = a0 + step * 0.65;
    const a4 = a0 + step * 0.78;

    const p0x = Math.cos(a0) * innerRadius;
    const p0y = Math.sin(a0) * innerRadius;
    if (i === 0) shape.moveTo(p0x, p0y);
    else shape.lineTo(p0x, p0y);

    shape.lineTo(Math.cos(a1) * innerRadius, Math.sin(a1) * innerRadius);
    shape.lineTo(Math.cos(a2) * outerRadius, Math.sin(a2) * outerRadius);
    shape.lineTo(Math.cos(a3) * outerRadius, Math.sin(a3) * outerRadius);
    shape.lineTo(Math.cos(a4) * innerRadius, Math.sin(a4) * innerRadius);
  }
  shape.closePath();

  const hole = new THREE.Path();
  hole.absarc(0, 0, outerRadius * 0.22, 0, Math.PI * 2, true);
  shape.holes.push(hole);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: true,
    bevelSegments: 1,
    steps: 1,
    bevelSize: 0.008,
    bevelThickness: 0.008,
  });
  geo.center();
  geo.rotateY(Math.PI / 2);
  return geo;
}

export function buildMini4WDCar(
  setup: CarSetup,
  maxAnisotropy = 4,
  castShadow = true,
  isGhost = false
): BuiltMini4WD {
  const root = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];
  const trackDisposable = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const bodyPart = getPartById(setup.bodyId);
  const motorPart = getPartById(setup.motorId);
  const gearPart = getPartById(setup.gearId);
  const tirePart = getPartById(setup.tireId);
  const rollerPart = getPartById(setup.rollerId);
  const batteryPart = getPartById(setup.batteryId);

  const explodeTargets: ExplodeTarget[] = [];
  const registerExplode = (object: THREE.Object3D, offset: THREE.Vector3) => {
    explodeTargets.push({
      object,
      restPos: object.position.clone(),
      explodeOffset: offset,
    });
  };

  const tireStyle = tirePart.visualStyle || (setup.tireId === 'tire_low_friction' ? 'low_friction' : setup.tireId === 'tire_soft_grip' ? 'soft_grip' : setup.tireId === 'tire_pulse_health' ? 'pulse_health' : setup.tireId === 'tire_carbon_legend' ? 'carbon' : 'standard');
  const motorStyle = motorPart.visualStyle || (setup.motorId === 'motor_torque_tuned' ? 'collar' : setup.motorId === 'motor_atomic_tuned' ? 'fins' : setup.motorId === 'motor_hyper_dash' ? 'towers' : setup.motorId === 'motor_plasma_quantum' ? 'quantum' : 'stock');
  const rollerStyle = rollerPart.visualStyle || (setup.rollerId === 'roller_titanium_gyro' ? 'titanium_gyro' : rollerPart.id === 'roller_frp_damper' ? 'frp_damper' : rollerPart.id === 'roller_aero_wing_19' ? 'aero_wing' : rollerPart.id === 'roller_alu_19' ? 'alu_19' : 'plastic_13');
  const batteryStyle = batteryPart.visualStyle || (setup.batteryId === 'battery_powerchamp' ? 'powerchamp' : setup.batteryId === 'battery_fusion_legend' ? 'fusion' : setup.batteryId === 'battery_bio_eco' ? 'bio_eco' : 'standard');

  // Tire dimension profiles per tireStyle so each tire looks visibly distinct
  const tireProfile =
    tireStyle === 'low_friction'
      ? { radius: 0.29, width: 0.17 }
      : tireStyle === 'soft_grip'
      ? { radius: 0.35, width: 0.27 }
      : tireStyle === 'pulse_health'
      ? { radius: 0.33, width: 0.24 }
      : tireStyle === 'carbon'
      ? { radius: 0.31, width: 0.23 }
      : { radius: 0.32, width: 0.22 };

  // Materials
  const chassisMat = trackDisposable(
    new THREE.MeshStandardMaterial({
      color: bodyPart.rarity === 'Legendary' ? 0x1e293b : 0x334155,
      roughness: 0.65,
      metalness: 0.15,
    })
  );

  const frpMat = trackDisposable(
    new THREE.MeshStandardMaterial({
      color:
        rollerStyle === 'titanium_gyro'
          ? 0x1e293b
          : rollerStyle === 'frp_damper'
          ? 0x991b1b
          : 0x0f172a,
      roughness: 0.42,
      metalness: rollerStyle === 'titanium_gyro' ? 0.55 : 0.25,
    })
  );

  const goldTrimMat = trackDisposable(
    new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      roughness: 0.22,
      metalness: 0.88,
    })
  );

  const cowlTex = trackDisposable(
    createCowlDecalTexture(
      setup.bodyColor || bodyPart.visualHex,
      bodyPart.rarity === 'Legendary' ? '#F59E0B' : '#FACC15',
      maxAnisotropy,
      setup.decalId || 'classic',
      setup.carNumber || '01'
    )
  );
  const cowlMat = trackDisposable(
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: cowlTex,
      roughness: 0.18,
      metalness: bodyPart.rarity === 'Legendary' ? 0.45 : 0.12,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
    })
  );

  const accentBodyMat = trackDisposable(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(setup.bodyColor || bodyPart.visualHex),
      roughness: 0.25,
      metalness: 0.35,
    })
  );

  const canopyMat = trackDisposable(
    new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      roughness: 0.12,
      metalness: 0.75,
    })
  );

  const motorCanMat = trackDisposable(
    new THREE.MeshStandardMaterial({
      color:
        motorStyle === 'towers'
          ? 0x991b1b
          : motorStyle === 'fins'
          ? 0x0284c7
          : motorStyle === 'quantum'
          ? 0x1e293b
          : 0xcbd5e1,
      roughness: 0.22,
      metalness: 0.88,
    })
  );

  const motorEndbellMat = trackDisposable(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(motorPart.visualHex),
      roughness: 0.36,
      metalness: motorStyle === 'quantum' ? 0.8 : 0.25,
    })
  );

  const gearMat = trackDisposable(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(gearPart.visualHex),
      roughness: 0.32,
      metalness: gearPart.rarity === 'Legendary' ? 0.85 : 0.2,
    })
  );

  const tireMat = trackDisposable(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(tirePart.visualHex),
      roughness: tireStyle === 'low_friction' ? 0.55 : 0.88,
      metalness: tireStyle === 'carbon' ? 0.15 : 0.02,
    })
  );

  const rimMat = trackDisposable(
    new THREE.MeshStandardMaterial({
      color:
        tireStyle === 'carbon'
          ? 0xf59e0b
          : tireStyle === 'soft_grip'
          ? 0x38bdf8
          : tireStyle === 'low_friction'
          ? 0xe2e8f0
          : 0xf8fafc,
      roughness: 0.22,
      metalness: tireStyle === 'carbon' ? 0.88 : 0.35,
    })
  );

  const rollerMat = trackDisposable(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(rollerPart.visualHex),
      roughness: 0.2,
      metalness: rollerPart.rarity === 'Standard' ? 0.1 : 0.88,
    })
  );

  const batteryMat = trackDisposable(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(batteryPart.visualHex),
      roughness: 0.28,
      metalness: batteryStyle === 'fusion' ? 0.78 : 0.45,
    })
  );

  // ==================== 1. CHASSIS & BUMPER PLATES ====================
  const chassisGroup = new THREE.Group();
  const basePlate = new THREE.Mesh(
    trackDisposable(new THREE.BoxGeometry(0.95, 0.1, 2.38)),
    chassisMat
  );
  basePlate.position.set(0, 0.27, 0);
  chassisGroup.add(basePlate);

  const isWideStay =
    rollerStyle === 'frp_damper' ||
    rollerStyle === 'titanium_gyro' ||
    rollerStyle === 'aero_wing';
  const frontBumperWidth = isWideStay ? 1.66 : 1.42;
  const rearBumperWidth = isWideStay ? 1.72 : 1.46;

  const frontBumper = new THREE.Mesh(
    trackDisposable(new THREE.BoxGeometry(frontBumperWidth, 0.06, isWideStay ? 0.36 : 0.28)),
    frpMat
  );
  frontBumper.position.set(0, 0.25, -1.25);
  chassisGroup.add(frontBumper);

  const rearStay = new THREE.Mesh(
    trackDisposable(new THREE.BoxGeometry(rearBumperWidth, 0.06, isWideStay ? 0.34 : 0.26)),
    frpMat
  );
  rearStay.position.set(0, 0.29, 1.25);
  chassisGroup.add(rearStay);

  // Wide butterfly stay wing-tips for FRP/Titanium kits
  if (isWideStay) {
    const wingPlateGeo = trackDisposable(new THREE.BoxGeometry(0.32, 0.05, 0.42));
    [-0.78, 0.78].forEach((x) => {
      const fPlate = new THREE.Mesh(wingPlateGeo, rollerStyle === 'titanium_gyro' ? goldTrimMat : frpMat);
      fPlate.position.set(x, 0.26, -1.16);
      fPlate.rotation.y = x < 0 ? 0.28 : -0.28;
      chassisGroup.add(fPlate);

      const rPlate = new THREE.Mesh(wingPlateGeo, rollerStyle === 'titanium_gyro' ? goldTrimMat : frpMat);
      rPlate.position.set(x, 0.3, 1.18);
      rPlate.rotation.y = x < 0 ? -0.25 : 0.25;
      chassisGroup.add(rPlate);
    });

    // Rear under-brake diffuser bar
    const brakeBar = new THREE.Mesh(
      trackDisposable(new THREE.BoxGeometry(1.18, 0.07, 0.14)),
      rollerStyle === 'titanium_gyro' ? goldTrimMat : rollerMat
    );
    brakeBar.position.set(0, 0.19, 1.32);
    chassisGroup.add(brakeBar);
  }

  root.add(chassisGroup);

  // ==================== 2. INTERNAL BATTERIES ====================
  const batteryGroup = new THREE.Group();
  const cellGeo = trackDisposable(new THREE.CylinderGeometry(0.11, 0.11, 0.84, 16));
  cellGeo.rotateX(Math.PI / 2);
  const capGeo = trackDisposable(new THREE.CylinderGeometry(0.05, 0.05, 0.05, 12));
  capGeo.rotateX(Math.PI / 2);

  [-0.17, 0.17].forEach((x) => {
    const cell = new THREE.Mesh(cellGeo, batteryMat);
    cell.position.set(x, 0.37, -0.08);
    batteryGroup.add(cell);

    const terminal = new THREE.Mesh(capGeo, goldTrimMat);
    terminal.position.set(x, 0.37, -0.52);
    batteryGroup.add(terminal);
  });

  if (batteryStyle === 'powerchamp') {
    const bandGeo = trackDisposable(new THREE.CylinderGeometry(0.114, 0.114, 0.18, 16));
    bandGeo.rotateX(Math.PI / 2);
    const bandMat = trackDisposable(
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3 })
    );
    [-0.17, 0.17].forEach((x) => {
      const band = new THREE.Mesh(bandGeo, bandMat);
      band.position.set(x, 0.37, -0.08);
      batteryGroup.add(band);
    });
  } else if (batteryStyle === 'fusion') {
    // Glowing cyan busbar + top finned capacitor plate
    const bridgeMat = trackDisposable(
      new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0284c7,
        emissiveIntensity: 0.75,
        roughness: 0.2,
      })
    );
    const bridge = new THREE.Mesh(
      trackDisposable(new THREE.BoxGeometry(0.46, 0.05, 0.24)),
      bridgeMat
    );
    bridge.position.set(0, 0.49, -0.08);
    batteryGroup.add(bridge);

    [-0.2, 0, 0.2].forEach((zOff) => {
      const fin = new THREE.Mesh(
        trackDisposable(new THREE.BoxGeometry(0.48, 0.04, 0.04)),
        goldTrimMat
      );
      fin.position.set(0, 0.51, -0.08 + zOff);
      batteryGroup.add(fin);
    });
  } else if (batteryStyle === 'bio_eco') {
    const bioMat = trackDisposable(
      new THREE.MeshStandardMaterial({
        color: new THREE.Color(batteryPart.visualHex),
        emissive: new THREE.Color(batteryPart.visualHex),
        emissiveIntensity: 0.45,
        roughness: 0.24,
      })
    );
    const bioBridge = new THREE.Mesh(
      trackDisposable(new THREE.BoxGeometry(0.44, 0.05, 0.44)),
      bioMat
    );
    bioBridge.position.set(0, 0.49, -0.08);
    batteryGroup.add(bioBridge);
  }

  root.add(batteryGroup);
  registerExplode(batteryGroup, new THREE.Vector3(0, 0.35, 0));

  // ==================== 2B. VISIBLE MASS BALANCE WEIGHT BLOCK ====================
  const balanceGroup = new THREE.Group();
  const balZ =
    setup.massBalance === 'front' ? -0.78 : setup.massBalance === 'rear' ? 0.62 : 0.02;
  const weightBlock = new THREE.Mesh(
    trackDisposable(new THREE.BoxGeometry(0.56, 0.09, 0.2)),
    goldTrimMat
  );
  weightBlock.position.set(0, 0.34, balZ);
  balanceGroup.add(weightBlock);
  root.add(balanceGroup);
  registerExplode(balanceGroup, new THREE.Vector3(0, 0.45, 0));

  // ==================== 3. MOTOR & TOOTHED GEAR ASSEMBLY ====================
  const motorGroup = new THREE.Group();
  const motorCan = new THREE.Mesh(
    trackDisposable(new THREE.CylinderGeometry(0.18, 0.18, 0.44, 18)),
    motorCanMat
  );
  motorCan.rotation.x = Math.PI / 2;
  motorCan.position.set(0.14, 0.42, 0.66);
  motorGroup.add(motorCan);

  const motorBell = new THREE.Mesh(
    trackDisposable(new THREE.CylinderGeometry(0.175, 0.175, 0.15, 18)),
    motorEndbellMat
  );
  motorBell.rotation.x = Math.PI / 2;
  motorBell.position.set(0.14, 0.42, 0.94);
  motorGroup.add(motorBell);

  // Distinct motor hardware upgrades driven by extensible motorStyle
  if (motorStyle === 'collar') {
    const collar = new THREE.Mesh(
      trackDisposable(new THREE.CylinderGeometry(0.205, 0.205, 0.08, 18)),
      goldTrimMat
    );
    collar.rotation.x = Math.PI / 2;
    collar.position.set(0.14, 0.42, 0.5);
    motorGroup.add(collar);
  } else if (motorStyle === 'fins') {
    for (let i = 0; i < 4; i++) {
      const fin = new THREE.Mesh(
        trackDisposable(new THREE.CylinderGeometry(0.22, 0.22, 0.025, 18)),
        motorEndbellMat
      );
      fin.rotation.x = Math.PI / 2;
      fin.position.set(0.14, 0.42, 0.5 + i * 0.09);
      motorGroup.add(fin);
    }
  } else if (motorStyle === 'towers') {
    const towerGeo = trackDisposable(new THREE.BoxGeometry(0.08, 0.14, 0.12));
    [-0.07, 0.07].forEach((xOff) => {
      const tower = new THREE.Mesh(towerGeo, goldTrimMat);
      tower.position.set(0.14 + xOff, 0.58, 0.92);
      motorGroup.add(tower);
    });
  } else if (motorStyle === 'quantum') {
    const coilMat = trackDisposable(
      new THREE.MeshStandardMaterial({
        color: new THREE.Color(motorPart.visualHex),
        emissive: new THREE.Color(motorPart.visualHex),
        emissiveIntensity: 0.65,
        roughness: 0.18,
      })
    );
    for (let i = 0; i < 3; i++) {
      const ring = new THREE.Mesh(
        trackDisposable(new THREE.TorusGeometry(0.21, 0.025, 8, 20)),
        coilMat
      );
      ring.position.set(0.14, 0.42, 0.52 + i * 0.14);
      motorGroup.add(ring);
    }
    const crown = new THREE.Mesh(
      trackDisposable(new THREE.BoxGeometry(0.26, 0.12, 0.36)),
      goldTrimMat
    );
    crown.position.set(0.14, 0.62, 0.66);
    motorGroup.add(crown);
  }

  // Real toothed spur gear scaled dynamically by gearRatio (extensible for any future ratio!)
  const ratio = gearPart.gearRatio ?? 4.2;
  const normRatio = Math.max(0, Math.min(1, (5.0 - ratio) / (5.0 - 3.3)));
  const gearSpec = {
    radius: Number((0.25 - normRatio * 0.095).toFixed(3)),
    teeth: Math.round(14 + normRatio * 8),
    counterRadius: Number((0.08 + normRatio * 0.05).toFixed(3)),
  };

  const spurGear = new THREE.Mesh(
    trackDisposable(createSpurGearGeometry(gearSpec.radius, gearSpec.teeth, 0.085)),
    gearMat
  );
  spurGear.position.set(-0.18, 0.42, 0.72);
  motorGroup.add(spurGear);

  const counterGear = new THREE.Mesh(
    trackDisposable(createSpurGearGeometry(gearSpec.counterRadius, 12, 0.075)),
    gearPart.rarity === 'Legendary' ? goldTrimMat : motorCanMat
  );
  counterGear.position.set(-0.18, 0.42, 0.42);
  motorGroup.add(counterGear);

  const propShaft = new THREE.Mesh(
    trackDisposable(new THREE.CylinderGeometry(0.026, 0.026, 1.5, 8)),
    gearPart.rarity === 'Legendary' ? goldTrimMat : motorCanMat
  );
  propShaft.rotation.x = Math.PI / 2;
  propShaft.position.set(-0.18, 0.4, 0);
  motorGroup.add(propShaft);

  root.add(motorGroup);
  registerExplode(motorGroup, new THREE.Vector3(0, 0.58, 0.28));

  // ==================== 4. DISTINCT AERODYNAMIC BODY COWLS ====================
  const bodyGroup = new THREE.Group();
  const cowlShape = new THREE.Shape();

  if (setup.bodyId === 'body_aero_viper') {
    // Low-slung razor needle-nose spear
    cowlShape.moveTo(-1.26, 0.0);
    cowlShape.lineTo(-1.12, 0.11);
    cowlShape.lineTo(-0.32, 0.28);
    cowlShape.lineTo(0.28, 0.36);
    cowlShape.lineTo(0.95, 0.24);
    cowlShape.lineTo(1.16, 0.04);
    cowlShape.lineTo(-1.26, 0.0);
  } else if (setup.bodyId === 'body_titan_turtle') {
    // Bulky armored jump-tank silhouette
    cowlShape.moveTo(-1.18, 0.04);
    cowlShape.lineTo(-1.02, 0.34);
    cowlShape.lineTo(-0.52, 0.52);
    cowlShape.lineTo(0.48, 0.56);
    cowlShape.lineTo(1.06, 0.42);
    cowlShape.lineTo(1.14, 0.08);
    cowlShape.lineTo(-1.18, 0.04);
  } else if (setup.bodyId === 'body_razor_bullet') {
    // Ultra-sleek salt-flat torpedo needle-nose
    cowlShape.moveTo(-1.34, 0.0);
    cowlShape.lineTo(-0.92, 0.14);
    cowlShape.lineTo(-0.2, 0.26);
    cowlShape.lineTo(0.45, 0.31);
    cowlShape.lineTo(1.18, 0.12);
    cowlShape.lineTo(1.22, 0.02);
    cowlShape.lineTo(-1.34, 0.0);
  } else if (setup.bodyId === 'body_mantis_drift') {
    // Narrow formula-style swept mantis nose & raised rear cowling
    cowlShape.moveTo(-1.3, 0.02);
    cowlShape.lineTo(-0.9, 0.16);
    cowlShape.lineTo(-0.28, 0.32);
    cowlShape.lineTo(0.25, 0.44);
    cowlShape.lineTo(0.88, 0.34);
    cowlShape.lineTo(1.1, 0.08);
    cowlShape.lineTo(-1.3, 0.02);
  } else if (setup.bodyId === 'body_atlas_crawler') {
    // High-clearance Dakar rally SUV profile
    cowlShape.moveTo(-1.16, 0.06);
    cowlShape.lineTo(-0.96, 0.3);
    cowlShape.lineTo(-0.36, 0.36);
    cowlShape.lineTo(-0.12, 0.58);
    cowlShape.lineTo(0.64, 0.58);
    cowlShape.lineTo(1.06, 0.44);
    cowlShape.lineTo(1.12, 0.1);
    cowlShape.lineTo(-1.16, 0.06);
  } else if (setup.bodyId === 'body_eclipse_gt') {
    // Smooth Le Mans prototype teardrop arch
    cowlShape.moveTo(-1.26, 0.02);
    cowlShape.lineTo(-0.95, 0.22);
    cowlShape.lineTo(-0.36, 0.46);
    cowlShape.lineTo(0.26, 0.48);
    cowlShape.lineTo(0.96, 0.26);
    cowlShape.lineTo(1.16, 0.06);
    cowlShape.lineTo(-1.26, 0.02);
  } else if (setup.bodyId === 'body_vortex_knight') {
    // Muscular high-arch stepped downforce cowl
    cowlShape.moveTo(-1.2, 0.02);
    cowlShape.lineTo(-1.08, 0.28);
    cowlShape.lineTo(-0.55, 0.34);
    cowlShape.lineTo(-0.15, 0.52);
    cowlShape.lineTo(0.45, 0.52);
    cowlShape.lineTo(1.02, 0.32);
    cowlShape.lineTo(1.12, 0.06);
    cowlShape.lineTo(-1.2, 0.02);
  } else if (setup.bodyId === 'body_hyper_dragon') {
    // Sculpted dragon nose + high spine + sharp tail
    cowlShape.moveTo(-1.28, 0.03);
    cowlShape.lineTo(-0.98, 0.24);
    cowlShape.lineTo(-0.52, 0.29);
    cowlShape.lineTo(-0.18, 0.48);
    cowlShape.lineTo(0.35, 0.54);
    cowlShape.lineTo(0.96, 0.38);
    cowlShape.lineTo(1.18, 0.08);
    cowlShape.lineTo(-1.28, 0.03);
  } else if (setup.bodyId === 'body_cyber_prism') {
    // Angular low-poly cyber prism silhouette
    cowlShape.moveTo(-1.26, 0.02);
    cowlShape.lineTo(-1.05, 0.18);
    cowlShape.lineTo(-0.48, 0.35);
    cowlShape.lineTo(0.05, 0.5);
    cowlShape.lineTo(0.68, 0.44);
    cowlShape.lineTo(1.14, 0.12);
    cowlShape.lineTo(-1.26, 0.02);
  } else {
    // body_sonic_blaze: classic balanced Mini 4WD curve
    cowlShape.moveTo(-1.14, 0.0);
    cowlShape.lineTo(-1.02, 0.21);
    cowlShape.lineTo(-0.34, 0.42);
    cowlShape.lineTo(0.32, 0.46);
    cowlShape.lineTo(0.94, 0.28);
    cowlShape.lineTo(1.08, 0.06);
    cowlShape.lineTo(-1.14, 0.0);
  }

  const cowlDepth =
    setup.bodyId === 'body_razor_bullet'
      ? 0.68
      : setup.bodyId === 'body_mantis_drift'
      ? 0.72
      : setup.bodyId === 'body_aero_viper'
      ? 0.78
      : setup.bodyId === 'body_titan_turtle'
      ? 0.94
      : setup.bodyId === 'body_atlas_crawler'
      ? 0.9
      : 0.86;
  const cowlGeo = trackDisposable(
    new THREE.ExtrudeGeometry(cowlShape, {
      depth: cowlDepth,
      bevelEnabled: true,
      bevelSegments: 3,
      steps: 1,
      bevelSize: 0.05,
      bevelThickness: 0.05,
    })
  );
  cowlGeo.rotateY(-Math.PI / 2);
  cowlGeo.translate(cowlDepth / 2, 0.32, 0);
  bodyGroup.add(new THREE.Mesh(cowlGeo, cowlMat));

  // Canopy + body-specific aero appendages
  if (setup.bodyId === 'body_aero_viper') {
    const canopy = new THREE.Mesh(
      trackDisposable(new THREE.BoxGeometry(0.48, 0.12, 0.82)),
      canopyMat
    );
    canopy.position.set(0, 0.65, 0.05);
    bodyGroup.add(canopy);

    // Front flat carbon splitter
    const splitter = new THREE.Mesh(
      trackDisposable(new THREE.BoxGeometry(1.16, 0.04, 0.28)),
      canopyMat
    );
    splitter.position.set(0, 0.31, -1.24);
    bodyGroup.add(splitter);

    // Swept GT rear wing with endplates
    const strutGeo = trackDisposable(new THREE.BoxGeometry(0.05, 0.32, 0.14));
    [-0.25, 0.25].forEach((x) => {
      const strut = new THREE.Mesh(strutGeo, canopyMat);
      strut.position.set(x, 0.66, 0.94);
      strut.rotation.x = -0.22;
      bodyGroup.add(strut);
    });
    const gtBlade = new THREE.Mesh(
      trackDisposable(new THREE.BoxGeometry(1.24, 0.05, 0.28)),
      accentBodyMat
    );
    gtBlade.position.set(0, 0.84, 1.02);
    gtBlade.rotation.x = 0.16;
    bodyGroup.add(gtBlade);

    const endplateGeo = trackDisposable(new THREE.BoxGeometry(0.04, 0.2, 0.34));
    [-0.63, 0.63].forEach((x) => {
      const ep = new THREE.Mesh(endplateGeo, canopyMat);
      ep.position.set(x, 0.84, 1.02);
      bodyGroup.add(ep);
    });
  } else if (setup.bodyId === 'body_titan_turtle') {
    // Armored cockpit visor + heavy bullbar + roof roll-cage rails + shock absorber block
    const visor = new THREE.Mesh(
      trackDisposable(new THREE.BoxGeometry(0.68, 0.16, 0.56)),
      canopyMat
    );
    visor.position.set(0, 0.88, -0.05);
    bodyGroup.add(visor);

    // Front angled steel bullbar guard
    const bullbar = new THREE.Mesh(
      trackDisposable(new THREE.BoxGeometry(1.16, 0.18, 0.22)),
      frpMat
    );
    bullbar.position.set(0, 0.42, -1.18);
    bullbar.rotation.x = 0.35;
    bodyGroup.add(bullbar);

    // Twin armored roof skid rails + side bumper armor pods
    const railGeo = trackDisposable(new THREE.CylinderGeometry(0.045, 0.045, 1.45, 10));
    railGeo.rotateX(Math.PI / 2);
    [-0.36, 0.36].forEach((x) => {
      const rail = new THREE.Mesh(railGeo, goldTrimMat);
      rail.position.set(x, 0.94, 0.12);
      bodyGroup.add(rail);

      const sidePod = new THREE.Mesh(
        trackDisposable(new THREE.BoxGeometry(0.16, 0.22, 1.05)),
        frpMat
      );
      sidePod.position.set(x < 0 ? -0.55 : 0.55, 0.48, 0.02);
      bodyGroup.add(sidePod);
    });

    // Stubby armored rear stabilizer tail
    const tailGuard = new THREE.Mesh(
      trackDisposable(new THREE.BoxGeometry(1.1, 0.12, 0.26)),
      accentBodyMat
    );
    tailGuard.position.set(0, 0.8, 1.02);
    bodyGroup.add(tailGuard);
  } else if (setup.bodyId === 'body_razor_bullet') {
    // Bubble jet canopy + covered wheel fairings + twin vertical tail-fins (no draggy wing!)
    const bubble = new THREE.Mesh(
      trackDisposable(new THREE.SphereGeometry(0.27, 16, 12)),
      canopyMat
    );
    bubble.scale.set(0.85, 0.58, 1.65);
    bubble.position.set(0, 0.62, 0.05);
    bodyGroup.add(bubble);

    // Aerodynamic front wheel covers (spats)
    const spatGeo = trackDisposable(new THREE.BoxGeometry(0.28, 0.26, 0.62));
    [-0.56, 0.56].forEach((x) => {
      const spat = new THREE.Mesh(spatGeo, cowlMat);
      spat.position.set(x, 0.42, -0.78);
      bodyGroup.add(spat);
    });

    // Needle nose tip spear
    const noseTip = new THREE.Mesh(
      trackDisposable(new THREE.ConeGeometry(0.22, 0.48, 12)),
      accentBodyMat
    );
    noseTip.rotation.x = -Math.PI / 2;
    noseTip.position.set(0, 0.38, -1.36);
    bodyGroup.add(noseTip);

    // Twin vertical salt-flat tail fins
    const finGeo = trackDisposable(new THREE.BoxGeometry(0.05, 0.34, 0.52));
    [-0.24, 0.24].forEach((x) => {
      const fin = new THREE.Mesh(finGeo, accentBodyMat);
      fin.position.set(x, 0.62, 0.96);
      fin.rotation.x = -0.25;
      bodyGroup.add(fin);
    });
  } else if (setup.bodyId === 'body_mantis_drift') {
    // Open-wheel formula canopy + forward-swept mantis sidepods + low wide drift wing
    const canopy = new THREE.Mesh(
      trackDisposable(new THREE.BoxGeometry(0.42, 0.14, 0.68)),
      canopyMat
    );
    canopy.position.set(0, 0.72, 0.05);
    bodyGroup.add(canopy);

    // Forward-swept mantis claw sidepods
    const podGeo = trackDisposable(new THREE.BoxGeometry(0.22, 0.14, 0.84));
    [-0.48, 0.48].forEach((x) => {
      const pod = new THREE.Mesh(podGeo, accentBodyMat);
      pod.position.set(x, 0.46, -0.35);
      pod.rotation.y = x < 0 ? 0.22 : -0.22;
      bodyGroup.add(pod);
    });

    // Wide front formula wing
    const fWing = new THREE.Mesh(
      trackDisposable(new THREE.BoxGeometry(1.32, 0.04, 0.26)),
      canopyMat
    );
    fWing.position.set(0, 0.34, -1.25);
    bodyGroup.add(fWing);

    // Low wide twin-element drift rear spoiler
    const rWing = new THREE.Mesh(
      trackDisposable(new THREE.BoxGeometry(1.36, 0.05, 0.3)),
      accentBodyMat
    );
    rWing.position.set(0, 0.72, 1.04);
    rWing.rotation.x = 0.2;
    bodyGroup.add(rWing);

    const rEpGeo = trackDisposable(new THREE.BoxGeometry(0.05, 0.24, 0.34));
    [-0.68, 0.68].forEach((x) => {
      const ep = new THREE.Mesh(rEpGeo, canopyMat);
      ep.position.set(x, 0.72, 1.04);
      bodyGroup.add(ep);
    });
  } else if (setup.bodyId === 'body_atlas_crawler') {
    // Tall rally cabin + roof LED lightbar + side snorkel + rally wing
    const cabin = new THREE.Mesh(
      trackDisposable(new THREE.BoxGeometry(0.68, 0.18, 0.66)),
      canopyMat
    );
    cabin.position.set(0, 0.85, 0.14);
    bodyGroup.add(cabin);

    // Roof LED lightbar with 4 bright rally pods
    const bar = new THREE.Mesh(
      trackDisposable(new THREE.BoxGeometry(0.76, 0.08, 0.12)),
      frpMat
    );
    bar.position.set(0, 0.96, -0.1);
    bodyGroup.add(bar);

    const lampMat = trackDisposable(
      new THREE.MeshStandardMaterial({
        color: 0xfef08a,
        emissive: 0xfacc15,
        emissiveIntensity: 0.7,
        roughness: 0.15,
      })
    );
    [-0.24, -0.08, 0.08, 0.24].forEach((x) => {
      const pod = new THREE.Mesh(
        trackDisposable(new THREE.CylinderGeometry(0.055, 0.055, 0.08, 10)),
        lampMat
      );
      pod.rotation.x = Math.PI / 2;
      pod.position.set(x, 0.96, -0.16);
      bodyGroup.add(pod);
    });

    // Side snorkel intake
    const snorkel = new THREE.Mesh(
      trackDisposable(new THREE.BoxGeometry(0.08, 0.42, 0.12)),
      frpMat
    );
    snorkel.position.set(0.46, 0.76, -0.2);
    bodyGroup.add(snorkel);

    // Rally roof spoiler
    const roofWing = new THREE.Mesh(
      trackDisposable(new THREE.BoxGeometry(1.06, 0.07, 0.28)),
      accentBodyMat
    );
    roofWing.position.set(0, 0.96, 0.94);
    roofWing.rotation.x = 0.18;
    bodyGroup.add(roofWing);
  } else if (setup.bodyId === 'body_eclipse_gt') {
    // Sleek Le Mans hypercar canopy + sculpted side air channels + swan-neck GT wing
    const canopy = new THREE.Mesh(
      trackDisposable(new THREE.SphereGeometry(0.32, 18, 14)),
      canopyMat
    );
    canopy.scale.set(0.95, 0.56, 1.45);
    canopy.position.set(0, 0.76, -0.04);
    bodyGroup.add(canopy);

    // Sculpted sidepod vents
    [-0.49, 0.49].forEach((x) => {
      const pod = new THREE.Mesh(
        trackDisposable(new THREE.BoxGeometry(0.14, 0.16, 1.08)),
        accentBodyMat
      );
      pod.position.set(x, 0.45, 0.04);
      bodyGroup.add(pod);
    });

    // Swan-neck top-mounted GT wing
    [-0.26, 0.26].forEach((x) => {
      const swan = new THREE.Mesh(
        trackDisposable(new THREE.BoxGeometry(0.05, 0.36, 0.14)),
        goldTrimMat
      );
      swan.position.set(x, 0.78, 0.92);
      swan.rotation.x = 0.2;
      bodyGroup.add(swan);
    });
    const gtWing = new THREE.Mesh(
      trackDisposable(new THREE.BoxGeometry(1.24, 0.05, 0.32)),
      cowlMat
    );
    gtWing.position.set(0, 0.94, 0.98);
    gtWing.rotation.x = 0.16;
    bodyGroup.add(gtWing);
  } else if (setup.bodyId === 'body_vortex_knight') {
    const canopy = new THREE.Mesh(
      trackDisposable(new THREE.BoxGeometry(0.58, 0.2, 0.68)),
      canopyMat
    );
    canopy.position.set(0, 0.78, -0.02);
    bodyGroup.add(canopy);

    // Roof air scoop
    const scoop = new THREE.Mesh(
      trackDisposable(new THREE.BoxGeometry(0.24, 0.14, 0.36)),
      accentBodyMat
    );
    scoop.position.set(0, 0.91, 0.16);
    bodyGroup.add(scoop);

    // Twin front aggressive fang canards
    const fangGeo = trackDisposable(new THREE.BoxGeometry(0.18, 0.08, 0.44));
    [-0.5, 0.5].forEach((x) => {
      const fang = new THREE.Mesh(fangGeo, accentBodyMat);
      fang.position.set(x, 0.39, -1.1);
      fang.rotation.y = x < 0 ? -0.22 : 0.22;
      bodyGroup.add(fang);
    });

    // Double-decker bi-plane rear wing
    const strutGeo = trackDisposable(new THREE.BoxGeometry(0.07, 0.46, 0.16));
    [-0.36, 0.36].forEach((x) => {
      const s = new THREE.Mesh(strutGeo, canopyMat);
      s.position.set(x, 0.78, 0.94);
      bodyGroup.add(s);
    });
    const lowerDeck = new THREE.Mesh(
      trackDisposable(new THREE.BoxGeometry(1.18, 0.05, 0.24)),
      cowlMat
    );
    lowerDeck.position.set(0, 0.8, 0.96);
    lowerDeck.rotation.x = 0.12;
    const upperDeck = new THREE.Mesh(
      trackDisposable(new THREE.BoxGeometry(1.28, 0.06, 0.28)),
      accentBodyMat
    );
    upperDeck.position.set(0, 1.01, 1.02);
    upperDeck.rotation.x = 0.22;
    bodyGroup.add(lowerDeck, upperDeck);
  } else if (setup.bodyId === 'body_hyper_dragon') {
    const canopy = new THREE.Mesh(
      trackDisposable(new THREE.BoxGeometry(0.54, 0.18, 0.76)),
      canopyMat
    );
    canopy.position.set(0, 0.8, -0.04);
    bodyGroup.add(canopy);

    // Dorsal golden shark-fin stabilizer
    const dorsalFin = new THREE.Mesh(
      trackDisposable(new THREE.BoxGeometry(0.06, 0.34, 0.64)),
      goldTrimMat
    );
    dorsalFin.position.set(0, 0.9, 0.56);
    dorsalFin.rotation.x = -0.25;
    bodyGroup.add(dorsalFin);

    // Twin forward dragon-horn aero blades + golden flank trim
    const hornGeo = trackDisposable(new THREE.BoxGeometry(0.12, 0.09, 0.56));
    [-0.44, 0.44].forEach((x) => {
      const horn = new THREE.Mesh(hornGeo, goldTrimMat);
      horn.position.set(x, 0.42, -1.12);
      horn.rotation.y = x < 0 ? -0.18 : 0.18;
      horn.rotation.x = 0.1;
      bodyGroup.add(horn);

      const flankBlade = new THREE.Mesh(
        trackDisposable(new THREE.BoxGeometry(0.1, 0.12, 1.15)),
        goldTrimMat
      );
      flankBlade.position.set(x < 0 ? -0.52 : 0.52, 0.44, 0);
      bodyGroup.add(flankBlade);
    });

    // Massive tri-plane gull-wing dragon spoiler
    [-0.32, 0.32].forEach((x) => {
      const pylon = new THREE.Mesh(
        trackDisposable(new THREE.BoxGeometry(0.07, 0.42, 0.18)),
        goldTrimMat
      );
      pylon.position.set(x, 0.8, 0.96);
      bodyGroup.add(pylon);
    });
    const centerWing = new THREE.Mesh(
      trackDisposable(new THREE.BoxGeometry(1.38, 0.06, 0.34)),
      cowlMat
    );
    centerWing.position.set(0, 0.98, 1.02);
    centerWing.rotation.x = 0.2;
    bodyGroup.add(centerWing);

    [-0.68, 0.68].forEach((x) => {
      const tip = new THREE.Mesh(
        trackDisposable(new THREE.BoxGeometry(0.28, 0.06, 0.38)),
        goldTrimMat
      );
      tip.position.set(x, 1.05, 1.02);
      tip.rotation.z = x < 0 ? -0.35 : 0.35;
      bodyGroup.add(tip);
    });
  } else if (setup.bodyId === 'body_cyber_prism') {
    const canopy = new THREE.Mesh(
      trackDisposable(new THREE.BoxGeometry(0.52, 0.16, 0.78)),
      canopyMat
    );
    canopy.position.set(0, 0.77, 0.02);
    bodyGroup.add(canopy);

    // Angular neon prism side blades
    [-0.5, 0.5].forEach((x) => {
      const prismFin = new THREE.Mesh(
        trackDisposable(new THREE.BoxGeometry(0.08, 0.24, 0.92)),
        accentBodyMat
      );
      prismFin.position.set(x, 0.56, 0.14);
      prismFin.rotation.z = x < 0 ? 0.26 : -0.26;
      bodyGroup.add(prismFin);
    });

    // Twin split cyber rear spoiler
    [-0.38, 0.38].forEach((x) => {
      const wingHalf = new THREE.Mesh(
        trackDisposable(new THREE.BoxGeometry(0.5, 0.06, 0.32)),
        accentBodyMat
      );
      wingHalf.position.set(x, 0.88, 1.0);
      wingHalf.rotation.z = x < 0 ? -0.18 : 0.18;
      wingHalf.rotation.x = 0.2;
      bodyGroup.add(wingHalf);
    });
  } else {
    // body_sonic_blaze classic hero styling
    const canopy = new THREE.Mesh(
      trackDisposable(new THREE.BoxGeometry(0.56, 0.18, 0.7)),
      canopyMat
    );
    canopy.position.set(0, 0.74, -0.02);
    bodyGroup.add(canopy);

    // Classic side vents + single curved rear wing
    [-0.49, 0.49].forEach((x) => {
      const skirt = new THREE.Mesh(
        trackDisposable(new THREE.BoxGeometry(0.12, 0.14, 0.94)),
        cowlMat
      );
      skirt.position.set(x, 0.42, 0);
      bodyGroup.add(skirt);
    });
    [-0.28, 0.28].forEach((x) => {
      const wingSupport = new THREE.Mesh(
        trackDisposable(new THREE.BoxGeometry(0.06, 0.28, 0.16)),
        canopyMat
      );
      wingSupport.position.set(x, 0.72, 0.92);
      bodyGroup.add(wingSupport);
    });
    const wingBlade = new THREE.Mesh(
      trackDisposable(new THREE.BoxGeometry(1.06, 0.06, 0.3)),
      cowlMat
    );
    wingBlade.position.set(0, 0.88, 0.98);
    wingBlade.rotation.x = 0.18;
    bodyGroup.add(wingBlade);
  }

  root.add(bodyGroup);
  registerExplode(bodyGroup, new THREE.Vector3(0, 1.18, 0));

  // ==================== 5. FOUR DISTINCT WHEELS & TIRES ====================
  const wheelGroups: THREE.Group[] = [];
  const { radius: tRad, width: tWid } = tireProfile;

  const tireGeo = trackDisposable(new THREE.CylinderGeometry(tRad, tRad, tWid, 24));
  tireGeo.rotateZ(Math.PI / 2);
  const rimRadius = tRad * 0.66;
  const rimGeo = trackDisposable(new THREE.CylinderGeometry(rimRadius, rimRadius, tWid + 0.012, 16));
  rimGeo.rotateZ(Math.PI / 2);
  const hubGeo = trackDisposable(new THREE.CylinderGeometry(0.06, 0.06, tWid + 0.03, 12));
  hubGeo.rotateZ(Math.PI / 2);

  const wheelPositions: Array<[number, number, number, THREE.Vector3]> = [
    [-0.65, tRad, -0.78, new THREE.Vector3(-0.48, 0, 0)],
    [0.65, tRad, -0.78, new THREE.Vector3(0.48, 0, 0)],
    [-0.65, tRad, 0.78, new THREE.Vector3(-0.48, 0, 0)],
    [0.65, tRad, 0.78, new THREE.Vector3(0.48, 0, 0)],
  ];

  const spokeCount =
    tireStyle === 'carbon'
      ? 8
      : tireStyle === 'pulse_health'
      ? 7
      : tireStyle === 'soft_grip'
      ? 6
      : tireStyle === 'low_friction'
      ? 5
      : 4;
  const spokeGeo = trackDisposable(
    new THREE.BoxGeometry(tWid + 0.022, rimRadius * 1.65, tireStyle === 'carbon' ? 0.032 : 0.048)
  );
  const stripeGeo = trackDisposable(new THREE.TorusGeometry(tRad * 0.84, 0.014, 6, 24));
  stripeGeo.rotateY(Math.PI / 2);

  wheelPositions.forEach(([x, y, z, expOffset]) => {
    const wg = new THREE.Group();
    wg.position.set(x, y, z);
    wg.add(new THREE.Mesh(tireGeo, tireMat));
    wg.add(new THREE.Mesh(rimGeo, rimMat));
    wg.add(new THREE.Mesh(hubGeo, tireStyle === 'carbon' ? goldTrimMat : canopyMat));

    const spokeStep = Math.PI / spokeCount;
    for (let s = 0; s < spokeCount; s++) {
      const spoke = new THREE.Mesh(spokeGeo, tireStyle === 'carbon' ? canopyMat : rimMat);
      spoke.rotation.x = s * spokeStep;
      wg.add(spoke);
    }

    if (tireStyle === 'carbon') {
      const outerStripe = new THREE.Mesh(stripeGeo, goldTrimMat);
      outerStripe.position.x = x < 0 ? -tWid * 0.51 : tWid * 0.51;
      wg.add(outerStripe);
    } else if (tireStyle === 'soft_grip' || tireStyle === 'pulse_health') {
      const groove = new THREE.Mesh(stripeGeo, tireStyle === 'pulse_health' ? rollerMat : canopyMat);
      groove.position.x = x < 0 ? -tWid * 0.51 : tWid * 0.51;
      wg.add(groove);
    }

    root.add(wg);
    wheelGroups.push(wg);
    registerExplode(wg, expOffset);
  });

  // ==================== 6. DISTINCT ROLLERS, STABILIZERS & MASS DAMPERS ====================
  const rollerMeshes: THREE.Mesh[] = [];
  const rollerRadius =
    rollerStyle === 'plastic_13'
      ? 0.13
      : rollerStyle === 'alu_19' || rollerStyle === 'aero_wing'
      ? 0.19
      : 0.175;
  const rollerGeo = trackDisposable(
    new THREE.CylinderGeometry(rollerRadius, rollerRadius, 0.06, 18)
  );
  const rollerCapGeo = trackDisposable(new THREE.CylinderGeometry(0.045, 0.045, 0.08, 10));

  const frontX = isWideStay ? 0.85 : 0.72;
  const rearX = isWideStay ? 0.88 : 0.74;
  const rollerPositions: Array<[number, number, number, THREE.Vector3]> = [
    [-frontX, 0.31, -1.26, new THREE.Vector3(-0.28, 0.12, -0.32)],
    [frontX, 0.31, -1.26, new THREE.Vector3(0.28, 0.12, -0.32)],
    [-rearX, 0.35, 1.26, new THREE.Vector3(-0.28, 0.12, 0.32)],
    [rearX, 0.35, 1.26, new THREE.Vector3(0.28, 0.12, 0.32)],
  ];

  rollerPositions.forEach(([x, y, z, expOffset]) => {
    const roller = new THREE.Mesh(rollerGeo, rollerMat);
    roller.position.set(x, y, z);
    root.add(roller);
    rollerMeshes.push(roller);
    registerExplode(roller, expOffset);

    if (
      z > 0 &&
      (rollerStyle === 'alu_19' || rollerStyle === 'titanium_gyro' || rollerStyle === 'aero_wing')
    ) {
      const upperRoller = new THREE.Mesh(rollerGeo, rollerMat);
      upperRoller.position.set(x, y + 0.22, z);
      root.add(upperRoller);
      rollerMeshes.push(upperRoller);
      registerExplode(upperRoller, expOffset);

      const pole = new THREE.Mesh(
        trackDisposable(new THREE.CylinderGeometry(0.025, 0.025, 0.28, 8)),
        goldTrimMat
      );
      pole.position.set(x, y + 0.11, z);
      root.add(pole);
    } else if (rollerStyle !== 'plastic_13') {
      const cap = new THREE.Mesh(rollerCapGeo, canopyMat);
      cap.position.set(x, y, z);
      root.add(cap);
    }
  });

  if (
    rollerStyle === 'frp_damper' ||
    rollerStyle === 'titanium_gyro' ||
    rollerStyle === 'aero_wing'
  ) {
    const damperGeo = trackDisposable(new THREE.CylinderGeometry(0.11, 0.14, 0.16, 16));
    const armGeo = trackDisposable(new THREE.BoxGeometry(0.28, 0.04, 0.12));

    [-0.64, 0.64].forEach((x) => {
      const arm = new THREE.Mesh(armGeo, frpMat);
      arm.position.set(x * 0.85, 0.28, 0.04);
      root.add(arm);

      const damper = new THREE.Mesh(damperGeo, goldTrimMat);
      damper.position.set(x, 0.38, 0.04);
      root.add(damper);
      registerExplode(damper, new THREE.Vector3(x * 0.55, 0.3, 0));
    });

    if (rollerStyle === 'titanium_gyro') {
      const gyroGeo = trackDisposable(new THREE.CylinderGeometry(0.09, 0.12, 0.18, 16));
      [-0.58, 0.58].forEach((x) => {
        const rearGyro = new THREE.Mesh(gyroGeo, goldTrimMat);
        rearGyro.position.set(x, 0.42, 1.12);
        root.add(rearGyro);
        registerExplode(rearGyro, new THREE.Vector3(x * 0.45, 0.35, 0.25));
      });
    }
  }

  const ghostMat = isGhost
    ? trackDisposable(
        new THREE.MeshStandardMaterial({
          color: 0x38bdf8,
          emissive: 0x0284c7,
          emissiveIntensity: 0.55,
          transparent: true,
          opacity: 0.42,
          roughness: 0.2,
          depthWrite: false,
        })
      )
    : null;

  root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      const mesh = obj as THREE.Mesh;
      if (ghostMat) {
        mesh.material = ghostMat;
        mesh.castShadow = false;
        mesh.receiveShadow = false;
      } else {
        mesh.castShadow = castShadow;
        mesh.receiveShadow = true;
      }
    }
  });

  const spinParts = (delta: number, speedKmh: number) => {
    const wheelAngular = (speedKmh * 0.45) * delta;
    for (const wg of wheelGroups) {
      wg.rotation.x -= wheelAngular;
    }
    for (const r of rollerMeshes) {
      r.rotation.y += wheelAngular * 1.4;
    }
    spurGear.rotation.x += wheelAngular * 2.2;
    counterGear.rotation.x -= wheelAngular * 3.1;
  };

  const dispose = () => {
    for (const item of disposables) {
      item.dispose();
    }
  };

  return { root, explodeTargets, spinParts, dispose };
}
