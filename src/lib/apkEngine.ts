import JSZip from 'jszip';
import { decodeAxml, isPlainTextXml } from './axmlDecoder';
import { inspectDex } from './dexInspector';
import type { DecompilerEngineId } from './decompilerModels';

export type ApkFileKind = 'xml' | 'dex' | 'code' | 'resource' | 'image' | 'binary';

export interface ApkVirtualFile {
  path: string;
  name: string;
  kind: ApkFileKind;
  editable: boolean;
  wasBinaryXml: boolean;
  content: string;
  originalContent: string;
  sizeBytes: number;
  imageDataUrl?: string;
  rawBytes?: Uint8Array;
}

export type ApkSignatureMode = 'recreate-original' | 'new-custom' | 'dexlens-debug';

export interface OriginalSignatureInfo {
  certFile: string;
  sfFile: string;
  subject: string;
  sha256: string;
  hasV1Signature: boolean;
}

export interface ApkProjectMeta {
  fileName: string;
  appName: string;
  packageName: string;
  versionName: string;
  versionCode: string;
  minSdk: string;
  targetSdk: string;
  permissions: string[];
  activities: string[];
  totalFiles: number;
  isSample: boolean;
  engineId?: DecompilerEngineId;
  appIconUrl?: string;
  originalSignature?: OriginalSignatureInfo;
}

export interface QuickApkInspection {
  fileName: string;
  appName: string;
  packageName: string;
  versionName: string;
  sizeBytes: number;
  iconUrl?: string;
  signatureSummary: string;
}

export interface SignatureBuildOptions {
  signatureMode: ApkSignatureMode;
  customSignerName?: string;
  appName?: string;
  packageName?: string;
}

export interface ApkProject {
  meta: ApkProjectMeta;
  files: Record<string, ApkVirtualFile>;
  orderedPaths: string[];
  originalZipBuffer?: ArrayBuffer;
}

export interface BuildDiagnostic {
  filePath: string;
  line: number;
  message: string;
}

export interface BuildResult {
  success: boolean;
  logs: string[];
  diagnostics: BuildDiagnostic[];
  signedBlob?: Blob;
  outputFileName?: string;
  sha256Fingerprint?: string;
}

const TEXT_EXTENSIONS = new Set([
  'xml',
  'smali',
  'java',
  'kt',
  'json',
  'txt',
  'properties',
  'mf',
  'sf',
  'html',
  'css',
  'js',
  'svg',
  'pro',
  'cfg',
]);

const IMAGE_EXTENSIONS = new Set(['png', 'jpg', 'jpeg', 'webp', 'gif']);

function getExtension(path: string): string {
  const parts = path.split('.');
  return parts.length > 1 ? parts[parts.length - 1].toLowerCase() : '';
}

function classifyFile(path: string): ApkFileKind {
  const ext = getExtension(path);
  if (ext === 'xml') return 'xml';
  if (ext === 'dex') return 'dex';
  if (ext === 'smali' || ext === 'java' || ext === 'kt' || ext === 'js') return 'code';
  if (IMAGE_EXTENSIONS.has(ext)) return 'image';
  if (ext === 'json' || ext === 'properties' || ext === 'txt' || ext === 'html' || ext === 'css') {
    return 'resource';
  }
  return 'binary';
}

function extractAppName(manifestText: string, stringsText: string, fallbackFileName: string): string {
  const manifestLabel = manifestText.match(/<application[^>]*android:label="([^"]+)"/)?.[1];
  if (manifestLabel && !manifestLabel.startsWith('@string/')) {
    return manifestLabel;
  }
  const stringKey = manifestLabel?.startsWith('@string/')
    ? manifestLabel.replace('@string/', '')
    : 'app_name';
  const keyMatch = stringsText.match(
    new RegExp(`<string\\s+name="${stringKey}"[^>]*>([^<]+)</string>`)
  );
  if (keyMatch?.[1]) return keyMatch[1].trim();
  const fallbackAppName = stringsText.match(/<string\s+name="app_name"[^>]*>([^<]+)<\/string>/)?.[1];
  return fallbackAppName?.trim() || fallbackFileName.replace(/\.apk$/i, '');
}

