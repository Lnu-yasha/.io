import * as THREE from '../../vendor/three.module.js';

export function createSeededRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const MODEL_PALETTE = Object.freeze({
  body: 0x203230,
  bodyDark: 0x0e1919,
  panel: 0x0a1415,
  metal: 0x7e938f,
  metalDark: 0x3b4b49,
  brass: 0xd8a25a,
  ivory: 0xd7d3c5,
  glass: 0x4c7d82,
  warning: 0xff7a62,
  rubber: 0x0c1213,
  cable: 0x131f1f,
  carbon: 0x14181a,
  polymer: 0x3f7f86,
  ceramic: 0xe8e4d8,
  titanium: 0x4d565c,
  brushed: 0x93a09d,
  emissiveCyan: 0x9fe8ff,
  emissiveAmber: 0xffb45e
});

/* ------------------------------ procedural maps ------------------------------ */
function makeCanvas(size) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  return canvas;
}

function toTexture(canvas, repeat = 1, colorSpace = THREE.NoColorSpace) {
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(repeat, repeat);
  texture.colorSpace = colorSpace;
  texture.anisotropy = 4;
  return texture;
}

function heightToNormal(heightCanvas, strength) {
  const size = heightCanvas.width;
  const source = heightCanvas.getContext('2d').getImageData(0, 0, size, size).data;
  const target = makeCanvas(size);
  const context = target.getContext('2d');
  const image = context.createImageData(size, size);
  const at = (x, y) => source[(((y + size) % size) * size + ((x + size) % size)) * 4] / 255;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const dx = (at(x + 1, y) - at(x - 1, y)) * strength;
      const dy = (at(x, y + 1) - at(x, y - 1)) * strength;
      const length = Math.hypot(dx, dy, 1);
      const index = (y * size + x) * 4;
      image.data[index] = ((-dx / length) * 0.5 + 0.5) * 255;
      image.data[index + 1] = ((-dy / length) * 0.5 + 0.5) * 255;
      image.data[index + 2] = ((1 / length) * 0.5 + 0.5) * 255;
      image.data[index + 3] = 255;
    }
  }
  context.putImageData(image, 0, 0);
  return target;
}

function createMaps() {
  const random = createSeededRandom(20261202);
  const size = 128;

  // fine grain noise (painted shell)
  const grain = makeCanvas(size);
  const grainContext = grain.getContext('2d');
  const grainImage = grainContext.createImageData(size, size);
  for (let index = 0; index < size * size; index += 1) {
    const value = 150 + random() * 70;
    grainImage.data[index * 4] = value;
    grainImage.data[index * 4 + 1] = value;
    grainImage.data[index * 4 + 2] = value;
    grainImage.data[index * 4 + 3] = 255;
  }
  grainContext.putImageData(grainImage, 0, 0);

  // brushed streaks (machined metal)
  const brushed = makeCanvas(size);
  const brushedContext = brushed.getContext('2d');
  brushedContext.fillStyle = '#8a8a8a';
  brushedContext.fillRect(0, 0, size, size);
  for (let y = 0; y < size; y += 1) {
    const tone = 120 + Math.floor(random() * 90);
    brushedContext.fillStyle = `rgb(${tone},${tone},${tone})`;
    brushedContext.fillRect(0, y, size, 1);
  }
  for (let index = 0; index < 240; index += 1) {
    const tone = 90 + Math.floor(random() * 120);
    brushedContext.fillStyle = `rgba(${tone},${tone},${tone},0.5)`;
    brushedContext.fillRect(random() * size, random() * size, 10 + random() * 40, 1);
  }

  // carbon weave
  const carbon = makeCanvas(size);
  const carbonContext = carbon.getContext('2d');
  carbonContext.fillStyle = '#20262a';
  carbonContext.fillRect(0, 0, size, size);
  const cell = size / 8;
  for (let y = 0; y < 8; y += 1) {
    for (let x = 0; x < 8; x += 1) {
      const horizontal = (x + y) % 2 === 0;
      const gradient = carbonContext.createLinearGradient(
        x * cell, y * cell,
        horizontal ? (x + 1) * cell : x * cell,
        horizontal ? y * cell : (y + 1) * cell
      );
      gradient.addColorStop(0, '#1a2024');
      gradient.addColorStop(0.5, '#59646c');
      gradient.addColorStop(1, '#1a2024');
      carbonContext.fillStyle = gradient;
      carbonContext.fillRect(x * cell, y * cell, cell, cell);
    }
  }

  return {
    grainRoughness: toTexture(grain, 2),
    grainNormal: toTexture(heightToNormal(grain, 1.4), 2),
    brushedRoughness: toTexture(brushed, 2),
    brushedNormal: toTexture(heightToNormal(brushed, 2.2), 2),
    carbonMap: toTexture(carbon, 5, THREE.SRGBColorSpace),
    carbonNormal: toTexture(heightToNormal(carbon, 3), 5),
    carbonRoughness: toTexture(carbon, 5)
  };
}

