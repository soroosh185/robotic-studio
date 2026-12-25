import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { buildProceduralPartGroup, disposeObject3D } from '../robotics/partBuilders';
import { createProceduralTextureSet, type ProceduralTextureSet } from '../robotics/textures';
import {
  exportGroupToGlb,
  exportGroupToObj,
  exportGroupToStl,
  getImportedAssetClone,
  triggerDownload,
} from '../robotics/io';
import { SCENE_UNIT_TO_MM } from '../robotics/catalog';
import type {
  CameraPreset,
  RobotPart,
  TransformMode,
  Vec3,
  ViewportTheme,
} from '../robotics/types';

export interface RobotViewportHandle {
  exportStl: (filename: string) => boolean;
  exportObj: (filename: string) => boolean;
  exportGlb: (filename: string) => Promise<boolean>;
  capturePng: (filename: string) => void;
  setCameraPreset: (preset: CameraPreset) => void;
  fitToView: () => void;
  zoomIn: () => void;
  zoomOut: () => void;
}

interface RobotViewportProps {
  parts: RobotPart[];
  selectedPartId: string | null;
  transformMode: TransformMode;
  snapEnabled: boolean;
  explodedAmount: number;
  viewportTheme: ViewportTheme;
  showGrid: boolean;
  showCoG: boolean;
  centerOfGravityMm: Vec3;
  onSelectPart: (id: string | null) => void;
  onTransformPart: (
    id: string,
    next: { position: Vec3; rotation: Vec3; scale: Vec3 },
  ) => void;
  onDropFiles: (files: FileList) => void;
}

const THEME_CONFIG: Record<
  ViewportTheme,
  {
    bg: number;
    fog: number;
    gridPrimary: number;
    gridSecondary: number;
    hemiSky: number;
    hemiGround: number;
    shadowOpacity: number;
  }
> = {
  graphite: {
    bg: 0x0b0f16,
    fog: 0x0b0f16,
    gridPrimary: 0x334155,
    gridSecondary: 0x1a2230,
    hemiSky: 0xdbeafe,
    hemiGround: 0x1e293b,
    shadowOpacity: 0.54,
  },
  studio: {
    bg: 0x1b2430,
    fog: 0x1b2430,
    gridPrimary: 0x4f617c,
    gridSecondary: 0x283447,
    hemiSky: 0xeff6ff,
    hemiGround: 0x334155,
    shadowOpacity: 0.44,
  },
  white: {
    bg: 0xf1f4f8,
    fog: 0xf1f4f8,
    gridPrimary: 0x94a3b8,
    gridSecondary: 0xcbd5e1,
    hemiSky: 0xffffff,
    hemiGround: 0x94a3b8,
    shadowOpacity: 0.28,
  },
};