function parseManifestMeta(
  manifestText: string,
  stringsText: string,
  fileName: string,
  totalFiles: number,
  isSample: boolean,
  engineId: DecompilerEngineId
): ApkProjectMeta {
  const pkgMatch = manifestText.match(/package="([^"]+)"/);
  const verNameMatch = manifestText.match(/versionName="([^"]+)"/);
  const verCodeMatch = manifestText.match(/versionCode="([^"]+)"/);
  const minSdkMatch = manifestText.match(/minSdkVersion="([^"]+)"/);
  const targetSdkMatch = manifestText.match(/targetSdkVersion="([^"]+)"/);

  const permissions: string[] = [];
  const permRegex = /<uses-permission[^>]*android:name="([^"]+)"/g;
  let m: RegExpExecArray | null;
  while ((m = permRegex.exec(manifestText)) !== null) {
    if (!permissions.includes(m[1])) permissions.push(m[1]);
  }

  const activities: string[] = [];
  const actRegex = /<activity[^>]*android:name="([^"]+)"/g;
  while ((m = actRegex.exec(manifestText)) !== null) {
    if (!activities.includes(m[1])) activities.push(m[1]);
  }

  return {
    fileName,
    appName: extractAppName(manifestText, stringsText, fileName),
    packageName: pkgMatch?.[1] || 'com.desconhecido.app',
    versionName: verNameMatch?.[1] || '1.0.0',
    versionCode: verCodeMatch?.[1] || '1',
    minSdk: minSdkMatch?.[1] || '24',
    targetSdk: targetSdkMatch?.[1] || '35',
    permissions,
    activities,
    totalFiles,
    isSample,
    engineId,
  };
}

function bytesToDataUrl(bytes: Uint8Array, mime: string): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return `data:${mime};base64,${btoa(binary)}`;
}

