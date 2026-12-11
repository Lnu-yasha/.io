import * as THREE from '../../vendor/three.module.js';
import { createEngineLighting, createSkyDome, createHaze } from './assets.js';
import { PostPipeline } from './PostPipeline.js';

const DEFAULT_CAMERA_POSITION = [0, 4.8, 17.6];
const DEFAULT_CAMERA_LOOK_AT = [0, 1.2, 0];
const clamp = (value, minimum, maximum) => Math.min(maximum, Math.max(minimum, value));
const ASSET_STATES = new Set(['normal', 'degraded', 'malicious', 'isolated']);

export function getQualityForViewport(width) {
  return Number(width) < 700 ? 'mobile' : 'desktop';
}

/** 'high' | 'balanced' | 'lite' — auto-detected, overridable with ?quality=… or ?post=… */
function detectTier(width) {
  const params = typeof location === 'undefined' ? null : new URLSearchParams(location.search);
  const forced = params?.get('quality');
  if (forced === 'high' || forced === 'balanced' || forced === 'lite') return forced;
  if (params?.get('post') === 'lite') return 'lite';
  const coarse = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)')?.matches;
  if (width < 700 || (coarse && width < 1100)) return 'lite';
  return 'balanced';
}

function viewportWidth() {
  return typeof window === 'undefined' ? 1024 : window.innerWidth;
}

function createGlowTexture() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Unable to create the shared glow texture');
  const gradient = context.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gradient.addColorStop(0, 'rgba(255,255,255,1)');
  gradient.addColorStop(0.22, 'rgba(255,255,255,0.62)');
  gradient.addColorStop(0.55, 'rgba(255,255,255,0.18)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  context.fillStyle = gradient;
  context.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function createStudioEnvironment(renderer) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const context = canvas.getContext('2d');
  if (!context) return null;
  const sky = context.createLinearGradient(0, 0, 0, 256);
  sky.addColorStop(0, '#6f948c');
  sky.addColorStop(0.42, '#223a37');
  sky.addColorStop(0.62, '#0c1817');
  sky.addColorStop(1, '#030807');
  context.fillStyle = sky;
  context.fillRect(0, 0, 512, 256);

  const blob = (x, y, radius, color) => {
    const gradient = context.createRadialGradient(x, y, 0, x, y, radius);
    gradient.addColorStop(0, color);
    gradient.addColorStop(1, 'rgba(0,0,0,0)');
    context.fillStyle = gradient;
    context.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  };
  blob(120, 46, 96, 'rgba(255,246,225,0.85)');
  blob(360, 80, 120, 'rgba(159,232,255,0.55)');
  blob(280, 170, 110, 'rgba(216,162,90,0.28)');
  blob(40, 120, 70, 'rgba(134,183,255,0.22)');

  const texture = new THREE.CanvasTexture(canvas);
  texture.mapping = THREE.EquirectangularReflectionMapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  const pmrem = new THREE.PMREMGenerator(renderer);
  const environment = pmrem.fromEquirectangular(texture).texture;
  texture.dispose();
  pmrem.dispose();
  return environment;
}

/**
 * @typedef {Object} EngineFrameState
 * @property {string} actId
 * @property {number} time
 */

/**
 * @typedef {Object} BuildContext
 * @property {THREE.Scene} scene
 * @property {THREE.PerspectiveCamera} camera
 * @property {THREE.WebGLRenderer} renderer
 * @property {THREE.CanvasTexture} glowTexture
 * @property {Set<THREE.Texture>} sharedTextures
 * @property {Map<string, THREE.Object3D>} assetObjects
 * @property {(id:string, state:'normal'|'degraded'|'malicious'|'isolated')=>void} [setAssetState]
 * @property {(asset:{id:string, state?:string}|string)=>string|null} [getAssetState]
 * @property {()=>boolean} [getReducedMotion]
 * @property {import('../../data/schema.js').ScenarioDefinition} definition
 */

/**
 * @typedef {Object} BuiltScene
 * @property {THREE.Group} root
 * @property {Map<string, THREE.Object3D>} assetObjects
 * @property {THREE.Object3D[]} hitTargets
 * @property {(delta:number, state:EngineFrameState)=>void} update
 * @property {(actId:string)=>void} setAct
 * @property {(quality:'mobile'|'desktop')=>void} [setQuality]
 * @property {(assetId:string|null)=>void} [setSelectedAsset]
 * @property {()=>void} dispose
 */

