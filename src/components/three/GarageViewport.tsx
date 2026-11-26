import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { CarSetup } from '../../types/game';
import { buildMini4WDCar, BuiltMini4WD } from './carBuilder';
import {
  createContactShadowTexture,
  createConfiguredRenderer,
  detectSoftwareGl,
  scheduleAfterDraw,
  setupStudioEnvironment,
} from './threeUtils';

export type GarageCameraPreset = 'hero' | 'top' | 'motor' | 'front';

interface GarageViewportProps {
  setup: CarSetup;
  exploded: boolean;
  cameraPreset: GarageCameraPreset;
  spinPreview?: boolean;
}

const CAMERA_PRESETS: Record<GarageCameraPreset, { pos: [number, number, number]; target: [number, number, number] }> = {
  hero: { pos: [3.2, 1.9, 3.4], target: [0, 0.45, 0] },
  top: { pos: [0.05, 4.4, 0.9], target: [0, 0.35, 0] },
  motor: { pos: [2.1, 1.4, 2.7], target: [0, 0.45, 0.6] },
  front: { pos: [-2.2, 1.1, -3.1], target: [0, 0.4, -0.2] },
};

export function GarageViewport({
  setup,
  exploded,
  cameraPreset,
  spinPreview = true,
}: GarageViewportProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [webglError, setWebglError] = useState(false);

  const explodedRef = useRef(exploded);
  explodedRef.current = exploded;

  const spinRef = useRef(spinPreview);
  spinRef.current = spinPreview;

  const setupRef = useRef(setup);
  setupRef.current = setup;

  const carBuildRef = useRef<BuiltMini4WD | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const maxAnisoRef = useRef(4);
  const isSoftwareGlRef = useRef(false);

  const camGoalRef = useRef<{
    active: boolean;
    pos: THREE.Vector3;
    target: THREE.Vector3;
  }>({
    active: false,
    pos: new THREE.Vector3(...CAMERA_PRESETS.hero.pos),
    target: new THREE.Vector3(...CAMERA_PRESETS.hero.target),
  });

  // Update camera preset goal smoothly
  useEffect(() => {
    const preset = CAMERA_PRESETS[cameraPreset];
    camGoalRef.current = {
      active: true,
      pos: new THREE.Vector3(...preset.pos),
      target: new THREE.Vector3(...preset.target),
    };
  }, [cameraPreset]);

  // Rebuild Mini 4WD car whenever setup changes without tearing down WebGL
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    const prevRotY = carBuildRef.current?.root.rotation.y ?? 0;
    if (carBuildRef.current) {
      scene.remove(carBuildRef.current.root);
      carBuildRef.current.dispose();
    }
    const built = buildMini4WDCar(setup, maxAnisoRef.current, !isSoftwareGlRef.current);
    built.root.rotation.y = prevRotY;
    scene.add(built.root);
    carBuildRef.current = built;
  }, [setup]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareGl();
    isSoftwareGlRef.current = isSoftwareGl;

    let disposed = false;
    let frameId = 0;
    let renderer: THREE.WebGLRenderer | null = null;
    let controls: OrbitControls | null = null;
    let resizeObserver: ResizeObserver | null = null;
    const disposables: Array<{ dispose: () => void }> = [];

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglError(true);
    };
    const onContextRestored = () => {
      setWebglError(false);
    };

    let handleResize: (() => void) | null = null;

    try {
      const initMountW = Math.max(1, container.clientWidth);
      const initMountH = Math.max(1, container.clientHeight);
      renderer = createConfiguredRenderer(initMountW, initMountH, isSoftwareGl);
      maxAnisoRef.current = renderer.capabilities.getMaxAnisotropy();
      renderer.domElement.style.display = 'block';
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';
      container.innerHTML = '';
      container.appendChild(renderer.domElement);

      renderer.domElement.addEventListener('webglcontextlost', onContextLost);
      renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

      const scene = new THREE.Scene();
      scene.background = new THREE.Color(0xdbeafe);
      scene.fog = new THREE.Fog(0xdbeafe, 10, 26);
      sceneRef.current = scene;

      const envTex = setupStudioEnvironment(renderer, scene);
      disposables.push(envTex);

      const computeAdaptiveFov = (w: number, h: number) => {
        const aspect = w / Math.max(1, h);
        return aspect < 1.05 ? 52 : aspect < 1.35 ? 46 : 42;
      };

      const initW = Math.max(1, container.clientWidth);
      const initH = Math.max(1, container.clientHeight);
      const camera = new THREE.PerspectiveCamera(
        computeAdaptiveFov(initW, initH),
        initW / initH,
        0.1,
        100
      );
      camera.position.set(...CAMERA_PRESETS.hero.pos);

      controls = new OrbitControls(camera, renderer.domElement);
      controls.enableDamping = !isSoftwareGl;
      controls.dampingFactor = 0.08;
      controls.minDistance = 2.2;
      controls.maxDistance = 8.5;
      controls.maxPolarAngle = Math.PI / 2 - 0.05;
      controls.target.set(...CAMERA_PRESETS.hero.target);
      controls.addEventListener('start', () => {
        camGoalRef.current.active = false;
      });

      const keyLight = new THREE.DirectionalLight(0xfffbeb, 1.8);
      keyLight.position.set(4, 7, 4);
      keyLight.castShadow = !isSoftwareGl;
      keyLight.shadow.mapSize.width = 1024;
      keyLight.shadow.mapSize.height = 1024;
      keyLight.shadow.camera.near = 1;
      keyLight.shadow.camera.far = 20;
      keyLight.shadow.camera.left = -3.5;
      keyLight.shadow.camera.right = 3.5;
      keyLight.shadow.camera.top = 3.5;
      keyLight.shadow.camera.bottom = -3.5;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
      scene.add(keyLight);

      const hemiLight = new THREE.HemisphereLight(0x93c5fd, 0x475569, 0.85);
      scene.add(hemiLight);

      const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.9);
      rimLight.position.set(-4, 3, -4);
      scene.add(rimLight);

      const pedestalGroup = new THREE.Group();
      const deckGeo = new THREE.CylinderGeometry(2.2, 2.35, 0.16, 48);
      const deckMat = new THREE.MeshStandardMaterial({
        color: 0xf8fafc,
        roughness: 0.3,
        metalness: 0.15,
      });
      disposables.push(deckGeo, deckMat);
      const deck = new THREE.Mesh(deckGeo, deckMat);
      deck.position.y = -0.08;
      deck.receiveShadow = true;
      pedestalGroup.add(deck);

      const ringGeo = new THREE.RingGeometry(1.92, 2.08, 48);
      ringGeo.rotateX(-Math.PI / 2);
      const ringMat = new THREE.MeshBasicMaterial({ color: 0x2563eb });
      disposables.push(ringGeo, ringMat);
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.position.y = 0.005;
      pedestalGroup.add(ring);

      const floorGeo = new THREE.CircleGeometry(18, 48);
      floorGeo.rotateX(-Math.PI / 2);
      const floorMat = new THREE.MeshStandardMaterial({
        color: 0xcbd5e1,
        roughness: 0.85,
        metalness: 0.05,
      });
      disposables.push(floorGeo, floorMat);
      const floor = new THREE.Mesh(floorGeo, floorMat);
      floor.position.y = -0.17;
      floor.receiveShadow = true;
      pedestalGroup.add(floor);

      const contactTex = createContactShadowTexture();
      const contactMat = new THREE.MeshBasicMaterial({
        map: contactTex,
        transparent: true,
        depthWrite: false,
        opacity: 0.55,
      });
      const contactGeo = new THREE.PlaneGeometry(2.3, 3.2);
      disposables.push(contactTex, contactMat, contactGeo);
      const contactShadow = new THREE.Mesh(contactGeo, contactMat);
      contactShadow.rotation.x = -Math.PI / 2;
      contactShadow.position.y = 0.003;
      pedestalGroup.add(contactShadow);
      scene.add(pedestalGroup);

      const initialCar = buildMini4WDCar(
        setupRef.current,
        maxAnisoRef.current,
        !isSoftwareGl
      );
      scene.add(initialCar.root);
      carBuildRef.current = initialCar;

      if (!isSoftwareGl) {
        renderer.compile(scene, camera);
      }

      const clock = new THREE.Clock();
      let explodeFactor = 0;

      handleResize = () => {
        if (!container || disposed || !renderer) return;
        const w = container.clientWidth;
        const h = container.clientHeight;
        if (w <= 0 || h <= 0) return;
        camera.aspect = w / h;
        camera.fov = computeAdaptiveFov(w, h);
        camera.updateProjectionMatrix();
        renderer.setSize(w, h, false);
      };
      window.addEventListener('resize', handleResize);
      if (typeof ResizeObserver !== 'undefined') {
        resizeObserver = new ResizeObserver(() => handleResize?.());
        resizeObserver.observe(container);
      }

      const activeRenderer = renderer;
      const activeControls = controls;

      const tick = () => {
        if (disposed) return;
        const delta = Math.min(clock.getDelta(), 0.1);

        const targetExplode = explodedRef.current ? 1 : 0;
        explodeFactor = THREE.MathUtils.damp(explodeFactor, targetExplode, 7, delta);

        const car = carBuildRef.current;
        if (car) {
          if (spinRef.current && !explodedRef.current) {
            car.root.rotation.y += delta * 0.35;
            car.spinParts(delta, 18);
          }
          for (const item of car.explodeTargets) {
            item.object.position.set(
              item.restPos.x + item.explodeOffset.x * explodeFactor,
              item.restPos.y + item.explodeOffset.y * explodeFactor,
              item.restPos.z + item.explodeOffset.z * explodeFactor
            );
          }
        }

        if (camGoalRef.current.active) {
          camera.position.x = THREE.MathUtils.damp(camera.position.x, camGoalRef.current.pos.x, 6, delta);
          camera.position.y = THREE.MathUtils.damp(camera.position.y, camGoalRef.current.pos.y, 6, delta);
          camera.position.z = THREE.MathUtils.damp(camera.position.z, camGoalRef.current.pos.z, 6, delta);
          activeControls.target.x = THREE.MathUtils.damp(activeControls.target.x, camGoalRef.current.target.x, 6, delta);
          activeControls.target.y = THREE.MathUtils.damp(activeControls.target.y, camGoalRef.current.target.y, 6, delta);
          activeControls.target.z = THREE.MathUtils.damp(activeControls.target.z, camGoalRef.current.target.z, 6, delta);

          if (camera.position.distanceTo(camGoalRef.current.pos) < 0.03) {
            camGoalRef.current.active = false;
          }
        }

        activeControls.update();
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
      console.error('GarageViewport Three.js error:', err);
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
      controls?.dispose();
      carBuildRef.current?.dispose();
      for (const d of disposables) {
        d.dispose();
      }
      renderer?.dispose();
      sceneRef.current = null;
      carBuildRef.current = null;
    };
  }, []);

  if (webglError) {
    return (
      <div className="w-full h-full flex flex-col items-center justify-center bg-sky-100 text-slate-700 p-6 text-center">
        <p className="font-display text-xl font-bold mb-2">{setup.carName}</p>
        <p className="text-sm text-slate-600">
          โหมดแสดงผล 3D กำลังพักการเรนเดอร์บนเบราว์เซอร์นี้ แต่คุณยังสามารถแต่งรถและทดสอบสมรรถนะได้เต็มรูปแบบ
        </p>
      </div>
    );
  }

  return <div ref={mountRef} className="absolute inset-0 w-full h-full cursor-grab active:cursor-grabbing" />;
}