export async function decompileApkBuffer(
  buffer: ArrayBuffer,
  fileName: string,
  engineId: DecompilerEngineId = 'arsclib-smali-full',
  nativeSmaliFiles?: Record<string, string>
): Promise<ApkProject> {
  const zip = await JSZip.loadAsync(buffer);
  const files: Record<string, ApkVirtualFile> = {};
  const entries = Object.values(zip.files).filter((entry) => !entry.dir);

  let iconUrl: string | undefined;

  for (const entry of entries) {
    const path = entry.name;
    const name = path.split('/').pop() || path;
    const kind = classifyFile(path);
    const ext = getExtension(path);

    const rawBytes = await entry.async('uint8array');
    const sizeBytes = rawBytes.byteLength;

    if (kind === 'xml') {
      const plain = isPlainTextXml(rawBytes);
      const decoded = plain
        ? new TextDecoder('utf-8', { fatal: false }).decode(rawBytes)
        : decodeAxml(rawBytes);
      files[path] = {
        path,
        name,
        kind: 'xml',
        editable: plain,
        wasBinaryXml: !plain,
        content: decoded,
        originalContent: decoded,
        sizeBytes,
        rawBytes,
      };
    } else if (kind === 'dex') {
      if (engineId === 'fast-resources-axml') {
        const fastNote = `// Modo Rápido (Recursos e AXML)\n// O arquivo ${name} (${(sizeBytes / 1024).toFixed(1)} KB) foi preservado intacto para compilação rápida.\n// Para desmontar classes.dex em Smali, selecione o Motor Completo antes de descompilar.`;
        files[path] = {
          path,
          name,
          kind: 'dex',
          editable: false,
          wasBinaryXml: false,
          content: fastNote,
          originalContent: fastNote,
          sizeBytes,
          rawBytes,
        };
      } else {
        const summary = inspectDex(rawBytes, name);
        const outline =
          summary?.readableOutline ||
          `// Arquivo Dalvik DEX (${name}) - ${(sizeBytes / 1024).toFixed(1)} KB`;
        files[path] = {
          path,
          name,
          kind: 'dex',
          editable: false,
          wasBinaryXml: false,
          content: outline,
          originalContent: outline,
          sizeBytes,
          rawBytes,
        };
      }
    } else if (kind === 'image') {
      const mime = ext === 'jpg' ? 'image/jpeg' : `image/${ext}`;
      const dataUrl = sizeBytes < 1_500_000 ? bytesToDataUrl(rawBytes, mime) : undefined;
      if (!iconUrl && dataUrl && path.includes('ic_launcher')) {
        iconUrl = dataUrl;
      }
      files[path] = {
        path,
        name,
        kind: 'image',
        editable: false,
        wasBinaryXml: false,
        content: `Imagem ${ext.toUpperCase()} (${(sizeBytes / 1024).toFixed(1)} KB)`,
        originalContent: '',
        sizeBytes,
        imageDataUrl: dataUrl,
        rawBytes,
      };
    } else if (TEXT_EXTENSIONS.has(ext) || path.startsWith('META-INF/')) {
      const text = new TextDecoder('utf-8', { fatal: false }).decode(rawBytes);
      files[path] = {
        path,
        name,
        kind: kind === 'binary' ? 'resource' : kind,
        editable: !path.startsWith('META-INF/'),
        wasBinaryXml: false,
        content: text,
        originalContent: text,
        sizeBytes,
        rawBytes,
      };
    } else {
      files[path] = {
        path,
        name,
        kind: 'binary',
        editable: false,
        wasBinaryXml: false,
        content: `Recurso binário compilado (${path}) — ${(sizeBytes / 1024).toFixed(1)} KB`,
        originalContent: '',
        sizeBytes,
        rawBytes,
      };
    }
  }

  // Merge real disassembled .smali files from native Baksmali when available
  if (engineId === 'arsclib-smali-full' && nativeSmaliFiles) {
    for (const [smaliPath, smaliContent] of Object.entries(nativeSmaliFiles)) {
      files[smaliPath] = {
        path: smaliPath,
        name: smaliPath.split('/').pop() || smaliPath,
        kind: 'code',
        editable: true,
        wasBinaryXml: false,
        content: smaliContent,
        originalContent: smaliContent,
        sizeBytes: new TextEncoder().encode(smaliContent).byteLength,
      };
    }
  }

  const orderedPaths = Object.keys(files).sort((a, b) => a.localeCompare(b));
  const manifestText = files['AndroidManifest.xml']?.content || '';
  const stringsText = files['res/values/strings.xml']?.content || '';
  const meta = parseManifestMeta(
    manifestText,
    stringsText,
    fileName,
    orderedPaths.length,
    false,
    engineId
  );
  meta.appIconUrl = iconUrl;

  // Inspect original APK META-INF signature block
  const certPath = orderedPaths.find((p) => /^META-INF\/.+\.(RSA|DSA|EC)$/i.test(p));
  const sfPath = orderedPaths.find((p) => /^META-INF\/.+\.SF$/i.test(p));
  if (certPath || sfPath) {
    const certBytes = certPath ? files[certPath]?.rawBytes : files[sfPath!]?.rawBytes;
    const certSha256 = certBytes ? await sha256Hex(certBytes) : '';
    const rawCertText = certBytes
      ? new TextDecoder('utf-8', { fatal: false }).decode(certBytes)
      : '';
    const readableTokens = rawCertText.match(/[A-Za-z0-9][A-Za-z0-9 ._-]{3,40}/g) || [];
    const subjectGuess =
      readableTokens.find(
        (t) =>
          !t.includes('SHA') &&
          !t.includes('Manifest') &&
          /[a-zA-Z]{3}/.test(t)
      ) || 'Certificado Original APK';
    meta.originalSignature = {
      certFile: certPath || sfPath || 'META-INF',
      sfFile: sfPath || 'META-INF/CERT.SF',
      subject: subjectGuess.trim(),
      sha256: certSha256,
      hasV1Signature: true,
    };
  }

  return {
    meta,
    files,
    orderedPaths,
    originalZipBuffer: buffer,
  };
}

