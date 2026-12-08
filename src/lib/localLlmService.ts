// Open-source on-device LLM engine powered by Transformers.js (ONNX Runtime WebGPU / WASM).
// Loaded dynamically in the browser/WebView and cached via CacheStorage so it never bundles
// heavy Node.js native binaries (like onnxruntime-node) into the APK or npm dependencies.

export interface LocalModelOption {
  id: string;
  label: string;
  sizeLabel: string;
  description: string;
}

export const LOCAL_MODEL_OPTIONS: LocalModelOption[] = [
  {
    id: 'onnx-community/Qwen2.5-0.5B-Instruct',
    label: 'Qwen 2.5 (0.5B) — Leve e Rápido · Recomendado para 4 GB de RAM',
    sizeLabel: '~380 MB',
    description: 'Ideal para celulares Android com 4 GB de RAM. Baixa 1 vez e roda 100% offline.',
  },
  {
    id: 'onnx-community/Qwen2.5-Coder-1.5B-Instruct',
    label: 'Qwen 2.5 Coder (1.5B) — Especialista em Código · Opcional',
    sizeLabel: '~950 MB',
    description: 'Melhor compreensão de XML, Smali e Java. Requer ~2 GB livres de RAM durante o uso — pode ficar lento ou fechar em aparelhos com 4 GB de RAM.',
  },
];

export type LocalLlmStatus = 'unloaded' | 'downloading' | 'ready' | 'error';

export interface LocalLlmProgress {
  status: LocalLlmStatus;
  modelId: string;
  percent: number;
  detail: string;
  backend: 'webgpu' | 'wasm' | null;
}

type TextGenPipeline = (
  messages: { role: string; content: string }[],
  options: Record<string, unknown>
) => Promise<{ generated_text: { role: string; content: string }[] }[]>;

interface TransformersRuntime {
  env: {
    allowLocalModels: boolean;
    useBrowserCache: boolean;
    useWasmCache?: boolean;
    backends?: {
      onnx?: {
        wasm?: {
          numThreads?: number;
          wasmPaths?: { mjs?: string; wasm?: string } | string;
        };
      };
    };
  };
  pipeline: (
    task: string,
    model: string,
    options: Record<string, unknown>
  ) => Promise<unknown>;
}

const TRANSFORMERS_CDN_URL =
  'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2/dist/transformers.min.js';
const RUNTIME_CACHE_NAME = 'dexlens-transformers-runtime-v1';
const INSTALLED_AI_KEY = 'dexlens_installed_ai_models_v1';

let cachedRuntime: TransformersRuntime | null = null;
let cachedPipeline: TextGenPipeline | null = null;
let loadedModelId: string | null = null;
let activeBackend: 'webgpu' | 'wasm' | null = null;

