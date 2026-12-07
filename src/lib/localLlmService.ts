// Open-source on-device LLM engine powered by @huggingface/transformers (ONNX Runtime WebGPU / WASM).
// Downloads open-source model weights once into browser/WebView Cache Storage and runs 100% offline.

export interface LocalModelOption {
  id: string;
  label: string;
  sizeLabel: string;
  description: string;
}

export const LOCAL_MODEL_OPTIONS: LocalModelOption[] = [
  {
    id: 'onnx-community/Qwen2.5-0.5B-Instruct',
    label: 'Qwen 2.5 (0.5B) — Leve e Rápido',
    sizeLabel: '~380 MB',
    description: 'Ideal para celulares Android com 8 GB de RAM. Baixa 1 vez e roda 100% offline.',
  },
  {
    id: 'onnx-community/Qwen2.5-Coder-1.5B-Instruct',
    label: 'Qwen 2.5 Coder (1.5B) — Especialista em Código',
    sizeLabel: '~950 MB',
    description: 'Melhor compreensão de XML, Smali e Java. Requer ~2 GB livres de RAM durante o uso.',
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

let cachedPipeline: TextGenPipeline | null = null;
let loadedModelId: string | null = null;
let activeBackend: 'webgpu' | 'wasm' | null = null;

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
    detail: `Iniciando motor ${device.toUpperCase()} e baixando pesos open-source...`,
    backend: device,
  });

  try {
    const transformers = await import('@huggingface/transformers');
    transformers.env.allowLocalModels = false;
    transformers.env.useBrowserCache = true;

    // Android WebView runs without crossOriginIsolated, so limit WASM to 1 thread to avoid SharedArrayBuffer errors
    if (transformers.env.backends?.onnx?.wasm && !globalThis.crossOriginIsolated) {
      transformers.env.backends.onnx.wasm.numThreads = 1;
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

    let pipe;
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

    cachedPipeline = pipe as unknown as TextGenPipeline;
    loadedModelId = modelId;
    activeBackend = device;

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
