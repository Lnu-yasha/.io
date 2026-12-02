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
  glass: 0x223a3d,
  warning: 0xff7a62,
  rubber: 0x0c1213,
  cable: 0x131f1f
});

const TECH_COLORS = new Set([
  MODEL_PALETTE.metal,
  MODEL_PALETTE.metalDark,
  MODEL_PALETTE.brass,
  MODEL_PALETTE.glass,
  MODEL_PALETTE.panel
]);

export const MODEL_SHELL_MATERIAL = new THREE.MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.6,
  metalness: 0.16,
  flatShading: true,
  envMapIntensity: 0.6
});
MODEL_SHELL_MATERIAL.userData.preserve = true;

export const MODEL_TECH_MATERIAL = new THREE.MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.28,
  metalness: 0.86,
  envMapIntensity: 1.15
});
MODEL_TECH_MATERIAL.userData.preserve = true;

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

  const hemisphere = new THREE.HemisphereLight(0xc4e6de, 0x0a1413, 0.85);
  hemisphere.name = 'hemisphere-light';

  const key = new THREE.DirectionalLight(0xfff1dd, 2.1);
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
  key.shadow.bias = -0.0006;
  key.shadow.normalBias = 0.035;

  rig.add(hemisphere, key);

  if (fill) {
    const fillLight = new THREE.DirectionalLight(0x8fc0ff, 0.72);
    fillLight.name = 'fill-light';
    fillLight.position.set(9, 8, 14);
    rig.add(fillLight);

    const rim = new THREE.DirectionalLight(0x9fe8ff, 0.95);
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

export function modelPart(geometry, color, position = [0, 0, 0], rotation = [0, 0, 0], scale = [1, 1, 1]) {
  return { geometry, color, position, rotation, scale };
}

export function mergeModelParts(parts) {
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
    for (let index = 0; index < count; index += 1) {
      colors[index * 3] = color.r;
      colors[index * 3 + 1] = color.g;
      colors[index * 3 + 2] = color.b;
    }
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    transformed.push(geometry);
    vertexCount += count;
  }

  const positions = new Float32Array(vertexCount * 3);
  const normals = new Float32Array(vertexCount * 3);
  const colors = new Float32Array(vertexCount * 3);
  let offset = 0;
  for (const geometry of transformed) {
    positions.set(geometry.attributes.position.array, offset);
    normals.set(geometry.attributes.normal.array, offset);
    colors.set(geometry.attributes.color.array, offset);
    offset += geometry.attributes.position.array.length;
    geometry.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setAttribute('color', new THREE.BufferAttribute(colors, 3));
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

  const shellParts = [];
  const techParts = [];
  for (const part of parts) {
    if (TECH_COLORS.has(part.color)) techParts.push(part);
    else shellParts.push(part);
  }

  const group = new THREE.Group();
  group.name = name;
  if (shellParts.length) {
    const mesh = new THREE.Mesh(mergeModelParts(shellParts), MODEL_SHELL_MATERIAL);
    mesh.name = `${name}-shell`;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  if (techParts.length) {
    const mesh = new THREE.Mesh(mergeModelParts(techParts), MODEL_TECH_MATERIAL);
    mesh.name = `${name}-tech`;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  return group;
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
