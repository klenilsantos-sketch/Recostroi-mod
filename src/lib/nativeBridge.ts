import { Capacitor, registerPlugin } from '@capacitor/core';
import type { DecompilerEngineId } from './decompilerModels';

export interface InstalledAndroidApp {
  packageName: string;
  label: string;
  apkPath: string;
  sizeBytes: number;
  versionName: string;
  isSystem?: boolean;
  iconUrl?: string;
}

interface ApkPickerPluginInterface {
  listInstalledApps(options?: { includeSystem?: boolean }): Promise<{ apps: InstalledAndroidApp[] }>;
  readApkBase64(options: { apkPath: string }): Promise<{ base64: string; fileName: string }>;
  decompileWithNativeEngine(options: {
    base64: string;
    folderName: string;
    engineId: DecompilerEngineId;
  }): Promise<{
    projectFolderPath: string;
    arscInfo: string;
    smaliFiles: Record<string, string>;
  }>;
  saveProjectFiles(options: {
    folderName: string;
    files: Record<string, string>;
  }): Promise<{ projectFolderPath: string }>;
  signAndInstallApk(options: {
    base64: string;
    fileName: string;
    install: boolean;
    signatureMode?: string;
    customSignerName?: string;
  }): Promise<{
    signedPath: string;
    publicSavedPath?: string;
    base64: string;
    fileName: string;
  }>;
}

const ApkPicker = registerPlugin<ApkPickerPluginInterface>('ApkPicker');

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export function isAndroidNativeApp(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}

export async function listPhoneInstalledApps(
  includeSystem = false
): Promise<InstalledAndroidApp[]> {
  if (!isAndroidNativeApp()) {
    return [];
  }
  const res = await ApkPicker.listInstalledApps({ includeSystem });
  return res.apps ?? [];
}

export async function loadPhoneAppApk(apkPath: string): Promise<{ buffer: ArrayBuffer; fileName: string }> {
  const res = await ApkPicker.readApkBase64({ apkPath });
  const binary = atob(res.base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return { buffer: bytes.buffer, fileName: res.fileName };
}

export async function nativeDecompileProject(
  buffer: ArrayBuffer,
  folderName: string,
  engineId: DecompilerEngineId
): Promise<{
  projectFolderPath: string;
  arscInfo: string;
  smaliFiles: Record<string, string>;
} | null> {
  if (!isAndroidNativeApp()) return null;
  return ApkPicker.decompileWithNativeEngine({
    base64: arrayBufferToBase64(buffer),
    folderName,
    engineId,
  });
}

export async function nativeSaveProjectFiles(
  folderName: string,
  files: Record<string, string>
): Promise<string | null> {
  if (!isAndroidNativeApp()) return null;
  const res = await ApkPicker.saveProjectFiles({ folderName, files });
  return res.projectFolderPath;
}

export async function nativeSignAndInstallApk(
  blob: Blob,
  fileName: string,
  install: boolean,
  signatureMode?: string,
  customSignerName?: string
): Promise<{ blob: Blob; publicSavedPath?: string }> {
  const buf = await blob.arrayBuffer();
  const res = await ApkPicker.signAndInstallApk({
    base64: arrayBufferToBase64(buf),
    fileName,
    install,
    signatureMode,
    customSignerName,
  });

  const outBinary = atob(res.base64);
  const outBytes = new Uint8Array(outBinary.length);
  for (let i = 0; i < outBinary.length; i++) {
    outBytes[i] = outBinary.charCodeAt(i);
  }
  return {
    blob: new Blob([outBytes], { type: 'application/vnd.android.package-archive' }),
    publicSavedPath: res.publicSavedPath,
  };
}
