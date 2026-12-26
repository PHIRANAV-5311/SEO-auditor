import * as THREE from 'three';

function createLetterShape(ch: string): THREE.Shape {
  const s = new THREE.Shape();
  switch (ch) {
    case 'C': {
      s.moveTo(0.64, 0.84);
      s.lineTo(0.16, 0.84);
      s.lineTo(0.16, 0.16);
      s.lineTo(0.64, 0.16);
      s.lineTo(0.64, 0.0);
      s.lineTo(0.14, 0.0);
      s.quadraticCurveTo(0.0, 0.0, 0.0, 0.14);
      s.lineTo(0.0, 0.86);
      s.quadraticCurveTo(0.0, 1.0, 0.14, 1.0);
      s.lineTo(0.64, 1.0);
      s.closePath();
      break;
    }
    case 'R': {
      s.moveTo(0.0, 0.0);
      s.lineTo(0.16, 0.0);
      s.lineTo(0.16, 0.42);
      s.lineTo(0.36, 0.42);
      s.lineTo(0.52, 0.0);
      s.lineTo(0.68, 0.0);
      s.lineTo(0.50, 0.45);
      s.quadraticCurveTo(0.66, 0.50, 0.66, 0.72);
      s.lineTo(0.66, 0.86);
      s.quadraticCurveTo(0.66, 1.0, 0.52, 1.0);
      s.lineTo(0.0, 1.0);
      s.closePath();
      const hole = new THREE.Path();
      hole.moveTo(0.16, 0.56);
      hole.lineTo(0.16, 0.84);
      hole.lineTo(0.50, 0.84);
      hole.lineTo(0.50, 0.56);
      hole.closePath();
      s.holes.push(hole);
      break;
    }
    case 'B': {
      s.moveTo(0.0, 0.0);
      s.lineTo(0.52, 0.0);
      s.quadraticCurveTo(0.68, 0.0, 0.68, 0.16);
      s.lineTo(0.68, 0.36);
      s.quadraticCurveTo(0.68, 0.48, 0.56, 0.50);
      s.quadraticCurveTo(0.66, 0.54, 0.66, 0.66);
      s.lineTo(0.66, 0.86);
      s.quadraticCurveTo(0.66, 1.0, 0.52, 1.0);
      s.lineTo(0.0, 1.0);
      s.closePath();
      const topHole = new THREE.Path();
      topHole.moveTo(0.16, 0.57);
      topHole.lineTo(0.16, 0.84);
      topHole.lineTo(0.50, 0.84);
      topHole.lineTo(0.50, 0.57);
      topHole.closePath();
      const botHole = new THREE.Path();
      botHole.moveTo(0.16, 0.16);
      botHole.lineTo(0.16, 0.43);
      botHole.lineTo(0.52, 0.43);
      botHole.lineTo(0.52, 0.16);
      botHole.closePath();
      s.holes.push(topHole, botHole);
      break;
    }
    case 'V': {
      s.moveTo(0.26, 0.0);
      s.lineTo(0.42, 0.0);
      s.lineTo(0.68, 1.0);
      s.lineTo(0.51, 1.0);
      s.lineTo(0.34, 0.28);
      s.lineTo(0.17, 1.0);
      s.lineTo(0.0, 1.0);
      s.closePath();
      break;
    }
    case 'T': {
      s.moveTo(0.26, 0.0);
      s.lineTo(0.42, 0.0);
      s.lineTo(0.42, 0.84);
      s.lineTo(0.68, 0.84);
      s.lineTo(0.68, 1.0);
      s.lineTo(0.0, 1.0);
      s.lineTo(0.0, 0.84);
      s.lineTo(0.26, 0.84);
      s.closePath();
      break;
    }
    case 'S': {
      s.moveTo(0.66, 0.84);
      s.lineTo(0.16, 0.84);
      s.lineTo(0.16, 0.58);
      s.lineTo(0.54, 0.58);
      s.quadraticCurveTo(0.66, 0.58, 0.66, 0.44);
      s.lineTo(0.66, 0.14);
      s.quadraticCurveTo(0.66, 0.0, 0.52, 0.0);
      s.lineTo(0.0, 0.0);
      s.lineTo(0.0, 0.16);
      s.lineTo(0.50, 0.16);
      s.lineTo(0.50, 0.42);
      s.lineTo(0.12, 0.42);
      s.quadraticCurveTo(0.0, 0.42, 0.0, 0.56);
      s.lineTo(0.0, 0.86);
      s.quadraticCurveTo(0.0, 1.0, 0.14, 1.0);
      s.lineTo(0.66, 1.0);
      s.closePath();
      break;
    }
    case 'E': {
      s.moveTo(0.0, 0.0);
      s.lineTo(0.64, 0.0);
      s.lineTo(0.64, 0.16);
      s.lineTo(0.16, 0.16);
      s.lineTo(0.16, 0.42);
      s.lineTo(0.54, 0.42);
      s.lineTo(0.54, 0.58);
      s.lineTo(0.16, 0.58);
      s.lineTo(0.16, 0.84);
      s.lineTo(0.64, 0.84);
      s.lineTo(0.64, 1.0);
      s.lineTo(0.0, 1.0);
      s.closePath();
      break;
    }
    case 'O': {
      s.moveTo(0.12, 0.0);
      s.lineTo(0.56, 0.0);
      s.quadraticCurveTo(0.68, 0.0, 0.68, 0.12);
      s.lineTo(0.68, 0.88);
      s.quadraticCurveTo(0.68, 1.0, 0.56, 1.0);
      s.lineTo(0.12, 1.0);
      s.quadraticCurveTo(0.0, 1.0, 0.0, 0.88);
      s.lineTo(0.0, 0.12);
      s.quadraticCurveTo(0.0, 0.0, 0.12, 0.0);
      const hole = new THREE.Path();
      hole.moveTo(0.16, 0.16);
      hole.lineTo(0.16, 0.84);
      hole.lineTo(0.52, 0.84);
      hole.lineTo(0.52, 0.16);
      hole.closePath();
      s.holes.push(hole);
      break;
    }
    case 'N': {
      s.moveTo(0.0, 0.0);
      s.lineTo(0.15, 0.0);
      s.lineTo(0.15, 0.72);
      s.lineTo(0.53, 0.0);
      s.lineTo(0.68, 0.0);
      s.lineTo(0.68, 1.0);
      s.lineTo(0.53, 1.0);
      s.lineTo(0.53, 0.28);
      s.lineTo(0.15, 1.0);
      s.lineTo(0.0, 1.0);
      s.closePath();
      break;
    }
    case 'X': {
      s.moveTo(0.0, 0.0);
      s.lineTo(0.18, 0.0);
      s.lineTo(0.34, 0.35);
      s.lineTo(0.50, 0.0);
      s.lineTo(0.68, 0.0);
      s.lineTo(0.44, 0.50);
      s.lineTo(0.68, 1.0);
      s.lineTo(0.50, 1.0);
      s.lineTo(0.34, 0.65);
      s.lineTo(0.18, 1.0);
      s.lineTo(0.0, 1.0);
      s.lineTo(0.24, 0.50);
      s.closePath();
      break;
    }
    case 'A':
    default: {
      s.moveTo(0.0, 0.0);
      s.lineTo(0.16, 0.0);
      s.lineTo(0.22, 0.25);
      s.lineTo(0.46, 0.25);
      s.lineTo(0.52, 0.0);
      s.lineTo(0.68, 0.0);
      s.lineTo(0.43, 1.0);
      s.lineTo(0.25, 1.0);
      s.closePath();
      const hole = new THREE.Path();
      hole.moveTo(0.26, 0.41);
      hole.lineTo(0.34, 0.77);
      hole.lineTo(0.42, 0.41);
      hole.closePath();
      s.holes.push(hole);
      break;
    }
  }
  return s;
}

