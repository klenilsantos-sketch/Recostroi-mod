export type DecompilerEngineId = 'arsclib-smali-full' | 'fast-resources-axml';

export interface DecompilerEngineOption {
  id: DecompilerEngineId;
  name: string;
  versionBadge: string;
  sizeLabel: string;
  preinstalled: boolean;
  description: string;
  capabilities: string[];
}

export const DECOMPILER_ENGINES: DecompilerEngineOption[] = [
  {
    id: 'arsclib-smali-full',
    name: 'MTK Completo (ARSCLib + Smali + Apksig)',
    versionBadge: 'ARSCLib 1.4 · Smali 3.0.10 · Pré-instalado',
    sizeLabel: 'Pré-instalado',
    preinstalled: true,
    description:
      'Descompila XML e resources.arsc, desmonta classes.dex em .smali editável, recompila e assina o APK em v1/v2/v3.',
    capabilities: [
      'XML + resources.arsc',
      'DEX para Smali editável',
      'Recompila + Assina (nova ou original)',
    ],
  },
  {
    id: 'fast-resources-axml',
    name: 'MTK Rápido (AXML + Recursos + Apksig)',
    versionBadge: 'AXML v2 · JSZip · Pré-instalado',
    sizeLabel: 'Pré-instalado',
    preinstalled: true,
    description:
      'Descompila AndroidManifest.xml, layouts, textos, cores e assets preservando classes.dex intacto. Ideal para mudar nome e assinatura rapidamente.',
    capabilities: [
      'Decodificação rápida AXML',
      'Troca nome do app e assinatura',
      'Preserva classes.dex original',
    ],
  },
];

const STORAGE_KEY = 'dexlens_installed_decompilers_v1';

export function getInstalledDecompilerIds(): DecompilerEngineId[] {
  // Both MTK decompile/recompile/sign engines always come pre-installed
  return ['arsclib-smali-full', 'fast-resources-axml'];
}

export function markDecompilerInstalled(id: DecompilerEngineId): DecompilerEngineId[] {
  const current = new Set<DecompilerEngineId>([
    'arsclib-smali-full',
    'fast-resources-axml',
    id,
  ]);
  const next = Array.from(current);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
  return next;
}
