import { useEffect, useState } from 'react';
import { Loader2, Smartphone, Upload, X } from 'lucide-react';
import {
  isAndroidNativeApp,
  listPhoneInstalledApps,
  loadPhoneAppApk,
  type InstalledAndroidApp,
} from '../lib/nativeBridge';
import {
  DECOMPILER_ENGINES,
  type DecompilerEngineId,
} from '../lib/decompilerModels';
import { LOCAL_MODEL_OPTIONS, type LocalLlmProgress } from '../lib/localLlmService';

interface PhoneAppsModalProps {
  open: boolean;
  selectedDecompiler: DecompilerEngineId;
  selectedAiModelId: string;
  llmProgress: LocalLlmProgress;
  onSelectDecompiler: (id: DecompilerEngineId) => void;
  onSelectAiModel: (id: string) => void;
  onClose: () => void;
  onPickLocalFile: () => void;
  onLoadApkBuffer: (buffer: ArrayBuffer, fileName: string) => Promise<void>;
}

export function PhoneAppsModal({
  open,
  selectedDecompiler,
  selectedAiModelId,
  llmProgress,
  onSelectDecompiler,
  onSelectAiModel,
  onClose,
  onPickLocalFile,
  onLoadApkBuffer,
}: PhoneAppsModalProps) {
  const [apps, setApps] = useState<InstalledAndroidApp[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const isNative = isAndroidNativeApp();

  useEffect(() => {
    if (!open || !isNative) return;
    setLoading(true);
    setError(null);
    listPhoneInstalledApps()
      .then((list) => setApps(list.sort((a, b) => a.label.localeCompare(b.label))))
      .catch((err) =>
        setError(err instanceof Error ? err.message : 'Erro ao listar apps do aparelho.')
      )
      .finally(() => setLoading(false));
  }, [open, isNative]);

  if (!open) return null;

  const filtered = apps.filter(
    (app) =>
      app.label.toLowerCase().includes(search.toLowerCase()) ||
      app.packageName.toLowerCase().includes(search.toLowerCase())
  );

  const handleSelectPhoneApp = async (app: InstalledAndroidApp) => {
    try {
      setLoading(true);
      const { buffer, fileName } = await loadPhoneAppApk(app.apkPath);
      await onLoadApkBuffer(buffer, fileName || `${app.packageName}.apk`);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao extrair APK.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-3">
      <div className="w-full max-w-xl bg-slate-900 border border-slate-800 rounded-xl overflow-hidden flex flex-col max-h-[88dvh]">
        <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <Smartphone className="w-4 h-4 text-sky-400 shrink-0" />
            <h3 className="text-sm font-semibold text-slate-100 truncate">
              Abrir APK e Escolher Motores
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar janela"
            className="p-1 text-slate-400 hover:text-slate-200 rounded"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 overflow-y-auto space-y-4">
          {/* Pre-Decompile Model Selection (Decompiler + AI) */}
          <div className="p-3 rounded-lg border border-slate-800 bg-slate-950/60 space-y-2.5">
            <p className="text-xs font-semibold text-slate-200">
              1. Escolha os motores antes de descompilar
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <label className="space-y-1 block">
                <span className="text-[11px] text-slate-400">Modelo de Descompilação</span>
                <select
                  value={selectedDecompiler}
                  onChange={(e) => onSelectDecompiler(e.target.value as DecompilerEngineId)}
                  className="w-full bg-slate-900 border border-slate-800 rounded-md px-2.5 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-sky-500"
                >
                  {DECOMPILER_ENGINES.map((eng) => (
                    <option key={eng.id} value={eng.id}>
                      {eng.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1 block">
                <span className="text-[11px] text-slate-400">Modelo de IA Offline</span>
                <select
                  value={selectedAiModelId}
                  onChange={(e) => onSelectAiModel(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-800 rounded-md px-2.5 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-sky-500"
                >
                  <option value="instant-offline">Analisador Instantâneo (0 MB)</option>
                  {LOCAL_MODEL_OPTIONS.map((m) => {
                    const ready =
                      llmProgress.status === 'ready' && llmProgress.modelId === m.id;
                    return (
                      <option key={m.id} value={m.id}>
                        {m.label} {ready ? '(Pronto)' : '(Baixar se escolher)'}
                      </option>
                    );
                  })}
                </select>
              </label>
            </div>
          </div>

          {/* Upload from device files */}
          <div className="p-3.5 rounded-lg border border-slate-800 bg-slate-950/60 flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-0.5">
              <p className="text-xs font-semibold text-slate-100">
                2. Abrir arquivo .APK dos seus arquivos
              </p>
              <p className="text-[11px] text-slate-400">
                Salva uma nova pasta de projeto automaticamente após descompilar.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                onClose();
                onPickLocalFile();
              }}
              className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-sky-600 hover:bg-sky-500 text-white rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              <Upload className="w-3.5 h-3.5" />
              Escolher .APK
            </button>
          </div>

          {/* Native Android installed apps list */}
          {isNative ? (
            <div className="space-y-2.5">
              <p className="text-xs font-semibold text-slate-200">
                Ou escolha um aplicativo instalado no celular
              </p>
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar app instalado..."
                className="w-full bg-slate-950 border border-slate-800 rounded-md px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-500"
              />
              {loading && (
                <div className="flex items-center gap-2 text-xs text-slate-400 py-3">
                  <Loader2 className="w-4 h-4 animate-spin text-sky-400" />
                  <span>Lendo aplicativos instalados...</span>
                </div>
              )}
              {error && <p className="text-xs text-rose-400">{error}</p>}
              <div className="divide-y divide-slate-800 border border-slate-800 rounded-lg max-h-56 overflow-y-auto">
                {filtered.map((app) => (
                  <button
                    key={app.packageName}
                    type="button"
                    onClick={() => handleSelectPhoneApp(app)}
                    className="w-full px-3 py-2 flex items-center justify-between gap-2 text-left hover:bg-slate-800/60 transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-slate-100 truncate">{app.label}</p>
                      <p className="text-[11px] font-mono text-slate-400 truncate">
                        {app.packageName} · v{app.versionName}
                      </p>
                    </div>
                    <span className="text-[11px] font-mono text-slate-400 tabular-nums shrink-0">
                      {(app.sizeBytes / (1024 * 1024)).toFixed(1)} MB
                    </span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <p className="text-[11px] text-slate-400 leading-relaxed">
              No aplicativo Android gerado pelo GitHub, a lista de aplicativos instalados no seu aparelho também aparece aqui para selecionar direto sem precisar procurar o APK nas pastas.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