/**
 * Builds the compact, centered volumetric 3D "CERBOVANT" wordmark + proportional
 * upward-growth arrow inside the orbital telemetry rings.
 */
export function buildSeonexaBrandCore(darkMode: boolean): {
  group: THREE.Group;
  textGroup: THREE.Group;
  arrowMesh: THREE.Mesh;
} {
  const group = new THREE.Group();

  // Slight elegant 3D tilt matching the orbital plane
  const coreTiltGroup = new THREE.Group();
  coreTiltGroup.rotation.set(0.08, -0.14, 0.0);
  group.add(coreTiltGroup);

  const textGroup = new THREE.Group();
  const letters = ['C', 'E', 'R', 'B', 'O', 'V', 'A', 'N', 'T'];
  const letterWidth = 0.68;
  const letterGap = 0.13;

  // Dual materials: [0] glowing cyan/ice-blue faces, [1] metallic white chamfered bevels
  const faceMat = new THREE.MeshStandardMaterial({
    color: darkMode ? 0x00e5ff : 0x0284c7,
    emissive: darkMode ? 0x38bdf8 : 0x0284c7,
    emissiveIntensity: darkMode ? 0.55 : 0.24,
    metalness: 0.78,
    roughness: 0.18,
  });
  const bevelMat = new THREE.MeshStandardMaterial({
    color: 0xf4f8ff,
    emissive: darkMode ? 0x7df9ff : 0x38bdf8,
    emissiveIntensity: darkMode ? 0.28 : 0.12,
    metalness: 0.92,
    roughness: 0.14,
  });
  const rimEdgeMat = new THREE.LineBasicMaterial({
    color: darkMode ? 0x00ff87 : 0x059669,
    transparent: true,
    opacity: darkMode ? 0.34 : 0.26,
  });

  letters.forEach((ch, idx) => {
    const geo = new THREE.ExtrudeGeometry(createLetterShape(ch), {
      depth: 0.22,
      bevelEnabled: true,
      bevelThickness: 0.038,
      bevelSize: 0.022,
      bevelSegments: 3,
      curveSegments: 10,
    });
    const mesh = new THREE.Mesh(geo, [faceMat, bevelMat]);
    mesh.position.x = idx * (letterWidth + letterGap);
    mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo, 32), rimEdgeMat));
    textGroup.add(mesh);
  });

  // Compute exact bounding box to center "CERBOVANT" on local origin (0, 0, 0)
  const box = new THREE.Box3().setFromObject(textGroup);
  const centerOffsetX = -0.5 * (box.max.x + box.min.x);
  const centerOffsetY = -0.5 * (box.max.y + box.min.y);
  const centerOffsetZ = -0.5 * (box.max.z + box.min.z);
  textGroup.children.forEach((child) => {
    child.position.x += centerOffsetX;
    child.position.y += centerOffsetY;
    child.position.z += centerOffsetZ;
  });

  // Scale down compactly so "CERBOVANT" sits comfortably inside inner ring
  textGroup.scale.set(0.165, 0.165, 0.165);
  coreTiltGroup.add(textGroup);

  // Proportional glowing upward-pointing triangle/arrow neatly above center of "CERBOVANT"
  const arrowShape = new THREE.Shape();
  arrowShape.moveTo(0, 0.14);
  arrowShape.lineTo(0.11, -0.02);
  arrowShape.lineTo(0.04, -0.02);
  arrowShape.lineTo(0.04, -0.09);
  arrowShape.lineTo(-0.04, -0.09);
  arrowShape.lineTo(-0.04, -0.02);
  arrowShape.lineTo(-0.11, -0.02);
  arrowShape.closePath();

  const arrowGeo = new THREE.ExtrudeGeometry(arrowShape, {
    depth: 0.05,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.008,
    bevelSegments: 2,
  });
  arrowGeo.center();

  const arrowMat = new THREE.MeshStandardMaterial({
    color: darkMode ? 0x00ff87 : 0x059669,
    emissive: darkMode ? 0x00ff87 : 0x10b981,
    emissiveIntensity: darkMode ? 0.78 : 0.35,
    metalness: 0.72,
    roughness: 0.20,
  });
  const arrowMesh = new THREE.Mesh(arrowGeo, arrowMat);
  arrowMesh.position.set(0, 0.24, 0);
  coreTiltGroup.add(arrowMesh);

  return { group, textGroup, arrowMesh };
}

