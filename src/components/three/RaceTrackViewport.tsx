import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { getTrackBoostZone } from '../../data/tracks';
import { CarSetup, TrackConfig } from '../../types/game';
import { buildMini4WDCar, BuiltMini4WD } from './carBuilder';
import {
  createCheckerTexture,
  createConfiguredRenderer,
  detectSoftwareGl,
  scheduleAfterDraw,
  setupStudioEnvironment,
} from './threeUtils';
import { buildThemedScenery } from './trackScenery';

export type RaceCameraMode = 'chase' | 'stadium' | 'overhead';

export interface TrackRacerVisual {
  id: string;
  racerName: string;
  setup: CarSetup;
  laneIndex: number;
  progress: number; // 0 to track.totalLaps
  speedKmh: number;
  boostActive: boolean;
  courseOut: boolean;
  isGhost?: boolean;
}

interface RaceTrackViewportProps {
  track: TrackConfig;
  racers: TrackRacerVisual[];
  followRacerId: string;
  cameraMode: RaceCameraMode;
}

const LANE_OFFSETS = [-1.65, -0.55, 0.55, 1.65];
const LANE_COLORS = [0xef4444, 0x2563eb, 0xf59e0b, 0x10b981];

// Reusable math objects (zero GC inside animation loop)
const _pos = new THREE.Vector3();
const _ahead = new THREE.Vector3();
const _tangent = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _side = new THREE.Vector3();
const _camPos = new THREE.Vector3();
const _lookTarget = new THREE.Vector3();

