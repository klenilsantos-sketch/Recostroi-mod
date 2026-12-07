import JSZip from 'jszip';
import type { ApkProject } from './apkEngine';
import type { DecompilerEngineId } from './decompilerModels';

export interface SavedProjectRecord {
  id: string;
  folderName: string;
  packageName: string;
  fileName: string;
  versionName: string;
  engineId: DecompilerEngineId;
  aiModelId: string;
  deviceFolderPath: string;
  updatedAt: number;
  fileCount: number;
  projectSnapshot: {
    meta: ApkProject['meta'];
    orderedPaths: string[];
    textFiles: Record<
      string,
      {
        path: string;
        name: string;
        kind: ApkProject['files'][string]['kind'];
        editable: boolean;
        wasBinaryXml: boolean;
        content: string;
        originalContent: string;
        sizeBytes: number;
        imageDataUrl?: string;
      }
    >;
  };
}

export interface SavedGeneratedApkRecord {
  id: string;
  fileName: string;
  packageName: string;
  projectFolderName: string;
  deviceSavedPath: string;
  sizeBytes: number;
  sha256Fingerprint: string;
  createdAt: number;
  blob: Blob;
}

const DB_NAME = 'DexLensWorkspaceDB';
const DB_VERSION = 1;
const STORE_PROJECTS = 'projects';
const STORE_APKS = 'generated_apks';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_PROJECTS)) {
        db.createObjectStore(STORE_PROJECTS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_APKS)) {
        db.createObjectStore(STORE_APKS, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export function sanitizeFolderName(raw: string): string {
  return raw
    .replace(/\.apk$/i, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64) || 'projeto_apk';
}

export async function saveProjectRecord(
  project: ApkProject,
  engineId: DecompilerEngineId,
  aiModelId: string,
  deviceFolderPath: string,
  existingId?: string
): Promise<SavedProjectRecord> {
  const id = existingId || `proj_${sanitizeFolderName(project.meta.packageName)}_${Date.now()}`;
  const folderName = sanitizeFolderName(
    `${project.meta.packageName}_v${project.meta.versionName}`
  );

  const textFiles: SavedProjectRecord['projectSnapshot']['textFiles'] = {};
  for (const p of project.orderedPaths) {
    const f = project.files[p];
    if (!f) continue;
    textFiles[p] = {
      path: f.path,
      name: f.name,
      kind: f.kind,
      editable: f.editable,
      wasBinaryXml: f.wasBinaryXml,
      content: f.content,
      originalContent: f.originalContent,
      sizeBytes: f.sizeBytes,
      imageDataUrl: f.imageDataUrl,
    };
  }

  const record: SavedProjectRecord = {
    id,
    folderName,
    packageName: project.meta.packageName,
    fileName: project.meta.fileName,
    versionName: project.meta.versionName,
    engineId,
    aiModelId,
    deviceFolderPath,
    updatedAt: Date.now(),
    fileCount: project.orderedPaths.length,
    projectSnapshot: {
      meta: project.meta,
      orderedPaths: project.orderedPaths,
      textFiles,
    },
  };

  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_PROJECTS, 'readwrite');
    tx.objectStore(STORE_PROJECTS).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  return record;
}

export async function listSavedProjects(): Promise<SavedProjectRecord[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PROJECTS, 'readonly');
    const req = tx.objectStore(STORE_PROJECTS).getAll();
    req.onsuccess = () => {
      const items = (req.result as SavedProjectRecord[]) || [];
      items.sort((a, b) => b.updatedAt - a.updatedAt);
      resolve(items);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function deleteSavedProject(id: string): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_PROJECTS, 'readwrite');
    tx.objectStore(STORE_PROJECTS).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export function hydrateProjectFromRecord(record: SavedProjectRecord): ApkProject {
  const files: ApkProject['files'] = {};
  for (const [p, f] of Object.entries(record.projectSnapshot.textFiles)) {
    files[p] = { ...f };
  }
  return {
    meta: { ...record.projectSnapshot.meta },
    files,
    orderedPaths: [...record.projectSnapshot.orderedPaths],
  };
}

export async function exportProjectAsZipBlob(project: ApkProject): Promise<Blob> {
  const zip = new JSZip();
  for (const path of project.orderedPaths) {
    const file = project.files[path];
    if (!file) continue;
    if (file.rawBytes && file.content === file.originalContent) {
      zip.file(path, file.rawBytes);
    } else {
      zip.file(path, file.content);
    }
  }
  return zip.generateAsync({ type: 'blob' });
}

export async function saveGeneratedApkRecord(
  record: Omit<SavedGeneratedApkRecord, 'id' | 'createdAt'>
): Promise<SavedGeneratedApkRecord> {
  const full: SavedGeneratedApkRecord = {
    ...record,
    id: `apk_${Date.now()}`,
    createdAt: Date.now(),
  };
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_APKS, 'readwrite');
    tx.objectStore(STORE_APKS).put(full);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  return full;
}

export async function listGeneratedApks(): Promise<SavedGeneratedApkRecord[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_APKS, 'readonly');
    const req = tx.objectStore(STORE_APKS).getAll();
    req.onsuccess = () => {
      const items = (req.result as SavedGeneratedApkRecord[]) || [];
      items.sort((a, b) => b.createdAt - a.createdAt);
      resolve(items);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function deleteGeneratedApk(id: string): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_APKS, 'readwrite');
    tx.objectStore(STORE_APKS).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}
