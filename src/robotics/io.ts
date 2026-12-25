import * as THREE from 'three';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { STLExporter } from 'three/addons/exporters/STLExporter.js';
import { OBJExporter } from 'three/addons/exporters/OBJExporter.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { generateId } from './catalog';
import type { RobotPart } from './types';

// In-memory registry of imported external 3D Object3D prototypes so they can be re-instantiated cleanly
const importedAssets = new Map<string, THREE.Object3D>();

export function getImportedAssetClone(assetId: string): THREE.Object3D | null {
  const source = importedAssets.get(assetId);
  if (!source) return null;
  return source.clone(true);
}

export function normalizeImportedObject(object: THREE.Object3D): {
  normalized: THREE.Group;
  dimensionsMm: { width: number; height: number; depth: number };
} {
  const wrapper = new THREE.Group();
  wrapper.add(object);
  wrapper.updateMatrixWorld(true);

  const box = new THREE.Box3().setFromObject(wrapper);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  // Normalize unusually huge (mm CAD files) or tiny meshes to a sensible studio range (1.8 units max)
  const maxDim = Math.max(size.x, size.y, size.z, 0.001);
  let scaleFactor = 1;
  if (maxDim > 8) {
    // Likely exported in millimeters (e.g., 150mm -> 1.5 scene units)
    scaleFactor = 1 / 100;
    if (maxDim * scaleFactor > 4.5) {
      scaleFactor = 2.2 / maxDim;
    }
  } else if (maxDim < 0.15) {
    scaleFactor = 1.4 / maxDim;
  }

  object.scale.multiplyScalar(scaleFactor);
  wrapper.updateMatrixWorld(true);

  const scaledBox = new THREE.Box3().setFromObject(wrapper);
  const scaledCenter = new THREE.Vector3();
  const scaledSize = new THREE.Vector3();
  scaledBox.getCenter(scaledCenter);
  scaledBox.getSize(scaledSize);

  // Center X/Z at 0 and sit bottom flush at Y=0
  object.position.x -= scaledCenter.x;
  object.position.z -= scaledCenter.z;
  object.position.y -= scaledBox.min.y;

  // Ensure every mesh has a clean lit PBR material
  object.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      if (!child.geometry.attributes.normal) {
        child.geometry.computeVertexNormals();
      }
      if (!child.material) {
        child.material = new THREE.MeshStandardMaterial({
          color: '#94a3b8',
          roughness: 0.42,
          metalness: 0.55,
        });
      }
    }
  });

  return {
    normalized: wrapper,
    dimensionsMm: {
      width: Math.max(10, Math.round(scaledSize.x * 100)),
      height: Math.max(10, Math.round(scaledSize.y * 100)),
      depth: Math.max(10, Math.round(scaledSize.z * 100)),
    },
  };
}

export const MAX_MODEL_BYTES = 25 * 1024 * 1024; // 25 MB

function sanitizeDisplayFileName(raw: string): string {
  return raw.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 120) || 'model';
}

function sanitizeDownloadFilename(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9._-]/g, '_').replace(/^\.+/, '');
  return cleaned.slice(0, 100) || 'download';
}

export async function importExternalModelFile(file: File): Promise<RobotPart> {
  if (file.size > MAX_MODEL_BYTES) {
    throw new Error('حجم فایل مدل بیش از حد مجاز است (حداکثر ۲۵ مگابایت).');
  }
  const safeFileName = sanitizeDisplayFileName(file.name);
  const ext = safeFileName.split('.').pop()?.toLowerCase() || '';
  let loadedObject: THREE.Object3D;

  if (ext === 'stl') {
    const buffer = await file.arrayBuffer();
    const loader = new STLLoader();
    const geometry = loader.parse(buffer);
    geometry.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({
      color: '#cbd5e1',
      roughness: 0.36,
      metalness: 0.72,
    });
    loadedObject = new THREE.Mesh(geometry, mat);
  } else if (ext === 'obj') {
    const text = await file.text();
    const loader = new OBJLoader();
    loadedObject = loader.parse(text);
  } else if (ext === 'glb' || ext === 'gltf') {
    const buffer = await file.arrayBuffer();
    // Block external network fetches from embedded URIs inside untrusted .gltf files
    const manager = new THREE.LoadingManager();
    manager.setURLModifier((url) => {
      if (url.startsWith('data:') || url.startsWith('blob:')) {
        return url;
      }
      return '';
    });
    const loader = new GLTFLoader(manager);
    loadedObject = await new Promise<THREE.Object3D>((resolve, reject) => {
      loader.parse(
        buffer,
        '',
        (gltf) => resolve(gltf.scene),
        (err) => reject(err),
      );
    });
  } else {
    throw new Error('فرمت فایل پشتیبانی نمی‌شود. فرمت‌های مجاز: STL، OBJ، GLB، GLTF');
  }

  const { normalized, dimensionsMm } = normalizeImportedObject(loadedObject);
  const assetId = generateId('asset');
  importedAssets.set(assetId, normalized);

  const cleanName = safeFileName.replace(/\.[^.]+$/, '').slice(0, 60) || 'مدل وارداتی';
  return {
    id: generateId('imp'),
    name: cleanName,
    type: 'imported_mesh',
    category: 'custom',
    position: [0, 0, 0],
    rotation: [0, 0, 0],
    scale: [1, 1, 1],
    dimensionsMm,
    material: 'brushed_aluminum',
    massG: Math.round((dimensionsMm.width * dimensionsMm.height * dimensionsMm.depth) / 12000) || 120,
    unitPriceToman: 0,
    powerMa: 0,
    notes: `وارد شده از فایل ${safeFileName}`,
    visible: true,
    locked: false,
    importedAssetId: assetId,
    importedFileName: safeFileName,
  };
}

export function triggerDownload(blob: Blob, filename: string) {
  const safeName = sanitizeDownloadFilename(filename);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = safeName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportGroupToStl(group: THREE.Object3D, filename: string) {
  const exporter = new STLExporter();
  const data = exporter.parse(group, { binary: true });
  const buffer = data instanceof DataView ? data.buffer : data;
  triggerDownload(new Blob([buffer as BlobPart], { type: 'application/octet-stream' }), filename);
}

export function exportGroupToObj(group: THREE.Object3D, filename: string) {
  const exporter = new OBJExporter();
  const text = exporter.parse(group);
  triggerDownload(new Blob([text], { type: 'text/plain;charset=utf-8' }), filename);
}

export async function exportGroupToGlb(group: THREE.Object3D, filename: string): Promise<void> {
  const exporter = new GLTFExporter();
  const arrayBuffer = await new Promise<ArrayBuffer>((resolve, reject) => {
    exporter.parse(
      group,
      (result) => {
        if (result instanceof ArrayBuffer) {
          resolve(result);
        } else {
          reject(new Error('خروجی باینری GLB تولید نشد.'));
        }
      },
      (err) => reject(err),
      { binary: true },
    );
  });
  triggerDownload(new Blob([arrayBuffer], { type: 'model/gltf-binary' }), filename);
}