let sharedMaps = null;
function maps() {
  if (!sharedMaps) sharedMaps = createMaps();
  return sharedMaps;
}

/* -------------------------------- materials -------------------------------- */
function preserve(material) {
  material.userData.preserve = true;
  return material;
}

const texture = maps();

export const MODEL_SHELL_MATERIAL = preserve(new THREE.MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.62,
  metalness: 0.14,
  roughnessMap: texture.grainRoughness,
  normalMap: texture.grainNormal,
  normalScale: new THREE.Vector2(0.35, 0.35),
  flatShading: true,
  envMapIntensity: 0.55
}));

export const MODEL_TECH_MATERIAL = preserve(new THREE.MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.3,
  metalness: 0.9,
  roughnessMap: texture.brushedRoughness,
  normalMap: texture.brushedNormal,
  normalScale: new THREE.Vector2(0.28, 0.28),
  envMapIntensity: 1.2
}));

const MODEL_MATERIALS = {
  shell: MODEL_SHELL_MATERIAL,
  tech: MODEL_TECH_MATERIAL,
  panel: preserve(new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.14,
    metalness: 0.62,
    envMapIntensity: 1.4
  })),
  glass: preserve(new THREE.MeshPhysicalMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.24,
    roughness: 0.14,
    metalness: 0.05,
    envMapIntensity: 1.3,
    depthWrite: false,
    side: THREE.DoubleSide
  })),
  polymer: preserve(new THREE.MeshPhysicalMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.5,
    roughness: 0.42,
    metalness: 0,
    envMapIntensity: 0.8,
    depthWrite: false
  })),
  carbon: preserve(new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: texture.carbonMap,
    roughnessMap: texture.carbonRoughness,
    normalMap: texture.carbonNormal,
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughness: 0.42,
    metalness: 0.25,
    envMapIntensity: 0.75
  })),
  ceramic: preserve(new THREE.MeshPhysicalMaterial({
    vertexColors: true,
    roughness: 0.24,
    metalness: 0,
    clearcoat: 1,
    clearcoatRoughness: 0.12,
    envMapIntensity: 1.05
  })),
  emissive: preserve(new THREE.MeshBasicMaterial({
    vertexColors: true,
    toneMapped: false,
    color: new THREE.Color(1.45, 1.45, 1.45)
  }))
};

const TRANSPARENT_KEYS = new Set(['glass', 'polymer']);

