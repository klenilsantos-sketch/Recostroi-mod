import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Cpu,
  FileArchive,
  FolderKanban,
  GitBranch,
  Hammer,
  Info,
  Layers,
  Loader2,
  MoreVertical,
  RotateCcw,
  Smartphone,
} from 'lucide-react';
import { FileTree } from './components/FileTree';
import { CodeInspectorPane } from './components/CodeInspectorPane';
import {
  AiTutorPane,
  type AiActionPayload,
  type ChatMessage,
} from './components/AiTutorPane';
import { PhoneAppsModal } from './components/PhoneAppsModal';
import { GithubBuildModal } from './components/GithubBuildModal';
import {
  EnginesAndProjectsModal,
  type WorkspaceModalTab,
} from './components/EnginesAndProjectsModal';
import { BuildOptionsModal } from './components/BuildOptionsModal';
import {
  applyAppIdentityChanges,
  decompileApkBuffer,
  recompileAndSignApk,
  type ApkProject,
  type ApkVirtualFile,
  type BuildResult,
  type SignatureBuildOptions,
} from './lib/apkEngine';
import {
  DECOMPILER_ENGINES,
  getInstalledDecompilerIds,
  markDecompilerInstalled,
  type DecompilerEngineId,
} from './lib/decompilerModels';
import {
  hydrateProjectFromRecord,
  sanitizeFolderName,
  saveGeneratedApkRecord,
  saveProjectRecord,
  type SavedProjectRecord,
} from './lib/projectStorage';
import {
  isAndroidNativeApp,
  nativeDecompileProject,
  nativeSaveProjectFiles,
  nativeSignAndInstallApk,
} from './lib/nativeBridge';
import { runOfflineStaticAnalysis } from './lib/offlineAiEngine';
import {
  generateWithLocalOpenSourceModel,
  isLocalLlmLoaded,
  loadLocalOpenSourceModel,
  type LocalLlmProgress,
} from './lib/localLlmService';
import { createSampleApkProject } from './data/sampleApkProject';

type ViewMode = 'split' | 'code' | 'ai';

interface HighlightState {
  filePath: string;
  startLine: number;
  endLine: number;
  searchTerm?: string;
}

function useViewportLayout() {
  const [layout, setLayout] = useState(() => ({
    isLandscape:
      typeof window !== 'undefined'
        ? window.innerWidth > window.innerHeight
        : true,
    isDesktop:
      typeof window !== 'undefined' ? window.innerWidth >= 1024 : true,
    isShortHeight:
      typeof window !== 'undefined' ? window.innerHeight <= 520 : false,
  }));

  useEffect(() => {
    const update = () => {
      setLayout({
        isLandscape: window.innerWidth > window.innerHeight,
        isDesktop: window.innerWidth >= 1024,
        isShortHeight: window.innerHeight <= 520,
      });
    };
    window.addEventListener('resize', update);
    window.addEventListener('orientationchange', update);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', update);
    };
  }, []);

  return layout;
}

function resolveTargetFile(project: ApkProject, rawTarget: string): string | null {
  if (!rawTarget) return null;
  if (project.files[rawTarget]) return rawTarget;
  const normalized = rawTarget.replace(/^\/+/, '');
  if (project.files[normalized]) return normalized;
  const suffixMatch = project.orderedPaths.find(
    (p) => p.endsWith(`/${normalized}`) || p.endsWith(normalized)
  );
  return suffixMatch || null;
}

function findLineBySearchTerm(content: string, term: string): number {
  if (!term) return 0;
  const lowerTerm = term.toLowerCase();
  const lines = content.split('\n');
  const idx = lines.findIndex((line) => line.toLowerCase().includes(lowerTerm));
  return idx >= 0 ? idx + 1 : 0;
}

