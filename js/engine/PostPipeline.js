import * as THREE from '../../vendor/three.module.js';

const VERTEX = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const BRIGHT_FRAGMENT = `
  uniform sampler2D tScene;
  uniform float uThreshold;
  uniform float uKnee;
  varying vec2 vUv;
  void main() {
    vec3 color = texture2D(tScene, vUv).rgb;
    float peak = max(color.r, max(color.g, color.b));
    float weight = smoothstep(uThreshold, uThreshold + uKnee, peak);
    gl_FragColor = vec4(color * weight, 1.0);
  }
`;

const BLUR_FRAGMENT = `
  uniform sampler2D tInput;
  uniform vec2 uDirection;
  varying vec2 vUv;
  void main() {
    vec3 sum = texture2D(tInput, vUv).rgb * 0.227027;
    sum += texture2D(tInput, vUv + uDirection * 1.384615).rgb * 0.316216;
    sum += texture2D(tInput, vUv - uDirection * 1.384615).rgb * 0.316216;
    sum += texture2D(tInput, vUv + uDirection * 3.230769).rgb * 0.070270;
    sum += texture2D(tInput, vUv - uDirection * 3.230769).rgb * 0.070270;
    gl_FragColor = vec4(sum, 1.0);
  }
`;

const AO_FRAGMENT = `
  uniform sampler2D tDepth;
  uniform vec2 uTexel;
  uniform float uNear;
  uniform float uFar;
  uniform float uRadius;
  uniform float uIntensity;
  varying vec2 vUv;

  float viewDepth(vec2 uv) {
    float depth = texture2D(tDepth, uv).x * 2.0 - 1.0;
    return 2.0 * uNear * uFar / (uFar + uNear - depth * (uFar - uNear));
  }

  void main() {
    float center = viewDepth(vUv);
    if (center > 70.0) {
      gl_FragColor = vec4(1.0);
      return;
    }
    float occlusion = 0.0;
    float radius = uRadius * (0.6 + center * 0.035);
    for (int index = 0; index < 8; index += 1) {
      float angle = float(index) * 0.7853982 + vUv.x * 31.0;
      vec2 offset = vec2(cos(angle), sin(angle)) * radius * uTexel * (0.55 + 0.45 * fract(float(index) * 0.37));
      float sampleDepth = viewDepth(vUv + offset);
      float delta = center - sampleDepth;
      if (delta > 0.03 && delta < 2.2) occlusion += 1.0 - delta / 2.2;
    }
    float ao = 1.0 - clamp(occlusion / 8.0 * uIntensity, 0.0, 1.0);
    gl_FragColor = vec4(ao, ao, ao, 1.0);
  }
`;

const COMPOSITE_FRAGMENT = `
  uniform sampler2D tScene;
  uniform sampler2D tBloomNear;
  uniform sampler2D tBloomWide;
  uniform sampler2D tDepth;
  uniform sampler2D tAO;
  uniform vec2 uTexel;
  uniform float uBloom;
  uniform float uVignette;
  uniform float uExposure;
  uniform float uFocus;
  uniform float uFocusStart;
  uniform float uFocusRange;
  uniform float uDof;
  uniform float uAo;
  uniform float uNear;
  uniform float uFar;
  uniform vec3 uShadowTint;
  uniform vec3 uHighlightTint;
  varying vec2 vUv;

  float viewDepth(vec2 uv) {
    float depth = texture2D(tDepth, uv).x * 2.0 - 1.0;
    return 2.0 * uNear * uFar / (uFar + uNear - depth * (uFar - uNear));
  }

  vec3 filmic(vec3 x) {
    const float a = 2.51;
    const float b = 0.03;
    const float c = 2.43;
    const float d = 0.59;
    const float e = 0.14;
    return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
  }

  vec3 edgeAA(vec2 uv) {
    vec3 luma = vec3(0.299, 0.587, 0.114);
    vec3 center = texture2D(tScene, uv).rgb;
    vec3 north = texture2D(tScene, uv + vec2(0.0, uTexel.y)).rgb;
    vec3 south = texture2D(tScene, uv - vec2(0.0, uTexel.y)).rgb;
    vec3 east = texture2D(tScene, uv + vec2(uTexel.x, 0.0)).rgb;
    vec3 west = texture2D(tScene, uv - vec2(uTexel.x, 0.0)).rgb;
    float lumaCenter = min(dot(center, luma), 1.0);
    float contrast = max(
      max(abs(lumaCenter - min(dot(north, luma), 1.0)), abs(lumaCenter - min(dot(south, luma), 1.0))),
      max(abs(lumaCenter - min(dot(east, luma), 1.0)), abs(lumaCenter - min(dot(west, luma), 1.0)))
    );
    if (contrast < 0.06) return center;
    return (center * 2.0 + north + south + east + west) / 6.0;
  }

  void main() {
    vec4 scene = texture2D(tScene, vUv);
    vec3 color = scene.rgb;
    float depth = viewDepth(vUv);
    float blur = clamp((depth - uFocus - uFocusStart) / uFocusRange, 0.0, 1.0) * uDof;
    if (blur > 0.03) {
      vec3 acc = color;
      for (int index = 0; index < 4; index += 1) {
        float angle = float(index) * 1.5707963;
        acc += texture2D(tScene, vUv + vec2(cos(angle), sin(angle)) * uTexel * blur * 3.2).rgb;
      }
      color = acc * 0.2;
    } else {
      color = edgeAA(vUv);
    }
    if (uAo > 0.0) {
      float ao = texture2D(tAO, vUv).r;
      color *= mix(1.0, ao, uAo);
    }
    vec3 bloom = texture2D(tBloomNear, vUv).rgb * 0.55 + texture2D(tBloomWide, vUv).rgb * 0.85;
    color += bloom * uBloom;
    color *= uExposure;
    float luma = dot(color, vec3(0.2126, 0.7152, 0.0722));
    color = mix(color, color * uShadowTint, 0.5 * (1.0 - smoothstep(0.0, 0.45, luma)));
    color = mix(color, color * uHighlightTint, 0.5 * smoothstep(0.35, 1.0, luma));
    vec2 centered = vUv - 0.5;
    float falloff = smoothstep(0.9, 0.3, length(centered));
    color *= mix(1.0 - uVignette, 1.0, falloff);
    color = filmic(color);
    color = pow(color, vec3(1.0 / 2.2));
    float alpha = max(scene.a, clamp(dot(bloom, vec3(0.34)) * 1.6, 0.0, 1.0));
    gl_FragColor = vec4(color, alpha);
  }
`;

