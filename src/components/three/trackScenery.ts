import * as THREE from 'three';
import { TrackConfig, TrackThemeId } from '../../types/game';

export type TrackDisposeFn = <T extends { dispose: () => void }>(d: T) => T;

interface ThemeEnvOptions {
  scene: THREE.Scene;
  sunLight: THREE.DirectionalLight;
  hemi: THREE.HemisphereLight;
  track: TrackConfig;
  maxAniso: number;
  isSoftwareGl: boolean;
  trackDisp: TrackDisposeFn;
}

function createGridTexture(
  bgColor: string,
  lineColor: string,
  maxAniso: number,
  trackDisp: TrackDisposeFn
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = bgColor;
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = lineColor;
  ctx.lineWidth = 4;
  ctx.strokeRect(0, 0, 256, 256);
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  for (let i = 64; i < 256; i += 64) {
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 256);
    ctx.moveTo(0, i);
    ctx.lineTo(256, i);
  }
  ctx.stroke();

  const tex = trackDisp(new THREE.CanvasTexture(canvas));
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(22, 22);
  tex.anisotropy = maxAniso;
  return tex;
}

export function buildThemedScenery({
  scene,
  sunLight,
  hemi,
  track,
  maxAniso,
  isSoftwareGl,
  trackDisp,
}: ThemeEnvOptions) {
  const theme: TrackThemeId = track.themeId || 'stadium';

  // Default daylight lighting adjusted per theme below
  let skyHex = 0x7dd3fc;
  let fogNear = 58;
  let fogFar = 165;
  let groundColor = 0x22c55e;
  let groundRoughness = 0.9;
  let groundMetalness = 0.0;
  let groundTex: THREE.CanvasTexture | null = null;

  switch (theme) {
    case 'coastal':
      skyHex = 0x38bdf8;
      groundColor = 0xfde68a; // sandy island center
      hemi.color.setHex(0xe0f2fe);
      hemi.groundColor.setHex(0x0284c7);
      hemi.intensity = 1.0;
      break;
    case 'volcano':
      skyHex = 0xfb923c;
      fogNear = 48;
      fogFar = 150;
      groundColor = 0x292524; // dark volcanic rock
      sunLight.color.setHex(0xffedd5);
      sunLight.intensity = 1.9;
      hemi.color.setHex(0xfdba74);
      hemi.groundColor.setHex(0x7c2d12);
      hemi.intensity = 0.85;
      break;
    case 'grand_dome':
      skyHex = 0x0f172a;
      fogNear = 62;
      fogFar = 170;
      groundColor = 0xffffff;
      groundRoughness = 0.5;
      groundMetalness = 0.15;
      groundTex = createGridTexture('#1e293b', '#334155', maxAniso, trackDisp);
      sunLight.color.setHex(0xfef9c3);
      sunLight.intensity = 1.95;
      hemi.color.setHex(0x93c5fd);
      hemi.groundColor.setHex(0x1e293b);
      hemi.intensity = 0.95;
      break;
    case 'cyber_neon':
      skyHex = 0x090d1f;
      fogNear = 52;
      fogFar = 160;
      groundColor = 0xffffff;
      groundRoughness = 0.35;
      groundMetalness = 0.45;
      groundTex = createGridTexture('#0b1026', '#1e3a8a', maxAniso, trackDisp);
      sunLight.color.setHex(0xc4b5fd);
      sunLight.intensity = 1.45;
      hemi.color.setHex(0x38bdf8);
      hemi.groundColor.setHex(0x3b0764);
      hemi.intensity = 1.05;
      break;
    case 'alpine_snow':
      skyHex = 0xbae6fd;
      fogNear = 55;
      fogFar = 160;
      groundColor = 0xf1f5f9;
      groundRoughness = 0.82;
      sunLight.color.setHex(0xffffff);
      sunLight.intensity = 1.85;
      hemi.color.setHex(0xe0f2fe);
      hemi.groundColor.setHex(0x94a3b8);
      hemi.intensity = 1.1;
      break;
    case 'canyon_ruins':
      skyHex = 0xfed7aa;
      fogNear = 55;
      fogFar = 165;
      groundColor = 0xd97706;
      groundRoughness = 0.92;
      sunLight.color.setHex(0xfef08a);
      sunLight.intensity = 1.95;
      hemi.color.setHex(0xfef3c7);
      hemi.groundColor.setHex(0x9a3412);
      hemi.intensity = 0.9;
      break;
    case 'sky_citadel':
      skyHex = 0x6366f1;
      fogNear = 55;
      fogFar = 170;
      groundColor = 0xe0e7ff; // cloud deck far below
      groundRoughness = 0.95;
      sunLight.color.setHex(0xfef3c7);
      sunLight.intensity = 2.0;
      hemi.color.setHex(0xc7d2fe);
      hemi.groundColor.setHex(0x4338ca);
      hemi.intensity = 1.15;
      break;
    case 'stadium':
    default:
      break;
  }

  scene.background = new THREE.Color(skyHex);
  scene.fog = new THREE.Fog(skyHex, fogNear, fogFar);

  const groundRadius = theme === 'coastal' ? 56 : 160;
  const groundGeo = trackDisp(new THREE.CircleGeometry(groundRadius, 48));
  groundGeo.rotateX(-Math.PI / 2);
  const groundMat = trackDisp(
    new THREE.MeshStandardMaterial({
      color: groundColor,
      map: groundTex,
      roughness: groundRoughness,
      metalness: groundMetalness,
    })
  );
  const ground = new THREE.Mesh(groundGeo, groundMat);
  ground.position.y = theme === 'sky_citadel' ? -5.5 : -0.05;
  ground.receiveShadow = true;
  scene.add(ground);

  // Helper to place grandstands
  const addStands = (standColorHex: number, seatColorHex: number, roofColorHex?: number) => {
    const standGeo = trackDisp(new THREE.BoxGeometry(18, 4.6, 5.2));
    const standMat = trackDisp(new THREE.MeshStandardMaterial({ color: standColorHex, roughness: 0.65 }));
    const seatGeo = trackDisp(new THREE.BoxGeometry(17.2, 1.5, 3.6));
    const seatMat = trackDisp(new THREE.MeshStandardMaterial({ color: seatColorHex, roughness: 0.55 }));
    const roofGeo = roofColorHex ? trackDisp(new THREE.BoxGeometry(18.6, 0.5, 6.2)) : null;
    const roofMat = roofColorHex
      ? trackDisp(new THREE.MeshStandardMaterial({ color: roofColorHex, roughness: 0.4, metalness: 0.25 }))
      : null;

    [
      [0, 2.2, 46, 0],
      [0, 2.2, -46, Math.PI],
      [56, 2.2, 0, -Math.PI / 2],
      [-56, 2.2, 0, Math.PI / 2],
    ].forEach(([x, y, z, rot]) => {
      const g = new THREE.Group();
      g.position.set(x, y, z);
      g.rotation.y = rot;
      const body = new THREE.Mesh(standGeo, standMat);
      body.castShadow = !isSoftwareGl;
      g.add(body);
      const seats = new THREE.Mesh(seatGeo, seatMat);
      seats.position.set(0, 1.2, -0.5);
      g.add(seats);
      if (roofGeo && roofMat) {
        const roof = new THREE.Mesh(roofGeo, roofMat);
        roof.position.set(0, 3.2, 0.2);
        g.add(roof);
      }
      scene.add(g);
    });
  };

  if (theme === 'stadium') {
    addStands(0xf8fafc, 0x2563eb, 0xef4444);
    const poleGeo = trackDisp(new THREE.CylinderGeometry(0.3, 0.4, 16, 8));
    const poleMat = trackDisp(new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.6, roughness: 0.4 }));
    const headGeo = trackDisp(new THREE.BoxGeometry(3.8, 1.4, 0.8));
    const headMat = trackDisp(
      new THREE.MeshStandardMaterial({
        color: 0xfef08a,
        emissive: 0xfef08a,
        emissiveIntensity: 0.5,
      })
    );
    [
      [48, 40],
      [-48, 40],
      [48, -40],
      [-48, -40],
    ].forEach(([x, z]) => {
      const tower = new THREE.Group();
      tower.position.set(x, 0, z);
      tower.lookAt(0, 0, 0);
      const pole = new THREE.Mesh(poleGeo, poleMat);
      pole.position.y = 8;
      const head = new THREE.Mesh(headGeo, headMat);
      head.position.y = 16;
      tower.add(pole, head);
      scene.add(tower);
    });
  } else if (theme === 'coastal') {
    // Surrounding ocean ring
    const oceanGeo = trackDisp(new THREE.RingGeometry(55, 170, 56));
    oceanGeo.rotateX(-Math.PI / 2);
    const oceanMat = trackDisp(
      new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.22, metalness: 0.15 })
    );
    const ocean = new THREE.Mesh(oceanGeo, oceanMat);
    ocean.position.y = -0.15;
    scene.add(ocean);

    // Coastal lighthouse
    const lh = new THREE.Group();
    lh.position.set(52, 0, -40);
    const baseMat = trackDisp(new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.6 }));
    const stripeMat = trackDisp(new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.5 }));
    const lanternMat = trackDisp(
      new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xfacc15, emissiveIntensity: 0.9 })
    );
    const t1 = new THREE.Mesh(trackDisp(new THREE.CylinderGeometry(2.1, 2.8, 6, 12)), baseMat);
    t1.position.y = 3;
    const t2 = new THREE.Mesh(trackDisp(new THREE.CylinderGeometry(1.7, 2.1, 5, 12)), stripeMat);
    t2.position.y = 8.5;
    const t3 = new THREE.Mesh(trackDisp(new THREE.CylinderGeometry(1.4, 1.7, 4, 12)), baseMat);
    t3.position.y = 13;
    const lantern = new THREE.Mesh(trackDisp(new THREE.CylinderGeometry(1.3, 1.3, 2, 12)), lanternMat);
    lantern.position.y = 16;
    const cap = new THREE.Mesh(trackDisp(new THREE.ConeGeometry(1.7, 2.2, 12)), stripeMat);
    cap.position.y = 18.1;
    lh.add(t1, t2, t3, lantern, cap);
    scene.add(lh);

    // Composite Palm Trees
    const trunkGeo = trackDisp(new THREE.CylinderGeometry(0.28, 0.45, 6.5, 8));
    const trunkMat = trackDisp(new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.9 }));
    const leafGeo = trackDisp(new THREE.ConeGeometry(2.2, 1.2, 6));
    const leafMat = trackDisp(new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.7 }));
    [
      [-48, 34],
      [-52, -28],
      [-44, -40],
      [48, 32],
      [52, 8],
      [20, -48],
      [-18, 48],
    ].forEach(([x, z], idx) => {
      const palm = new THREE.Group();
      palm.position.set(x, 0, z);
      palm.scale.setScalar(0.9 + (idx % 3) * 0.16);
      const trunk = new THREE.Mesh(trunkGeo, trunkMat);
      trunk.position.y = 3.2;
      trunk.rotation.z = idx % 2 === 0 ? 0.08 : -0.08;
      const crown = new THREE.Mesh(leafGeo, leafMat);
      crown.position.y = 6.5;
      crown.rotation.x = Math.PI;
      const crownTop = new THREE.Mesh(leafGeo, leafMat);
      crownTop.position.y = 7.0;
      crownTop.scale.setScalar(0.75);
      palm.add(trunk, crown, crownTop);
      scene.add(palm);
    });
  } else if (theme === 'volcano') {
    // Towering Volcano Peak + Glowing Lava Crater
    const volGroup = new THREE.Group();
    volGroup.position.set(-64, 0, -56);
    const rockMat = trackDisp(new THREE.MeshStandardMaterial({ color: 0x44403c, roughness: 0.95 }));
    const lavaMat = trackDisp(
      new THREE.MeshStandardMaterial({
        color: 0xf97316,
        emissive: 0xea580c,
        emissiveIntensity: 1.2,
        roughness: 0.4,
      })
    );
    const cone = new THREE.Mesh(trackDisp(new THREE.ConeGeometry(26, 32, 14, 1, true)), rockMat);
    cone.position.y = 16;
    const rim = new THREE.Mesh(trackDisp(new THREE.TorusGeometry(6.5, 1.4, 8, 16)), rockMat);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 26;
    const craterGlow = new THREE.Mesh(trackDisp(new THREE.CircleGeometry(6.2, 16)), lavaMat);
    craterGlow.rotation.x = -Math.PI / 2;
    craterGlow.position.y = 25.5;
    volGroup.add(cone, rim, craterGlow);
    scene.add(volGroup);

    // Lava pools & basalt spires
    const spireGeo = trackDisp(new THREE.ConeGeometry(3.5, 12, 6));
    [
      [54, 34, 1.2],
      [58, -32, 1.4],
      [-54, 38, 1.1],
      [18, -56, 1.5],
      [-16, 54, 0.9],
    ].forEach(([x, z, s]) => {
      const sp = new THREE.Mesh(spireGeo, rockMat);
      sp.position.set(x, 6 * s, z);
      sp.scale.setScalar(s);
      scene.add(sp);
    });

    const poolGeo = trackDisp(new THREE.CircleGeometry(7.5, 16));
    poolGeo.rotateX(-Math.PI / 2);
    [
      [48, -14],
      [-48, -16],
    ].forEach(([x, z]) => {
      const pool = new THREE.Mesh(poolGeo, lavaMat);
      pool.position.set(x, 0.02, z);
      scene.add(pool);
    });
  } else if (theme === 'grand_dome') {
    addStands(0x334155, 0xf59e0b, 0x1e293b);
    // Arching Dome Ribs overhead
    const archGeo = trackDisp(new THREE.TorusGeometry(64, 0.9, 8, 36, Math.PI));
    const archMat = trackDisp(
      new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.7, roughness: 0.3 })
    );
    [0, Math.PI / 3, (2 * Math.PI) / 3].forEach((rot) => {
      const arch = new THREE.Mesh(archGeo, archMat);
      arch.rotation.y = rot;
      scene.add(arch);
    });
  } else if (theme === 'cyber_neon') {
    // Neon Holographic Skyscrapers around perimeter
    const bldgMat = trackDisp(
      new THREE.MeshStandardMaterial({ color: 0x1e1b4b, metalness: 0.75, roughness: 0.25 })
    );
    const neonColors = [0xec4899, 0x06b6d4, 0xa855f7];
    const neonMats = neonColors.map((c) =>
      trackDisp(
        new THREE.MeshStandardMaterial({
          color: c,
          emissive: c,
          emissiveIntensity: 1.3,
          roughness: 0.2,
        })
      )
    );

    for (let i = 0; i < 14; i++) {
      const angle = (i / 14) * Math.PI * 2;
      const dist = 58 + (i % 3) * 10;
      const h = 14 + (i % 4) * 6;
      const tower = new THREE.Group();
      tower.position.set(Math.cos(angle) * dist, 0, Math.sin(angle) * dist);
      tower.lookAt(0, 0, 0);

      const core = new THREE.Mesh(trackDisp(new THREE.BoxGeometry(7, h, 7)), bldgMat);
      core.position.y = h / 2;
      const strip = new THREE.Mesh(
        trackDisp(new THREE.BoxGeometry(7.3, 0.7, 7.3)),
        neonMats[i % neonMats.length]
      );
      strip.position.y = h - 2.2;
      const spire = new THREE.Mesh(
        trackDisp(new THREE.CylinderGeometry(0.25, 0.5, 5, 6)),
        neonMats[(i + 1) % neonMats.length]
      );
      spire.position.y = h + 2.5;
      tower.add(core, strip, spire);
      scene.add(tower);
    }
  } else if (theme === 'alpine_snow') {
    // Ring of Snow-Capped Mountains + Pine Trees
    const rockMat = trackDisp(new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.88 }));
    const snowMat = trackDisp(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.65 }));
    for (let i = 0; i < 12; i++) {
      const angle = (i / 12) * Math.PI * 2;
      const dist = 66 + (i % 2) * 14;
      const h = 24 + (i % 3) * 8;
      const mtn = new THREE.Group();
      mtn.position.set(Math.cos(angle) * dist, 0, Math.sin(angle) * dist);
      const base = new THREE.Mesh(trackDisp(new THREE.ConeGeometry(16, h, 7)), rockMat);
      base.position.y = h / 2;
      const cap = new THREE.Mesh(trackDisp(new THREE.ConeGeometry(7.5, h * 0.46, 7)), snowMat);
      cap.position.y = h * 0.78;
      mtn.add(base, cap);
      scene.add(mtn);
    }

    const trunkMat = trackDisp(new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.9 }));
    const pineMat = trackDisp(new THREE.MeshStandardMaterial({ color: 0x0f766e, roughness: 0.8 }));
    const trunkGeo = trackDisp(new THREE.CylinderGeometry(0.25, 0.35, 2.2, 6));
    const tierGeo = trackDisp(new THREE.ConeGeometry(1.8, 3.2, 7));
    [
      [-48, 36],
      [-52, -32],
      [48, -36],
      [50, 32],
      [16, 46],
      [-18, -46],
    ].forEach(([x, z], idx) => {
      const tree = new THREE.Group();
      tree.position.set(x, 0, z);
      tree.scale.setScalar(1 + (idx % 2) * 0.25);
      const tr = new THREE.Mesh(trunkGeo, trunkMat);
      tr.position.y = 1.1;
      const c1 = new THREE.Mesh(tierGeo, pineMat);
      c1.position.y = 3.2;
      const c2 = new THREE.Mesh(tierGeo, snowMat);
      c2.position.y = 4.6;
      c2.scale.setScalar(0.7);
      tree.add(tr, c1, c2);
      scene.add(tree);
    });
  } else if (theme === 'canyon_ruins') {
    const mesaMat = trackDisp(new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.92 }));
    const topMesaMat = trackDisp(new THREE.MeshStandardMaterial({ color: 0x9a3412, roughness: 0.88 }));
    for (let i = 0; i < 10; i++) {
      const angle = (i / 10) * Math.PI * 2;
      const dist = 62 + (i % 2) * 12;
      const h = 12 + (i % 3) * 5;
      const mesa = new THREE.Group();
      mesa.position.set(Math.cos(angle) * dist, 0, Math.sin(angle) * dist);
      mesa.rotation.y = angle;
      const lower = new THREE.Mesh(trackDisp(new THREE.CylinderGeometry(9, 13, h, 8)), mesaMat);
      lower.position.y = h / 2;
      const cap = new THREE.Mesh(trackDisp(new THREE.CylinderGeometry(7.5, 9, 3, 8)), topMesaMat);
      cap.position.y = h + 1.5;
      mesa.add(lower, cap);
      scene.add(mesa);
    }

    // Sandstone Arch
    const arch = new THREE.Mesh(
      trackDisp(new THREE.TorusGeometry(14, 2.4, 8, 20, Math.PI)),
      mesaMat
    );
    arch.position.set(0, 0, -52);
    scene.add(arch);
  } else if (theme === 'sky_citadel') {
    // Golden Celestial Pillars & Floating Rings
    const marbleMat = trackDisp(new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35 }));
    const goldMat = trackDisp(
      new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.85, roughness: 0.2 })
    );
    for (let i = 0; i < 8; i++) {
      const angle = (i / 8) * Math.PI * 2;
      const dist = 58;
      const col = new THREE.Group();
      col.position.set(Math.cos(angle) * dist, -5, Math.sin(angle) * dist);
      const base = new THREE.Mesh(trackDisp(new THREE.BoxGeometry(5, 2, 5)), goldMat);
      base.position.y = 1;
      const shaft = new THREE.Mesh(trackDisp(new THREE.CylinderGeometry(1.5, 1.8, 22, 12)), marbleMat);
      shaft.position.y = 12;
      const cap = new THREE.Mesh(trackDisp(new THREE.BoxGeometry(4.4, 1.5, 4.4)), goldMat);
      cap.position.y = 23.5;
      col.add(base, shaft, cap);
      scene.add(col);
    }

    const halo = new THREE.Mesh(trackDisp(new THREE.TorusGeometry(54, 0.7, 10, 48)), goldMat);
    halo.rotation.x = Math.PI / 2;
    halo.position.y = 19;
    scene.add(halo);
  }
}