export function RaceTrackViewport({
  track,
  racers,
  followRacerId,
  cameraMode,
}: RaceTrackViewportProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [webglError, setWebglError] = useState(false);

  const racersRef = useRef(racers);
  racersRef.current = racers;

  const followIdRef = useRef(followRacerId);
  followIdRef.current = followRacerId;

  const camModeRef = useRef(cameraMode);
  camModeRef.current = cameraMode;

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareGl();
    let disposed = false;
    let frameId = 0;
    let renderer: THREE.WebGLRenderer | null = null;
    let resizeObserver: ResizeObserver | null = null;
    let handleResize: (() => void) | null = null;
    const trackDisposables: Array<{ dispose: () => void }> = [];
    const trackDisp = <T extends { dispose: () => void }>(d: T): T => {
      trackDisposables.push(d);
      return d;
    };
    const carMap = new Map<
      string,
      {
        built: BuiltMini4WD;
        boostRing: THREE.Mesh;
        laneMarker: THREE.Mesh;
        smoothProgress: number;
        setupKey: string;
      }
    >();

    setWebglError(false);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglError(true);
    };
    const onContextRestored = () => {
      setWebglError(false);
    };

    try {
      const initW = Math.max(1, container.clientWidth);
      const initH = Math.max(1, container.clientHeight);
      renderer = createConfiguredRenderer(initW, initH, isSoftwareGl);
      const maxAniso = renderer.capabilities.getMaxAnisotropy();
      renderer.domElement.style.display = 'block';
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';
      container.innerHTML = '';
      container.appendChild(renderer.domElement);

      renderer.domElement.addEventListener('webglcontextlost', onContextLost);
      renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

      const scene = new THREE.Scene();
      scene.background = new THREE.Color(0x7dd3fc);
      scene.fog = new THREE.Fog(0x7dd3fc, 55, 165);

      const envTex = trackDisp(setupStudioEnvironment(renderer, scene));
      void envTex;

      const camera = new THREE.PerspectiveCamera(55, initW / initH, 0.2, 260);
      camera.position.set(0, 18, 42);

      const sunLight = new THREE.DirectionalLight(0xfffbeb, 1.75);
      sunLight.position.set(28, 45, 22);
      sunLight.castShadow = !isSoftwareGl;
      sunLight.shadow.mapSize.width = 1024;
      sunLight.shadow.mapSize.height = 1024;
      sunLight.shadow.camera.near = 5;
      sunLight.shadow.camera.far = 130;
      sunLight.shadow.camera.left = -50;
      sunLight.shadow.camera.right = 50;
      sunLight.shadow.camera.top = 50;
      sunLight.shadow.camera.bottom = -50;
      sunLight.shadow.bias = -0.0005;
      scene.add(sunLight);

      const hemi = new THREE.HemisphereLight(0xbae6fd, 0x15803d, 0.9);
      scene.add(hemi);

      buildThemedScenery({
        scene,
        sunLight,
        hemi,
        track,
        maxAniso,
        isSoftwareGl,
        trackDisp,
      });

      const points = track.waypoints.map((w) => new THREE.Vector3(w[0], w[1], w[2]));
      const curve = new THREE.CatmullRomCurve3(points, true, 'catmullrom', 0.45);
      const SEGMENTS = 240;

      const trackWidth = 4.6;
      const curbWidth = 0.42;
      const roadPositions: number[] = [];
      const roadIndices: number[] = [];
      const roadColors: number[] = [];

      const roadMat = trackDisp(
        new THREE.MeshStandardMaterial({
          vertexColors: true,
          roughness: 0.45,
          metalness: 0.1,
          side: THREE.DoubleSide,
        })
      );

      const tmpColor = new THREE.Color();
      const curbColor = new THREE.Color();
      for (let i = 0; i <= SEGMENTS; i++) {
        const t = (i % SEGMENTS) / SEGMENTS;
        const pt = curve.getPointAt(t);
        const tan = curve.getTangentAt(t).normalize();
        const sideVec = new THREE.Vector3().crossVectors(tan, _up).normalize();

        const outerL = pt.clone().addScaledVector(sideVec, -(trackWidth / 2 + curbWidth));
        const left = pt.clone().addScaledVector(sideVec, -trackWidth / 2);
        const right = pt.clone().addScaledVector(sideVec, trackWidth / 2);
        const outerR = pt.clone().addScaledVector(sideVec, trackWidth / 2 + curbWidth);

        roadPositions.push(
          outerL.x, outerL.y + 0.015, outerL.z,
          left.x, left.y, left.z,
          right.x, right.y, right.z,
          outerR.x, outerR.y + 0.015, outerR.z
        );

        const stripe = Math.floor(i / 4) % 2 === 0;
        tmpColor.set(stripe ? track.themeColor : '#F8FAFC');

        const zone = getTrackBoostZone(track, t);
        if (zone.rating === 'optimal') {
          curbColor.set(stripe ? '#10B981' : '#A7F3D0');
        } else if (zone.rating === 'danger') {
          curbColor.set(stripe ? '#F43F5E' : '#FFE4E6');
        } else {
          curbColor.set(stripe ? '#F59E0B' : '#FEF3C7');
        }

        roadColors.push(
          curbColor.r, curbColor.g, curbColor.b,
          tmpColor.r, tmpColor.g, tmpColor.b,
          tmpColor.r, tmpColor.g, tmpColor.b,
          curbColor.r, curbColor.g, curbColor.b
        );

        if (i < SEGMENTS) {
          const base = i * 4;
          const next = (i + 1) * 4;
          // Left curb quad
          roadIndices.push(base, base + 1, next, base + 1, next + 1, next);
          // Main road quad
          roadIndices.push(base + 1, base + 2, next + 1, base + 2, next + 2, next + 1);
          // Right curb quad
          roadIndices.push(base + 2, base + 3, next + 2, base + 3, next + 3, next + 2);
        }
      }

      const roadGeo = trackDisp(new THREE.BufferGeometry());
      roadGeo.setAttribute('position', new THREE.Float32BufferAttribute(roadPositions, 3));
      roadGeo.setAttribute('color', new THREE.Float32BufferAttribute(roadColors, 3));
      roadGeo.setIndex(roadIndices);
      roadGeo.computeVertexNormals();
      const roadMesh = new THREE.Mesh(roadGeo, roadMat);
      roadMesh.receiveShadow = true;
      scene.add(roadMesh);

      const buildRailTube = (offset: number, radius: number, colorHex: number) => {
        const railPts: THREE.Vector3[] = [];
        for (let i = 0; i < SEGMENTS; i++) {
          const t = i / SEGMENTS;
          const pt = curve.getPointAt(t);
          const tan = curve.getTangentAt(t).normalize();
          const sideVec = new THREE.Vector3().crossVectors(tan, _up).normalize();
          railPts.push(pt.clone().addScaledVector(sideVec, offset).add(new THREE.Vector3(0, 0.25, 0)));
        }
        const railCurve = new THREE.CatmullRomCurve3(railPts, true);
        const railGeo = trackDisp(new THREE.TubeGeometry(railCurve, 200, radius, 6, true));
        const railMat = trackDisp(
          new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.35, metalness: 0.1 })
        );
        const rail = new THREE.Mesh(railGeo, railMat);
        rail.castShadow = !isSoftwareGl;
        scene.add(rail);
      };

      buildRailTube(-trackWidth / 2, 0.18, new THREE.Color(track.railColor).getHex());
      buildRailTube(trackWidth / 2, 0.18, new THREE.Color(track.railColor).getHex());
      [-1.1, 0, 1.1].forEach((divOffset) => buildRailTube(divOffset, 0.05, 0xe2e8f0));

      const floorY = track.themeId === 'sky_citadel' ? -5.5 : 0;
      const pillarGeo = trackDisp(new THREE.CylinderGeometry(0.24, 0.34, 1, 10));
      const pillarMat = trackDisp(
        new THREE.MeshStandardMaterial({
          color: track.themeId === 'cyber_neon' ? 0x334155 : 0xf1f5f9,
          roughness: 0.55,
          metalness: 0.2,
        })
      );
      for (let i = 0; i < 28; i++) {
        const pt = curve.getPointAt(i / 28);
        const height = pt.y - floorY;
        if (height > 0.6) {
          const pillar = new THREE.Mesh(pillarGeo, pillarMat);
          pillar.scale.set(1, height, 1);
          pillar.position.set(pt.x, floorY + height / 2, pt.z);
          scene.add(pillar);
        }
      }

      const startPt = curve.getPointAt(0);
      const startTan = curve.getTangentAt(0).normalize();
      const startAngle = Math.atan2(startTan.x, startTan.z);
      const gantry = new THREE.Group();
      gantry.position.copy(startPt);
      gantry.rotation.y = startAngle;

      const postGeo = trackDisp(new THREE.BoxGeometry(0.35, 3.9, 0.35));
      const postMat = trackDisp(new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.4 }));
      const postL = new THREE.Mesh(postGeo, postMat);
      postL.position.set(-2.7, 1.95, 0);
      const postR = postL.clone();
      postR.position.x = 2.7;
      gantry.add(postL, postR);

      const checkerTex = trackDisp(createCheckerTexture(maxAniso));
      const banner = new THREE.Mesh(
        trackDisp(new THREE.BoxGeometry(5.8, 0.9, 0.3)),
        trackDisp(new THREE.MeshStandardMaterial({ map: checkerTex, roughness: 0.4 }))
      );
      banner.position.set(0, 3.7, 0);
      gantry.add(banner);
      scene.add(gantry);

      const boostRingGeo = trackDisp(new THREE.RingGeometry(0.45, 0.7, 18));
      boostRingGeo.rotateX(-Math.PI / 2);
      const markerGeo = trackDisp(new THREE.ConeGeometry(0.2, 0.4, 8));
      markerGeo.rotateX(Math.PI);

      const syncCars = () => {
        const activeIds = new Set(racersRef.current.map((r) => r.id));
        for (const [id, entry] of carMap.entries()) {
          if (!activeIds.has(id)) {
            scene.remove(entry.built.root);
            entry.built.dispose();
            carMap.delete(id);
          }
        }

        for (const r of racersRef.current) {
          const key = JSON.stringify(r.setup) + (r.isGhost ? '_ghost' : '');
          const existing = carMap.get(r.id);
          if (!existing || existing.setupKey !== key) {
            if (existing) {
              scene.remove(existing.built.root);
              existing.built.dispose();
            }
            const built = buildMini4WDCar(r.setup, maxAniso, !isSoftwareGl, Boolean(r.isGhost));
            built.root.scale.setScalar(0.92);

            const boostMat = trackDisp(
              new THREE.MeshBasicMaterial({
                color: 0xfacc15,
                transparent: true,
                opacity: 0.85,
                side: THREE.DoubleSide,
              })
            );
            const boostRing = new THREE.Mesh(boostRingGeo, boostMat);
            boostRing.position.y = 0.08;
            boostRing.visible = false;
            built.root.add(boostRing);

            const markerMat = trackDisp(
              new THREE.MeshBasicMaterial({
                color: r.isGhost ? 0x38bdf8 : LANE_COLORS[r.laneIndex % LANE_COLORS.length],
                transparent: Boolean(r.isGhost),
                opacity: r.isGhost ? 0.5 : 1,
              })
            );
            const laneMarker = new THREE.Mesh(markerGeo, markerMat);
            laneMarker.position.set(0, 1.5, 0);
            built.root.add(laneMarker);

            scene.add(built.root);
            carMap.set(r.id, {
              built,
              boostRing,
              laneMarker,
              smoothProgress: r.progress,
              setupKey: key,
            });
          }
        }
      };

      syncCars();

      if (!isSoftwareGl) {
        renderer.compile(scene, camera);
      }

      const clock = new THREE.Clock();
      let lastWidth = initW;
      let lastHeight = initH;
      let cameraSnapped = false;

      handleResize = () => {
        if (!container || disposed || !renderer) return;
        const w = container.clientWidth;
        const h = container.clientHeight;
        if (w <= 0 || h <= 0) return;
        lastWidth = w;
        lastHeight = h;
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h, false);
      };
      window.addEventListener('resize', handleResize);
      if (typeof ResizeObserver !== 'undefined') {
        resizeObserver = new ResizeObserver(() => handleResize?.());
        resizeObserver.observe(container);
      }

      const activeRenderer = renderer;

      const tick = () => {
        if (disposed) return;
        if (
          container.clientWidth > 0 &&
          container.clientHeight > 0 &&
          (container.clientWidth !== lastWidth || container.clientHeight !== lastHeight)
        ) {
          handleResize?.();
        }
        const delta = Math.min(clock.getDelta(), 0.1);
        syncCars();

        let followCarPos: THREE.Vector3 | null = null;
        let followCarTan: THREE.Vector3 | null = null;
        let followBoost = false;

        for (const r of racersRef.current) {
          const entry = carMap.get(r.id);
          if (!entry) continue;

          entry.smoothProgress = THREE.MathUtils.damp(entry.smoothProgress, r.progress, 12, delta);
          const t = ((entry.smoothProgress % 1) + 1) % 1;
          const tAhead = ((entry.smoothProgress + 0.015) % 1 + 1) % 1;

          curve.getPointAt(t, _pos);
          curve.getPointAt(tAhead, _ahead);
          _tangent.subVectors(_ahead, _pos).normalize();
          _side.crossVectors(_tangent, _up).normalize();

          const laneOffset = LANE_OFFSETS[r.laneIndex % LANE_OFFSETS.length];
          _pos.addScaledVector(_side, laneOffset);

          entry.built.root.position.copy(_pos);
          entry.built.root.lookAt(_pos.x + _tangent.x, _pos.y + _tangent.y, _pos.z + _tangent.z);
          entry.built.root.rotateY(Math.PI);

          if (r.courseOut) {
            entry.built.root.rotation.z += 0.65;
            entry.built.root.position.y += 0.35;
          } else {
            entry.built.spinParts(delta, r.speedKmh);
          }

          entry.boostRing.visible = r.boostActive && !r.courseOut;
          if (entry.boostRing.visible) {
            entry.boostRing.rotation.z += delta * 8;
          }

          if (r.id === followIdRef.current) {
            followCarPos = entry.built.root.position.clone();
            followCarTan = _tangent.clone();
            followBoost = r.boostActive;
          }
        }

        const mode = camModeRef.current;
        if (mode === 'overhead') {
          _camPos.set(0, 68, 12);
          _lookTarget.set(0, 0, 0);
        } else if (mode === 'stadium' || !followCarPos || !followCarTan) {
          _camPos.set(0, 26, 46);
          if (followCarPos) {
            _lookTarget.copy(followCarPos);
          } else {
            _lookTarget.set(0, 0, 0);
          }
        } else {
          _camPos.copy(followCarPos).addScaledVector(followCarTan, -6.5);
          _camPos.y += 3.2;
          _lookTarget.copy(followCarPos).addScaledVector(followCarTan, 4.5);
        }

        if (!cameraSnapped) {
          camera.position.copy(_camPos);
          cameraSnapped = true;
        } else {
          camera.position.x = THREE.MathUtils.damp(camera.position.x, _camPos.x, 6, delta);
          camera.position.y = THREE.MathUtils.damp(camera.position.y, _camPos.y, 6, delta);
          camera.position.z = THREE.MathUtils.damp(camera.position.z, _camPos.z, 6, delta);
        }

        const targetFov = followBoost && mode === 'chase' ? 66 : 55;
        if (Math.abs(camera.fov - targetFov) > 0.1) {
          camera.fov = THREE.MathUtils.damp(camera.fov, targetFov, 7, delta);
          camera.updateProjectionMatrix();
        }

        camera.lookAt(_lookTarget);
        activeRenderer.render(scene, camera);

        if (isSoftwareGl) {
          scheduleAfterDraw(activeRenderer, tick, (id) => {
            frameId = id;
          });
        } else {
          frameId = requestAnimationFrame(tick);
        }
      };

      tick();
    } catch (err) {
      console.error('RaceTrackViewport Three.js error:', err);
      setWebglError(true);
    }

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      if (handleResize) window.removeEventListener('resize', handleResize);
      resizeObserver?.disconnect();
      if (renderer) {
        renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
        renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      }
      for (const entry of carMap.values()) {
        entry.built.dispose();
      }
      for (const d of trackDisposables) {
        d.dispose();
      }
      renderer?.dispose();
    };
  }, [track]);

  if (webglError) {
    return (
      <div className="w-full h-full flex flex-col items-center justify-center bg-sky-100 text-slate-800 p-6">
        <p className="font-display text-xl font-bold mb-2">{track.nameTh}</p>
        <div className="w-full max-w-md space-y-2 mt-3">
          {racers.map((r) => (
            <div key={r.id} className="bg-white rounded-lg p-3 border border-slate-200">
              <div className="flex justify-between text-sm font-medium mb-1">
                <span>{r.racerName}</span>
                <span className="font-mono-num">{Math.round((r.progress / track.totalLaps) * 100)}%</span>
              </div>
              <div className="w-full h-2 bg-slate-200 rounded-full overflow-hidden">
                <div
                  className="h-full bg-blue-600 transition-all"
                  style={{ width: `${Math.min(100, (r.progress / track.totalLaps) * 100)}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return <div ref={mountRef} className="absolute inset-0 w-full h-full" />;
}
