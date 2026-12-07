import { useEffect, useRef, useState } from 'react';
import { FolderSearch, Loader2, Package, Smartphone, Upload, X } from 'lucide-react';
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
import { inspectApkMetadataQuick, type QuickApkInspection } from '../lib/apkEngine';
import { BUILTIN_AI_MODELS } from '../lib/offlineAiEngine';
import { LOCAL_MODEL_OPTIONS, type LocalLlmProgress } from '../lib/localLlmService';

interface ScannedFileApk extends QuickApkInspection {
  file: File;
}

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
  const [includeSystem, setIncludeSystem] = useState(false);
  const [loading, setLoading] = useState(false);
  const [scanningFiles, setScanningFiles] = useState(false);
  const [scannedFiles, setScannedFiles] = useState<ScannedFileApk[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const isNative = isAndroidNativeApp();

  useEffect(() => {
    if (!open || !isNative) return;
    setLoading(true);
    setError(null);
    listPhoneInstalledApps(includeSystem)
      .then((list) => setApps(list.sort((a, b) => a.label.localeCompare(b.label))))
      .catch((err) =>
        setError(err instanceof Error ? err.message : 'Erro ao listar apps do aparelho.')
      )
      .finally(() => setLoading(false));
  }, [open, isNative, includeSystem]);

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

  const handleScanFolderFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = Array.from(e.target.files || []);
    e.target.value = '';
    const apkFiles = fileList
      .filter((f) => /\.(apk|zip)$/i.test(f.name))
      .slice(0, 40);

    if (apkFiles.length === 0) {
      setError('Nenhum arquivo .APK encontrado na pasta selecionada.');
      return;
    }

    setScanningFiles(true);
    setError(null);
    try {
      const results: ScannedFileApk[] = [];
      for (const file of apkFiles) {
        try {
          const buf = await file.arrayBuffer();
          const info = await inspectApkMetadataQuick(buf, file.name);
          results.push({ ...info, file });
        } catch {
          // Skip invalid or corrupted archive
        }
      }
      setScannedFiles(results);
    } finally {
      setScanningFiles(false);
    }
  };

  const handleOpenScannedFile = async (item: ScannedFileApk) => {
    const buf = await item.file.arrayBuffer();
    await onLoadApkBuffer(buf, item.fileName);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-3">
      <div className="w-full max-w-xl bg-slate-900 border border-slate-800 rounded-xl overflow-hidden flex flex-col max-h-[90dvh]">
        <input
          ref={folderInputRef}
          type="file"
          multiple
          accept=".apk,.zip"
          webkitdirectory=""
          onChange={handleScanFolderFiles}
          className="hidden"
        />

        <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <Smartphone className="w-4 h-4 text-sky-400 shrink-0" />
            <h3 className="text-sm font-semibold text-slate-100 truncate">
              Abrir APK · Celular ou Meus Arquivos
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
          {/* Pre-Decompile Model Selection (Both MTK + Both AI pre-installed) */}
          <div className="p-3 rounded-lg border border-slate-800 bg-slate-950/60 space-y-2.5">
            <p className="text-xs font-semibold text-slate-200">
              1. Motores pré-instalados (MTK e IA)
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <label className="space-y-1 block">
                <span className="text-[11px] text-slate-400">Modelo MTK (Descompilar/Assinar)</span>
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
                  {BUILTIN_AI_MODELS.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label} (Pré-instalado)
                    </option>
                  ))}
                  {LOCAL_MODEL_OPTIONS.map((m) => {
                    const ready =
                      llmProgress.status === 'ready' && llmProgress.modelId === m.id;
                    return (
                      <option key={m.id} value={m.id}>
                        {m.label} {ready ? '(Pronto)' : '(Opcional)'}
                      </option>
                    );
                  })}
                </select>
              </label>
            </div>
          </div>

          {/* Identify APKs from device files or folder */}
          <div className="p-3.5 rounded-lg border border-slate-800 bg-slate-950/60 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-0.5">
                <p className="text-xs font-semibold text-slate-100">
                  2. Identificar APKs nos meus arquivos
                </p>
                <p className="text-[11px] text-slate-400">
                  Escolha um .APK direto ou escaneie uma pasta para identificar nome, pacote e assinatura.
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => folderInputRef.current?.click()}
                  className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-100 rounded-md transition-colors whitespace-nowrap"
                >
                  <FolderSearch className="w-3.5 h-3.5 text-amber-400" />
                  Escanear pasta
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onPickLocalFile();
                  }}
                  className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-sky-600 hover:bg-sky-500 text-white rounded-md transition-colors whitespace-nowrap"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Escolher .APK
                </button>
              </div>
            </div>

            {scanningFiles && (
              <div className="flex items-center gap-2 text-xs text-slate-300 py-1">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-sky-400" />
                <span>Identificando APKs selecionados...</span>
              </div>
            )}

            {scannedFiles.length > 0 && (
              <div className="divide-y divide-slate-800 border border-slate-800 rounded-lg max-h-44 overflow-y-auto">
                {scannedFiles.map((item) => (
                  <button
                    key={`${item.fileName}-${item.sizeBytes}`}
                    type="button"
                    onClick={() => handleOpenScannedFile(item)}
                    className="w-full px-3 py-2 flex items-center justify-between gap-2.5 text-left hover:bg-slate-800/60 transition-colors"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {item.iconUrl ? (
                        <img
                          src={item.iconUrl}
                          alt={item.appName}
                          className="w-8 h-8 rounded object-contain bg-slate-900 shrink-0"
                        />
                      ) : (
                        <div className="w-8 h-8 rounded bg-slate-800 flex items-center justify-center shrink-0">
                          <Package className="w-4 h-4 text-sky-400" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-slate-100 truncate">
                          {item.appName} <span className="text-slate-400">v{item.versionName}</span>
                        </p>
                        <p className="text-[11px] font-mono text-slate-400 truncate">
                          {item.packageName} · {item.signatureSummary}
                        </p>
                      </div>
                    </div>
                    <span className="text-[11px] font-mono text-slate-400 tabular-nums shrink-0">
                      {(item.sizeBytes / (1024 * 1024)).toFixed(1)} MB
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Native Android installed apps list */}
          {isNative ? (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-slate-200">
                  3. Aplicativos instalados no smartphone ({filtered.length})
                </p>
                <label className="flex items-center gap-1.5 text-[11px] text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeSystem}
                    onChange={(e) => setIncludeSystem(e.target.checked)}
                    className="accent-sky-500"
                  />
                  Incluir apps do sistema
                </label>
              </div>
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar app instalado no aparelho..."
                className="w-full bg-slate-950 border border-slate-800 rounded-md px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-500"
              />
              {loading && (
                <div className="flex items-center gap-2 text-xs text-slate-400 py-3">
                  <Loader2 className="w-4 h-4 animate-spin text-sky-400" />
                  <span>Identificando aplicativos instalados...</span>
                </div>
              )}
              {error && <p className="text-xs text-rose-400">{error}</p>}
              <div className="divide-y divide-slate-800 border border-slate-800 rounded-lg max-h-56 overflow-y-auto">
                {filtered.map((app) => (
                  <button
                    key={app.packageName}
                    type="button"
                    onClick={() => handleSelectPhoneApp(app)}
                    className="w-full px-3 py-2 flex items-center justify-between gap-2.5 text-left hover:bg-slate-800/60 transition-colors"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {app.iconUrl ? (
                        <img
                          src={app.iconUrl}
                          alt={app.label}
                          className="w-8 h-8 rounded object-contain bg-slate-900 shrink-0"
                        />
                      ) : (
                        <div className="w-8 h-8 rounded bg-slate-800 flex items-center justify-center shrink-0">
                          <Smartphone className="w-4 h-4 text-emerald-400" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-slate-100 truncate">
                          {app.label}
                          {app.isSystem && (
                            <span className="ml-1.5 text-[10px] text-amber-400">(Sistema)</span>
                          )}
                        </p>
                        <p className="text-[11px] font-mono text-slate-400 truncate">
                          {app.packageName} · v{app.versionName}
                        </p>
                      </div>
                    </div>
                    <span className="text-[11px] font-mono text-slate-400 tabular-nums shrink-0">
                      {(app.sizeBytes / (1024 * 1024)).toFixed(1)} MB
                    </span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="space-y-1.5">
              {error && <p className="text-xs text-rose-400">{error}</p>}
              <p className="text-[11px] text-slate-400 leading-relaxed">
                No APK compilado pelo GitHub Actions (Capacitor), todos os aplicativos instalados no seu smartphone aparecem listados automaticamente aqui com ícone e versão. No navegador ou wrapper HTML, use <strong>Escolher .APK</strong> ou <strong>Escanear pasta</strong> acima para identificar qualquer APK dos seus arquivos.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
