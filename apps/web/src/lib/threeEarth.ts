import * as THREE from 'three';

export function latLonToVector3(latDeg: number, lonDeg: number, radius: number): THREE.Vector3 {
  const phi = ((90 - latDeg) * Math.PI) / 180;
  const theta = ((lonDeg + 180) * Math.PI) / 180;
  const x = -radius * Math.sin(phi) * Math.cos(theta);
  const z = radius * Math.sin(phi) * Math.sin(theta);
  const y = radius * Math.cos(phi);
  return new THREE.Vector3(x, y, z);
}

// Detailed landmass coastline polygons [latDeg, lonDeg]
export const EARTH_CONTINENTS: Array<Array<[number, number]>> = [
  // North America + Central America
  [
    [70, -162], [71, -135], [68, -110], [63, -92], [58, -78], [52, -56],
    [45, -66], [41, -70], [35, -75], [25, -80], [29, -84], [29, -95],
    [21, -97], [21, -87], [15, -84], [9, -78], [8, -82], [14, -92],
    [20, -105], [24, -110], [32, -117], [38, -123], [48, -125], [58, -137],
    [61, -150], [64, -166],
  ],
  // Greenland
  [[82, -32], [76, -18], [68, -28], [60, -44], [66, -54], [76, -68], [81, -55]],
  // Cuba / Hispaniola
  [[23, -84], [22, -74], [20, -75], [21, -83]],
  // South America
  [
    [11, -74], [10, -62], [5, -52], [-5, -35], [-13, -38], [-23, -42],
    [-34, -53], [-42, -64], [-54, -68], [-53, -74], [-42, -74], [-30, -72],
    [-18, -71], [-6, -81], [2, -79],
  ],
  // Africa
  [
    [36, -6], [37, 10], [32, 15], [31, 32], [22, 37], [12, 44], [11, 51],
    [2, 45], [-6, 39], [-16, 40], [-26, 33], [-34, 20], [-29, 16], [-17, 12],
    [-6, 12], [4, 9], [5, -4], [8, -14], [16, -17], [24, -16], [32, -9],
  ],
  // Madagascar
  [[-13, 49], [-20, 48], [-25, 46], [-23, 43], [-15, 46]],
  // Europe
  [
    [36, -9], [43, -9], [44, -2], [49, -4], [53, 5], [56, 8], [58, 5],
    [64, 10], [70, 20], [70, 30], [65, 36], [60, 29], [56, 20], [54, 14],
    [54, 22], [51, 35], [46, 32], [43, 28], [38, 24], [40, 18], [44, 12],
    [40, 16], [38, 15], [43, 5], [41, 2], [37, -2],
  ],
  // UK & Ireland
  [[58, -5], [57, -2], [53, 1], [50, -5], [54, -4]],
  // Asia + Middle East + India + Indochina + China + Siberia
  [
    [41, 29], [43, 40], [37, 36], [31, 35], [22, 39], [13, 44], [16, 53],
    [23, 59], [26, 56], [29, 49], [25, 62], [23, 68], [15, 74], [8, 77],
    [13, 80], [21, 88], [21, 93], [16, 97], [13, 101], [8, 100], [2, 103],
    [5, 103], [11, 105], [13, 109], [20, 107], [22, 114], [26, 120],
    [31, 122], [35, 120], [39, 122], [38, 128], [35, 129], [42, 132],
    [50, 141], [60, 148], [66, 178], [72, 140], [74, 105], [70, 72],
    [68, 56], [60, 48], [52, 42], [45, 42],
  ],
  // Sri Lanka
  [[9.5, 80.2], [7.5, 81.8], [6.0, 80.5], [7.8, 79.8]],
  // Taiwan
  [[25.2, 121.5], [23.5, 121.5], [22.0, 120.8], [24.0, 120.3]],
  // Philippines
  [[18.5, 121.0], [16.5, 122.3], [13.5, 123.5], [14.0, 120.5]],
  [[9.5, 126.0], [6.5, 126.2], [6.0, 122.5], [8.5, 123.2]],
  // Japan
  [[44, 144], [40, 141], [35, 140], [33, 131], [36, 136], [41, 140]],
  // Sumatra
  [[5.5, 95.3], [1.0, 103.5], [-5.8, 105.9], [-6.0, 104.2], [1.5, 98.2]],
  // Java
  [[-6.1, 105.8], [-6.9, 114.2], [-8.5, 114.0], [-7.8, 106.5]],
  // Borneo
  [[6.8, 117.0], [1.2, 118.8], [-3.4, 116.0], [-3.0, 110.5], [2.0, 109.6]],
  // Sulawesi
  [[1.5, 125.0], [-4.5, 122.8], [-5.2, 119.5], [0.8, 119.8]],
  // Papua New Guinea
  [[-1.2, 132.0], [-4.5, 145.0], [-9.8, 149.8], [-8.5, 139.0], [-4.0, 133.5]],
  // Australia + Tasmania
  [
    [-11.5, 131.0], [-12.2, 136.8], [-15.2, 136.2], [-14.5, 141.5],
    [-11.0, 142.5], [-19.5, 147.8], [-27.5, 153.5], [-37.5, 150.0],
    [-38.5, 144.0], [-35.5, 138.0], [-32.0, 133.0], [-34.0, 122.0],
    [-35.0, 116.0], [-22.0, 114.0], [-16.0, 123.0],
  ],
  [[-40.8, 145.0], [-41.2, 148.3], [-43.5, 147.0], [-42.8, 145.2]],
  // New Zealand
  [[-35, 174], [-41, 176], [-46, 168], [-42, 171]],
];