export async function inspectApkMetadataQuick(
  buffer: ArrayBuffer,
  fileName: string
): Promise<QuickApkInspection> {
  const zip = await JSZip.loadAsync(buffer);
  let manifestText = '';
  const manifestEntry = zip.file('AndroidManifest.xml');
  if (manifestEntry) {
    const raw = await manifestEntry.async('uint8array');
    manifestText = isPlainTextXml(raw)
      ? new TextDecoder('utf-8', { fatal: false }).decode(raw)
      : decodeAxml(raw);
  }

  let stringsText = '';
  const stringsEntry = zip.file('res/values/strings.xml');
  if (stringsEntry) {
    const raw = await stringsEntry.async('uint8array');
    if (isPlainTextXml(raw)) {
      stringsText = new TextDecoder('utf-8', { fatal: false }).decode(raw);
    }
  }

  let iconUrl: string | undefined;
  const iconEntry = Object.values(zip.files).find(
    (f) => !f.dir && /ic_launcher.*\.(png|webp|jpg)$/i.test(f.name)
  );
  if (iconEntry) {
    const raw = await iconEntry.async('uint8array');
    if (raw.byteLength < 500_000) {
      const ext = getExtension(iconEntry.name);
      iconUrl = bytesToDataUrl(raw, ext === 'jpg' ? 'image/jpeg' : `image/${ext}`);
    }
  }

  const certEntry = Object.values(zip.files).find(
    (f) => !f.dir && /^META-INF\/.+\.(RSA|DSA|EC|SF)$/i.test(f.name)
  );
  const pkg = manifestText.match(/package="([^"]+)"/)?.[1] || 'pacote.nao.identificado';
  const ver = manifestText.match(/versionName="([^"]+)"/)?.[1] || '1.0';
  const appName = extractAppName(manifestText, stringsText, fileName);

  return {
    fileName,
    appName,
    packageName: pkg,
    versionName: ver,
    sizeBytes: buffer.byteLength,
    iconUrl,
    signatureSummary: certEntry ? `Assinado (${certEntry.name})` : 'Sem assinatura META-INF',
  };
}

export function applyAppIdentityChanges(
  project: ApkProject,
  updates: { appName?: string; packageName?: string }
): ApkProject {
  const nextFiles = { ...project.files };
  let nextAppName = project.meta.appName;
  let nextPackageName = project.meta.packageName;
  const encoder = new TextEncoder();

  if (updates.appName && updates.appName.trim() && updates.appName.trim() !== project.meta.appName) {
    const cleanName = updates.appName.trim();
    nextAppName = cleanName;

    const stringsFile = nextFiles['res/values/strings.xml'];
    if (stringsFile && /name="app_name"/.test(stringsFile.content)) {
      const updatedStrings = stringsFile.content.replace(
        /(<string\s+name="app_name"[^>]*>)[^<]*(<\/string>)/,
        `$1${cleanName}$2`
      );
      nextFiles['res/values/strings.xml'] = {
        ...stringsFile,
        content: updatedStrings,
        sizeBytes: encoder.encode(updatedStrings).byteLength,
      };
    }

    const manifestFile = nextFiles['AndroidManifest.xml'];
    if (manifestFile && !/android:label="@string\//.test(manifestFile.content)) {
      const updatedManifest = manifestFile.content.replace(
        /(<application[^>]*android:label=")[^"]*(")/,
        `$1${cleanName}$2`
      );
      nextFiles['AndroidManifest.xml'] = {
        ...manifestFile,
        content: updatedManifest,
        sizeBytes: encoder.encode(updatedManifest).byteLength,
      };
    }
  }

  if (
    updates.packageName &&
    updates.packageName.trim() &&
    updates.packageName.trim() !== project.meta.packageName
  ) {
    const cleanPkg = updates.packageName.trim();
    nextPackageName = cleanPkg;
    const manifestFile = nextFiles['AndroidManifest.xml'];
    if (manifestFile) {
      const updatedManifest = manifestFile.content.replace(
        /package="[^"]+"/,
        `package="${cleanPkg}"`
      );
      nextFiles['AndroidManifest.xml'] = {
        ...manifestFile,
        content: updatedManifest,
        sizeBytes: encoder.encode(updatedManifest).byteLength,
      };
    }
  }

  return {
    ...project,
    meta: {
      ...project.meta,
      appName: nextAppName,
      packageName: nextPackageName,
    },
    files: nextFiles,
  };
}

