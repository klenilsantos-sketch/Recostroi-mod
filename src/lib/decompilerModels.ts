export type DecompilerEngineId = 'arsclib-smali-full' | 'fast-resources-axml';

export interface DecompilerEngineOption {
  id: DecompilerEngineId;
  name: string;
  versionBadge: string;
  sizeLabel: string;
  description: string;
  capabilities: string[];
}

export const DECOMPILER_ENGINES: DecompilerEngineOption[] = [
  {
    id: 'arsclib-smali-full',
    name: 'Motor Completo (ARSCLib + Smali)',
    versionBadge: 'ARSCLib 1.4 · Smali 3.0.10',
    sizeLabel: '~18 MB (embutido no APK)',
    description:
      'Descompila recursos XML e também desmonta classes.dex em arquivos .smali editáveis, recompila DEX/recursos e assina em v1/v2/v3.',
    capabilities: ['XML + resources.arsc', 'DEX para Smali editável', 'Recompila Smali + Apksig v1/v2/v3'],
  },
  {
    id: 'fast-resources-axml',
    name: 'Motor Rápido (AXML + Recursos)',
    versionBadge: 'JSZip + AXML v2 · Apksig',
    sizeLabel: '~2 MB (instantâneo)',
    description:
      'Descompila AndroidManifest.xml, telas XML, textos, cores, imagens e assets sem mexer no classes.dex. Ideal para APKs grandes e edições visuais.',
    capabilities: ['Decodificação rápida AXML', 'Baixo consumo de RAM', 'Preserva classes.dex original'],
  },
];

const STORAGE_KEY = 'dexlens_installed_decompilers_v1';

export function getInstalledDecompilerIds(): DecompilerEngineId[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      // Both built-in engines are available immediately, or user can mark/prepare them
      return ['arsclib-smali-full', 'fast-resources-axml'];
    }
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : ['arsclib-smali-full', 'fast-resources-axml'];
  } catch {
    return ['arsclib-smali-full', 'fast-resources-axml'];
  }
}

export function markDecompilerInstalled(id: DecompilerEngineId): DecompilerEngineId[] {
  const current = new Set(getInstalledDecompilerIds());
  current.add(id);
  const next = Array.from(current);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
  return next;
}