function detectSoftwareWebGl(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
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

const CAMERA_PRESETS: Record<CameraPreset, { pos: THREE.Vector3; target: THREE.Vector3 }> = {
  iso: { pos: new THREE.Vector3(4.6, 3.2, 4.9), target: new THREE.Vector3(0, 0.75, 0) },
  front: { pos: new THREE.Vector3(0, 1.35, 5.8), target: new THREE.Vector3(0, 0.75, 0) },
  top: { pos: new THREE.Vector3(0.01, 6.8, 0.01), target: new THREE.Vector3(0, 0.4, 0) },
  side: { pos: new THREE.Vector3(5.8, 1.35, 0), target: new THREE.Vector3(0, 0.75, 0) },
};

// Module-level scratch vectors to avoid per-frame allocations
const _raycaster = new THREE.Raycaster();
const _pointer = new THREE.Vector2();
const _assemblyCenter = new THREE.Vector3();
const _partOffset = new THREE.Vector3();
const _box = new THREE.Box3();
const _size = new THREE.Vector3();
const _dragPlane = new THREE.Plane();
const _dragPlaneNormal = new THREE.Vector3();
const _dragHit = new THREE.Vector3();
const _dragOffset = new THREE.Vector3();
const _dragStartPos = new THREE.Vector3();
const _upAxis = new THREE.Vector3(0, 1, 0);

export const RobotViewport = forwardRef<RobotViewportHandle, RobotViewportProps>(
  function RobotViewport(
    {
      parts,
      selectedPartId,
      transformMode,
      snapEnabled,
      explodedAmount,
      viewportTheme,
      showGrid,
      showCoG,
      centerOfGravityMm,
      onSelectPart,
      onTransformPart,
      onDropFiles,
    },
    ref,
  ) {
    const mountRef = useRef<HTMLDivElement | null>(null);
    const [contextLost, setContextLost] = useState(false);
    const [isDragOver, setIsDragOver] = useState(false);

    // Keep latest callbacks in refs so scene effect mounts once
    const onSelectPartRef = useRef(onSelectPart);
    const onTransformPartRef = useRef(onTransformPart);
    const partsRef = useRef(parts);
    const selectedIdRef = useRef(selectedPartId);
    const explodedRef = useRef(explodedAmount);
    const transformModeRef = useRef(transformMode);
    const snapEnabledRef = useRef(snapEnabled);

    onSelectPartRef.current = onSelectPart;
    onTransformPartRef.current = onTransformPart;
    partsRef.current = parts;
    selectedIdRef.current = selectedPartId;
    explodedRef.current = explodedAmount;
    transformModeRef.current = transformMode;
    snapEnabledRef.current = snapEnabled;

    // Scene handles stored in ref for imperative updates
    const sceneCtxRef = useRef<{
      renderer: THREE.WebGLRenderer;
      scene: THREE.Scene;
      camera: THREE.PerspectiveCamera;
      controls: OrbitControls;
      transformControls: TransformControls;
      robotGroup: THREE.Group;
      partGroups: Map<string, THREE.Group>;
      selectionBox: THREE.BoxHelper;
      cogGroup: THREE.Group;
      gridHelper: THREE.GridHelper;
      shadowPlane: THREE.Mesh;
      hemiLight: THREE.HemisphereLight;
      textures: ProceduralTextureSet;
      isSoftwareGl: boolean;
      requestRender: () => void;
      animateToCamera: (pos: THREE.Vector3, target: THREE.Vector3) => void;
      cancelDirectDrag: (restorePos: boolean) => void;
    } | null>(null);

    const applyExplodedOffsets = () => {
      const ctx = sceneCtxRef.current;
      if (!ctx) return;
      const amount = explodedRef.current;
      const currentParts = partsRef.current;
      if (currentParts.length === 0) return;

      _assemblyCenter.set(0, 0.75, 0);
      if (currentParts.length > 1) {
        let sx = 0;
        let sy = 0;
        let sz = 0;
        for (const p of currentParts) {
          sx += p.position[0];
          sy += p.position[1];
          sz += p.position[2];
        }
        _assemblyCenter.set(
          sx / currentParts.length,
          sy / currentParts.length,
          sz / currentParts.length,
        );
      }

      for (const p of currentParts) {
        const g = ctx.partGroups.get(p.id);
        if (!g) continue;
        if (amount <= 0.001) {
          g.position.set(p.position[0], p.position[1], p.position[2]);
        } else {
          _partOffset.set(
            p.position[0] - _assemblyCenter.x,
            p.position[1] - _assemblyCenter.y,
            p.position[2] - _assemblyCenter.z,
          );
          if (_partOffset.lengthSq() < 0.01) {
            _partOffset.set(0, 0.35, 0);
          }
          g.position.set(
            p.position[0] + _partOffset.x * amount * 1.45,
            Math.max(0, p.position[1] + _partOffset.y * amount * 1.65),
            p.position[2] + _partOffset.z * amount * 1.45,
          );
        }
      }
      ctx.selectionBox.update();
    };

    const syncSelectionGizmo = () => {
      const ctx = sceneCtxRef.current;
      if (!ctx) return;
      const selId = selectedIdRef.current;
      const mode = transformModeRef.current;
      const targetGroup = selId ? ctx.partGroups.get(selId) : undefined;
      const partMeta = selId ? partsRef.current.find((p) => p.id === selId) : undefined;

      if (targetGroup && targetGroup.visible) {
        ctx.selectionBox.setFromObject(targetGroup);
        ctx.selectionBox.visible = true;
      } else {
        ctx.selectionBox.visible = false;
      }

      if (
        targetGroup &&
        targetGroup.visible &&
        !partMeta?.locked &&
        explodedRef.current <= 0.001 &&
        (mode === 'translate' || mode === 'rotate' || mode === 'scale')
      ) {
        ctx.transformControls.setMode(mode);
        ctx.transformControls.attach(targetGroup);
      } else {
        ctx.transformControls.detach();
      }
    };

    const buildVisibleExportGroup = () => {
      const ctx = sceneCtxRef.current;
      if (!ctx) return null;
      const exportGroup = new THREE.Group();
      exportGroup.name = 'robot-assembly-export';
      let count = 0;
      for (const p of partsRef.current) {
        if (p.visible === false) continue;
        const g = ctx.partGroups.get(p.id);
        if (!g) continue;
        const clone = g.clone(true);
        clone.visible = true;
        // Always export true assembly coordinates even while Exploded View slider is active
        clone.position.set(p.position[0], p.position[1], p.position[2]);
        clone.rotation.set(
          THREE.MathUtils.degToRad(p.rotation[0]),
          THREE.MathUtils.degToRad(p.rotation[1]),
          THREE.MathUtils.degToRad(p.rotation[2]),
        );
        clone.scale.set(p.scale[0], p.scale[1], p.scale[2]);
        exportGroup.add(clone);
        count += 1;
      }
      if (count === 0) return null;
      exportGroup.updateMatrixWorld(true);
      return exportGroup;
    };

    const computeVisibleBounds = (group: THREE.Group, target: THREE.Box3) => {
      target.makeEmpty();
      for (const child of group.children) {
        if (!child.visible) continue;
        target.expandByObject(child);
      }
      return target;
    };

    useImperativeHandle(ref, () => ({
      exportStl: (filename: string) => {
        const exportGroup = buildVisibleExportGroup();
        if (!exportGroup) return false;
        exportGroupToStl(exportGroup, filename);
        return true;
      },
      exportObj: (filename: string) => {
        const exportGroup = buildVisibleExportGroup();
        if (!exportGroup) return false;
        exportGroupToObj(exportGroup, filename);
        return true;
      },
      exportGlb: async (filename: string) => {
        const exportGroup = buildVisibleExportGroup();
        if (!exportGroup) return false;
        await exportGroupToGlb(exportGroup, filename);
        return true;
      },
      capturePng: (filename: string) => {
        const ctx = sceneCtxRef.current;
        if (!ctx) return;
        ctx.selectionBox.visible = false;
        const prevAttached = ctx.transformControls.object;
        ctx.transformControls.detach();
        ctx.renderer.render(ctx.scene, ctx.camera);
        ctx.renderer.domElement.toBlob((blob) => {
          if (blob) triggerDownload(blob, filename);
          if (prevAttached) ctx.transformControls.attach(prevAttached);
          syncSelectionGizmo();
          ctx.requestRender();
        }, 'image/png');
      },
      setCameraPreset: (preset: CameraPreset) => {
        const ctx = sceneCtxRef.current;
        if (!ctx) return;
        const target = CAMERA_PRESETS[preset];
        ctx.animateToCamera(target.pos.clone(), target.target.clone());
      },
      fitToView: () => {
        const ctx = sceneCtxRef.current;
        if (!ctx || ctx.robotGroup.children.length === 0) return;
        computeVisibleBounds(ctx.robotGroup, _box);
        if (_box.isEmpty()) return;
        const center = _box.getCenter(new THREE.Vector3());
        _box.getSize(_size);
        const radius = Math.max(_size.length() * 0.5, 0.85);
        const vFovRad = THREE.MathUtils.degToRad(ctx.camera.fov);
        const aspect = Math.max(0.35, ctx.camera.aspect || 1);
        const hFovRad = 2 * Math.atan(Math.tan(vFovRad * 0.5) * aspect);
        // Fit bounding sphere inside both vertical and horizontal frustum angles
        const limitingHalfFov = Math.min(vFovRad, hFovRad) * 0.5;
        const margin = aspect < 0.85 ? 1.48 : 1.24;
        const dist = Math.max(2.6, (radius / Math.sin(limitingHalfFov)) * margin);
        const dir = new THREE.Vector3(0.68, 0.46, 0.72).normalize();
        const targetYOffset = aspect < 0.85 ? -0.14 : 0;
        const shiftedCenter = center.clone();
        shiftedCenter.y += targetYOffset;
        ctx.animateToCamera(
          shiftedCenter.clone().addScaledVector(dir, dist),
          shiftedCenter,
        );
      },
      zoomIn: () => {
        const ctx = sceneCtxRef.current;
        if (!ctx) return;
        const offset = ctx.camera.position.clone().sub(ctx.controls.target);
        const nextLen = Math.max(ctx.controls.minDistance, offset.length() * 0.78);
        offset.setLength(nextLen);
        ctx.animateToCamera(
          ctx.controls.target.clone().add(offset),
          ctx.controls.target.clone(),
        );
      },
      zoomOut: () => {
        const ctx = sceneCtxRef.current;
        if (!ctx) return;
        const offset = ctx.camera.position.clone().sub(ctx.controls.target);
        const nextLen = Math.min(ctx.controls.maxDistance, offset.length() * 1.28);
        offset.setLength(nextLen);
        ctx.animateToCamera(
          ctx.controls.target.clone().add(offset),
          ctx.controls.target.clone(),
        );
      },
    }));

    // Initialize WebGL scene exactly once
    useEffect(() => {
      const container = mountRef.current;
      if (!container) return;

      const isSoftwareGl = detectSoftwareWebGl();
      const width = container.clientWidth || 1000;
      const height = container.clientHeight || 640;

      const renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
        preserveDrawingBuffer: false,
      });
      renderer.setSize(width, height);
      renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.12;
      renderer.shadowMap.enabled = !isSoftwareGl;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.domElement.style.display = 'block';
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';
      renderer.domElement.style.touchAction = 'none';
      renderer.domElement.setAttribute('aria-label', 'نمای سه‌بعدی تعاملی طراحی ربات');
      renderer.domElement.dataset.testid = 'robot-3d-canvas';

      container.innerHTML = '';
      container.appendChild(renderer.domElement);

      const handleContextLost = (e: Event) => {
        e.preventDefault();
        setContextLost(true);
      };
      const handleContextRestored = () => {
        setContextLost(false);
        requestRender();
      };
      renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored);

      const scene = new THREE.Scene();
      const initialTheme = THEME_CONFIG.graphite;
      scene.background = new THREE.Color(initialTheme.bg);
      scene.fog = new THREE.Fog(initialTheme.fog, 14, 34);

      const pmremGenerator = new THREE.PMREMGenerator(renderer);
      const envMap = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
      scene.environment = envMap;
      pmremGenerator.dispose();

      const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 100);
      camera.position.copy(CAMERA_PRESETS.iso.pos);

      const controls = new OrbitControls(camera, renderer.domElement);
      controls.target.copy(CAMERA_PRESETS.iso.target);
      controls.enableDamping = !isSoftwareGl;
      controls.dampingFactor = 0.06;
      controls.minDistance = 1.2;
      controls.maxDistance = 24;
      controls.maxPolarAngle = Math.PI / 2 - 0.02;
      controls.update();

      // Balanced 3-point studio lighting rig
      const hemiLight = new THREE.HemisphereLight(
        initialTheme.hemiSky,
        initialTheme.hemiGround,
        0.95,
      );
      scene.add(hemiLight);

      const keyLight = new THREE.DirectionalLight(0xfff4e6, 1.85);
      keyLight.position.set(6, 9, 5);
      if (!isSoftwareGl) {
        keyLight.castShadow = true;
        keyLight.shadow.mapSize.width = 1024;
        keyLight.shadow.mapSize.height = 1024;
        keyLight.shadow.camera.left = -5.5;
        keyLight.shadow.camera.right = 5.5;
        keyLight.shadow.camera.top = 5.5;
        keyLight.shadow.camera.bottom = -5.5;
        keyLight.shadow.camera.near = 1;
        keyLight.shadow.camera.far = 22;
        keyLight.shadow.bias = -0.0005;
        keyLight.shadow.normalBias = 0.02;
      }
      scene.add(keyLight);

      const rimLight = new THREE.DirectionalLight(0x93c5fd, 0.72);
      rimLight.position.set(-5, 4, -6);
      scene.add(rimLight);

      const textures = createProceduralTextureSet(
        renderer.capabilities.getMaxAnisotropy(),
      );

      // Floor precision CAD grid (mm/cm workbench)
      let gridHelper = new THREE.GridHelper(
        18,
        36,
        initialTheme.gridPrimary,
        initialTheme.gridSecondary,
      );
      gridHelper.position.y = -0.005;
      scene.add(gridHelper);

      // Subtle shadow-receiving & soft radial contact shadow plane
      const shadowPlane = new THREE.Mesh(
        new THREE.PlaneGeometry(7.2, 7.2),
        new THREE.MeshBasicMaterial({
          map: textures.contactShadow,
          transparent: true,
          opacity: initialTheme.shadowOpacity,
          depthWrite: false,
        }),
      );
      shadowPlane.rotation.x = -Math.PI / 2;
      shadowPlane.position.y = 0.002;
      scene.add(shadowPlane);

      // Main robot assembly container
      const robotGroup = new THREE.Group();
      robotGroup.name = 'robot-assembly';
      scene.add(robotGroup);

      // Selection bounding box helper
      const selectionBox = new THREE.BoxHelper(new THREE.Object3D(), 0xf97316);
      selectionBox.visible = false;
      scene.add(selectionBox);

      // Center of Gravity (CoG) 3D indicator gizmo
      const cogGroup = new THREE.Group();
      cogGroup.visible = false;
      const cogOuter = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.14, 0),
        new THREE.MeshStandardMaterial({
          color: '#f97316',
          emissive: '#ea580c',
          emissiveIntensity: 0.4,
          wireframe: true,
        }),
      );
      const cogCore = new THREE.Mesh(
        new THREE.SphereGeometry(0.06, 16, 16),
        new THREE.MeshStandardMaterial({
          color: '#fbbf24',
          emissive: '#f59e0b',
          emissiveIntensity: 0.6,
        }),
      );
      const plumbLine = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(0, 0, 0),
          new THREE.Vector3(0, -1, 0),
        ]),
        new THREE.LineBasicMaterial({ color: '#f97316', transparent: true, opacity: 0.7 }),
      );
      cogGroup.add(cogOuter, cogCore, plumbLine);
      scene.add(cogGroup);

      // Transform gizmo (larger handles on mobile/touch for easier thumb grabbing)
      const isTouchPreferred = () =>
        window.innerWidth < 768 ||
        (typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches);
      const transformControls = new TransformControls(camera, renderer.domElement);
      transformControls.setSize(isTouchPreferred() ? 0.92 : 0.85);
      transformControls.setTranslationSnap(0.1);
      transformControls.setRotationSnap(THREE.MathUtils.degToRad(15));
      transformControls.setScaleSnap(0.05);
      scene.add(transformControls.getHelper());

      // Camera transition state
      let camTargetGoal: THREE.Vector3 | null = null;
      let camPosGoal: THREE.Vector3 | null = null;
      let lastTime = performance.now();

      // Software-safe on-demand render scheduler
      let frameId = 0;
      let disposed = false;
      let renderBusy = false;
      let renderDirty = false;

      const afterDraw = (cb: () => void) => {
        if (disposed) return;
        const gl = renderer.getContext() as WebGL2RenderingContext;
        if (typeof gl.fenceSync === 'function') {
          const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
          gl.flush();
          const poll = () => {
            if (disposed) {
              if (sync) gl.deleteSync(sync);
              return;
            }
            const status = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
            if (status === gl.UNSIGNALED) {
              frameId = window.setTimeout(poll, 5);
            } else {
              if (sync) gl.deleteSync(sync);
              frameId = window.setTimeout(cb, 80);
            }
          };
          frameId = window.setTimeout(poll, 5);
        } else {
          frameId = window.setTimeout(cb, 80);
        }
      };

      const requestRender = () => {
        if (disposed) return;
        if (renderBusy) {
          renderDirty = true;
          return;
        }
        renderBusy = true;
        frameId = requestAnimationFrame(() => {
          if (disposed) return;
          renderDirty = false;
          const now = performance.now();
          const dt = Math.min((now - lastTime) / 1000, 0.1);
          lastTime = now;

          let animating = false;
          if (camPosGoal && camTargetGoal) {
            if (isSoftwareGl) {
              camera.position.copy(camPosGoal);
              controls.target.copy(camTargetGoal);
              camPosGoal = null;
              camTargetGoal = null;
            } else {
              const alpha = 1 - Math.exp(-8 * dt);
              camera.position.lerp(camPosGoal, alpha);
              controls.target.lerp(camTargetGoal, alpha);
              if (
                camera.position.distanceTo(camPosGoal) < 0.02 &&
                controls.target.distanceTo(camTargetGoal) < 0.02
              ) {
                camera.position.copy(camPosGoal);
                controls.target.copy(camTargetGoal);
                camPosGoal = null;
                camTargetGoal = null;
              } else {
                animating = true;
              }
            }
          }

          controls.update();
          renderer.render(scene, camera);

          const done = () => {
            renderBusy = false;
            if (renderDirty || animating) requestRender();
          };
          if (isSoftwareGl) afterDraw(done);
          else done();
        });
      };

      const animateToCamera = (pos: THREE.Vector3, target: THREE.Vector3) => {
        camPosGoal = pos;
        camTargetGoal = target;
        requestRender();
      };

      controls.addEventListener('start', () => {
        camPosGoal = null;
        camTargetGoal = null;
      });
      controls.addEventListener('change', requestRender);

      const commitObjectTransform = (obj: THREE.Object3D) => {
        const partId = obj.userData.partId as string | undefined;
        if (!partId) return;
        onTransformPartRef.current(partId, {
          position: [
            Number(obj.position.x.toFixed(3)),
            Number(Math.max(0, obj.position.y).toFixed(3)),
            Number(obj.position.z.toFixed(3)),
          ],
          rotation: [
            Number(THREE.MathUtils.radToDeg(obj.rotation.x).toFixed(1)),
            Number(THREE.MathUtils.radToDeg(obj.rotation.y).toFixed(1)),
            Number(THREE.MathUtils.radToDeg(obj.rotation.z).toFixed(1)),
          ],
          scale: [
            Number(Math.max(0.1, obj.scale.x).toFixed(3)),
            Number(Math.max(0.1, obj.scale.y).toFixed(3)),
            Number(Math.max(0.1, obj.scale.z).toFixed(3)),
          ],
        });
      };

      // Track gizmo drag lifecycle so releasing an arrow never triggers accidental deselection
      let gizmoDragging = false;
      let gizmoJustEndedAt = 0;
      transformControls.addEventListener('dragging-changed', (event) => {
        const dragging = Boolean(event.value);
        gizmoDragging = dragging;
        if (!dragging) gizmoJustEndedAt = performance.now();
        controls.enabled = !dragging;
        if (!dragging && transformControls.object) {
          commitObjectTransform(transformControls.object);
        }
        requestRender();
      });

      transformControls.addEventListener('change', () => {
        if (selectionBox.visible && transformControls.object) {
          selectionBox.update();
        }
        requestRender();
      });

      // Shared visibility-aware raycast lookup for picking & direct dragging
      const setPointerNdc = (clientX: number, clientY: number) => {
        const rect = renderer.domElement.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) return false;
        _pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
        _pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
        return true;
      };

      const raycastPartAt = (clientX: number, clientY: number): string | null => {
        if (!setPointerNdc(clientX, clientY)) return null;
        _raycaster.setFromCamera(_pointer, camera);
        const hits = _raycaster.intersectObjects(robotGroup.children, true);
        for (const hit of hits) {
          // Three.js raycaster does not skip hidden objects automatically
          let hidden = false;
          let visCheck: THREE.Object3D | null = hit.object;
          while (visCheck && visCheck !== robotGroup) {
            if (!visCheck.visible) {
              hidden = true;
              break;
            }
            visCheck = visCheck.parent;
          }
          if (hidden) continue;

          let node: THREE.Object3D | null = hit.object;
          while (node && !node.userData.partId) {
            node = node.parent;
          }
          if (node?.userData.partId) {
            return String(node.userData.partId);
          }
        }
        return null;
      };

      // Direct surface-plane drag state (strictly select-first for BOTH mouse and touch)
      let downX = 0;
      let downY = 0;
      let downOnCanvas = false;
      let downPointerId: number | null = null;
      let downIsPrimary = false;
      let hadMultiTouch = false;
      let directDragPartId: string | null = null;
      let directDragPointerId: number | null = null;
      let directDragMoved = false;
      let directDragVertical = false;
      const activeTouchPointers = new Set<number>();

      const cancelDirectDrag = (restorePos: boolean) => {
        if (!directDragPartId) return;
        const ctx = sceneCtxRef.current;
        const targetGroup = ctx?.partGroups.get(directDragPartId);
        if (restorePos && targetGroup) {
          targetGroup.position.copy(_dragStartPos);
          selectionBox.update();
          requestRender();
        }
        directDragPartId = null;
        directDragPointerId = null;
        directDragMoved = false;
        directDragVertical = false;
        if (!gizmoDragging) controls.enabled = true;
        renderer.domElement.style.cursor = '';
      };

      const onPointerDown = (e: PointerEvent) => {
        if (e.pointerType === 'touch') {
          activeTouchPointers.add(e.pointerId);
          // Second finger means pinch-zoom/pan — restore part position and yield immediately to OrbitControls
          if (activeTouchPointers.size > 1) {
            hadMultiTouch = true;
            cancelDirectDrag(true);
            return;
          }
          hadMultiTouch = false;
        }

        const isPrimary = e.pointerType === 'touch' || e.button === 0;
        downX = e.clientX;
        downY = e.clientY;
        downOnCanvas = true;
        downPointerId = e.pointerId;
        downIsPrimary = isPrimary;

        // TransformControls X/Y/Z arrows always have highest priority
        if (gizmoDragging || transformControls.axis !== null) return;
        if (!isPrimary) return;
        if (transformModeRef.current !== 'translate' || explodedRef.current > 0.001) return;

        // Strict select-first behavior on BOTH mouse and touch:
        // dragging over an unselected part ALWAYS orbits the camera instead of moving it.
        const selectedId = selectedIdRef.current;
        if (!selectedId) return;

        const hitPartId = raycastPartAt(e.clientX, e.clientY);
        if (hitPartId !== selectedId) return;

        const partMeta = partsRef.current.find((p) => p.id === hitPartId);
        if (!partMeta || partMeta.locked) return;

        const targetGroup = sceneCtxRef.current?.partGroups.get(hitPartId);
        if (!targetGroup || !targetGroup.visible) return;

        if (e.shiftKey && e.pointerType !== 'touch') {
          camera.getWorldDirection(_dragPlaneNormal);
          _dragPlaneNormal.y = 0;
          if (_dragPlaneNormal.lengthSq() < 0.001) _dragPlaneNormal.set(0, 0, 1);
          _dragPlaneNormal.normalize();
          _dragPlane.setFromNormalAndCoplanarPoint(_dragPlaneNormal, targetGroup.position);
          directDragVertical = true;
        } else {
          _dragPlane.setFromNormalAndCoplanarPoint(_upAxis, targetGroup.position);
          directDragVertical = false;
        }

        if (!_raycaster.ray.intersectPlane(_dragPlane, _dragHit)) return;

        directDragPartId = hitPartId;
        directDragPointerId = e.pointerId;
        directDragMoved = false;
        _dragStartPos.copy(targetGroup.position);
        _dragOffset.copy(targetGroup.position).sub(_dragHit);
        controls.enabled = false;
        renderer.domElement.style.cursor = 'grabbing';
      };

      const onPointerMove = (e: PointerEvent) => {
        if (directDragPartId && e.pointerId === directDragPointerId) {
          if (e.pointerType === 'touch' && activeTouchPointers.size > 1) return;
          const dist = Math.hypot(e.clientX - downX, e.clientY - downY);
          if (!directDragMoved && dist > 4) {
            directDragMoved = true;
          }
          if (!directDragMoved) return;

          const targetGroup = sceneCtxRef.current?.partGroups.get(directDragPartId);
          if (!targetGroup || !setPointerNdc(e.clientX, e.clientY)) return;
          _raycaster.setFromCamera(_pointer, camera);
          if (!_raycaster.ray.intersectPlane(_dragPlane, _dragHit)) return;

          const snap = snapEnabledRef.current ? 0.1 : 0;
          const applySnap = (val: number) =>
            snap > 0 ? Math.round(val / snap) * snap : val;

          if (directDragVertical) {
            const nextY = THREE.MathUtils.clamp(applySnap(_dragHit.y + _dragOffset.y), 0, 6);
            targetGroup.position.y = nextY;
          } else {
            const nextX = THREE.MathUtils.clamp(applySnap(_dragHit.x + _dragOffset.x), -8, 8);
            const nextZ = THREE.MathUtils.clamp(applySnap(_dragHit.z + _dragOffset.z), -8, 8);
            targetGroup.position.x = nextX;
            targetGroup.position.z = nextZ;
          }

          selectionBox.update();
          requestRender();
          return;
        }

        // Only show grab cursor when hovering the ALREADY-SELECTED unlocked part in translate mode
        if (e.pointerType === 'mouse' && e.target === renderer.domElement) {
          const selectedId = selectedIdRef.current;
          if (
            selectedId &&
            !gizmoDragging &&
            transformControls.axis === null &&
            transformModeRef.current === 'translate' &&
            explodedRef.current <= 0.001
          ) {
            const hoveredId = raycastPartAt(e.clientX, e.clientY);
            const partMeta =
              hoveredId === selectedId
                ? partsRef.current.find((p) => p.id === hoveredId)
                : undefined;
            renderer.domElement.style.cursor = partMeta && !partMeta.locked ? 'grab' : '';
          } else if (renderer.domElement.style.cursor) {
            renderer.domElement.style.cursor = '';
          }
        }
      };

      const onPointerUp = (e: PointerEvent) => {
        if (e.pointerType === 'touch') {
          activeTouchPointers.delete(e.pointerId);
        }

        if (directDragPartId && e.pointerId === directDragPointerId) {
          const finishedId = directDragPartId;
          const didMove = directDragMoved;
          const targetGroup = sceneCtxRef.current?.partGroups.get(finishedId);
          directDragPartId = null;
          directDragPointerId = null;
          directDragMoved = false;
          directDragVertical = false;
          downOnCanvas = false;
          downPointerId = null;
          downIsPrimary = false;
          if (!gizmoDragging) controls.enabled = true;
          renderer.domElement.style.cursor = '';

          if (didMove && targetGroup) {
            commitObjectTransform(targetGroup);
          }
          if (selectedIdRef.current !== finishedId) {
            onSelectPartRef.current(finishedId);
          }
          return;
        }

        const wasCanvasPrimary =
          downOnCanvas && downIsPrimary && e.pointerId === downPointerId;
        const wasMultiTouch = hadMultiTouch;
        if (e.pointerId === downPointerId) {
          downOnCanvas = false;
          downPointerId = null;
          downIsPrimary = false;
        }
        if (e.pointerType === 'touch' && activeTouchPointers.size === 0) {
          hadMultiTouch = false;
        }

        if (!wasCanvasPrimary || wasMultiTouch) return;
        if (e.pointerType !== 'touch' && e.button !== 0) return;
        if (gizmoDragging || performance.now() - gizmoJustEndedAt < 180) return;
        if (Math.hypot(e.clientX - downX, e.clientY - downY) > 6) return;
        const hitPartId = raycastPartAt(e.clientX, e.clientY);
        onSelectPartRef.current(hitPartId);
      };

      const onPointerCancel = (e: PointerEvent) => {
        if (e.pointerType === 'touch') {
          activeTouchPointers.delete(e.pointerId);
          if (activeTouchPointers.size === 0) hadMultiTouch = false;
        }
        if (e.pointerId === downPointerId) {
          downOnCanvas = false;
          downPointerId = null;
          downIsPrimary = false;
        }
        if (directDragPartId && e.pointerId === directDragPointerId) {
          cancelDirectDrag(true);
        }
      };

      const onWindowBlur = () => {
        activeTouchPointers.clear();
        hadMultiTouch = false;
        downOnCanvas = false;
        downPointerId = null;
        downIsPrimary = false;
        cancelDirectDrag(true);
        if (!gizmoDragging) controls.enabled = true;
      };

      renderer.domElement.addEventListener('pointerdown', onPointerDown);
      window.addEventListener('pointermove', onPointerMove);
      window.addEventListener('pointerup', onPointerUp);
      window.addEventListener('pointercancel', onPointerCancel);
      window.addEventListener('blur', onWindowBlur);

      let lastAspect = width / height;
      const fitRobotCamera = () => {
        if (robotGroup.children.length === 0) return;
        computeVisibleBounds(robotGroup, _box);
        if (_box.isEmpty()) return;
        const center = _box.getCenter(new THREE.Vector3());
        _box.getSize(_size);
        const radius = Math.max(_size.length() * 0.5, 0.85);
        const vFovRad = THREE.MathUtils.degToRad(camera.fov);
        const aspect = Math.max(0.35, camera.aspect || 1);
        const hFovRad = 2 * Math.atan(Math.tan(vFovRad * 0.5) * aspect);
        const limitingHalfFov = Math.min(vFovRad, hFovRad) * 0.5;
        const margin = aspect < 0.85 ? 1.56 : 1.24;
        const dist = Math.max(2.6, (radius / Math.sin(limitingHalfFov)) * margin);
        const dir = new THREE.Vector3(0.68, 0.46, 0.72).normalize();
        const shiftedCenter = center.clone();
        if (aspect < 0.85) shiftedCenter.y -= 0.12;
        animateToCamera(shiftedCenter.clone().addScaledVector(dir, dist), shiftedCenter);
      };

      const resizeObserver = new ResizeObserver(() => {
        const w = container.clientWidth || 1000;
        const h = container.clientHeight || 640;
        const nextAspect = w / h;
        camera.aspect = nextAspect;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
        transformControls.setSize(isTouchPreferred() ? 0.92 : 0.85);
        // Refit automatically when switching between portrait (mobile) and landscape (desktop)
        const aspectChangedSharply =
          Math.abs(nextAspect - lastAspect) / Math.max(lastAspect, 0.1) > 0.25;
        lastAspect = nextAspect;
        if (aspectChangedSharply) {
          fitRobotCamera();
        } else {
          requestRender();
        }
      });
      resizeObserver.observe(container);

      sceneCtxRef.current = {
        renderer,
        scene,
        camera,
        controls,
        transformControls,
        robotGroup,
        partGroups: new Map(),
        selectionBox,
        cogGroup,
        gridHelper,
        shadowPlane,
        hemiLight,
        textures,
        isSoftwareGl,
        requestRender,
        animateToCamera,
        cancelDirectDrag,
      };

      if (!isSoftwareGl) {
        renderer.compile(scene, camera);
      }

      requestRender();

      return () => {
        disposed = true;
        cancelAnimationFrame(frameId);
        clearTimeout(frameId);
        resizeObserver.disconnect();
        renderer.domElement.removeEventListener('pointerdown', onPointerDown);
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('pointerup', onPointerUp);
        window.removeEventListener('pointercancel', onPointerCancel);
        window.removeEventListener('blur', onWindowBlur);
        renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
        renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored);
        controls.dispose();
        transformControls.dispose();
        disposeObject3D(robotGroup);
        disposeObject3D(cogGroup);
        selectionBox.dispose();
        shadowPlane.geometry.dispose();
        (shadowPlane.material as THREE.Material).dispose();
        const activeGrid = sceneCtxRef.current?.gridHelper ?? gridHelper;
        activeGrid.geometry.dispose();
        const gridMat = activeGrid.material;
        if (Array.isArray(gridMat)) gridMat.forEach((m) => m.dispose());
        else gridMat.dispose();
        textures.dispose();
        envMap.dispose();
        renderer.dispose();
        sceneCtxRef.current = null;
      };
    }, []);

    // Rebuild / sync robot parts inside Three.js scene
    useEffect(() => {
      const ctx = sceneCtxRef.current;
      if (!ctx) return;

      ctx.cancelDirectDrag(false);
      ctx.transformControls.detach();

      // Clear previous meshes cleanly
      for (const [, group] of ctx.partGroups) {
        ctx.robotGroup.remove(group);
        disposeObject3D(group);
      }
      ctx.partGroups.clear();

      for (const part of parts) {
        let group: THREE.Group;
        if (part.type === 'imported_mesh' && part.importedAssetId) {
          const clone = getImportedAssetClone(part.importedAssetId);
          group = new THREE.Group();
          group.name = part.id;
          group.userData.partId = part.id;
          if (clone) {
            group.add(clone);
          } else {
            const placeholder = buildProceduralPartGroup(
              { ...part, type: 'enclosure_box' },
              ctx.textures,
              ctx.isSoftwareGl,
            );
            group.add(placeholder);
          }
          group.position.set(part.position[0], part.position[1], part.position[2]);
          group.rotation.set(
            THREE.MathUtils.degToRad(part.rotation[0]),
            THREE.MathUtils.degToRad(part.rotation[1]),
            THREE.MathUtils.degToRad(part.rotation[2]),
          );
          group.scale.set(part.scale[0], part.scale[1], part.scale[2]);
          group.visible = part.visible !== false;
        } else {
          group = buildProceduralPartGroup(part, ctx.textures, ctx.isSoftwareGl);
        }

        // Tag every descendant with partId for fast raycast lookup
        group.traverse((child) => {
          child.userData.partId = part.id;
        });

        ctx.robotGroup.add(group);
        ctx.partGroups.set(part.id, group);
      }

      applyExplodedOffsets();
      syncSelectionGizmo();
      ctx.requestRender();
    }, [parts]);

    // Sync selection & transform gizmo mode (also cancel any active direct drag cleanly)
    useEffect(() => {
      const ctx = sceneCtxRef.current;
      if (!ctx) return;
      ctx.cancelDirectDrag(true);
      if (transformMode !== 'translate' || explodedAmount > 0.001) {
        ctx.renderer.domElement.style.cursor = '';
      }
      syncSelectionGizmo();
      ctx.requestRender();
    }, [selectedPartId, transformMode, explodedAmount]);

    // Sync snap-to-grid setting (10mm translation / 15° rotation / 5% scale)
    useEffect(() => {
      const ctx = sceneCtxRef.current;
      if (!ctx) return;
      ctx.transformControls.setTranslationSnap(snapEnabled ? 0.1 : null);
      ctx.transformControls.setRotationSnap(snapEnabled ? THREE.MathUtils.degToRad(15) : null);
      ctx.transformControls.setScaleSnap(snapEnabled ? 0.05 : null);
      ctx.requestRender();
    }, [snapEnabled]);

    // Sync exploded view slider
    useEffect(() => {
      applyExplodedOffsets();
      sceneCtxRef.current?.requestRender();
    }, [explodedAmount]);

    // Sync theme colors
    useEffect(() => {
      const ctx = sceneCtxRef.current;
      if (!ctx) return;
      const cfg = THEME_CONFIG[viewportTheme];
      ctx.scene.background = new THREE.Color(cfg.bg);
      ctx.scene.fog = new THREE.Fog(cfg.fog, 14, 34);
      ctx.hemiLight.color.setHex(cfg.hemiSky);
      ctx.hemiLight.groundColor.setHex(cfg.hemiGround);
      (ctx.shadowPlane.material as THREE.MeshBasicMaterial).opacity = cfg.shadowOpacity;

      // Rebuild grid helper only when theme changes
      const prevVisible = ctx.gridHelper.visible;
      ctx.scene.remove(ctx.gridHelper);
      ctx.gridHelper.geometry.dispose();
      const prevMat = ctx.gridHelper.material;
      if (Array.isArray(prevMat)) prevMat.forEach((m) => m.dispose());
      else prevMat.dispose();
      const nextGrid = new THREE.GridHelper(18, 36, cfg.gridPrimary, cfg.gridSecondary);
      nextGrid.position.y = -0.005;
      nextGrid.visible = prevVisible;
      ctx.scene.add(nextGrid);
      ctx.gridHelper = nextGrid;

      ctx.requestRender();
    }, [viewportTheme]);

    // Toggle grid visibility without disposing/recreating geometry
    useEffect(() => {
      const ctx = sceneCtxRef.current;
      if (!ctx) return;
      ctx.gridHelper.visible = showGrid;
      ctx.requestRender();
    }, [showGrid]);

    useEffect(() => {
      const ctx = sceneCtxRef.current;
      if (!ctx) return;
      ctx.cogGroup.visible = showCoG;
      const cx = centerOfGravityMm[0] / SCENE_UNIT_TO_MM;
      const cy = centerOfGravityMm[1] / SCENE_UNIT_TO_MM;
      const cz = centerOfGravityMm[2] / SCENE_UNIT_TO_MM;
      ctx.cogGroup.position.set(cx, cy, cz);
      const plumb = ctx.cogGroup.children[2] as THREE.Line | undefined;
      if (plumb) {
        plumb.geometry.dispose();
        plumb.geometry = new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(0, 0, 0),
          new THREE.Vector3(0, -cy, 0),
        ]);
      }
      ctx.requestRender();
    }, [showCoG, centerOfGravityMm]);

    return (
      <div
        className="relative w-full h-full overflow-hidden select-none"
        onDragOver={(e) => {
          e.preventDefault();
          if (!isDragOver) setIsDragOver(true);
        }}
        onDragLeave={(e) => {
          if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
          setIsDragOver(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragOver(false);
          if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
            onDropFiles(e.dataTransfer.files);
          }
        }}
      >
        {/* Dedicated empty mount node for Three.js WebGL canvas */}
        <div ref={mountRef} className="w-full h-full" />

        {isDragOver && (
          <div className="pointer-events-none absolute inset-4 z-30 flex items-center justify-center rounded-xl border-2 border-dashed border-[#f97316] bg-[#0d1117]/80">
            <div className="text-center">
              <p className="text-base font-semibold text-white">
                فایل سه‌بعدی یا JSON را اینجا رها کنید
              </p>
              <p className="mt-1 text-xs text-slate-300">
                پشتیبانی از STL، OBJ، GLB، GLTF و JSON
              </p>
            </div>
          </div>
        )}

        {contextLost && (
          <div className="absolute inset-0 z-40 flex items-center justify-center bg-[#0d1117]/95 p-6 text-center">
            <div className="max-w-sm rounded-xl border border-slate-700 bg-[#161c26] p-5">
              <p className="text-sm font-semibold text-white">
                ارتباط با موتور گرافیکی موقتاً قطع شد
              </p>
              <p className="mt-2 text-xs text-slate-400">
                اطلاعات پروژه شما محفوظ است. لطفاً صفحه را تازه‌سازی کنید.
              </p>
            </div>
          </div>
        )}
      </div>
    );
  },
);
