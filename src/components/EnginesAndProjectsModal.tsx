import { useEffect, useState } from 'react';
import {
  Check,
  Cpu,
  Download,
  FolderArchive,
  HardDrive,
  Layers,
  Smartphone,
  Trash2,
  X,
} from 'lucide-react';
import {
  DECOMPILER_ENGINES,
  type DecompilerEngineId,
} from '../lib/decompilerModels';
import { BUILTIN_AI_MODELS } from '../lib/offlineAiEngine';
import {
  getCachedAiModelIds,
  LOCAL_MODEL_OPTIONS,
  type LocalLlmProgress,
} from '../lib/localLlmService';
import {
  deleteGeneratedApk,
  deleteSavedProject,
  exportProjectAsZipBlob,
  hydrateProjectFromRecord,
  listGeneratedApks,
  listSavedProjects,
  type SavedGeneratedApkRecord,
  type SavedProjectRecord,
} from '../lib/projectStorage';
import { isAndroidNativeApp, nativeSignAndInstallApk } from '../lib/nativeBridge';

export type WorkspaceModalTab = 'decompilers' | 'ai' | 'projects';

interface EnginesAndProjectsModalProps {
  open: boolean;
  initialTab: WorkspaceModalTab;
  selectedDecompiler: DecompilerEngineId;
  installedDecompilers: DecompilerEngineId[];
  selectedAiModelId: string;
  llmProgress: LocalLlmProgress;
  onClose: () => void;
  onSelectDecompiler: (id: DecompilerEngineId) => void;
  onInstallDecompiler: (id: DecompilerEngineId) => void;
  onSelectAiModel: (id: string) => void;
  onDownloadAiModel: (id: string) => void;
  onOpenSavedProject: (record: SavedProjectRecord) => void;
}