export interface TelemetryRingItem {
  group: THREE.Group;
  speedY: number;
  speedZ: number;
}

/**
 * Multi-layered, tilted 3D concentric telemetry rings with radar ticks & orbit nodes.
 */
export function buildTelemetryRings(darkMode: boolean): {
  root: THREE.Group;
  rings: TelemetryRingItem[];
} {
  const root = new THREE.Group();
  const rings: TelemetryRingItem[] = [];

  const configs = [
    { radius: 1.15, tube: 0.009, tiltX: 1.18, tiltZ: 0.28, color: darkMode ? 0x00e5ff : 0x0284c7, speedY: 0.22, speedZ: 0.08, ticks: true, nodes: 3 },
    { radius: 1.38, tube: 0.007, tiltX: -0.92, tiltZ: 0.65, color: darkMode ? 0x00ff87 : 0x059669, speedY: -0.18, speedZ: -0.06, ticks: false, nodes: 4 },
    { radius: 1.60, tube: 0.008, tiltX: 0.58, tiltZ: -0.52, color: darkMode ? 0x38bdf8 : 0x2563eb, speedY: 0.14, speedZ: 0.05, ticks: true, nodes: 4 },
    { radius: 1.82, tube: 0.006, tiltX: -1.32, tiltZ: -0.35, color: darkMode ? 0x00e5ff : 0x0284c7, speedY: -0.11, speedZ: 0.04, ticks: false, nodes: 3 },
  ];

  const nodeGeo = new THREE.SphereGeometry(0.026, 10, 10);

  for (const cfg of configs) {
    const ringGroup = new THREE.Group();
    ringGroup.rotation.set(cfg.tiltX, 0, cfg.tiltZ);

    const torusGeo = new THREE.TorusGeometry(cfg.radius, cfg.tube, 8, 128);
    const torusMat = new THREE.MeshBasicMaterial({
      color: cfg.color,
      transparent: true,
      opacity: darkMode ? 0.52 : 0.48,
      depthWrite: false,
    });
    ringGroup.add(new THREE.Mesh(torusGeo, torusMat));

    // Precision radar ticks around primary rings
    if (cfg.ticks) {
      const tickPts: number[] = [];
      const tickCount = 60;
      for (let i = 0; i < tickCount; i++) {
        const a = (i / tickCount) * Math.PI * 2;
        const isMajor = i % 5 === 0;
        const rIn = cfg.radius + 0.03;
        const rOut = cfg.radius + (isMajor ? 0.11 : 0.06);
        tickPts.push(
          Math.cos(a) * rIn, Math.sin(a) * rIn, 0,
          Math.cos(a) * rOut, Math.sin(a) * rOut, 0,
        );
      }
      const tickGeo = new THREE.BufferGeometry();
      tickGeo.setAttribute('position', new THREE.Float32BufferAttribute(tickPts, 3));
      const tickMat = new THREE.LineBasicMaterial({
        color: cfg.color,
        transparent: true,
        opacity: darkMode ? 0.42 : 0.35,
      });
      ringGroup.add(new THREE.LineSegments(tickGeo, tickMat));
    }

    // Orbit nodes mounted on the ring
    const nodeMat = new THREE.MeshBasicMaterial({
      color: cfg.color === 0x00ff87 || cfg.color === 0x059669 ? cfg.color : darkMode ? 0xd8fcff : cfg.color,
    });
    for (let n = 0; n < cfg.nodes; n++) {
      const a = (n / cfg.nodes) * Math.PI * 2 + 0.4;
      const nodeMesh = new THREE.Mesh(nodeGeo, nodeMat);
      nodeMesh.position.set(Math.cos(a) * cfg.radius, Math.sin(a) * cfg.radius, 0);
      ringGroup.add(nodeMesh);
    }

    root.add(ringGroup);
    rings.push({ group: ringGroup, speedY: cfg.speedY, speedZ: cfg.speedZ });
  }

  return { root, rings };
}