function pass(fragmentShader, uniforms) {
  return new THREE.ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader,
    uniforms,
    depthTest: false,
    depthWrite: false,
    toneMapped: false
  });
}

/**
 * Minimal cinematic post stack: HDR scene target, FXAA or MSAA, restrained bloom,
 * depth-only ambient occlusion, far-field depth of field, light vignette,
 * split-tone grade and ACES. Quality tiers keep it usable on most clients.
 */
export class PostPipeline {
  constructor(renderer) {
    this.renderer = renderer;
    this.enabled = true;
    this.lite = false;
    this.tier = 'balanced';
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), null);
    this.quad.frustumCulled = false;
    this.quadScene = new THREE.Scene();
    this.quadScene.add(this.quad);
    this.width = 0;
    this.height = 0;
    this.disposed = false;

    this.sceneTarget = null;
    this.brightTarget = null;
    this.nearA = null;
    this.nearB = null;
    this.wideA = null;
    this.wideB = null;
    this.aoA = null;
    this.aoB = null;

    this.brightMaterial = pass(BRIGHT_FRAGMENT, {
      tScene: { value: null },
      uThreshold: { value: 1.2 },
      uKnee: { value: 0.7 }
    });
    this.blurMaterial = pass(BLUR_FRAGMENT, {
      tInput: { value: null },
      uDirection: { value: new THREE.Vector2() }
    });
    this.aoMaterial = pass(AO_FRAGMENT, {
      tDepth: { value: null },
      uTexel: { value: new THREE.Vector2() },
      uNear: { value: 0.1 },
      uFar: { value: 140 },
      uRadius: { value: 3.2 },
      uIntensity: { value: 0.85 }
    });
    this.compositeMaterial = pass(COMPOSITE_FRAGMENT, {
      tScene: { value: null },
      tBloomNear: { value: null },
      tBloomWide: { value: null },
      tDepth: { value: null },
      tAO: { value: null },
      uTexel: { value: new THREE.Vector2() },
      uBloom: { value: 0.3 },
      uVignette: { value: 0.18 },
      uExposure: { value: 1.1 },
      uFocus: { value: 18 },
      uFocusStart: { value: 12 },
      uFocusRange: { value: 40 },
      uDof: { value: 0.8 },
      uAo: { value: 0 },
      uNear: { value: 0.1 },
      uFar: { value: 140 },
      uShadowTint: { value: new THREE.Vector3(0.94, 1.02, 1.07) },
      uHighlightTint: { value: new THREE.Vector3(1.05, 1.0, 0.94) }
    });
  }

  setLite() {
    this.setQuality('lite');
  }

  /** tier: 'high' (MSAA + AO), 'balanced' (FXAA + bloom + DoF), 'lite' (bloom only). */
  setQuality(tier) {
    this.tier = tier === 'high' || tier === 'lite' ? tier : 'balanced';
    const uniforms = this.compositeMaterial.uniforms;
    uniforms.uDof.value = this.tier === 'lite' ? 0 : 0.8;
    uniforms.uAo.value = this.tier === 'high' ? 0.55 : 0;
    uniforms.uBloom.value = this.tier === 'lite' ? 0.24 : 0.3;
    this.lite = this.tier === 'lite';
    if (this.width > 0) this.setSize(this.width, this.height, true);
  }

  setSize(width, height, force = false) {
    if (this.disposed) return;
    const w = Math.max(2, Math.floor(width));
    const h = Math.max(2, Math.floor(height));
    if (!force && w === this.width && h === this.height && this.sceneTarget) return;
    this.width = w;
    this.height = h;
    this.disposeTargets();

    const depthTexture = new THREE.DepthTexture(w, h);
    depthTexture.type = THREE.UnsignedIntType;
    this.sceneTarget = new THREE.WebGLRenderTarget(w, h, {
      type: THREE.HalfFloatType,
      samples: this.tier === 'high' ? 4 : 0,
      depthBuffer: true,
      depthTexture
    });
    const half = { type: THREE.HalfFloatType, depthBuffer: false };
    const plain = { depthBuffer: false };
    this.brightTarget = new THREE.WebGLRenderTarget(Math.max(2, w >> 1), Math.max(2, h >> 1), half);
    this.nearA = new THREE.WebGLRenderTarget(Math.max(2, w >> 1), Math.max(2, h >> 1), half);
    this.nearB = new THREE.WebGLRenderTarget(Math.max(2, w >> 1), Math.max(2, h >> 1), half);
    this.wideA = new THREE.WebGLRenderTarget(Math.max(2, w >> 3), Math.max(2, h >> 3), half);
    this.wideB = new THREE.WebGLRenderTarget(Math.max(2, w >> 3), Math.max(2, h >> 3), half);
    this.aoA = new THREE.WebGLRenderTarget(Math.max(2, w >> 1), Math.max(2, h >> 1), plain);
    this.aoB = new THREE.WebGLRenderTarget(Math.max(2, w >> 1), Math.max(2, h >> 1), plain);
  }

  disposeTargets() {
    for (const target of [this.sceneTarget, this.brightTarget, this.nearA, this.nearB, this.wideA, this.wideB, this.aoA, this.aoB]) {
      if (!target) continue;
      target.depthTexture?.dispose();
      target.dispose();
    }
    this.sceneTarget = null;
    this.brightTarget = null;
    this.nearA = null;
    this.nearB = null;
    this.wideA = null;
    this.wideB = null;
    this.aoA = null;
    this.aoB = null;
  }

  draw(material, target) {
    this.quad.material = material;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.quadScene, this.camera);
  }

  blur(source, ping, pong, radius) {
    this.blurMaterial.uniforms.tInput.value = source.texture;
    this.blurMaterial.uniforms.uDirection.value.set(radius / ping.width, 0);
    this.draw(this.blurMaterial, ping);
    this.blurMaterial.uniforms.tInput.value = ping.texture;
    this.blurMaterial.uniforms.uDirection.value.set(0, radius / pong.height);
    this.draw(this.blurMaterial, pong);
  }

  render(scene, camera, focusDistance = 18, overlay = null) {
    if (this.disposed || !this.sceneTarget) {
      this.renderer.setRenderTarget(null);
      this.renderer.render(scene, camera);
      return;
    }
    const renderer = this.renderer;
    renderer.setRenderTarget(this.sceneTarget);
    renderer.clear();
    renderer.render(scene, camera);

    this.brightMaterial.uniforms.tScene.value = this.sceneTarget.texture;
    this.draw(this.brightMaterial, this.brightTarget);
    this.blur(this.brightTarget, this.nearA, this.nearB, 1.2);
    this.blur(this.nearB, this.wideA, this.wideB, 1.6);

    const uniforms = this.compositeMaterial.uniforms;
    if (uniforms.uAo.value > 0) {
      const ao = this.aoMaterial.uniforms;
      ao.tDepth.value = this.sceneTarget.depthTexture;
      ao.uTexel.value.set(1 / this.width, 1 / this.height);
      ao.uNear.value = camera.near;
      ao.uFar.value = camera.far;
      this.draw(this.aoMaterial, this.aoA);
      this.blur(this.aoA, this.aoB, this.aoA, 0.8);
      uniforms.tAO.value = this.aoA.texture;
    }

    uniforms.tScene.value = this.sceneTarget.texture;
    uniforms.tBloomNear.value = this.nearB.texture;
    uniforms.tBloomWide.value = this.wideB.texture;
    uniforms.tDepth.value = this.sceneTarget.depthTexture;
    uniforms.uTexel.value.set(1 / this.width, 1 / this.height);
    uniforms.uFocus.value = focusDistance;
    uniforms.uNear.value = camera.near;
    uniforms.uFar.value = camera.far;
    this.draw(this.compositeMaterial, null);
    if (overlay) {
      renderer.autoClear = false;
      renderer.render(overlay, camera);
      renderer.autoClear = true;
    }
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.disposeTargets();
    this.quad.geometry.dispose();
    this.brightMaterial.dispose();
    this.blurMaterial.dispose();
    this.aoMaterial.dispose();
    this.compositeMaterial.dispose();
  }
}