const MATERIAL_KEY_BY_COLOR = new Map([
  [MODEL_PALETTE.metal, 'tech'],
  [MODEL_PALETTE.metalDark, 'tech'],
  [MODEL_PALETTE.brushed, 'tech'],
  [MODEL_PALETTE.brass, 'tech'],
  [MODEL_PALETTE.titanium, 'tech'],
  [MODEL_PALETTE.panel, 'panel'],
  [MODEL_PALETTE.glass, 'glass'],
  [MODEL_PALETTE.polymer, 'polymer'],
  [MODEL_PALETTE.carbon, 'carbon'],
  [MODEL_PALETTE.ceramic, 'ceramic'],
  [MODEL_PALETTE.emissiveCyan, 'emissive'],
  [MODEL_PALETTE.emissiveAmber, 'emissive']
]);

export function materialKeyForColor(color) {
  return MATERIAL_KEY_BY_COLOR.get(color) || 'shell';
}

export function createModelMaterial(options = {}) {
  return new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.58,
    metalness: 0.3,
    flatShading: true,
    envMapIntensity: 0.8,
    ...options
  });
}

export function createEngineLighting({ fill = true } = {}) {
  const rig = new THREE.Group();
  rig.name = 'engine-lighting';

  const hemisphere = new THREE.HemisphereLight(0xc4e6de, 0x0a1413, 0.8);
  hemisphere.name = 'hemisphere-light';

  const key = new THREE.DirectionalLight(0xfff1dd, 2.15);
  key.name = 'key-light';
  key.position.set(-10, 16, 12);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.camera.left = -30;
  key.shadow.camera.right = 30;
  key.shadow.camera.top = 30;
  key.shadow.camera.bottom = -30;
  key.shadow.camera.near = 1;
  key.shadow.camera.far = 60;
  key.shadow.bias = -0.0005;
  key.shadow.normalBias = 0.035;

  rig.add(hemisphere, key);

  if (fill) {
    const fillLight = new THREE.DirectionalLight(0x8fc0ff, 0.7);
    fillLight.name = 'fill-light';
    fillLight.position.set(9, 8, 14);
    rig.add(fillLight);

    const rim = new THREE.DirectionalLight(0x9fe8ff, 1.0);
    rim.name = 'rim-light';
    rim.position.set(-3, 9, -15);
    rig.add(rim);

    const bounce = new THREE.DirectionalLight(0x40605a, 0.34);
    bounce.name = 'bounce-light';
    bounce.position.set(0, -6, 10);
    rig.add(bounce);
  }

  return rig;
}

/* --------------------------------- geometry --------------------------------- */
export function modelPart(geometry, color, position = [0, 0, 0], rotation = [0, 0, 0], scale = [1, 1, 1]) {
  return { geometry, color, position, rotation, scale };
}

/** Box with chamfered edges and rounded corners so housings stop reading as raw boxes. */
export function chamferBoxGeometry(width, height, depth, bevel = 0.03) {
  const b = Math.min(bevel, width / 2 - 0.001, height / 2 - 0.001, depth / 2 - 0.001);
  const w = width - b * 2;
  const h = height - b * 2;
  const d = Math.max(0.001, depth - b * 2);
  const r = Math.min(b, w / 2, h / 2);
  const shape = new THREE.Shape();
  shape.moveTo(-w / 2 + r, -h / 2);
  shape.lineTo(w / 2 - r, -h / 2);
  shape.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r);
  shape.lineTo(w / 2, h / 2 - r);
  shape.quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2);
  shape.lineTo(-w / 2 + r, h / 2);
  shape.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r);
  shape.lineTo(-w / 2, -h / 2 + r);
  shape.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2);
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: d,
    bevelEnabled: true,
    bevelThickness: b,
    bevelSize: b,
    bevelOffset: -b,
    bevelSegments: 1,
    curveSegments: 2
  });
  geometry.computeBoundingBox();
  const size = new THREE.Vector3();
  geometry.boundingBox.getSize(size);
  const center = new THREE.Vector3();
  geometry.boundingBox.getCenter(center);
  geometry.translate(-center.x, -center.y, -center.z);
  geometry.scale(
    width / Math.max(1e-4, size.x),
    height / Math.max(1e-4, size.y),
    depth / Math.max(1e-4, size.z)
  );
  geometry.computeVertexNormals();
  return geometry;
}