export function getCachedAiModelIds(): string[] {
  try {
    const raw = localStorage.getItem(INSTALLED_AI_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function markAiModelCached(modelId: string): void {
  const next = Array.from(new Set([...getCachedAiModelIds(), modelId]));
  try {
    localStorage.setItem(INSTALLED_AI_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
}

async function cacheScriptAsBlobUrl(url: string): Promise<string | null> {
  if (typeof caches === 'undefined') return null;
  const cache = await caches.open(RUNTIME_CACHE_NAME);
  let res = await cache.match(url);

  if (!res) {
    if (!navigator.onLine) return null;
    const fetched = await fetch(url, { mode: 'cors' });
    if (!fetched.ok) {
      throw new Error(`Falha ao baixar componente (${fetched.status})`);
    }
    await cache.put(url, fetched.clone());
    res = fetched;
  }

  let code = await res.text();
  code = code.replaceAll('globalThis.process?.versions?.node', 'false');
  const blob = new Blob([code], { type: 'text/javascript' });
  return URL.createObjectURL(blob);
}

async function warmCacheFile(url: string): Promise<void> {
  if (typeof caches === 'undefined' || !navigator.onLine) return;
  try {
    const cache = await caches.open(RUNTIME_CACHE_NAME);
    const existing = await cache.match(url);
    if (!existing) {
      const fetched = await fetch(url, { mode: 'cors' });
      if (fetched.ok) {
        await cache.put(url, fetched.clone());
      }
    }
  } catch {
    // Non-fatal pre-cache warm failure
  }
}

async function loadTransformersRuntime(): Promise<TransformersRuntime> {
  if (cachedRuntime) return cachedRuntime;

  // Pre-warm CacheStorage when online so future offline runs work via Blob URL
  await warmCacheFile(TRANSFORMERS_CDN_URL);

  try {
    if (navigator.onLine) {
      const mod = (await import(/* @vite-ignore */ TRANSFORMERS_CDN_URL)) as unknown as TransformersRuntime;
      cachedRuntime = mod;
      return mod;
    }
  } catch {
    // Fall back to CacheStorage Blob URL below
  }

  const blobUrl = await cacheScriptAsBlobUrl(TRANSFORMERS_CDN_URL);
  if (!blobUrl) {
    throw new Error(
      'Conecte-se à internet apenas 1 vez para baixar o motor de IA (~575 KB) e o modelo escolhido. Depois funcionará 100% offline.'
    );
  }

  try {
    const mod = (await import(/* @vite-ignore */ blobUrl)) as unknown as TransformersRuntime;
    cachedRuntime = mod;
    return mod;
  } finally {
    URL.revokeObjectURL(blobUrl);
  }
}

async function detectBestDevice(): Promise<'webgpu' | 'wasm'> {
  try {
    const nav = navigator as Navigator & { gpu?: { requestAdapter?: () => Promise<unknown> } };
    if (nav.gpu?.requestAdapter) {
      const adapter = await nav.gpu.requestAdapter();
      if (adapter) return 'webgpu';
    }
  } catch {
    // Fallback cleanly to WASM
  }
  return 'wasm';
}

export function isLocalLlmLoaded(modelId?: string): boolean {
  if (!cachedPipeline) return false;
  return modelId ? loadedModelId === modelId : true;
}

export function getLoadedModelInfo() {
  return { modelId: loadedModelId, backend: activeBackend };
}

export async function loadLocalOpenSourceModel(
  modelId: string,
  onProgress: (p: LocalLlmProgress) => void
): Promise<void> {
  if (cachedPipeline && loadedModelId === modelId) {
    onProgress({
      status: 'ready',
      modelId,
      percent: 100,
      detail: 'Modelo open-source pronto e em cache offline.',
      backend: activeBackend,
    });
    return;
  }

  let device = await detectBestDevice();
  onProgress({
    status: 'downloading',
    modelId,
    percent: 2,
    detail: `Iniciando motor ${device.toUpperCase()} e verificando cache offline...`,
    backend: device,
  });

  try {
    const transformers = await loadTransformersRuntime();
    transformers.env.allowLocalModels = false;
    transformers.env.useBrowserCache = true;
    transformers.env.useWasmCache = true;

    const wasmCfg = transformers.env.backends?.onnx?.wasm;
    if (wasmCfg) {
      // Android WebView runs without crossOriginIsolated, so limit WASM to 1 thread
      if (!globalThis.crossOriginIsolated) {
        wasmCfg.numThreads = 1;
      }

      // Ensure the ONNX WASM factory (.mjs) is also cached in CacheStorage for offline Android WebView
      if (wasmCfg.wasmPaths && typeof wasmCfg.wasmPaths === 'object' && wasmCfg.wasmPaths.mjs) {
        try {
          const cachedMjsBlob = await cacheScriptAsBlobUrl(wasmCfg.wasmPaths.mjs);
          if (cachedMjsBlob) {
            wasmCfg.wasmPaths.mjs = cachedMjsBlob;
          }
        } catch {
          // Keep default URL if cache pre-warm fails
        }
      }
    }

    const buildPipeline = (targetDevice: 'webgpu' | 'wasm') =>
      transformers.pipeline('text-generation', modelId, {
        device: targetDevice,
        dtype: 'q4',
        progress_callback: (info: { status?: string; file?: string; progress?: number }) => {
          if (typeof info.progress === 'number') {
            onProgress({
              status: 'downloading',
              modelId,
              percent: Math.min(99, Math.round(info.progress)),
              detail: info.file
                ? `Baixando ${info.file} (${Math.round(info.progress)}%)`
                : 'Carregando modelo...',
              backend: targetDevice,
            });
          }
        },
      });

    let pipe: unknown;
    try {
      pipe = await buildPipeline(device);
    } catch (webgpuErr) {
      if (device === 'webgpu') {
        device = 'wasm';
        onProgress({
          status: 'downloading',
          modelId,
          percent: 5,
          detail: 'WebGPU indisponível neste aparelho; alternando para WASM...',
          backend: 'wasm',
        });
        pipe = await buildPipeline('wasm');
      } else {
        throw webgpuErr;
      }
    }

    cachedPipeline = pipe as TextGenPipeline;
    loadedModelId = modelId;
    activeBackend = device;
    markAiModelCached(modelId);

    onProgress({
      status: 'ready',
      modelId,
      percent: 100,
      detail: `Modelo carregado (${device.toUpperCase()}) e salvo para uso 100% offline.`,
      backend: device,
    });
  } catch (err) {
    cachedPipeline = null;
    loadedModelId = null;
    const msg = err instanceof Error ? err.message : 'Falha ao carregar modelo local.';
    onProgress({
      status: 'error',
      modelId,
      percent: 0,
      detail: msg,
      backend: null,
    });
    throw err;
  }
}

export async function generateWithLocalOpenSourceModel(
  userQuestion: string,
  contextSnippets: { filePath: string; startLine: number; endLine: number; preview: string }[],
  packageName: string
): Promise<string> {
  if (!cachedPipeline) {
    throw new Error('Modelo local não carregado.');
  }

  const contextText =
    contextSnippets.length > 0
      ? contextSnippets
          .map(
            (s) =>
              `Arquivo: ${s.filePath} (linhas ${s.startLine}-${s.endLine})\n${s.preview.slice(0, 900)}`
          )
          .join('\n\n')
      : 'Nenhum trecho específico localizado.';

  const messages = [
    {
      role: 'system',
      content:
        'Você é um tutor didático de engenharia reversa Android (APK). Responda sempre em português do Brasil claro e simples para alguém que não programa. Explique o trecho encontrado sem inventar arquivos.',
    },
    {
      role: 'user',
      content: `Aplicativo: ${packageName}\n\nTrechos encontrados no APK:\n${contextText}\n\nPergunta do usuário: ${userQuestion}`,
    },
  ];

  const output = await cachedPipeline(messages, {
    max_new_tokens: 220,
    do_sample: false,
  });

  const generated = output?.[0]?.generated_text;
  const lastMsg = Array.isArray(generated) ? generated[generated.length - 1] : undefined;
  return lastMsg?.content?.trim() || '';
}
