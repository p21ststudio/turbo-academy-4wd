import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

export function detectSoftwareGl(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') as WebGL2RenderingContext | null;
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export function createConfiguredRenderer(
  width: number,
  height: number,
  isSoftwareGl: boolean
): THREE.WebGLRenderer {
  const renderer = new THREE.WebGLRenderer({
    antialias: !isSoftwareGl,
    powerPreference: 'high-performance',
  });
  renderer.setSize(Math.max(1, width), Math.max(1, height));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;
  renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = !isSoftwareGl;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  return renderer;
}

export function setupStudioEnvironment(renderer: THREE.WebGLRenderer, scene: THREE.Scene) {
  const pmremGenerator = new THREE.PMREMGenerator(renderer);
  const envTexture = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTexture;
  pmremGenerator.dispose();
  return envTexture;
}

export function scheduleAfterDraw(
  renderer: THREE.WebGLRenderer,
  cb: () => void,
  setTimerId: (id: number) => void
) {
  const gl = renderer.getContext() as WebGL2RenderingContext | null;
  if (!gl || typeof gl.fenceSync !== 'function') {
    setTimerId(window.setTimeout(cb, 80));
    return;
  }
  const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  gl.flush();
  const poll = () => {
    const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
    if (state === gl.UNSIGNALED) {
      setTimerId(window.setTimeout(poll, 5));
    } else {
      if (sync) gl.deleteSync(sync);
      setTimerId(window.setTimeout(cb, 80));
    }
  };
  setTimerId(window.setTimeout(poll, 5));
}

export function createCheckerTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const size = 16;
  for (let y = 0; y < canvas.height; y += size) {
    for (let x = 0; x < canvas.width; x += size) {
      const dark = ((x / size) + (y / size)) % 2 === 0;
      ctx.fillStyle = dark ? '#0f172a' : '#f8fafc';
      ctx.fillRect(x, y, size, size);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createCowlDecalTexture(
  baseHex: string,
  accentHex: string,
  maxAnisotropy: number,
  decalId = 'classic',
  carNumber = '01'
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);

  if (decalId === 'flame') {
    ctx.fillStyle = '#F97316';
    for (let i = 0; i < 6; i++) {
      const x = 18 + i * 40;
      ctx.beginPath();
      ctx.moveTo(x, 256);
      ctx.quadraticCurveTo(x + 18, 120, x + 8, 55);
      ctx.quadraticCurveTo(x + 28, 145, x + 36, 256);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = '#FACC15';
    for (let i = 0; i < 6; i++) {
      const x = 24 + i * 40;
      ctx.beginPath();
      ctx.moveTo(x, 256);
      ctx.quadraticCurveTo(x + 12, 160, x + 6, 105);
      ctx.quadraticCurveTo(x + 20, 175, x + 26, 256);
      ctx.closePath();
      ctx.fill();
    }
  } else if (decalId === 'lightning') {
    ctx.fillStyle = '#FEF08A';
    ctx.beginPath();
    ctx.moveTo(155, 10);
    ctx.lineTo(95, 115);
    ctx.lineTo(132, 115);
    ctx.lineTo(88, 246);
    ctx.lineTo(175, 130);
    ctx.lineTo(134, 130);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#38BDF8';
    ctx.fillRect(16, 0, 14, 256);
    ctx.fillRect(226, 0, 14, 256);
  } else if (decalId === 'checker') {
    const sq = 24;
    for (let y = 0; y < 256; y += sq) {
      for (let x = 0; x < 48; x += sq) {
        const dark = ((x / sq) + (y / sq)) % 2 === 0;
        ctx.fillStyle = dark ? '#0F172A' : '#F8FAFC';
        ctx.fillRect(x, y, sq, sq);
        ctx.fillRect(256 - 48 + x, y, sq, sq);
      }
    }
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(118, 0, 20, 256);
  } else if (decalId === 'dragon') {
    ctx.fillStyle = '#F59E0B';
    ctx.beginPath();
    ctx.moveTo(128, 22);
    ctx.lineTo(24, 150);
    ctx.lineTo(70, 150);
    ctx.lineTo(128, 80);
    ctx.lineTo(186, 150);
    ctx.lineTo(232, 150);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#0F172A';
    ctx.beginPath();
    ctx.moveTo(128, 95);
    ctx.lineTo(44, 225);
    ctx.lineTo(92, 225);
    ctx.lineTo(128, 165);
    ctx.lineTo(164, 225);
    ctx.lineTo(212, 225);
    ctx.closePath();
    ctx.fill();
  } else {
    // classic PS2 anime-style twin stripes + V chevron
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(108, 0, 14, 256);
    ctx.fillRect(134, 0, 14, 256);

    ctx.fillStyle = accentHex;
    ctx.beginPath();
    ctx.moveTo(0, 190);
    ctx.lineTo(128, 120);
    ctx.lineTo(256, 190);
    ctx.lineTo(256, 220);
    ctx.lineTo(128, 150);
    ctx.lineTo(0, 220);
    ctx.closePath();
    ctx.fill();
  }

  // Racing number roundel near nose/hood
  const numText = (carNumber || '01').slice(0, 3);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
  ctx.beginPath();
  ctx.arc(128, 194, 30, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#0F172A';
  ctx.stroke();

  ctx.fillStyle = '#0F172A';
  ctx.font = 'bold 28px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(numText, 128, 196);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 8, 64, 64, 60);
  grad.addColorStop(0, 'rgba(15, 23, 42, 0.55)');
  grad.addColorStop(0.55, 'rgba(15, 23, 42, 0.22)');
  grad.addColorStop(1, 'rgba(15, 23, 42, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