export default function App() {
  const { isLandscape, isDesktop, isShortHeight } = useViewportLayout();

  const [project, setProject] = useState<ApkProject>(() => createSampleApkProject());
  const [activeProjectRecordId, setActiveProjectRecordId] = useState<string | undefined>(
    undefined
  );
  const [activeFolderName, setActiveFolderName] = useState<string>('com.lojafacil.app_exemplo');
  const [activeFilePath, setActiveFilePath] = useState<string | null>(
    'res/layout/activity_login.xml'
  );
  const [highlight, setHighlight] = useState<HighlightState | null>(null);

  // Dual Decompiler Engine + Dual AI Model states
  const [installedDecompilers, setInstalledDecompilers] = useState<DecompilerEngineId[]>(
    () => getInstalledDecompilerIds()
  );
  const [selectedDecompiler, setSelectedDecompiler] =
    useState<DecompilerEngineId>('arsclib-smali-full');
  const [selectedAiModelId, setSelectedAiModelId] = useState<string>('instant-offline');

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [llmProgress, setLlmProgress] = useState<LocalLlmProgress>({
    status: 'unloaded',
    modelId: '',
    percent: 0,
    detail: '',
    backend: null,
  });

  const [buildResult, setBuildResult] = useState<BuildResult | null>(null);
  const [showBuildDrawer, setShowBuildDrawer] = useState(false);
  const [isCompiling, setIsCompiling] = useState(false);
  const [isDecompiling, setIsDecompiling] = useState(false);
  const [apkError, setApkError] = useState<string | null>(null);

  const [viewMode, setViewMode] = useState<ViewMode>('split');
  const [showModifiedList, setShowModifiedList] = useState(false);
  const [isTreeOpen, setIsTreeOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );
  const [topMenuOpen, setTopMenuOpen] = useState(false);
  const [showAppInfo, setShowAppInfo] = useState(false);
  const [showPhoneModal, setShowPhoneModal] = useState(false);
  const [showBuildOptionsModal, setShowBuildOptionsModal] = useState(false);
  const [showGithubModal, setShowGithubModal] = useState(false);
  const [workspaceModal, setWorkspaceModal] = useState<{
    open: boolean;
    tab: WorkspaceModalTab;
  }>({ open: false, tab: 'decompilers' });

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const topMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!topMenuOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (topMenuRef.current && !topMenuRef.current.contains(e.target as Node)) {
        setTopMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', handleClickOutside);
    return () => window.removeEventListener('mousedown', handleClickOutside);
  }, [topMenuOpen]);

  const activeFile = activeFilePath ? project.files[activeFilePath] ?? null : null;

  const modifiedCount = useMemo(() => {
    return project.orderedPaths.filter((p) => {
      const f = project.files[p];
      return f && f.content !== f.originalContent;
    }).length;
  }, [project]);

  const modifiedPaths = useMemo(() => {
    return project.orderedPaths.filter((p) => {
      const f = project.files[p];
      return f && f.content !== f.originalContent;
    });
  }, [project]);

  const activeEngineMeta =
    DECOMPILER_ENGINES.find((e) => e.id === selectedDecompiler) || DECOMPILER_ENGINES[0];

  const handleLoadLocalModel = async (modelId: string) => {
    setAiError(null);
    setSelectedAiModelId(modelId);
    try {
      await loadLocalOpenSourceModel(modelId, setLlmProgress);
    } catch (err) {
      setAiError(
        err instanceof Error
          ? `Não foi possível baixar o modelo (${err.message}). O analisador instantâneo offline continua ativo.`
          : 'Erro ao carregar modelo local.'
      );
    }
  };

  const handleSelectAiModel = (modelId: string) => {
    setSelectedAiModelId(modelId);
    const isBuiltIn = modelId === 'instant-offline' || modelId === 'reverse-code-offline';
    if (!isBuiltIn && !isLocalLlmLoaded(modelId)) {
      handleLoadLocalModel(modelId);
    }
  };

  const persistProjectToStorage = async (
    proj: ApkProject,
    engineId: DecompilerEngineId,
    existingId?: string,
    overrideDevicePath?: string
  ) => {
    const folderName = sanitizeFolderName(`${proj.meta.packageName}_v${proj.meta.versionName}`);
    setActiveFolderName(folderName);

    let devicePath = overrideDevicePath || `DexLensStudio/Projetos/${folderName}`;
    if (isAndroidNativeApp()) {
      try {
        const textOnly: Record<string, string> = {};
        for (const p of proj.orderedPaths) {
          const f = proj.files[p];
          if (f && f.kind !== 'image' && f.kind !== 'binary') {
            textOnly[p] = f.content;
          }
        }
        const savedPath = await nativeSaveProjectFiles(folderName, textOnly);
        if (savedPath) devicePath = savedPath;
      } catch {
        // Keep IndexedDB snapshot even if native write hits edge case
      }
    }

    const saved = await saveProjectRecord(
      proj,
      engineId,
      selectedAiModelId,
      devicePath,
      existingId
    );
    setActiveProjectRecordId(saved.id);
    return saved;
  };

  const loadApkFromBuffer = async (buffer: ArrayBuffer, fileName: string) => {
    setIsDecompiling(true);
    setApkError(null);
    setBuildResult(null);
    setShowBuildDrawer(false);
    try {
      const folderHint = sanitizeFolderName(fileName);
      let nativeSmali: Record<string, string> | undefined;
      let nativeFolderPath: string | undefined;

      if (isAndroidNativeApp()) {
        try {
          const nativeRes = await nativeDecompileProject(
            buffer,
            folderHint,
            selectedDecompiler
          );
          if (nativeRes) {
            nativeSmali = nativeRes.smaliFiles;
            nativeFolderPath = nativeRes.projectFolderPath;
          }
        } catch {
          // Fall back gracefully to JS AXML + DEX inspector
        }
      }

      const decompiled = await decompileApkBuffer(
        buffer,
        fileName,
        selectedDecompiler,
        nativeSmali
      );
      const saved = await persistProjectToStorage(
        decompiled,
        selectedDecompiler,
        undefined,
        nativeFolderPath
      );

      setProject(decompiled);
      const firstPath =
        decompiled.files['AndroidManifest.xml']?.path ||
        decompiled.orderedPaths.find((p) => p.endsWith('.xml') || p.endsWith('.smali')) ||
        decompiled.orderedPaths[0] ||
        null;
      setActiveFilePath(firstPath);
      setHighlight(null);
      setMessages([
        {
          id: `sys-${Date.now()}`,
          role: 'assistant',
          text: `Descompilei "${fileName}" usando "${activeEngineMeta.name}".\nNovo projeto salvo em: ${saved.deviceFolderPath} (${decompiled.meta.totalFiles} arquivos).\n\nPergunte onde fica qualquer botão, texto ou permissão que eu abro e marco ao lado.`,
        },
      ]);
    } catch (err) {
      setApkError(
        err instanceof Error
          ? `Erro ao descompilar: ${err.message}`
          : 'Arquivo inválido. Escolha um .apk ou .zip válido.'
      );
    } finally {
      setIsDecompiling(false);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const buffer = await file.arrayBuffer();
    await loadApkFromBuffer(buffer, file.name);
  };

  const handleResetSample = () => {
    const sample = createSampleApkProject();
    setProject(sample);
    setActiveProjectRecordId(undefined);
    setActiveFolderName('com.lojafacil.app_exemplo');
    setActiveFilePath('res/layout/activity_login.xml');
    setHighlight(null);
    setBuildResult(null);
    setShowBuildDrawer(false);
    setApkError(null);
    setMessages([]);
  };

  const handleOpenSavedProject = (record: SavedProjectRecord) => {
    const hydrated = hydrateProjectFromRecord(record);
    setProject(hydrated);
    setActiveProjectRecordId(record.id);
    setActiveFolderName(record.folderName);
    setSelectedDecompiler(record.engineId);
    const firstPath =
      hydrated.files['AndroidManifest.xml']?.path || hydrated.orderedPaths[0] || null;
    setActiveFilePath(firstPath);
    setHighlight(null);
    setBuildResult(null);
    setShowBuildDrawer(false);
    setMessages([
      {
        id: `sys-${Date.now()}`,
        role: 'assistant',
        text: `Projeto "${record.packageName}" reaberto da pasta ${record.deviceFolderPath}.`,
      },
    ]);
  };

  const handleUpdateFileContent = (path: string, newContent: string) => {
    setProject((prev) => {
      const target = prev.files[path];
      if (!target) return prev;
      const updated: ApkProject = {
        ...prev,
        files: {
          ...prev.files,
          [path]: {
            ...target,
            content: newContent,
            sizeBytes: new TextEncoder().encode(newContent).byteLength,
          },
        },
      };
      if (activeProjectRecordId) {
        saveProjectRecord(
          updated,
          selectedDecompiler,
          selectedAiModelId,
          `DexLensStudio/Projetos/${activeFolderName}`,
          activeProjectRecordId
        ).catch(() => {});
      }
      return updated;
    });
  };

  const handleResetFile = (path: string) => {
    setProject((prev) => {
      const target = prev.files[path];
      if (!target) return prev;
      return {
        ...prev,
        files: {
          ...prev.files,
          [path]: {
            ...target,
            content: target.originalContent,
            sizeBytes: new TextEncoder().encode(target.originalContent).byteLength,
          },
        },
      };
    });
  };

  // Relatório de modificações: desfaz todas as edições de uma vez,
  // voltando cada arquivo modificado ao conteúdo original descompilado.
  const handleResetAllModified = () => {
    setProject((prev) => {
      const nextFiles = { ...prev.files };
      for (const p of prev.orderedPaths) {
        const target = prev.files[p];
        if (target && target.content !== target.originalContent) {
          nextFiles[p] = {
            ...target,
            content: target.originalContent,
            sizeBytes: new TextEncoder().encode(target.originalContent).byteLength,
          };
        }
      }
      return { ...prev, files: nextFiles };
    });
    setShowModifiedList(false);
  };

  const navigateFromAiAction = (action: AiActionPayload, currentProject: ApkProject) => {
    const resolved = resolveTargetFile(currentProject, action.targetFile);
    if (!resolved) return;

    setActiveFilePath(resolved);
    const file = currentProject.files[resolved];
    let startLine = action.highlightStartLine || 0;
    let endLine = action.highlightEndLine || startLine;

    if (startLine <= 0 && action.searchTerm && file) {
      const found = findLineBySearchTerm(file.content, action.searchTerm);
      if (found > 0) {
        startLine = found;
        endLine = found + 3;
      }
    }

    setHighlight({
      filePath: resolved,
      startLine,
      endLine,
      searchTerm: action.searchTerm,
    });
  };

  const sendMessageToOfflineAi = async (userText: string) => {
    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: userText,
    };

    setMessages((prev) => [...prev, userMsg]);
    setAiLoading(true);
    setAiError(null);

    try {
      const buildErrList = buildResult?.diagnostics.map((d) => d.message) || [];
      const staticAnalysis = runOfflineStaticAnalysis(
        project,
        userText,
        activeFilePath,
        buildErrList,
        selectedAiModelId
      );

      let finalReply = staticAnalysis.reply;

      const isBuiltInAi =
        selectedAiModelId === 'instant-offline' ||
        selectedAiModelId === 'reverse-code-offline';

      if (
        !isBuiltInAi &&
        isLocalLlmLoaded(selectedAiModelId) &&
        staticAnalysis.action.type !== 'edit'
      ) {
        try {
          const neuralText = await generateWithLocalOpenSourceModel(
            userText,
            staticAnalysis.matchedSnippets,
            project.meta.packageName
          );
          if (neuralText) {
            finalReply = neuralText;
          }
        } catch {
          // Keep static analysis reply if local neural generation fails
        }
      }

      const assistantMsg: ChatMessage = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        text: finalReply,
        action: staticAnalysis.action,
      };

      setMessages((prev) => [...prev, assistantMsg]);

      if (staticAnalysis.action.targetFile && staticAnalysis.action.type !== 'none') {
        navigateFromAiAction(staticAnalysis.action, project);
      }
    } catch (err) {
      setAiError(
        err instanceof Error ? err.message : 'Erro ao analisar os arquivos offline.'
      );
    } finally {
      setAiLoading(false);
    }
  };

  const handleApplyProposedEdit = (messageId: string, action: AiActionPayload) => {
    const resolved = resolveTargetFile(project, action.targetFile);
    if (!resolved || !action.proposedContent?.trim()) return;

    handleUpdateFileContent(resolved, action.proposedContent);
    setActiveFilePath(resolved);
    setHighlight({
      filePath: resolved,
      startLine: action.highlightStartLine || 1,
      endLine: action.highlightEndLine || action.highlightStartLine || 1,
    });
    setMessages((prev) =>
      prev.map((m) => (m.id === messageId ? { ...m, applied: true } : m))
    );
  };

  const handleRecompileAndSign = async (buildOptions: SignatureBuildOptions) => {
    setShowBuildOptionsModal(false);
    setIsCompiling(true);
    setShowBuildDrawer(true);
    if (viewMode === 'ai') {
      setViewMode('split');
    }
    try {
      const updatedProject = applyAppIdentityChanges(project, {
        appName: buildOptions.appName,
        packageName: buildOptions.packageName,
      });
      setProject(updatedProject);

      const result = await recompileAndSignApk(updatedProject, buildOptions);
      let savedDevicePath = `Downloads/DexLensStudio/${result.outputFileName || 'app_assinado.apk'}`;

      if (result.success && result.signedBlob && result.outputFileName) {
        const hasEdits = updatedProject.orderedPaths.some((p) => {
          if (p.startsWith('META-INF/')) return false;
          const f = updatedProject.files[p];
          return f && f.content !== f.originalContent;
        });

        const shouldSkipResign =
          buildOptions.signatureMode === 'recreate-original' &&
          !hasEdits &&
          !!updatedProject.meta.originalSignature;

        if (isAndroidNativeApp() && !shouldSkipResign) {
          try {
            const signerNameForNative =
              buildOptions.signatureMode === 'recreate-original'
                ? updatedProject.meta.originalSignature?.subject || updatedProject.meta.appName
                : buildOptions.customSignerName;
            const signedRes = await nativeSignAndInstallApk(
              result.signedBlob,
              result.outputFileName,
              false,
              buildOptions.signatureMode,
              signerNameForNative
            );
            result.signedBlob = signedRes.blob;
            if (signedRes.publicSavedPath) {
              savedDevicePath = signedRes.publicSavedPath;
            }
            result.logs.push(
              `[OK] Assinado v1/v2/v3 (apksig · ${buildOptions.signatureMode}) e salvo em: ${savedDevicePath}`
            );
          } catch (nativeErr) {
            result.logs.push(
              `[Aviso apksig] ${nativeErr instanceof Error ? nativeErr.message : 'Mantida assinatura SHA-256 v1.'}`
            );
          }
        } else {
          result.logs.push(`[OK] APK salvo em Projetos e APKs Salvos (${result.outputFileName}).`);
        }

        await saveGeneratedApkRecord({
          fileName: result.outputFileName,
          packageName: updatedProject.meta.packageName,
          projectFolderName: activeFolderName,
          deviceSavedPath: savedDevicePath,
          sizeBytes: result.signedBlob.size,
          sha256Fingerprint: result.sha256Fingerprint || '',
          blob: result.signedBlob,
        });
      }

      setBuildResult(result);
      if (!result.success && result.diagnostics[0]) {
        const firstDiag = result.diagnostics[0];
        setActiveFilePath(firstDiag.filePath);
        setHighlight({
          filePath: firstDiag.filePath,
          startLine: firstDiag.line,
          endLine: firstDiag.line,
        });
      }
    } finally {
      setIsCompiling(false);
    }
  };

  const handleAskAiAboutFile = (file: ApkVirtualFile) => {
    if (viewMode === 'code') setViewMode('split');
    sendMessageToOfflineAi(
      `Me explique em palavras simples o que faz este arquivo "${file.path}".`
    );
  };

  const handleAskAiAboutBuildError = (errorMessage: string, filePath?: string) => {
    if (viewMode === 'code') setViewMode('split');
    sendMessageToOfflineAi(
      `Deu este erro ao compilar${filePath ? ` em ${filePath}` : ''}: "${errorMessage}". Como corrigir?`
    );
  };

  const useHorizontalSplit = isLandscape || isDesktop;
  const showCodePane = viewMode === 'split' || viewMode === 'code';
  const showAiPane = viewMode === 'split' || viewMode === 'ai';

  return (
    <div className="h-[100dvh] w-screen flex flex-col overflow-hidden bg-slate-950 text-slate-100">
      <input
        ref={fileInputRef}
        type="file"
        accept=".apk,.zip"
        onChange={handleFileUpload}
        className="hidden"
      />

      {/* Compact Top Bar */}
      <header className="h-11 px-3 border-b border-slate-800 bg-slate-950 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault();
              handleResetSample();
            }}
            className="text-sm font-bold tracking-tight text-slate-100 whitespace-nowrap shrink-0"
          >
            DexLens
          </a>
          <span className="hidden md:inline text-xs font-mono text-slate-400 truncate max-w-[200px]">
            · {project.meta.packageName}
            {modifiedCount > 0 ? ` (${modifiedCount}M)` : ''}
          </span>
        </div>

        <div className="flex items-center p-0.5 bg-slate-900 border border-slate-800 rounded-md shrink-0">
          {(
            [
              { id: 'split', label: 'Dividido' },
              { id: 'code', label: 'Código' },
              { id: 'ai', label: 'IA' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setViewMode(tab.id)}
              className={`px-2 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                viewMode === tab.id
                  ? 'bg-slate-800 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            disabled={isCompiling || isDecompiling}
            onClick={() => setShowBuildOptionsModal(true)}
            className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-500 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            {isCompiling ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Hammer className="w-3.5 h-3.5" />
            )}
            <span>Compilar</span>
          </button>

          <div className="relative" ref={topMenuRef}>
            <button
              type="button"
              onClick={() => setTopMenuOpen((v) => !v)}
              aria-label="Menu de opções"
              className="p-1.5 text-slate-300 hover:text-white hover:bg-slate-800 rounded-md transition-colors"
            >
              <MoreVertical className="w-4 h-4" />
            </button>

            {topMenuOpen && (
              <div className="absolute right-0 top-full mt-1 w-60 bg-slate-900 border border-slate-800 rounded-lg shadow-xl py-1 z-50">
                <button
                  type="button"
                  onClick={() => {
                    setTopMenuOpen(false);
                    setShowPhoneModal(true);
                  }}
                  className="w-full px-3 py-2 text-left text-xs text-slate-100 hover:bg-slate-800 flex items-center gap-2.5 font-medium"
                >
                  <FileArchive className="w-3.5 h-3.5 text-sky-400" />
                  Abrir APK / Escolher Motores
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTopMenuOpen(false);
                    setShowPhoneModal(true);
                  }}
                  className="w-full px-3 py-2 text-left text-xs text-slate-200 hover:bg-slate-800 flex items-center gap-2.5"
                >
                  <Smartphone className="w-3.5 h-3.5 text-emerald-400" />
                  Apps instalados no celular
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTopMenuOpen(false);
                    setWorkspaceModal({ open: true, tab: 'projects' });
                  }}
                  className="w-full px-3 py-2 text-left text-xs text-slate-200 hover:bg-slate-800 flex items-center gap-2.5"
                >
                  <FolderKanban className="w-3.5 h-3.5 text-violet-400" />
                  Projetos e APKs salvos
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTopMenuOpen(false);
                    setWorkspaceModal({ open: true, tab: 'decompilers' });
                  }}
                  className="w-full px-3 py-2 text-left text-xs text-slate-200 hover:bg-slate-800 flex items-center gap-2.5"
                >
                  <Layers className="w-3.5 h-3.5 text-amber-400" />
                  Motores de descompilação (2)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTopMenuOpen(false);
                    setWorkspaceModal({ open: true, tab: 'ai' });
                  }}
                  className="w-full px-3 py-2 text-left text-xs text-slate-200 hover:bg-slate-800 flex items-center gap-2.5"
                >
                  <Cpu className="w-3.5 h-3.5 text-sky-400" />
                  Modelos de IA offline
                </button>
                <div className="my-1 border-t border-slate-800" />
                <button
                  type="button"
                  onClick={() => {
                    setTopMenuOpen(false);
                    setShowAppInfo((v) => !v);
                  }}
                  className="w-full px-3 py-2 text-left text-xs text-slate-300 hover:bg-slate-800 flex items-center gap-2.5"
                >
                  <Info className="w-3.5 h-3.5 text-slate-400" />
                  Detalhes do projeto atual
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTopMenuOpen(false);
                    setShowGithubModal(true);
                  }}
                  className="w-full px-3 py-2 text-left text-xs text-slate-300 hover:bg-slate-800 flex items-center gap-2.5"
                >
                  <GitBranch className="w-3.5 h-3.5 text-amber-400" />
                  Build APK no GitHub
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTopMenuOpen(false);
                    handleResetSample();
                  }}
                  className="w-full px-3 py-2 text-left text-xs text-slate-300 hover:bg-slate-800 flex items-center gap-2.5"
                >
                  <RotateCcw className="w-3.5 h-3.5 text-slate-400" />
                  Carregar projeto exemplo
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {showAppInfo && (
        <div className="px-3 py-1.5 border-b border-slate-800 bg-slate-900/70 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-300 shrink-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-mono text-slate-100">{project.meta.packageName}</span>
            <span aria-hidden="true">·</span>
            <span>{activeEngineMeta.name}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono text-slate-400">Pasta: {activeFolderName}</span>
          </div>
          <button
            type="button"
            onClick={() => setShowAppInfo(false)}
            className="text-slate-400 hover:text-white underline"
          >
            Fechar
          </button>
        </div>
      )}

      {modifiedCount > 0 && (
        <div className="px-3 py-1.5 border-b border-amber-500/25 bg-amber-500/10 text-[11px] text-amber-100 shrink-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setShowModifiedList((v) => !v)}
              className="font-medium underline"
            >
              Relatório: {modifiedCount} arquivo(s) modificado(s) — ver / desfazer
            </button>
            <button
              type="button"
              onClick={handleResetAllModified}
              className="px-2 py-0.5 bg-amber-600 hover:bg-amber-500 text-white rounded font-semibold"
            >
              Desfazer todas
            </button>
          </div>
          {showModifiedList && (
            <ul className="mt-1.5 space-y-1">
              {modifiedPaths.map((p) => (
                <li key={p} className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setActiveFilePath(p)}
                    className="font-mono text-amber-100 truncate text-left underline"
                  >
                    {p}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleResetFile(p)}
                    className="text-amber-200 hover:text-white underline shrink-0"
                  >
                    Desfazer
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {apkError && (
        <div className="px-3 py-2 bg-rose-500/10 border-b border-rose-500/25 text-xs text-rose-200 flex items-center justify-between gap-3 shrink-0">
          <span className="truncate">{apkError}</span>
          <button
            type="button"
            onClick={() => setApkError(null)}
            className="text-rose-300 hover:text-white underline shrink-0"
          >
            Fechar
          </button>
        </div>
      )}

      {/* Adaptive Portrait (Top/Bottom) & Landscape (Left/Right) Split Workspace */}
      <main
        className={`flex-1 flex min-h-0 relative ${
          useHorizontalSplit ? 'flex-row' : 'flex-col'
        }`}
      >
        {isDecompiling && (
          <div className="absolute inset-0 z-30 bg-slate-950/85 flex flex-col items-center justify-center gap-2">
            <Loader2 className="w-5 h-5 animate-spin text-sky-400" />
            <p className="text-xs text-slate-200">
              Descompilando com {activeEngineMeta.name}...
            </p>
          </div>
        )}

        {showCodePane && (
          <div
            className={`min-w-0 min-h-0 flex relative ${
              viewMode === 'code'
                ? 'flex-1'
                : useHorizontalSplit
                ? 'w-[56%]'
                : 'h-[52%]'
            }`}
          >
            {isTreeOpen && (
              <>
                {!isDesktop && (
                  <div
                    onClick={() => setIsTreeOpen(false)}
                    className="absolute inset-0 z-20 bg-black/50"
                  />
                )}
                <FileTree
                  files={project.files}
                  orderedPaths={project.orderedPaths}
                  activeFilePath={activeFilePath}
                  onSelectFile={(path) => {
                    setActiveFilePath(path);
                    setHighlight(null);
                    if (!isDesktop) setIsTreeOpen(false);
                  }}
                  onClose={!isDesktop ? () => setIsTreeOpen(false) : undefined}
                  className={
                    isDesktop
                      ? 'w-56 shrink-0'
                      : 'absolute inset-y-0 left-0 z-30 w-64 max-w-[82%] shadow-2xl'
                  }
                />
              </>
            )}

            <CodeInspectorPane
              file={activeFile}
              highlight={highlight}
              buildResult={buildResult}
              showBuildDrawer={showBuildDrawer}
              isTreeOpen={isTreeOpen}
              onToggleTree={() => setIsTreeOpen((v) => !v)}
              onToggleBuildDrawer={setShowBuildDrawer}
              onUpdateFileContent={handleUpdateFileContent}
              onResetFile={handleResetFile}
              onAskAiAboutFile={handleAskAiAboutFile}
              onAskAiAboutBuildError={handleAskAiAboutBuildError}
              onSelectFile={(path) => setActiveFilePath(path)}
            />
          </div>
        )}

        {showAiPane && (
          <div
            className={`min-w-0 min-h-0 flex ${
              useHorizontalSplit
                ? showCodePane
                  ? 'border-l border-slate-800'
                  : ''
                : showCodePane
                ? 'border-t border-slate-800'
                : ''
            } ${
              viewMode === 'ai'
                ? 'flex-1'
                : useHorizontalSplit
                ? 'w-[44%]'
                : 'h-[48%]'
            }`}
          >
            <AiTutorPane
              messages={messages}
              isLoading={aiLoading}
              error={aiError}
              selectedAiModelId={selectedAiModelId}
              llmProgress={llmProgress}
              isCompactLandscape={isLandscape && isShortHeight}
              onSelectAiModel={handleSelectAiModel}
              onLoadLocalModel={handleLoadLocalModel}
              onSendMessage={sendMessageToOfflineAi}
              onJumpToAction={(action) => navigateFromAiAction(action, project)}
              onApplyProposedEdit={handleApplyProposedEdit}
            />
          </div>
        )}
      </main>

      <PhoneAppsModal
        open={showPhoneModal}
        selectedDecompiler={selectedDecompiler}
        selectedAiModelId={selectedAiModelId}
        llmProgress={llmProgress}
        onSelectDecompiler={setSelectedDecompiler}
        onSelectAiModel={handleSelectAiModel}
        onClose={() => setShowPhoneModal(false)}
        onPickLocalFile={() => fileInputRef.current?.click()}
        onLoadApkBuffer={loadApkFromBuffer}
      />

      <EnginesAndProjectsModal
        open={workspaceModal.open}
        initialTab={workspaceModal.tab}
        selectedDecompiler={selectedDecompiler}
        installedDecompilers={installedDecompilers}
        selectedAiModelId={selectedAiModelId}
        llmProgress={llmProgress}
        onClose={() => setWorkspaceModal((prev) => ({ ...prev, open: false }))}
        onSelectDecompiler={setSelectedDecompiler}
        onInstallDecompiler={(id) => {
          setInstalledDecompilers(markDecompilerInstalled(id));
          setSelectedDecompiler(id);
        }}
        onSelectAiModel={handleSelectAiModel}
        onDownloadAiModel={handleLoadLocalModel}
        onOpenSavedProject={handleOpenSavedProject}
      />

      <BuildOptionsModal
        open={showBuildOptionsModal}
        meta={project.meta}
        isCompiling={isCompiling}
        onClose={() => setShowBuildOptionsModal(false)}
        onConfirmBuild={handleRecompileAndSign}
      />

      <GithubBuildModal
        open={showGithubModal}
        onClose={() => setShowGithubModal(false)}
      />
    </div>
  );
}