export function EnginesAndProjectsModal({
  open,
  initialTab,
  selectedDecompiler,
  installedDecompilers,
  selectedAiModelId,
  llmProgress,
  onClose,
  onSelectDecompiler,
  onInstallDecompiler,
  onSelectAiModel,
  onDownloadAiModel,
  onOpenSavedProject,
}: EnginesAndProjectsModalProps) {
  const [tab, setTab] = useState<WorkspaceModalTab>(initialTab);
  const [projects, setProjects] = useState<SavedProjectRecord[]>([]);
  const [apks, setApks] = useState<SavedGeneratedApkRecord[]>([]);
  const [loadingList, setLoadingList] = useState(false);
  const isNative = isAndroidNativeApp();

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab, open]);

  const refreshSavedItems = async () => {
    setLoadingList(true);
    try {
      const [pList, aList] = await Promise.all([
        listSavedProjects(),
        listGeneratedApks(),
      ]);
      setProjects(pList);
      setApks(aList);
    } finally {
      setLoadingList(false);
    }
  };

  useEffect(() => {
    if (open && tab === 'projects') {
      refreshSavedItems();
    }
  }, [open, tab]);

  if (!open) return null;

  const triggerDownload = (blob: Blob, fileName: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleExportProjectZip = async (record: SavedProjectRecord) => {
    const proj = hydrateProjectFromRecord(record);
    const zipBlob = await exportProjectAsZipBlob(proj);
    triggerDownload(zipBlob, `${record.folderName}_projeto.zip`);
  };

  const isDownloadingAi = llmProgress.status === 'downloading';
  const cachedModelIds = getCachedAiModelIds();

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-3">
      <div className="w-full max-w-2xl bg-slate-900 border border-slate-800 rounded-xl overflow-hidden flex flex-col max-h-[88dvh]">
        {/* Header */}
        <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Layers className="w-4 h-4 text-sky-400 shrink-0" />
            <h3 className="text-sm font-semibold text-slate-100 truncate">
              Motores, Modelos de IA e Arquivos Salvos
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar janela"
            className="p-1 text-slate-400 hover:text-white rounded"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tab Bar */}
        <div className="px-4 py-2 border-b border-slate-800 bg-slate-950/50 flex items-center gap-1.5 overflow-x-auto shrink-0">
          {(
            [
              { id: 'decompilers', label: 'Descompiladores (2)' },
              { id: 'ai', label: 'Modelos de IA' },
              { id: 'projects', label: 'Projetos e APKs Salvos' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                tab === item.id
                  ? 'bg-sky-600 text-white'
                  : 'bg-slate-900 text-slate-300 hover:bg-slate-800'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {tab === 'decompilers' && (
            <>
              <p className="text-xs text-slate-400">
                Os dois motores MTK (descompilação, recompilação e assinatura) já vêm pré-instalados no aplicativo. Escolha qual deseja usar:
              </p>
              {DECOMPILER_ENGINES.map((engine) => {
                const installed = installedDecompilers.includes(engine.id);
                const selected = selectedDecompiler === engine.id;
                return (
                  <div
                    key={engine.id}
                    className={`p-3.5 rounded-lg border space-y-2 ${
                      selected
                        ? 'border-sky-500/60 bg-sky-500/10'
                        : 'border-slate-800 bg-slate-950/50'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="text-xs font-semibold text-slate-100">
                          {engine.name}
                        </p>
                        <p className="text-[11px] font-mono text-slate-400 mt-0.5">
                          {engine.versionBadge} · {engine.sizeLabel}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {!installed ? (
                          <button
                            type="button"
                            onClick={() => onInstallDecompiler(engine.id)}
                            className="px-2.5 py-1 text-xs font-medium bg-emerald-600 hover:bg-emerald-500 text-white rounded flex items-center gap-1"
                          >
                            <Download className="w-3 h-3" />
                            Instalar
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onSelectDecompiler(engine.id)}
                            className={`px-2.5 py-1 text-xs font-medium rounded flex items-center gap-1 ${
                              selected
                                ? 'bg-sky-600 text-white'
                                : 'bg-slate-800 hover:bg-slate-700 text-slate-200'
                            }`}
                          >
                            {selected && <Check className="w-3 h-3" />}
                            {selected ? 'Ativo' : 'Usar este'}
                          </button>
                        )}
                      </div>
                    </div>
                    <p className="text-xs text-slate-300 leading-relaxed">
                      {engine.description}
                    </p>
                    <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate-400">
                      {engine.capabilities.map((cap) => (
                        <span key={cap}>• {cap}</span>
                      ))}
                    </div>
                  </div>
                );
              })}
            </>
          )}

          {tab === 'ai' && (
            <>
              <p className="text-xs text-slate-400">
                Os dois modelos principais de IA já vêm pré-instalados e funcionam 100% offline na hora. Abaixo também há modelos neurais extras opcionais:
              </p>

              {/* Two Pre-Installed Built-in AI Models */}
              {BUILTIN_AI_MODELS.map((ai) => {
                const isSelected = selectedAiModelId === ai.id;
                return (
                  <div
                    key={ai.id}
                    className={`p-3.5 rounded-lg border flex items-center justify-between gap-3 ${
                      isSelected
                        ? 'border-sky-500/60 bg-sky-500/10'
                        : 'border-slate-800 bg-slate-950/50'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-100">
                        {ai.label}
                      </p>
                      <p className="text-[11px] text-emerald-400 font-medium mt-0.5">
                        {ai.badge}
                      </p>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        {ai.description}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onSelectAiModel(ai.id)}
                      className={`px-2.5 py-1 text-xs font-medium rounded shrink-0 flex items-center gap-1 ${
                        isSelected
                          ? 'bg-sky-600 text-white'
                          : 'bg-slate-800 hover:bg-slate-700 text-slate-200'
                      }`}
                    >
                      {isSelected && <Check className="w-3 h-3" />}
                      {isSelected ? 'Ativo' : 'Usar este'}
                    </button>
                  </div>
                );
              })}

              {/* Open-Source Neural Models */}
              {LOCAL_MODEL_OPTIONS.map((opt) => {
                const isReady =
                  llmProgress.status === 'ready' && llmProgress.modelId === opt.id;
                const isSelected = selectedAiModelId === opt.id;
                return (
                  <div
                    key={opt.id}
                    className={`p-3.5 rounded-lg border space-y-2 ${
                      isSelected
                        ? 'border-sky-500/60 bg-sky-500/10'
                        : 'border-slate-800 bg-slate-950/50'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-100 flex items-center gap-1.5">
                          <Cpu className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                          <span>{opt.label}</span>
                        </p>
                        <p className="text-[11px] text-slate-400 mt-0.5">
                          {opt.sizeLabel} · {opt.description}
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {!isReady ? (
                          <button
                            type="button"
                            disabled={isDownloadingAi}
                            onClick={() => onDownloadAiModel(opt.id)}
                            className="px-2.5 py-1 text-xs font-medium bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white rounded flex items-center gap-1"
                          >
                            <Download className="w-3 h-3" />
                            {cachedModelIds.includes(opt.id) ? 'Carregar Cache' : 'Instalar Offline'}
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onSelectAiModel(opt.id)}
                            className={`px-2.5 py-1 text-xs font-medium rounded flex items-center gap-1 ${
                              isSelected
                                ? 'bg-sky-600 text-white'
                                : 'bg-slate-800 hover:bg-slate-700 text-slate-200'
                            }`}
                          >
                            {isSelected && <Check className="w-3 h-3" />}
                            {isSelected ? 'Ativo' : 'Usar este'}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}

              {(isDownloadingAi || llmProgress.status === 'error') && (
                <div className="p-3 rounded-lg border border-slate-800 bg-slate-950 space-y-1.5">
                  <div className="flex items-center justify-between text-xs text-slate-200">
                    <span className="truncate">{llmProgress.detail}</span>
                    {isDownloadingAi && (
                      <span className="font-mono tabular-nums">{llmProgress.percent}%</span>
                    )}
                  </div>
                  {isDownloadingAi && (
                    <div className="h-1.5 bg-slate-800 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-sky-500"
                        style={{ width: `${llmProgress.percent}%` }}
                      />
                    </div>
                  )}
                </div>
              )}
            </>
          )}

          {tab === 'projects' && (
            <div className="space-y-4">
              <div className="space-y-2">
                <h4 className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
                  <HardDrive className="w-3.5 h-3.5 text-sky-400" />
                  Pastas de Projetos Descompilados ({projects.length})
                </h4>

                {loadingList ? (
                  <p className="text-xs text-slate-400">Carregando projetos...</p>
                ) : projects.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    Nenhum projeto salvo ainda. Ao abrir um .APK, ele é salvo automaticamente aqui e nos arquivos do celular.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-800 border border-slate-800 rounded-lg bg-slate-950/40">
                    {projects.map((p) => (
                      <div
                        key={p.id}
                        className="p-3 flex flex-wrap items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-medium text-slate-100 truncate">
                            {p.packageName} · v{p.versionName}
                          </p>
                          <p className="text-[11px] font-mono text-slate-400 truncate">
                            {p.deviceFolderPath} · {p.fileCount} arquivos
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              onOpenSavedProject(p);
                              onClose();
                            }}
                            className="px-2.5 py-1 text-[11px] font-medium bg-sky-600 hover:bg-sky-500 text-white rounded"
                          >
                            Abrir
                          </button>
                          <button
                            type="button"
                            onClick={() => handleExportProjectZip(p)}
                            title="Baixar pasta do projeto em ZIP"
                            className="p-1.5 text-slate-300 hover:text-white bg-slate-800 rounded"
                          >
                            <FolderArchive className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await deleteSavedProject(p.id);
                              refreshSavedItems();
                            }}
                            title="Excluir projeto"
                            className="p-1.5 text-rose-400 hover:text-rose-200 bg-slate-800 rounded"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <h4 className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
                  <Smartphone className="w-3.5 h-3.5 text-emerald-400" />
                  APKs Gerados e Assinados ({apks.length})
                </h4>

                {apks.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    Nenhum APK compilado ainda. Clique em "Compilar" para gerar e salvar um APK aqui e em Downloads/DexLensStudio.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-800 border border-slate-800 rounded-lg bg-slate-950/40">
                    {apks.map((apk) => (
                      <div
                        key={apk.id}
                        className="p-3 flex flex-wrap items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-medium text-slate-100 truncate">
                            {apk.fileName}
                          </p>
                          <p className="text-[11px] font-mono text-slate-400 truncate">
                            {apk.deviceSavedPath} · {(apk.sizeBytes / 1024).toFixed(1)} KB
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {isNative && (
                            <button
                              type="button"
                              onClick={() =>
                                nativeSignAndInstallApk(apk.blob, apk.fileName, true)
                              }
                              className="px-2.5 py-1 text-[11px] font-medium bg-sky-600 hover:bg-sky-500 text-white rounded"
                            >
                              Instalar
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => triggerDownload(apk.blob, apk.fileName)}
                            className="px-2.5 py-1 text-[11px] font-medium bg-emerald-600 hover:bg-emerald-500 text-white rounded"
                          >
                            Baixar
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await deleteGeneratedApk(apk.id);
                              refreshSavedItems();
                            }}
                            title="Excluir APK"
                            className="p-1.5 text-rose-400 hover:text-rose-200 bg-slate-800 rounded"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