function pointInPolygon(lat: number, lon: number, poly: Array<[number, number]>): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const yi = poly[i]![0];
    const xi = poly[i]![1];
    const yj = poly[j]![0];
    const xj = poly[j]![1];

    const intersect =
      yi > lat !== yj > lat &&
      lon < ((xj - xi) * (lat - yi)) / ((yj - yi) || 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function isLandLatLon(lat: number, lon: number): boolean {
  for (const poly of EARTH_CONTINENTS) {
    if (pointInPolygon(lat, lon, poly)) return true;
  }
  return false;
}

/**
 * Generates uniform-area crisp halftone dot matrices for continents + coastlines
 * plus subtle ocean latitude points so the hollow globe silhouette reads cleanly.
 */
export function buildDottedEarthBuffers(radius: number): {
  landPositions: Float32Array;
  coastPositions: Float32Array;
  oceanPositions: Float32Array;
} {
  const landCoords: number[] = [];
  const coastCoords: number[] = [];
  const oceanCoords: number[] = [];

  const latStep = 1.5;
  for (let lat = -78; lat <= 78; lat += latStep) {
    const cosLat = Math.max(0.24, Math.cos((lat * Math.PI) / 180));
    const lonStep = latStep / cosLat;
    for (let lon = -180; lon < 180; lon += lonStep) {
      if (isLandLatLon(lat, lon)) {
        const v = latLonToVector3(lat, lon, radius);
        landCoords.push(v.x, v.y, v.z);
      } else if (Math.abs(lat) < 70 && Math.abs(Math.round(lon * 10) % 2) === 0) {
        // Sparse faint ocean grid points
        const v = latLonToVector3(lat, lon, radius);
        oceanCoords.push(v.x, v.y, v.z);
      }
    }
  }

  // Crisp perimeter coastline dots
  for (const poly of EARTH_CONTINENTS) {
    for (let i = 0; i < poly.length; i++) {
      const [latA, lonA] = poly[i]!;
      const [latB, lonB] = poly[(i + 1) % poly.length]!;
      const span = Math.max(Math.abs(latB - latA), Math.abs(lonB - lonA));
      const steps = Math.max(4, Math.ceil(span / 1.25));
      for (let s = 0; s < steps; s++) {
        const t = s / steps;
        const lat = latA + (latB - latA) * t;
        let dLon = lonB - lonA;
        if (dLon > 180) dLon -= 360;
        if (dLon < -180) dLon += 360;
        const lon = lonA + dLon * t;
        const v = latLonToVector3(lat, lon, radius * 1.002);
        coastCoords.push(v.x, v.y, v.z);
      }
    }
  }

  return {
    landPositions: new Float32Array(landCoords),
    coastPositions: new Float32Array(coastCoords),
    oceanPositions: new Float32Array(oceanCoords),
  };
}

/**
 * Custom GLSL shader for holographic halftone dot-matrix particles:
 * - Front hemisphere is crisp & luminous; back hemisphere peeks through translucently
 * - Camera focal-plane Depth-of-Field soft edge blur
 * - Interactive surface pulse wave emanating from click/drag origin
 */
export function createHologramDotsMaterial(
  colorHex: number,
  pointSizePx: number,
  frontOpacity: number,
  backOpacity: number,
  dpr = 1,
  focalDistance = 4.85,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uPulseColor: { value: new THREE.Color(0xb8ffff) },
      uSize: { value: pointSizePx * dpr },
      uFrontOpacity: { value: frontOpacity },
      uBackOpacity: { value: backOpacity },
      uFocalDist: { value: focalDistance },
      uPulseOrigin: { value: new THREE.Vector3(0, 0, 1) },
      uPulseTime: { value: -1.0 },
    },
    vertexShader: `
      uniform float uSize;
      uniform float uFocalDist;
      uniform vec3 uPulseOrigin;
      uniform float uPulseTime;
      varying float vFront;
      varying float vDepthBlur;
      varying float vPulse;
      void main() {
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        vec3 viewNormal = normalize(normalMatrix * normalize(position));
        vFront = smoothstep(-0.22, 0.35, viewNormal.z);

        // Depth-of-field blur factor relative to camera focal plane
        float camDist = -mvPosition.z;
        vDepthBlur = clamp(abs(camDist - uFocalDist) * 0.48, 0.0, 0.85);

        // Surface pulse ring propagating over normalized sphere surface
        vPulse = 0.0;
        if (uPulseTime >= 0.0 && uPulseTime < 2.2) {
          float arcDist = acos(clamp(dot(normalize(position), normalize(uPulseOrigin)), -1.0, 1.0));
          float ringRadius = uPulseTime * 2.1;
          float wave = exp(-pow((arcDist - ringRadius) * 4.5, 2.0));
          float fade = 1.0 - smoothstep(1.2, 2.2, uPulseTime);
          vPulse = wave * fade;
        }

        float sizeBoost = 1.0 + vPulse * 0.65 + vDepthBlur * 0.25;
        gl_PointSize = uSize * sizeBoost * (4.6 / max(1.5, camDist));
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform vec3 uPulseColor;
      uniform float uFrontOpacity;
      uniform float uBackOpacity;
      varying float vFront;
      varying float vDepthBlur;
      varying float vPulse;
      void main() {
        float dist = length(gl_PointCoord - vec2(0.5));
        if (dist > 0.5) discard;
        float innerEdge = mix(0.32, 0.08, vDepthBlur);
        float disc = smoothstep(0.5, innerEdge, dist);
        float dofAlpha = mix(1.0, 0.68, vDepthBlur);
        float baseAlpha = mix(uBackOpacity, uFrontOpacity, vFront);
        float alpha = clamp((baseAlpha + vPulse * 0.55) * disc * dofAlpha, 0.0, 1.0);
        vec3 col = mix(uColor, uPulseColor, clamp(vPulse * 0.85, 0.0, 1.0));
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
  });
}

/**
 * Crisp FrontSide Fresnel atmospheric rim glow: ZERO washout in the dark ocean center,
 * bright electric cyan highlight tightly hugged around the spherical horizon edge.
 */
export function createFresnelRimMesh(radius: number, colorHex: number, intensity = 0.92): THREE.Mesh {
  const geo = new THREE.SphereGeometry(radius * 1.004, 64, 64);
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uIntensity: { value: intensity },
    },
    vertexShader: `
      varying vec3 vNormal;
      varying vec3 vLocalPos;
      void main() {
        vNormal = normalize(normalMatrix * normal);
        vLocalPos = normal;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uIntensity;
      varying vec3 vNormal;
      varying vec3 vLocalPos;
      void main() {
        float ndotv = clamp(dot(vNormal, vec3(0.0, 0.0, 1.0)), 0.0, 1.0);
        // Tight outer edge highlight only (center stays dark/transparent)
        float fresnel = pow(1.0 - ndotv, 4.8);
        // Stronger upper-left & top solar rim like the reference image
        float rimDirectional = 0.65 + 0.35 * clamp(vNormal.y * 0.7 - vNormal.x * 0.5 + 0.2, 0.0, 1.0);
        float alpha = clamp(fresnel * rimDirectional * uIntensity, 0.0, 0.85);
        gl_FragColor = vec4(uColor, alpha);
      }
    `,
    blending: THREE.AdditiveBlending,
    side: THREE.FrontSide,
    transparent: true,
    depthWrite: false,
  });
  return new THREE.Mesh(geo, mat);
}

/**
 * Delicate external polyhedral constellation cage (hairline struts, small pinpoint star nodes,
 * and travelling data packets) floating outside the holographic Earth sphere.
 */
export function buildGeodesicConstellation(
  innerRadius: number,
  nodeColor: number,
  lineColor: number,
  darkMode: boolean,
): {
  group: THREE.Group;
  edgeSegments: Array<[THREE.Vector3, THREE.Vector3]>;
  packets: Array<{ mesh: THREE.Mesh; segIdx: number; speed: number; offset: number }>;
} {
  const group = new THREE.Group();
  const vertices: THREE.Vector3[] = [];
  const count = 30;
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));

  for (let i = 0; i < count; i++) {
    const y = 1 - (i / (count - 1)) * 2;
    const rSlice = Math.sqrt(Math.max(0, 1 - y * y));
    const theta = goldenAngle * i;
    const x = Math.cos(theta) * rSlice;
    const z = Math.sin(theta) * rSlice;
    // Varying altitudes 1.12x .. 1.28x sphere radius so vertices float cleanly outside the limb
    const alt = innerRadius * (1.12 + ((i * 37) % 100) / 600);
    vertices.push(new THREE.Vector3(x * alt, y * alt, z * alt));
  }

  const edgeSet = new Set<string>();
  const edgeCoords: number[] = [];
  const edgeSegments: Array<[THREE.Vector3, THREE.Vector3]> = [];

  vertices.forEach((vA, i) => {
    const neighbors = vertices
      .map((vB, j) => ({ j, d: i === j ? Infinity : vA.distanceTo(vB) }))
      .sort((a, b) => a.d - b.d)
      .slice(0, 4);

    for (const n of neighbors) {
      if (n.d > innerRadius * 1.1) continue;
      const key = i < n.j ? `${i}-${n.j}` : `${n.j}-${i}`;
      if (edgeSet.has(key)) continue;
      edgeSet.add(key);
      const vB = vertices[n.j]!;
      edgeCoords.push(vA.x, vA.y, vA.z, vB.x, vB.y, vB.z);
      edgeSegments.push([vA, vB]);
    }
  });

  const lineGeo = new THREE.BufferGeometry();
  lineGeo.setAttribute('position', new THREE.Float32BufferAttribute(edgeCoords, 3));
  const lineMat = new THREE.LineBasicMaterial({
    color: lineColor,
    transparent: true,
    opacity: darkMode ? 0.18 : 0.24,
  });
  group.add(new THREE.LineSegments(lineGeo, lineMat));

  // Small crisp star-pinpoint vertex nodes (refined & delicate)
  const nodeGeo = new THREE.SphereGeometry(0.0095, 8, 8);
  const nodeMat = new THREE.MeshBasicMaterial({ color: nodeColor, transparent: true, opacity: 0.92 });
  vertices.forEach((v, i) => {
    const m = new THREE.Mesh(nodeGeo, nodeMat);
    m.position.copy(v);
    m.scale.setScalar(i % 4 === 0 ? 1.25 : 0.72);
    group.add(m);
  });

  // Tiny fast data packets travelling along the external constellation cage
  const packets: Array<{ mesh: THREE.Mesh; segIdx: number; speed: number; offset: number }> = [];
  const pktGeo = new THREE.SphereGeometry(0.008, 8, 8);
  const pktMat = new THREE.MeshBasicMaterial({ color: darkMode ? 0xe6fcff : 0x168bff });
  for (let i = 0; i < Math.min(10, edgeSegments.length); i++) {
    const segIdx = Math.floor((i * edgeSegments.length) / 10);
    const mesh = new THREE.Mesh(pktGeo, pktMat);
    group.add(mesh);
    packets.push({
      mesh,
      segIdx,
      speed: 0.25 + (i % 5) * 0.07,
      offset: (i * 0.19) % 1,
    });
  }

  return { group, edgeSegments, packets };
}

/**
 * 4 animated glowing satellite / data-arc splines orbiting around the globe
 * with bright luminous signal nodes traveling smoothly along each arc.
 */
export function buildOrbitingDataArcs(
  sphereRadius: number,
  arcColor: number,
  nodeColor: number,
  darkMode: boolean,
): {
  group: THREE.Group;
  orbiters: Array<{ curve: THREE.CatmullRomCurve3; mesh: THREE.Mesh; speed: number; offset: number }>;
} {
  const group = new THREE.Group();
  const orbiters: Array<{ curve: THREE.CatmullRomCurve3; mesh: THREE.Mesh; speed: number; offset: number }> = [];

  const arcDefs: Array<{ radiusScale: number; tiltX: number; tiltZ: number; speed: number; offset: number }> = [
    { radiusScale: 1.16, tiltX: 0.48, tiltZ: 0.25, speed: 0.14, offset: 0.0 },
    { radiusScale: 1.21, tiltX: -0.62, tiltZ: 0.78, speed: 0.11, offset: 0.35 },
    { radiusScale: 1.13, tiltX: 0.92, tiltZ: -0.42, speed: 0.16, offset: 0.68 },
    { radiusScale: 1.24, tiltX: -0.25, tiltZ: -0.88, speed: 0.09, offset: 0.52 },
  ];

  const satGeo = new THREE.SphereGeometry(0.014, 10, 10);
  const satMat = new THREE.MeshBasicMaterial({ color: nodeColor });

  for (const def of arcDefs) {
    const r = sphereRadius * def.radiusScale;
    const pts: THREE.Vector3[] = [];
    const segs = 64;
    const euler = new THREE.Euler(def.tiltX, 0, def.tiltZ);
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const v = new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r).applyEuler(euler);
      pts.push(v);
    }
    const curve = new THREE.CatmullRomCurve3(pts, true);
    const lineGeo = new THREE.BufferGeometry().setFromPoints(curve.getPoints(96));
    const lineMat = new THREE.LineBasicMaterial({
      color: arcColor,
      transparent: true,
      opacity: darkMode ? 0.2 : 0.2,
    });
    group.add(new THREE.Line(lineGeo, lineMat));

    const mesh = new THREE.Mesh(satGeo, satMat);
    group.add(mesh);
    orbiters.push({ curve, mesh, speed: def.speed, offset: def.offset });
  }

  return { group, orbiters };
}

/**
 * Floating 3D micro-particle starfield & wandering ambient cyan dust particles.
 */
export function buildAmbientStarfield(
  innerRadius: number,
  colorHex: number,
  darkMode: boolean,
  dpr = 1,
): {
  points: THREE.Points;
  basePositions: Float32Array;
  material: THREE.PointsMaterial;
} {
  const count = 180;
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const theta = ((i * 137.508) % 360) * (Math.PI / 180);
    const phi = Math.acos(1 - 2 * ((i + 0.5) / count));
    const r = innerRadius * (1.35 + ((i * 53) % 100) / 70);
    positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    positions[i * 3 + 1] = r * Math.cos(phi);
    positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
  }
  const basePositions = new Float32Array(positions);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const material = new THREE.PointsMaterial({
    color: colorHex,
    size: 0.015 * Math.min(dpr, 1.5),
    transparent: true,
    opacity: darkMode ? 0.38 : 0.24,
    depthWrite: false,
  });
  const points = new THREE.Points(geo, material);
  return { points, basePositions, material };
}
