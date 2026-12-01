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
  body: 0x243b3a,
  bodyDark: 0x122223,
  panel: 0x0d191a,
  metal: 0x6f8582,
  metalDark: 0x3b4d4c,
  brass: 0xd9a45b,
  ivory: 0xd8d5c8,
  glass: 0x315456,
  warning: 0xff7a62,
  rubber: 0x111819,
  cable: 0x1b2929
});

export function createModelMaterial(options = {}) {
  return new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.58,
    metalness: 0.3,
    flatShading: true,
    ...options
  });
}

export function createEngineLighting({ fill = true } = {}) {
  const rig = new THREE.Group();
  rig.name = 'engine-lighting';

  const ambient = new THREE.AmbientLight(0xd7f0e8, 1.15);
  ambient.name = 'ambient-light';

  const key = new THREE.DirectionalLight(0xffdfb5, 2.35);
  key.name = 'key-light';
  key.position.set(-8, 14, 10);

  rig.add(ambient, key);

  if (fill) {
    const fillLight = new THREE.DirectionalLight(0x8fbfff, 0.62);
    fillLight.name = 'fill-light';
    fillLight.position.set(9, 6, -8);
    rig.add(fillLight);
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

export function createModelMesh(parts, name = 'body', materialOptions = {}) {
  const mesh = new THREE.Mesh(mergeModelParts(parts), createModelMaterial(materialOptions));
  mesh.name = name;
  return mesh;
}

export function disposeObject(root, preserveTextures = new Set()) {
  root.traverse((object) => {
    object.geometry?.dispose();
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    for (const material of materials) {
      if (!material) continue;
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