export function mergeModelParts(parts, uvScale = 0.6) {
  const transformed = [];
  let vertexCount = 0;

  for (const part of parts) {
    const geometry = part.geometry.index ? part.geometry.toNonIndexed() : part.geometry.clone();
    const matrix = new THREE.Matrix4().compose(
      new THREE.Vector3().fromArray(part.position || [0, 0, 0]),
      new THREE.Quaternion().setFromEuler(new THREE.Euler().fromArray(part.rotation || [0, 0, 0])),
      new THREE.Vector3().fromArray(part.scale || [1, 1, 1])
    );
    geometry.applyMatrix4(matrix);
    if (!geometry.attributes.normal) geometry.computeVertexNormals();

    const count = geometry.attributes.position.count;
    const color = new THREE.Color(part.color ?? 0xffffff);
    const colors = new Float32Array(count * 3);
    const uvs = new Float32Array(count * 2);
    const positions = geometry.attributes.position.array;
    const normals = geometry.attributes.normal.array;
    for (let index = 0; index < count; index += 1) {
      colors[index * 3] = color.r;
      colors[index * 3 + 1] = color.g;
      colors[index * 3 + 2] = color.b;
      const px = positions[index * 3];
      const py = positions[index * 3 + 1];
      const pz = positions[index * 3 + 2];
      const ax = Math.abs(normals[index * 3]);
      const ay = Math.abs(normals[index * 3 + 1]);
      const az = Math.abs(normals[index * 3 + 2]);
      if (ay >= ax && ay >= az) {
        uvs[index * 2] = px * uvScale;
        uvs[index * 2 + 1] = pz * uvScale;
      } else if (ax >= az) {
        uvs[index * 2] = pz * uvScale;
        uvs[index * 2 + 1] = py * uvScale;
      } else {
        uvs[index * 2] = px * uvScale;
        uvs[index * 2 + 1] = py * uvScale;
      }
    }
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    transformed.push(geometry);
    vertexCount += count;
  }

  const positions = new Float32Array(vertexCount * 3);
  const normals = new Float32Array(vertexCount * 3);
  const colors = new Float32Array(vertexCount * 3);
  const uvs = new Float32Array(vertexCount * 2);
  let offset = 0;
  let uvOffset = 0;
  for (const geometry of transformed) {
    positions.set(geometry.attributes.position.array, offset);
    normals.set(geometry.attributes.normal.array, offset);
    colors.set(geometry.attributes.color.array, offset);
    uvs.set(geometry.attributes.uv.array, uvOffset);
    offset += geometry.attributes.position.array.length;
    uvOffset += geometry.attributes.uv.array.length;
    geometry.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  merged.computeBoundingSphere();
  return merged;
}

export function createModelMesh(parts, name = 'body', materialOptions = null) {
  if (materialOptions) {
    const mesh = new THREE.Mesh(mergeModelParts(parts), createModelMaterial(materialOptions));
    mesh.name = name;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  }

  const buckets = new Map();
  for (const part of parts) {
    const key = materialKeyForColor(part.color);
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(part);
  }

  const group = new THREE.Group();
  group.name = name;
  for (const [key, bucket] of buckets) {
    const material = MODEL_MATERIALS[key] || MODEL_SHELL_MATERIAL;
    const mesh = new THREE.Mesh(mergeModelParts(bucket), material);
    mesh.name = `${name}-${key}`;
    const transparent = TRANSPARENT_KEYS.has(key);
    mesh.castShadow = !transparent;
    mesh.receiveShadow = !transparent;
    if (transparent) mesh.renderOrder = 2;
    group.add(mesh);
  }
  return group;
}

/* ------------------------------ atmosphere kit ------------------------------ */
export function createLightShaft({
  radiusTop = 0.25,
  radiusBottom = 1.8,
  height = 6,
  color = 0x9fe8ff,
  opacity = 0.05
} = {}) {
  const geometry = new THREE.CylinderGeometry(radiusTop, radiusBottom, height, 32, 1, true);
  geometry.translate(0, -height / 2, 0);
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(color) },
      uOpacity: { value: opacity },
      uHeight: { value: height }
    },
    vertexShader: `
      uniform float uHeight;
      varying float vFade;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      void main() {
        vFade = clamp(1.0 + position.y / uHeight, 0.0, 1.0);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vNormalView = normalize(normalMatrix * normal);
        vViewDir = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uOpacity;
      varying float vFade;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      void main() {
        float facing = abs(dot(normalize(vNormalView), normalize(vViewDir)));
        float soft = pow(facing, 1.7);
        float alpha = soft * vFade * vFade * uOpacity;
        gl_FragColor = vec4(uColor, alpha);
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: false,
    toneMapped: false
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'light-shaft';
  return mesh;
}

export function createSkyDome({ radius = 120, top = 0x010506, horizon = 0x0b2424, glow = 0x1d4a45 } = {}) {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uTop: { value: new THREE.Color(top) },
      uHorizon: { value: new THREE.Color(horizon) },
      uGlow: { value: new THREE.Color(glow) }
    },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uTop;
      uniform vec3 uHorizon;
      uniform vec3 uGlow;
      varying vec3 vDir;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      void main() {
        float h = clamp(vDir.y, -1.0, 1.0);
        float band = exp(-abs(h) * 9.0);
        vec3 color = mix(uTop, uHorizon, smoothstep(-0.25, 0.35, h));
        color += uGlow * band * 0.55;
        vec2 cell = floor(vDir.xz / max(0.05, abs(h) + 0.2) * 46.0);
        float star = step(0.9965, hash(cell)) * smoothstep(0.08, 0.5, h);
        color += vec3(0.55, 0.85, 0.9) * star * 0.35;
        gl_FragColor = vec4(color, 1.0);
      }
    `
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 40, 20), material);
  mesh.name = 'sky-dome';
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  return mesh;
}