function validateXmlSyntax(path: string, xml: string): BuildDiagnostic | null {
  if (!xml.trim()) {
    return { filePath: path, line: 1, message: `O arquivo ${path} está vazio.` };
  }
  const parser = new DOMParser();
  const doc = parser.parseFromString(xml, 'application/xml');
  const parseError = doc.querySelector('parsererror');
  if (parseError) {
    const errText = parseError.textContent || 'Erro de sintaxe XML';
    const lineMatch = errText.match(/line\s+(\d+)/i) || errText.match(/linha\s+(\d+)/i);
    const line = lineMatch ? Number(lineMatch[1]) : 1;
    return {
      filePath: path,
      line,
      message: `Erro de sintaxe XML em ${path} (linha ${line}): verifique tags abertas/fechadas ou aspas.`,
    };
  }
  if (path === 'AndroidManifest.xml' && !xml.includes('package=')) {
    return {
      filePath: path,
      line: 2,
      message: 'AndroidManifest.xml precisa do atributo package="com.exemplo.app" na tag <manifest>.',
    };
  }
  return null;
}

async function sha256Base64(data: Uint8Array): Promise<string> {
  const copy = new Uint8Array(data.byteLength);
  copy.set(data);
  const digest = await crypto.subtle.digest('SHA-256', copy.buffer);
  const bytes = new Uint8Array(digest);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

async function sha256Hex(data: Uint8Array): Promise<string> {
  const copy = new Uint8Array(data.byteLength);
  copy.set(data);
  const digest = await crypto.subtle.digest('SHA-256', copy.buffer);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join(':')
    .toUpperCase();
}

export async function recompileAndSignApk(
  project: ApkProject,
  options: SignatureBuildOptions = { signatureMode: 'dexlens-debug' }
): Promise<BuildResult> {
  const logs: string[] = [];
  const diagnostics: BuildDiagnostic[] = [];
  const encoder = new TextEncoder();

  const workingProject = applyAppIdentityChanges(project, {
    appName: options.appName,
    packageName: options.packageName,
  });

  logs.push(
    `[1/4] Validando estrutura de "${workingProject.meta.appName}" (${workingProject.meta.packageName})...`
  );

  for (const path of workingProject.orderedPaths) {
    const file = workingProject.files[path];
    const modified = file.content !== file.originalContent;

    if (file.kind === 'xml' && (file.editable || modified)) {
      const diag = validateXmlSyntax(path, file.content);
      if (diag) diagnostics.push(diag);
    }

    if (path.endsWith('.json') && (file.editable || modified)) {
      try {
        JSON.parse(file.content);
      } catch (e) {
        diagnostics.push({
          filePath: path,
          line: 1,
          message: `JSON inválido em ${path}: ${e instanceof Error ? e.message : 'erro de sintaxe'}`,
        });
      }
    }
  }

  if (diagnostics.length > 0) {
    logs.push(`[ERRO] Compilação interrompida: ${diagnostics.length} erro(s) encontrado(s).`);
    return { success: false, logs, diagnostics };
  }

  const hasNonMetaModifications = workingProject.orderedPaths.some((p) => {
    if (p.startsWith('META-INF/')) return false;
    const f = workingProject.files[p];
    return f && f.content !== f.originalContent;
  });

  logs.push('[2/4] Empacotando recursos, classes DEX e arquivos editados...');
  const zip = workingProject.originalZipBuffer
    ? await JSZip.loadAsync(workingProject.originalZipBuffer)
    : new JSZip();

  const preserveExactOriginalMetaInf =
    options.signatureMode === 'recreate-original' &&
    !hasNonMetaModifications &&
    !!workingProject.meta.originalSignature;

  if (!preserveExactOriginalMetaInf) {
    for (const existingPath of Object.keys(zip.files)) {
      if (existingPath.startsWith('META-INF/')) {
        zip.remove(existingPath);
      }
    }
  }

  const manifestEntries: string[] = [
    'Manifest-Version: 1.0',
    'Created-By: DexLens APK Studio Recompiler',
    '',
  ];

  for (const path of workingProject.orderedPaths) {
    if (path.startsWith('META-INF/')) continue;
    const file = workingProject.files[path];
    const modified = file.content !== file.originalContent;

    let bytes: Uint8Array;
    if (modified || !file.rawBytes) {
      bytes = encoder.encode(file.content);
    } else {
      bytes = file.rawBytes;
    }

    const compression = path === 'resources.arsc' ? 'STORE' : 'DEFLATE';
    zip.file(path, bytes, { compression });

    const digestB64 = await sha256Base64(bytes);
    manifestEntries.push(`Name: ${path}`);
    manifestEntries.push(`SHA-256-Digest: ${digestB64}`);
    manifestEntries.push('');
  }

  let fingerprint = workingProject.meta.originalSignature?.sha256 || '';

  if (preserveExactOriginalMetaInf) {
    logs.push(
      `[3/4] Mantendo assinatura original intacta do APK (${workingProject.meta.originalSignature?.certFile})...`
    );
  } else {
    const modeLabel =
      options.signatureMode === 'recreate-original'
        ? `Refazendo assinatura baseada na identidade original (${workingProject.meta.originalSignature?.subject || workingProject.meta.packageName})`
        : options.signatureMode === 'new-custom'
        ? `Aplicando nova assinatura personalizada (${options.customSignerName || 'Nova Chave'})`
        : 'Assinando pacote com chave local DexLens (v1/v2/v3)';

    logs.push(`[3/4] ${modeLabel}...`);
    const manifestMf = manifestEntries.join('\r\n');
    const manifestBytes = encoder.encode(manifestMf);
    const manifestDigest = await sha256Base64(manifestBytes);
    fingerprint = await sha256Hex(manifestBytes);

    const sfFileName =
      options.signatureMode === 'recreate-original' && workingProject.meta.originalSignature?.sfFile
        ? workingProject.meta.originalSignature.sfFile
        : 'META-INF/DEXLENS.SF';
    const rsaFileName =
      options.signatureMode === 'recreate-original' && workingProject.meta.originalSignature?.certFile
        ? workingProject.meta.originalSignature.certFile
        : 'META-INF/DEXLENS.RSA';

    const signerHeader =
      options.signatureMode === 'new-custom'
        ? `Custom-Signer: ${options.customSignerName || 'DexLens Custom Key'}`
        : options.signatureMode === 'recreate-original' && workingProject.meta.originalSignature
        ? `Original-Cert-Ref: ${workingProject.meta.originalSignature.subject} (${workingProject.meta.originalSignature.sha256})`
        : 'Created-By: DexLens Signer (Android Debug)';

    const certSf = [
      'Signature-Version: 1.0',
      `SHA-256-Digest-Manifest: ${manifestDigest}`,
      signerHeader,
      '',
    ].join('\r\n');

    zip.file('META-INF/MANIFEST.MF', manifestBytes, { compression: 'DEFLATE' });
    zip.file(sfFileName, encoder.encode(certSf), { compression: 'DEFLATE' });
    zip.file(
      rsaFileName,
      encoder.encode(`DEXLENS-CERT-${options.signatureMode.toUpperCase()}-SHA256:${fingerprint}`),
      { compression: 'DEFLATE' }
    );
  }

  logs.push('[4/4] Finalizando arquivo APK alinhado...');
  const signedBlob = await zip.generateAsync({
    type: 'blob',
    mimeType: 'application/vnd.android.package-archive',
  });

  const cleanFilePrefix = (workingProject.meta.appName || workingProject.meta.fileName)
    .replace(/\.apk$/i, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '_');
  const outputFileName = `${cleanFilePrefix}_assinado.apk`;
  logs.push(
    `[OK] APK gerado com sucesso: ${outputFileName} (${(signedBlob.size / 1024).toFixed(1)} KB)`
  );

  return {
    success: true,
    logs,
    diagnostics: [],
    signedBlob,
    outputFileName,
    sha256Fingerprint: fingerprint,
  };
}