export class ObservatoryEngine {
  constructor(canvas, options = {}) {
    if (!canvas) throw new TypeError('ObservatoryEngine requires a canvas');
    this.canvas = canvas;
    this.options = options;
    this.onSelect = options.onSelect;
    this.onHover = options.onHover;
    this.onEdgeSelect = options.onEdgeSelect || null;
    this.disposed = false;
    this.available = false;
    this.error = null;
    this.rafId = null;
    this.definition = null;
    this.adapter = null;
    this.preview = false;
    this.paused = false;
    this.missionActive = false;
    this.selectedAssetId = null;
    this.selectedEdgeId = null;
    this.hoveredAssetId = null;
    this.assetStates = new Map();
    this.quality = getQualityForViewport(viewportWidth());
    this.dirty = true;
    this.renderCount = 0;
    this.frameState = { actId: 'hero', time: 0 };
    this.autoYaw = 0;
    this.dragYaw = 0;
    this.dragTarget = 0;
    this.dragging = false;
    this.pointerId = null;
    this.lastX = 0;
    this.pointerDownX = 0;
    this.pointerDownY = 0;
    this.dragDistance = 0;
    this.firstFrame = true;
    this.reducedMotion = false;
    this.mediaQueryCleanup = null;
    this.poseOverride = null;
    this.holdView = false;
    this.twinMode = 'fusion';
    this.animate = this.animate.bind(this);

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance'
      });
    } catch (error) {
      this.error = error;
      document.body?.classList.add('no-webgl');
      options.onError?.(error);
      return;
    }
    this.renderer = renderer;
    this.available = true;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog(0x04100f, 20, 54);
    this.scene.add(createEngineLighting());
    this.environmentMap = createStudioEnvironment(renderer);
    if (this.environmentMap) {
      this.scene.environment = this.environmentMap;
      this.scene.environmentIntensity = 0.62;
    }
    const keyLight = this.scene.getObjectByName('key-light');
    if (keyLight) {
      keyLight.target.position.set(0, 1.4, 0);
      this.scene.add(keyLight.target);
    }
    this.sky = createSkyDome();
    this.scene.add(this.sky);
    this.haze = [];
    for (let index = 0; index < 4; index += 1) {
      const angle = (index / 4) * Math.PI * 2 + 0.6;
      const sprite = createHaze({ opacity: 0.14 + (index % 2) * 0.05 });
      sprite.position.set(Math.cos(angle) * 78, 5 + index * 1.5, Math.sin(angle) * 78);
      this.scene.add(sprite);
      this.haze.push(sprite);
    }
    const overlayParams = typeof location === 'undefined' ? null : new URLSearchParams(location.search);
    this.overlayEnabled = overlayParams?.get('overlay') !== '0';
    this.overlayScene = new THREE.Scene();
    this.overlayPivot = new THREE.Group();
    this.overlayPivot.name = 'overlay-pivot';
    this.overlayScene.add(this.overlayPivot);
    this.post = null;
    this.postAllowed = true;
    this.tier = null;
    this.tierLocked = false;
    this.perfWarm = 0;
    this.perfFrames = 0;
    this.perfTime = 0;
    this.perfStrikes = 0;
    this.initPostPipeline();
    this.camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.1, 140);
    this.clock = new THREE.Clock();
    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    this.cameraPosition = new THREE.Vector3(...DEFAULT_CAMERA_POSITION);
    this.cameraLookAt = new THREE.Vector3(...DEFAULT_CAMERA_LOOK_AT);
    this.desiredPosition = new THREE.Vector3();
    this.desiredLookAt = new THREE.Vector3();
    this.orbitMode = false;
    this.orbitYaw = 0;
    this.orbitPitch = 0;
    this.orbitZoom = 1;
    this.orbitPan = new THREE.Vector3();
    this.panning = false;
    this.orbitOffset = new THREE.Vector3();
    this.orbitSpherical = new THREE.Spherical();
    this.panRight = new THREE.Vector3();
    this.panUp = new THREE.Vector3();
    this.camera.position.copy(this.cameraPosition);
    this.camera.lookAt(this.cameraLookAt);
    this.glowTime = 0;

    this.glowTexture = createGlowTexture();
    this.sharedTextures = new Set([this.glowTexture]);
    this.context = {
      scene: this.scene,
      camera: this.camera,
      renderer: this.renderer,
      glowTexture: this.glowTexture,
      sharedTextures: this.sharedTextures,
      assetObjects: new Map(),
      setAssetState: (id, state) => this.setAssetState(id, state),
      getAssetState: (asset) => this.getAssetState(asset),
      getEffectiveState: (asset) => this.getEffectiveAssetState(asset),
      overlayPivot: this.overlayPivot,
      getReducedMotion: () => this.reducedMotion,
      definition: null
    };

    this.glowMaterials = {
      hover: new THREE.MeshBasicMaterial({
        color: 0xd9a45b,
        transparent: true,
        opacity: 0.1,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.BackSide,
        toneMapped: false
      }),
      selected: new THREE.MeshBasicMaterial({
        color: 0x9fe8ff,
        transparent: true,
        opacity: 0.26,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.BackSide,
        toneMapped: false
      })
    };
    this.glowMaterials.hover.userData.preserve = true;
    this.glowMaterials.selected.userData.preserve = true;
    this.hoverGlow = { assetId: null, meshes: [] };
    this.selectedGlow = { assetId: null, meshes: [] };
    this.applyQualitySettings();

    this.handlePointerDown = this.onPointerDown.bind(this);
    this.handlePointerMove = this.onPointerMove.bind(this);
    this.handlePointerUp = this.onPointerUp.bind(this);
    this.handlePointerCancel = this.onPointerCancel.bind(this);
    this.handlePointerLeave = this.onPointerLeave.bind(this);
    this.handleScroll = this.clearHover.bind(this);
    this.handleWheel = this.onWheel.bind(this);
    this.handleResize = this.resize.bind(this);
    this.handleVisibilityChange = this.onVisibilityChange.bind(this);
    this.handleContextLost = this.onContextLost.bind(this);
    canvas.addEventListener('pointerdown', this.handlePointerDown);
    canvas.addEventListener('pointermove', this.handlePointerMove);
    canvas.addEventListener('pointerup', this.handlePointerUp);
    canvas.addEventListener('pointercancel', this.handlePointerCancel);
    canvas.addEventListener('pointerleave', this.handlePointerLeave);
    canvas.addEventListener('webglcontextlost', this.handleContextLost);
    canvas.addEventListener('wheel', this.handleWheel, { passive: false });
    window.addEventListener('scroll', this.handleScroll, { passive: true });
    window.addEventListener('resize', this.handleResize);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);

    const motionQuery = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    this.reducedMotion = Boolean(motionQuery?.matches);
    if (motionQuery) {
      const onMotionChange = (event) => {
        this.reducedMotion = event.matches;
        if (this.reducedMotion) this.updateCameraPose(true);
        this.invalidate();
      };
      if (motionQuery.addEventListener) {
        motionQuery.addEventListener('change', onMotionChange);
        this.mediaQueryCleanup = () => motionQuery.removeEventListener('change', onMotionChange);
      } else if (motionQuery.addListener) {
        motionQuery.addListener(onMotionChange);
        this.mediaQueryCleanup = () => motionQuery.removeListener(onMotionChange);
      }
    }

    this.resize();
  }

  loadScenario(definition, adapterFactory, options = {}) {
    if (!this.available || this.disposed) return;
    this.perfWarm = 0;
    this.perfFrames = 0;
    this.perfTime = 0;
    this.perfStrikes = 0;
    this.disposeScenario();
    this.definition = definition;
    this.preview = Boolean(options.preview);
    this.missionActive = false;
    this.orbitMode = false;
    this.orbitYaw = 0;
    this.orbitPitch = 0;
    this.orbitZoom = 1;
    this.context.definition = definition;
    this.context.assetObjects = new Map();
    if (this.scene.fog && definition.theme?.surfaceTint) {
      this.scene.fog.color.set(definition.theme.surfaceTint);
    }
    this.adapter = adapterFactory(this.context, definition);
    if (this.adapter.assetObjects instanceof Map) {
      this.context.assetObjects = this.adapter.assetObjects;
    } else {
      this.context.assetObjects = new Map();
    }
    this.scene.add(this.adapter.root);
    this.forceShadowUpdate = true;
    if (this.renderer?.compile) {
      try {
        this.renderer.compile(this.scene, this.camera);
        if (this.overlayScene) this.renderer.compile(this.overlayScene, this.camera);
      } catch {
        // Pre-compiling shaders is an optimisation only.
      }
    }
    this.resetClock();
    for (const asset of definition.scene.assets) this.assetStates.set(asset.id, asset.state);
    this.selectedAssetId = null;
    this.selectedEdgeId = null;
    this.hoveredAssetId = null;
    this.poseOverride = null;
    this.holdView = false;
    this.firstFrame = true;
    this.quality = getQualityForViewport(viewportWidth());
    this.adapter?.setQuality?.(this.quality);
    if (this.canvas?.dataset) {
      this.canvas.dataset.quality = this.quality;
      this.canvas.dataset.selectedAsset = '';
      this.canvas.dataset.highlight = 'false';
    }
    this.canvas?.classList?.remove('ready');
    this.resetCamera();
    this.invalidate();
  }

  setAct(actId) {
    if (this.frameState.actId !== actId) {
      this.dragTarget = 0;
      this.poseOverride = null;
      this.holdView = false;
      this.orbitPan.set(0, 0, 0);
    }
    this.frameState.actId = actId;
    this.adapter?.setAct(actId);
    this.updateCameraPose(this.preview || this.reducedMotion);
    this.invalidate();
  }

  setPaused(value) {
    this.paused = value;
    if (value) {
      this.cameraPosition.copy(this.desiredPosition);
      this.cameraLookAt.copy(this.desiredLookAt);
      if (this.camera) {
        this.camera.position.copy(this.cameraPosition);
        this.camera.lookAt(this.cameraLookAt);
      }
    }
    this.invalidate();
  }

  setIntervals(values) {
    this.adapter?.setIntervals?.(values);
    this.invalidate();
  }

  inject() {
    const injected = this.adapter?.inject?.({ reducedMotion: this.reducedMotion }) ?? false;
    this.invalidate();
    return injected;
  }

  setMissionMode(active) {
    this.adapter?.setMissionMode?.(active);
    this.missionActive = this.getMissionMode();
    this.updateCameraPose(this.preview || this.reducedMotion);
    this.invalidate();
    return this.missionActive;
  }

  getMissionMode() {
    return this.adapter?.getMissionMode?.() ?? false;
  }

  selectAsset(id) {
    this.selectedAssetId = id || null;
    if (id) this.selectedEdgeId = null;
    if (this.canvas?.dataset) this.canvas.dataset.selectedAsset = id || '';
    this.adapter?.setSelectedAsset?.(id || null);
    this.invalidate();
  }

  selectEdge(edgeId) {
    this.selectedEdgeId = edgeId || null;
    this.selectedAssetId = null;
    this.adapter?.setSelectedAsset?.(null);
    this.adapter?.setSelectedEdge?.(edgeId || null);
    if (this.canvas?.dataset) {
      this.canvas.dataset.selectedAsset = '';
      this.canvas.dataset.selectedEdge = edgeId || '';
    }
    this.invalidate();
  }

  getSelectedEdge() {
    return this.selectedEdgeId ? this.adapter?.getEdgeInfo?.(this.selectedEdgeId) || null : null;
  }

  focusAsset(id) {
    const target = this.getNodeWorldPosition(id);
    if (!target) return false;
    const direction = new THREE.Vector3(0.55, 0.48, 1).normalize();
    const distance = 11.5;
    target.y += 0.4;
    const position = target.clone().add(direction.multiplyScalar(distance));
    position.y = Math.max(position.y, target.y + 3.4);
    this.poseOverride = {
      p: [position.x, position.y, position.z],
      l: [target.x, target.y, target.z]
    };
    this.holdView = true;
    this.updateCameraPose(false);
    this.invalidate();
    return true;
  }

  getNodeWorldPosition(id) {
    const anchor = this.adapter?.getNodeAnchor?.(id);
    if (Array.isArray(anchor) && this.adapter?.root) {
      const point = new THREE.Vector3().fromArray(anchor);
      return this.adapter.root.localToWorld(point);
    }
    const object = this.adapter?.assetObjects?.get(id);
    if (!object) return null;
    const point = new THREE.Vector3();
    object.getWorldPosition(point);
    point.y += 1.2;
    return point;
  }

  projectNode(id) {
    if (!this.camera || !this.adapter?.root) return null;
    const world = this.getNodeWorldPosition(id);
    if (!world || !this.canvas) return null;
    const projected = world.clone().project(this.camera);
    if (projected.z > 1 || projected.z < -1) return null;
    const bounds = this.canvas.getBoundingClientRect();
    return {
      x: bounds.left + (projected.x * 0.5 + 0.5) * bounds.width,
      y: bounds.top + (-projected.y * 0.5 + 0.5) * bounds.height,
      visible: projected.x > -1.05 && projected.x < 1.05 && projected.y > -1.05 && projected.y < 1.05 && projected.z < 1
    };
  }

  setTwinMode(mode) {
    this.twinMode = mode === 'spatial' || mode === 'topology' ? mode : 'fusion';
    this.adapter?.setTwinMode?.(this.twinMode);
    this.invalidate();
    return this.twinMode;
  }

  setTwinLayer(name, visible) {
    this.adapter?.setLayer?.(name, Boolean(visible));
    this.invalidate();
  }

  setFlowSpeed(multiplier) {
    const applied = this.adapter?.setFlowSpeed?.(multiplier) ?? multiplier;
    this.invalidate();
    return applied;
  }

  setFlowPaused(paused) {
    const applied = this.adapter?.setFlowPaused?.(Boolean(paused)) ?? Boolean(paused);
    this.invalidate();
    return applied;
  }

  setTopologyDepth(depth) {
    const applied = this.adapter?.setTopologyDepth?.(depth) ?? depth;
    if (this.selectedAssetId) this.adapter?.setSelectedAsset?.(this.selectedAssetId);
    this.invalidate();
    return applied;
  }

  setLinkKindFilter(kind) {
    const applied = this.adapter?.setLinkKindFilter?.(kind) ?? kind;
    this.invalidate();
    return applied;
  }

  traceAssetPath(id) {
    const chain = this.adapter?.traceNodePath?.(id) || null;
    this.invalidate();
    return chain;
  }

  clearTrace() {
    this.adapter?.clearTrace?.();
    this.invalidate();
  }

  injectDisturbance(edgeId, duration) {
    const result = this.adapter?.injectDisturbance?.(edgeId, duration) || null;
    this.invalidate();
    return result;
  }

  setHistoryHighlight(payload) {
    this.adapter?.setHistoryHighlight?.(payload);
    this.invalidate();
  }

  clearHistoryHighlight() {
    this.adapter?.clearHistoryHighlight?.();
    this.invalidate();
  }

  getTwinSummary() {
    return this.adapter?.getTwinSummary?.() || null;
  }

  getNodeRelations(id) {
    return this.adapter?.getNodeRelations?.(id) || null;
  }

  getNodeHealth(id) {
    return this.adapter?.getNodeHealth?.(id) ?? null;
  }

  getNodeQuality(id) {
    return this.adapter?.getNodeQuality?.(id) ?? null;
  }

  getEffectiveAssetState(asset) {
    const id = typeof asset === 'string' ? asset : asset?.id;
    if (id) {
      const effective = this.adapter?.getEffectiveState?.(id);
      if (effective) return effective;
    }
    return this.getAssetState(asset);
  }

  getAssetPose(id) {
    const object = id ? this.adapter?.assetObjects?.get(id) : null;
    return object?.position ? object.position.toArray() : null;
  }

  getSelectedAsset() {
    return this.definition?.scene.assets.find((asset) => asset.id === this.selectedAssetId) || null;
  }

  setAssetState(id, state) {
    if (!ASSET_STATES.has(state)) throw new RangeError(`Invalid asset state: ${state}`);
    if (!this.assetStates) this.assetStates = new Map();
    this.assetStates.set(id, state);
    this.invalidate();
  }

  getAssetState(asset) {
    const id = typeof asset === 'string' ? asset : asset?.id;
    if (id && this.assetStates?.has(id)) return this.assetStates.get(id);
    return typeof asset === 'string' ? null : asset?.state ?? null;
  }

  invalidate() {
    this.dirty = true;
    if (this.available && !this.disposed && this.adapter && (typeof document === 'undefined' || !document.hidden)) {
      this.startLoop();
    }
  }

  getFrameState() {
    return this.frameState;
  }

  resetClock() {
    this.clock.getDelta();
    this.frameState = { actId: 'hero', time: 0 };
    this.assetStates?.clear();
    this.dirty = true;
  }

  disposeScenario() {
    const adapter = this.adapter;
    this.adapter = null;
    try {
      adapter?.dispose();
    } finally {
      if (adapter?.root) this.scene.remove(adapter.root);
      this.definition = null;
      if (this.context) {
        this.context.definition = null;
        this.context.assetObjects?.clear();
        if (this.context.assetObjects) this.context.assetObjects = new Map();
      }
      this.selectedAssetId = null;
      this.selectedEdgeId = null;
      this.hoveredAssetId = null;
      this.poseOverride = null;
      this.holdView = false;
      this.assetStates?.clear();
      if (this.canvas?.dataset) {
        this.canvas.dataset.selectedAsset = '';
        this.canvas.dataset.highlight = 'false';
      }
      this.dragging = false;
      this.pointerId = null;
      this.dragTarget = 0;
      this.dragYaw = 0;
      this.autoYaw = 0;
      this.clearGlow(this.hoverGlow);
      this.clearGlow(this.selectedGlow);
      if (this.overlayPivot) {
        this.overlayPivot.traverse((object) => {
          object.geometry?.dispose();
          const materials = Array.isArray(object.material) ? object.material : [object.material];
          for (const material of materials) {
            if (!material) continue;
            for (const value of Object.values(material)) {
              if (value?.isTexture && !this.sharedTextures?.has(value)) value.dispose();
            }
            material.dispose();
          }
        });
        this.overlayPivot.clear();
      }
    }
  }

  resetCamera() {
    this.autoYaw = 0;
    this.dragYaw = 0;
    this.dragTarget = 0;
    this.poseOverride = null;
    this.holdView = false;
    this.orbitPan.set(0, 0, 0);
    if (this.orbitMode) {
      this.orbitYaw = 0;
      this.orbitPitch = 0;
      this.orbitZoom = 1;
    }
    if (this.adapter?.root) this.adapter.root.rotation.y = 0;
    this.updateCameraPose(true);
    this.invalidate();
  }

  setOrbitMode(active) {
    this.orbitMode = Boolean(active);
    this.orbitYaw = 0;
    this.orbitPitch = 0;
    this.orbitZoom = 1;
    this.orbitPan.set(0, 0, 0);
    this.autoYaw = 0;
    this.dragYaw = 0;
    this.dragTarget = 0;
    if (this.adapter?.root) this.adapter.root.rotation.y = 0;
    this.updateCameraPose(this.reducedMotion);
    this.invalidate();
    return this.orbitMode;
  }

  getOrbitMode() {
    return Boolean(this.orbitMode);
  }

  getCameraPose() {
    if (this.poseOverride) return this.poseOverride;
    const poses = this.definition?.scene.cameraPoses;
    if (this.missionActive && !this.preview && poses?.mission) return poses.mission;
    const actId = this.preview ? 'hero' : this.frameState.actId;
    return poses?.[actId] || poses?.hero || { p: DEFAULT_CAMERA_POSITION, l: DEFAULT_CAMERA_LOOK_AT };
  }

  updateCameraPose(snap = false) {
    if (!this.camera || !this.cameraPosition || !this.desiredPosition) return;
    const pose = this.getCameraPose();
    const hasOverride = Boolean(this.poseOverride);
    const width = viewportWidth();
    const scaleFactor = hasOverride ? 1 : width < 700 ? 1.34 : width < 1100 ? 1.12 : 1;
    const mobileLift = hasOverride ? 0 : width < 700 ? 3.0 : 0;
    let positionX = pose.p[0] * scaleFactor;
    let positionY = pose.p[1] * (scaleFactor > 1 ? 1.08 : 1) - mobileLift * 0.35;
    let positionZ = pose.p[2] * scaleFactor;
    const panX = this.orbitMode ? this.orbitPan.x : 0;
    const panY = this.orbitMode ? this.orbitPan.y : 0;
    const panZ = this.orbitMode ? this.orbitPan.z : 0;
    const lookX = pose.l[0] + panX;
    const lookY = pose.l[1] - mobileLift + panY;
    const lookZ = pose.l[2] + panZ;
    if (this.orbitMode) {
      this.orbitOffset.set(positionX - lookX, positionY - lookY, positionZ - lookZ);
      this.orbitSpherical.setFromVector3(this.orbitOffset);
      this.orbitSpherical.theta += this.orbitYaw;
      this.orbitSpherical.phi = clamp(this.orbitSpherical.phi + this.orbitPitch, 0.18, Math.PI / 2 - 0.02);
      this.orbitSpherical.radius *= this.orbitZoom;
      this.orbitOffset.setFromSpherical(this.orbitSpherical);
      positionX = lookX + this.orbitOffset.x;
      positionY = lookY + this.orbitOffset.y;
      positionZ = lookZ + this.orbitOffset.z;
    }
    this.desiredPosition.set(positionX, positionY, positionZ);
    this.desiredLookAt.set(lookX, lookY, lookZ);
    if (snap || this.reducedMotion) {
      this.cameraPosition.copy(this.desiredPosition);
      this.cameraLookAt.copy(this.desiredLookAt);
    }
    this.camera.position.copy(this.cameraPosition);
    this.camera.lookAt(this.cameraLookAt);
  }

  resize() {
    if (!this.renderer || !this.camera) return;
    const bounds = this.canvas?.getBoundingClientRect?.();
    const width = Math.max(1, Math.round(bounds?.width || window.innerWidth));
    const height = Math.max(1, Math.round(bounds?.height || window.innerHeight));
    this.camera.aspect = width / height;
    this.camera.fov = width < 700 ? 50 : 42;
    this.camera.updateProjectionMatrix();
    const tierCap = this.tier === 'lite' ? 1.25 : this.tier === 'high' ? 2 : width < 700 ? 1.5 : 1.75;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, tierCap));
    this.renderer.setSize(width, height, false);
    if (this.post) {
      const buffer = this.renderer.getDrawingBufferSize(new THREE.Vector2());
      this.post.setSize(buffer.x, buffer.y);
    }
    this.quality = getQualityForViewport(viewportWidth());
    this.adapter?.setQuality?.(this.quality);
    this.applyQualitySettings();
    if (this.canvas?.dataset) this.canvas.dataset.quality = this.quality;
    this.updateCameraPose(this.preview || this.reducedMotion);
    this.invalidate();
  }

  initPostPipeline() {
    if (!this.renderer) return;
    const params = typeof location === 'undefined' ? null : new URLSearchParams(location.search);
    if (params?.get('post') === '0') this.postAllowed = false;
    const floatOk = this.renderer.capabilities.isWebGL2 !== false
      && (this.renderer.extensions.has('EXT_color_buffer_float')
        || this.renderer.extensions.has('EXT_color_buffer_half_float'));
    if (!floatOk) return;
    this.post = new PostPipeline(this.renderer);
    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    this.post.setSize(size.x, size.y);
    this.renderer.info.autoReset = false;
  }

  applyQualitySettings() {
    if (!this.renderer) return;
    if (!this.tierLocked || !this.tier) this.tier = detectTier(viewportWidth());
    const tier = this.tier;
    const heavy = this.quality === 'desktop' && tier !== 'lite';
    this.renderer.shadowMap.enabled = heavy;
    if (heavy) this.renderer.shadowMap.needsUpdate = true;
    if (this.post) {
      this.post.enabled = heavy && this.postAllowed;
      if (this.post.tier !== tier) this.post.setQuality(tier);
    }
    const keyLight = this.scene?.getObjectByName('key-light');
    if (keyLight?.shadow) {
      const size = tier === 'high' ? 2048 : 1024;
      if (keyLight.shadow.mapSize.x !== size) {
        keyLight.shadow.mapSize.set(size, size);
        keyLight.shadow.map?.dispose();
        keyLight.shadow.map = null;
      }
    }
    if (this.canvas?.dataset) {
      this.canvas.dataset.tier = tier;
      this.canvas.dataset.post = this.post?.enabled ? tier : 'off';
    }
  }

  startLoop() {
    if (!this.available || this.disposed || this.rafId !== null) return;
    if (typeof document !== 'undefined' && document.hidden) return;
    if (typeof requestAnimationFrame !== 'function') return;
    this.rafId = requestAnimationFrame(this.animate);
  }

  stopLoop() {
    if (this.rafId === null || this.rafId === undefined) return;
    if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(this.rafId);
    this.rafId = null;
  }

  onVisibilityChange() {
    if (document.hidden) {
      this.stopLoop();
      this.clock?.getDelta();
    } else {
      this.clock?.getDelta();
      this.invalidate();
    }
  }

  onContextLost(event) {
    event.preventDefault();
    this.stopLoop();
    this.available = false;
    document.body?.classList.add('no-webgl');
    this.options.onError?.(new Error('WebGL context lost'));
  }

  animate() {
    this.rafId = null;
    if (!this.available || this.disposed) return;
    if (typeof document !== 'undefined' && document.hidden) return;

    const rawDelta = this.clock.getDelta();
    const delta = Math.min(rawDelta, 0.05);
    const canAnimate = !this.paused && !this.reducedMotion && !this.preview;
    if (canAnimate) this.frameState.time += delta;
    if (canAnimate && this.post?.enabled) this.monitorPerformance(rawDelta);
    this.frameState.rawDelta = canAnimate ? Math.min(rawDelta, 0.5) : 0;

    const cameraMovingBefore = this.cameraPosition.distanceToSquared(this.desiredPosition) > 1e-8
      || this.cameraLookAt.distanceToSquared(this.desiredLookAt) > 1e-8;
    const dragMovingBefore = Math.abs(this.dragTarget - this.dragYaw) > 1e-5;
    const cameraBlend = this.reducedMotion ? 1 : 1 - Math.exp(-delta * 1.7);
    this.cameraPosition.lerp(this.desiredPosition, cameraBlend);
    this.cameraLookAt.lerp(this.desiredLookAt, cameraBlend);
    this.camera.position.copy(this.cameraPosition);
    this.camera.lookAt(this.cameraLookAt);

    const dragBlend = this.reducedMotion ? 1 : 1 - Math.exp(-delta * 2.4);
    this.dragYaw += (this.dragTarget - this.dragYaw) * dragBlend;
    if (this.adapter?.root) this.adapter.root.rotation.y = this.orbitMode ? 0 : this.dragYaw;

    if (canAnimate) this.glowTime += delta;
    const glowPulse = 0.5 + 0.5 * Math.sin(this.glowTime * 3.1);
    this.glowMaterials.selected.opacity = 0.2 + glowPulse * 0.12;
    this.glowMaterials.hover.opacity = 0.06 + glowPulse * 0.05;

    const cameraMoving = this.cameraPosition.distanceToSquared(this.desiredPosition) > 1e-8
      || this.cameraLookAt.distanceToSquared(this.desiredLookAt) > 1e-8;
    const dragMoving = Math.abs(this.dragTarget - this.dragYaw) > 1e-5;
    const shouldRender = canAnimate || this.dirty || cameraMovingBefore || dragMovingBefore;
    if (shouldRender) {
      this.adapter?.update(canAnimate ? delta : 0, this.frameState);
      this.updateHighlight();
      this.renderScene();
      this.dirty = false;
      if (this.firstFrame) {
        this.firstFrame = false;
        this.canvas?.classList?.add('ready');
      }
    }

    if (canAnimate || cameraMoving || dragMoving) this.rafId = requestAnimationFrame(this.animate);
  }

  monitorPerformance(rawDelta) {
    this.perfWarm += 1;
    if (this.perfWarm < 90) return;
    if (rawDelta > 0.12) return;
    this.perfFrames += 1;
    this.perfTime += rawDelta;
    if (this.perfFrames < 60) return;
    const average = this.perfTime / this.perfFrames;
    this.perfFrames = 0;
    this.perfTime = 0;
    if (average <= 0.027) {
      this.perfStrikes = 0;
      return;
    }
    this.perfStrikes += 1;
    if (this.perfStrikes < 2) return;
    this.perfStrikes = 0;
    const order = ['high', 'balanced', 'lite'];
    const index = order.indexOf(this.tier);
    if (index < 0 || index >= order.length - 1) return;
    this.tier = order[index + 1];
    this.tierLocked = true;
    this.applyQualitySettings();
    this.resize();
  }

  renderScene() {
    this.renderer.info.reset();
    const root = this.adapter?.root;
    if (root && this.overlayPivot) {
      this.overlayPivot.position.copy(root.position);
      this.overlayPivot.quaternion.copy(root.quaternion);
      this.overlayPivot.scale.copy(root.scale);
    }
    const hasOverlay = this.overlayEnabled !== false && Boolean(this.overlayPivot?.children.length);
    const keyLight = this.scene.getObjectByName('key-light');
    if (keyLight?.shadow && this.renderer.shadowMap.enabled) {
      keyLight.shadow.autoUpdate = false;
      this.shadowTick = (this.shadowTick + 1) % 2;
      if (this.shadowTick === 0 || this.forceShadowUpdate) {
        keyLight.shadow.needsUpdate = true;
        this.forceShadowUpdate = false;
      }
    }
    if (this.post?.enabled) {
      this.post.render(
        this.scene,
        this.camera,
        this.camera.position.distanceTo(this.cameraLookAt),
        hasOverlay ? this.overlayScene : null
      );
    } else {
      this.renderer.setRenderTarget(null);
      this.renderer.render(this.scene, this.camera);
      if (hasOverlay) {
        this.renderer.autoClear = false;
        this.renderer.render(this.overlayScene, this.camera);
        this.renderer.autoClear = true;
      }
    }
    this.renderCount = (this.renderCount || 0) + 1;
    if (this.canvas?.dataset) {
      this.canvas.dataset.drawCalls = String(this.renderer.info?.render?.calls ?? 0);
      this.canvas.dataset.renderCount = String(this.renderCount);
    }
  }

  findAssetId(object) {
    let current = object;
    while (current && current !== this.adapter?.root) {
      if (current.userData?.assetId) return current.userData.assetId;
      current = current.parent;
    }
    return null;
  }

  pickAsset(event) {
    if (!this.adapter || !this.adapter.hitTargets?.length) return null;
    const bounds = this.canvas.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return null;
    this.pointer.x = ((event.clientX - bounds.left) / bounds.width) * 2 - 1;
    this.pointer.y = -((event.clientY - bounds.top) / bounds.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = this.raycaster.intersectObjects(this.adapter.hitTargets, true);
    let assetHit = null;
    let edgeHit = null;
    for (const hit of hits) {
      if (!assetHit) {
        const assetId = this.findAssetId(hit.object);
        if (assetId) assetHit = { assetId, object: hit.object, distance: hit.distance };
      }
      if (!edgeHit) {
        const edgeIds = hit.object.userData.edgeIdByInstance;
        if (edgeIds && hit.instanceId !== undefined) {
          const edgeId = edgeIds[hit.instanceId];
          if (edgeId) edgeHit = { edgeId, object: hit.object, distance: hit.distance };
        }
      }
      if (assetHit && edgeHit) break;
    }
    if (assetHit && (!edgeHit || assetHit.distance <= edgeHit.distance + 1.4)) return assetHit;
    if (edgeHit) return edgeHit;
    return assetHit;
  }

  setHoveredAsset(assetId, event = null) {
    const wasHovered = this.hoveredAssetId === assetId;
    this.hoveredAssetId = assetId;
    if (wasHovered && !assetId) return;
    const asset = assetId
      ? this.definition?.scene.assets.find((item) => item.id === assetId) || null
      : null;
    this.onHover?.(asset, event ? { x: event.clientX, y: event.clientY } : null);
    this.invalidate();
  }

  clearHover() {
    this.setHoveredAsset(null);
  }

  onWheel(event) {
    if (!this.orbitMode) return;
    event.preventDefault();
    const direction = Math.sign(event.deltaY || 0);
    if (!direction) return;
    this.orbitZoom = clamp(this.orbitZoom * (1 + direction * 0.08), 0.55, 2.4);
    this.updateCameraPose(false);
    this.invalidate();
  }

  onPointerDown(event) {
    const middle = event.pointerType === 'mouse' && event.button === 1;
    if (event.pointerType === 'mouse' && event.button !== 0 && !(middle && this.orbitMode)) return;
    this.dragging = true;
    this.panning = this.orbitMode && (middle || event.shiftKey);
    if (this.panning) event.preventDefault();
    this.pointerId = event.pointerId;
    this.lastX = event.clientX;
    this.lastY = event.clientY;
    this.pointerDownX = event.clientX;
    this.pointerDownY = event.clientY;
    this.dragDistance = 0;
    this.clearHover();
    this.invalidate();
    try {
      this.canvas.setPointerCapture(event.pointerId);
    } catch {
      // Pointer capture is optional on older browsers.
    }
  }

  onPointerMove(event) {
    if (this.dragging) {
      if (event.pointerId !== this.pointerId) return;
      const dx = event.clientX - this.lastX;
      this.lastX = event.clientX;
      this.dragDistance = Math.max(this.dragDistance, Math.hypot(
        event.clientX - this.pointerDownX,
        event.clientY - this.pointerDownY
      ));
      if (this.dragDistance > 4) {
        if (this.orbitMode) {
          const dy = event.clientY - this.lastY;
          if (this.panning) {
            this.panRight.set(1, 0, 0).applyQuaternion(this.camera.quaternion);
            this.panUp.set(0, 1, 0).applyQuaternion(this.camera.quaternion);
            const scale = 0.016 * this.orbitZoom;
            this.orbitPan.addScaledVector(this.panRight, -dx * scale);
            this.orbitPan.addScaledVector(this.panUp, dy * scale);
            if (this.orbitPan.length() > 9) this.orbitPan.setLength(9);
          } else {
            this.orbitYaw -= dx * 0.006;
            this.orbitPitch = clamp(this.orbitPitch + dy * 0.0048, -1.05, 1.05);
          }
          this.updateCameraPose(false);
        } else {
          this.dragTarget = clamp(this.dragTarget + dx * 0.0042, -1.2, 1.2);
        }
      }
      this.lastY = event.clientY;
      this.invalidate();
      return;
    }
    if (event.pointerType !== 'mouse') return;
    const hit = this.pickAsset(event);
    this.setHoveredAsset(hit?.assetId || null, event);
  }

  endDrag(event, allowSelection) {
    if (event.pointerId !== this.pointerId) return;
    const wasDrag = this.dragDistance > 4;
    this.dragging = false;
    this.panning = false;
    this.pointerId = null;
    this.invalidate();
    try {
      this.canvas.releasePointerCapture(event.pointerId);
    } catch {
      // The browser may already have released capture.
    }
    if (!allowSelection || wasDrag) return;
    const hit = this.pickAsset(event);
    if (!hit) {
      if (this.selectedAssetId || this.selectedEdgeId) {
        this.selectAsset(null);
        this.selectedEdgeId = null;
        this.adapter?.setSelectedEdge?.(null);
        if (this.canvas?.dataset) this.canvas.dataset.selectedEdge = '';
        this.onSelect?.(null, null);
        this.onEdgeSelect?.(null);
        this.canvas.dispatchEvent(new CustomEvent('assetselect', { detail: { assetId: null, asset: null } }));
      }
      return;
    }
    if (hit.edgeId) {
      const edge = this.adapter?.getEdgeInfo?.(hit.edgeId) || { id: hit.edgeId };
      this.selectEdge(hit.edgeId);
      this.onEdgeSelect?.(edge);
      this.canvas.dispatchEvent(new CustomEvent('edgeselect', { detail: { edge } }));
      return;
    }
    this.selectAsset(hit.assetId);
    const asset = this.getSelectedAsset();
    this.onSelect?.(asset, hit.assetId);
    this.canvas.dispatchEvent(new CustomEvent('assetselect', {
      detail: { assetId: hit.assetId, asset }
    }));
  }

  onPointerUp(event) {
    this.endDrag(event, true);
  }

  onPointerCancel(event) {
    this.endDrag(event, false);
  }

  onPointerLeave() {
    if (!this.dragging) this.clearHover();
  }

  buildGlow(assetId, material) {
    const state = { assetId, meshes: [] };
    const object = this.adapter?.assetObjects?.get(assetId);
    if (!object) return state;
    object.traverse((child) => {
      if (!child.isMesh || child.isInstancedMesh || child.userData.glow) return;
      const childMaterial = child.material;
      if (!childMaterial || Array.isArray(childMaterial) || childMaterial.visible === false) return;
      const glow = new THREE.Mesh(child.geometry, material);
      glow.userData.glow = true;
      glow.scale.setScalar(1.02);
      glow.castShadow = false;
      glow.receiveShadow = false;
      glow.renderOrder = 5;
      child.add(glow);
      state.meshes.push(glow);
    });
    return state;
  }

  clearGlow(state) {
    if (!state) return;
    for (const mesh of state.meshes) mesh.removeFromParent();
    state.meshes.length = 0;
    state.assetId = null;
  }

  updateHighlight() {
    const selectId = this.selectedAssetId;
    if (this.selectedGlow.assetId !== selectId) {
      this.clearGlow(this.selectedGlow);
      if (selectId) this.selectedGlow = this.buildGlow(selectId, this.glowMaterials.selected);
    }
    const hoverId = this.hoveredAssetId && this.hoveredAssetId !== selectId ? this.hoveredAssetId : null;
    if (this.hoverGlow.assetId !== hoverId) {
      this.clearGlow(this.hoverGlow);
      if (hoverId) this.hoverGlow = this.buildGlow(hoverId, this.glowMaterials.hover);
    }
    if (this.canvas?.dataset) {
      this.canvas.dataset.highlight = String(this.selectedGlow.meshes.length > 0);
    }
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    try {
      this.stopLoop();
      if (this.canvas && this.handlePointerDown) {
        this.canvas.removeEventListener('pointerdown', this.handlePointerDown);
        this.canvas.removeEventListener('pointermove', this.handlePointerMove);
        this.canvas.removeEventListener('pointerup', this.handlePointerUp);
        this.canvas.removeEventListener('pointercancel', this.handlePointerCancel);
        this.canvas.removeEventListener('pointerleave', this.handlePointerLeave);
        this.canvas.removeEventListener('webglcontextlost', this.handleContextLost);
      }
      if (typeof window !== 'undefined') {
        window.removeEventListener('scroll', this.handleScroll);
        window.removeEventListener('resize', this.handleResize);
      }
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', this.handleVisibilityChange);
      if (this.canvas?.removeEventListener && this.handleWheel) {
        this.canvas.removeEventListener('wheel', this.handleWheel);
      }
      }
      this.mediaQueryCleanup?.();
      this.disposeScenario();
    } finally {
      this.available = false;
      this.glowMaterials?.hover?.dispose();
      this.glowMaterials?.selected?.dispose();
      this.post?.dispose();
      this.sky?.geometry?.dispose();
      this.sky?.material?.dispose();
      this.environmentMap?.dispose();
      this.glowTexture?.dispose();
      this.sharedTextures?.clear();
      this.scene?.clear();
      this.renderer?.renderLists?.dispose();
      this.renderer?.dispose();
    }
  }
}