let hazeTexture = null;
function getHazeTexture() {
  if (hazeTexture) return hazeTexture;
  const canvas = makeCanvas(128);
  const context = canvas.getContext('2d');
  const gradient = context.createRadialGradient(64, 64, 2, 64, 64, 62);
  gradient.addColorStop(0, 'rgba(255,255,255,0.9)');
  gradient.addColorStop(0.5, 'rgba(255,255,255,0.35)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  context.fillStyle = gradient;
  context.fillRect(0, 0, 128, 128);
  hazeTexture = new THREE.CanvasTexture(canvas);
  hazeTexture.colorSpace = THREE.SRGBColorSpace;
  return hazeTexture;
}

export function createHaze({ color = 0x123a38, opacity = 0.22, width = 70, height = 16 } = {}) {
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
    map: getHazeTexture(),
    color,
    transparent: true,
    opacity,
    depthWrite: false,
    fog: false,
    blending: THREE.AdditiveBlending
  }));
  sprite.scale.set(width, height, 1);
  sprite.name = 'haze';
  return sprite;
}

export function createAccentLight({ color = 0xffb070, intensity = 28, distance = 26, position = [0, 3, 0] } = {}) {
  const light = new THREE.PointLight(color, intensity, distance, 2);
  light.position.fromArray(position);
  light.name = 'accent-light';
  return light;
}

export function disposeObject(root, preserveTextures = new Set()) {
  root.traverse((object) => {
    object.geometry?.dispose();
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    for (const material of materials) {
      if (!material) continue;
      if (material.userData?.preserve) continue;
      for (const value of Object.values(material)) {
        if (value?.isTexture && !preserveTextures.has(value)) value.dispose();
      }
      material.dispose();
    }
    object.dispose?.();
  });
  root.removeFromParent();
  root.clear();
}