export interface FloatingCubeItem {
  mesh: THREE.Mesh;
  baseRadius: number;
  angle: number;
  baseY: number;
  orbitSpeed: number;
  bobOffset: number;
}

/**
 * Small floating data cubes orbiting the core with glowing cyan/emerald wireframe edges.
 */
export function buildFloatingDataCubes(darkMode: boolean): {
  group: THREE.Group;
  cubes: FloatingCubeItem[];
} {
  const group = new THREE.Group();
  const cubes: FloatingCubeItem[] = [];
  const boxGeo = new THREE.BoxGeometry(0.085, 0.085, 0.085);
  const edgeGeo = new THREE.EdgesGeometry(boxGeo);

  const count = 16;
  for (let i = 0; i < count; i++) {
    const isEmerald = i % 3 === 0;
    const fillMat = new THREE.MeshStandardMaterial({
      color: isEmerald ? (darkMode ? 0x00ff87 : 0x059669) : darkMode ? 0x00e5ff : 0x0284c7,
      emissive: isEmerald ? 0x00ff87 : 0x00e5ff,
      emissiveIntensity: darkMode ? 0.35 : 0.15,
      transparent: true,
      opacity: darkMode ? 0.42 : 0.35,
      metalness: 0.7,
      roughness: 0.25,
    });
    const mesh = new THREE.Mesh(boxGeo, fillMat);
    const edgeMat = new THREE.LineBasicMaterial({
      color: isEmerald ? (darkMode ? 0x80ffc4 : 0x10b981) : darkMode ? 0xa5f8ff : 0x38bdf8,
      transparent: true,
      opacity: 0.85,
    });
    mesh.add(new THREE.LineSegments(edgeGeo, edgeMat));

    const scale = 0.65 + (i % 4) * 0.22;
    mesh.scale.setScalar(scale);

    const baseRadius = 1.25 + (i % 5) * 0.17;
    const angle = (i / count) * Math.PI * 2;
    const baseY = ((i % 7) - 3) * 0.24;
    group.add(mesh);

    cubes.push({
      mesh,
      baseRadius,
      angle,
      baseY,
      orbitSpeed: (i % 2 === 0 ? 1 : -1) * (0.14 + (i % 4) * 0.04),
      bobOffset: i * 0.85,
    });
  }

  return { group, cubes };
}

/**
 * Upward ranking indicator lines (vertical glowing telemetry bars rising around the perimeter).
 */
export function buildRankingIndicatorLines(darkMode: boolean): {
  group: THREE.Group;
  bars: Array<{ mesh: THREE.Mesh; baseScaleY: number; phase: number }>;
} {
  const group = new THREE.Group();
  const bars: Array<{ mesh: THREE.Mesh; baseScaleY: number; phase: number }> = [];
  const barGeo = new THREE.CylinderGeometry(0.008, 0.008, 0.55, 6);

  const count = 14;
  for (let i = 0; i < count; i++) {
    const isEmerald = i % 2 === 0;
    const mat = new THREE.MeshBasicMaterial({
      color: isEmerald ? (darkMode ? 0x00ff87 : 0x059669) : darkMode ? 0x00e5ff : 0x0284c7,
      transparent: true,
      opacity: darkMode ? 0.55 : 0.45,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(barGeo, mat);
    const angle = (i / count) * Math.PI * 2 + 0.2;
    const r = 1.05 + (i % 3) * 0.26;
    const baseScaleY = 0.55 + (i % 4) * 0.32;
    mesh.position.set(Math.cos(angle) * r, -0.55 + (i % 3) * 0.2, Math.sin(angle) * r);
    mesh.scale.y = baseScaleY;
    group.add(mesh);
    bars.push({ mesh, baseScaleY, phase: i * 0.7 });
  }

  return { group, bars };
}

/**
 * Ascending growth signal streams (emerald & cyan particles rising through the core).
 */
export function buildAscendingGrowthStreams(darkMode: boolean, dpr = 1): {
  points: THREE.Points;
  velocities: Float32Array;
  material: THREE.PointsMaterial;
} {
  const count = 140;
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const velocities = new Float32Array(count);

  const cCyan = new THREE.Color(darkMode ? 0x00e5ff : 0x0284c7);
  const cEmerald = new THREE.Color(darkMode ? 0x00ff87 : 0x059669);

  for (let i = 0; i < count; i++) {
    const angle = ((i * 137.5) % 360) * (Math.PI / 180);
    const r = 0.22 + ((i * 29) % 100) / 80;
    positions[i * 3] = Math.cos(angle) * r;
    positions[i * 3 + 1] = (((i * 41) % 100) / 100) * 2.8 - 1.4;
    positions[i * 3 + 2] = Math.sin(angle) * r;
    velocities[i] = 0.32 + (i % 6) * 0.08;

    const col = i % 2 === 0 ? cEmerald : cCyan;
    colors[i * 3] = col.r;
    colors[i * 3 + 1] = col.g;
    colors[i * 3 + 2] = col.b;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const material = new THREE.PointsMaterial({
    size: 0.026 * Math.min(dpr, 1.5),
    vertexColors: true,
    transparent: true,
    opacity: darkMode ? 0.85 : 0.70,
    depthWrite: false,
  });

  return { points: new THREE.Points(geo, material), velocities, material };
}
