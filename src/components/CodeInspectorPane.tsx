import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Edit3,
  Eye,
  FolderTree,
  MessageSquareText,
  MoreVertical,
  RotateCcw,
  Smartphone,
  Terminal,
  X,
} from 'lucide-react';
import type { ApkVirtualFile, BuildResult } from '../lib/apkEngine';
import { isAndroidNativeApp, nativeSignAndInstallApk } from '../lib/nativeBridge';

interface HighlightRange {
  filePath: string;
  startLine: number;
  endLine: number;
  searchTerm?: string;
}

interface CodeInspectorPaneProps {
  file: ApkVirtualFile | null;
  highlight: HighlightRange | null;
  buildResult: BuildResult | null;
  showBuildDrawer: boolean;
  isTreeOpen: boolean;
  onToggleTree: () => void;
  onToggleBuildDrawer: (open: boolean) => void;
  onUpdateFileContent: (path: string, newContent: string) => void;
  onResetFile: (path: string) => void;
  onAskAiAboutFile: (file: ApkVirtualFile) => void;
  onAskAiAboutBuildError: (errorMessage: string, filePath?: string) => void;
  onSelectFile: (path: string) => void;
}

export function CodeInspectorPane({
  file,
  highlight,
  buildResult,
  showBuildDrawer,
  isTreeOpen,
  onToggleTree,
  onToggleBuildDrawer,
  onUpdateFileContent,
  onResetFile,
  onAskAiAboutFile,
  onAskAiAboutBuildError,
  onSelectFile,
}: CodeInspectorPaneProps) {
  const [editMode, setEditMode] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [nativeInstallError, setNativeInstallError] = useState<string | null>(null);
  const highlightLineRef = useRef<HTMLDivElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const isNative = isAndroidNativeApp();

  const activeHighlight =
    file && highlight && highlight.filePath === file.path ? highlight : null;

  useEffect(() => {
    if (activeHighlight && activeHighlight.startLine > 0) {
      setEditMode(false);
    }
  }, [activeHighlight?.filePath, activeHighlight?.startLine, activeHighlight?.endLine]);

  useEffect(() => {
    if (!editMode && highlightLineRef.current) {
      highlightLineRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [editMode, activeHighlight?.filePath, activeHighlight?.startLine]);

  useEffect(() => {
    if (!menuOpen) return;
    const close = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', close);
    return () => window.removeEventListener('mousedown', close);
  }, [menuOpen]);

  const handleDownloadApk = () => {
    if (!buildResult?.signedBlob || !buildResult.outputFileName) return;
    const url = URL.createObjectURL(buildResult.signedBlob);
    const a = document.createElement('a');
    a.href = url;
    a.download = buildResult.outputFileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleNativeInstall = async () => {
    if (!buildResult?.signedBlob || !buildResult.outputFileName) return;
    setNativeInstallError(null);
    try {
      await nativeSignAndInstallApk(
        buildResult.signedBlob,
        buildResult.outputFileName,
        true
      );
    } catch (err) {
      setNativeInstallError(
        err instanceof Error ? err.message : 'Erro ao acionar instalador Android.'
      );
    }
  };

  if (!file) {
    return (
      <div className="flex-1 flex flex-col bg-slate-950 min-w-0 min-h-0">
        <div className="h-9 px-2.5 border-b border-slate-800 bg-slate-900/50 flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onToggleTree}
            className="flex items-center gap-1.5 px-2 py-1 text-xs font-medium text-slate-200 bg-slate-800/80 hover:bg-slate-800 rounded transition-colors shrink-0"
          >
            <FolderTree className="w-3.5 h-3.5 text-sky-400" />
            <span>Pastas</span>
          </button>
        </div>
        <div className="flex-1 flex items-center justify-center p-6 text-center">
          <p className="text-xs text-slate-400">
            Abra Pastas ou peça à IA para localizar um arquivo.
          </p>
        </div>
      </div>
    );
  }

  const lines = file.content.split('\n');
  const isModified = file.content !== file.originalContent;

  return (
    <div className="flex-1 flex flex-col min-w-0 min-h-0 bg-slate-950">
      {/* Compact Single-Line File Bar */}
      <div className="h-9 px-2.5 border-b border-slate-800 bg-slate-900/50 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onToggleTree}
            title={isTreeOpen ? 'Ocultar pastas' : 'Mostrar pastas'}
            className={`flex items-center gap-1 px-2 py-1 text-xs font-medium rounded transition-colors shrink-0 ${
              isTreeOpen
                ? 'bg-sky-500/15 text-sky-300'
                : 'bg-slate-800/80 text-slate-200 hover:bg-slate-800'
            }`}
          >
            <FolderTree className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Pastas</span>
          </button>

          <span className="text-xs font-mono text-slate-200 truncate" title={file.path}>
            {file.name}
          </span>
          {isModified && (
            <span className="text-[11px] font-mono text-amber-400 shrink-0">•</span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {file.kind !== 'image' && file.kind !== 'binary' && (
            <button
              type="button"
              onClick={() => setEditMode((v) => !v)}
              className={`flex items-center gap-1 px-2 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                editMode
                  ? 'bg-sky-600 text-white'
                  : 'bg-slate-800/80 text-slate-200 hover:bg-slate-800'
              }`}
            >
              {editMode ? (
                <>
                  <Eye className="w-3.5 h-3.5" />
                  <span>Ler</span>
                </>
              ) : (
                <>
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>Editar</span>
                </>
              )}
            </button>
          )}

          {/* Overflow 3-dots menu for secondary file actions */}
          <div className="relative" ref={menuRef}>
            <button
              type="button"
              onClick={() => setMenuOpen((v) => !v)}
              aria-label="Mais ações do arquivo"
              className="p-1.5 text-slate-300 hover:text-white hover:bg-slate-800 rounded transition-colors"
            >
              <MoreVertical className="w-3.5 h-3.5" />
            </button>

            {menuOpen && (
              <div className="absolute right-0 top-full mt-1 w-52 bg-slate-900 border border-slate-800 rounded-lg shadow-xl py-1 z-40">
                <div className="px-3 py-1.5 border-b border-slate-800 text-[11px] text-slate-400 font-mono truncate">
                  {file.path} · {(file.sizeBytes / 1024).toFixed(1)} KB
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onAskAiAboutFile(file);
                  }}
                  className="w-full px-3 py-2 text-left text-xs text-slate-200 hover:bg-slate-800 flex items-center gap-2"
                >
                  <MessageSquareText className="w-3.5 h-3.5 text-sky-400" />
                  Explicar arquivo com IA
                </button>
                {isModified && (
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onResetFile(file.path);
                    }}
                    className="w-full px-3 py-2 text-left text-xs text-amber-300 hover:bg-slate-800 flex items-center gap-2"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Restaurar original
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Main Viewer / Editor Area */}
      <div className="flex-1 overflow-auto min-h-0 relative">
        {file.kind === 'image' && file.imageDataUrl ? (
          <div className="h-full flex flex-col items-center justify-center p-4 gap-3">
            <div className="p-4 rounded-lg border border-slate-800 bg-slate-900/50">
              <img
                src={file.imageDataUrl}
                alt={file.path}
                referrerPolicy="no-referrer"
                className="max-w-[160px] max-h-[160px] object-contain"
              />
            </div>
            <p className="text-[11px] text-slate-400 font-mono">{file.path}</p>
          </div>
        ) : editMode ? (
          <div className="h-full flex flex-col">
            {!file.editable && (
              <div className="px-3 py-1.5 bg-amber-500/10 border-b border-amber-500/20 text-[11px] text-amber-300">
                Arquivo binário decodificado ({file.wasBinaryXml ? 'AXML' : file.kind.toUpperCase()}).
              </div>
            )}
            <textarea
              value={file.content}
              onChange={(e) => onUpdateFileContent(file.path, e.target.value)}
              spellCheck={false}
              aria-label={`Editor de código de ${file.path}`}
              className="flex-1 w-full bg-slate-950 text-slate-100 font-mono text-xs leading-5 p-3 focus:outline-none resize-none"
            />
          </div>
        ) : (
          <div className="py-2 font-mono text-[12px] leading-5 min-w-max">
            {lines.map((line, index) => {
              const lineNum = index + 1;
              const isHighlighted =
                !!activeHighlight &&
                activeHighlight.startLine > 0 &&
                lineNum >= activeHighlight.startLine &&
                lineNum <= Math.max(activeHighlight.startLine, activeHighlight.endLine);

              const isFirstHighlighted =
                !!activeHighlight && lineNum === activeHighlight.startLine;

              return (
                <div
                  key={lineNum}
                  ref={isFirstHighlighted ? highlightLineRef : undefined}
                  className={`flex px-2.5 transition-colors ${
                    isHighlighted
                      ? 'bg-sky-500/15 text-sky-50'
                      : 'hover:bg-slate-900/70 text-slate-300'
                  }`}
                >
                  <span
                    className={`w-9 shrink-0 select-none text-right pr-3 tabular-nums ${
                      isHighlighted ? 'text-sky-400 font-semibold' : 'text-slate-600'
                    }`}
                  >
                    {lineNum}
                  </span>
                  <pre className="whitespace-pre font-mono">{line || ' '}</pre>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Collapsible Build & Signing Output Drawer */}
      {showBuildDrawer && buildResult && (
        <div className="border-t border-slate-800 bg-slate-900/95 max-h-44 flex flex-col shrink-0">
          <div className="px-3 py-1.5 border-b border-slate-800 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-medium min-w-0">
              {buildResult.success ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              ) : (
                <AlertTriangle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
              )}
              <span
                className={`truncate ${
                  buildResult.success ? 'text-emerald-300' : 'text-rose-300'
                }`}
              >
                {buildResult.success ? 'APK assinado pronto' : 'Erro na compilação'}
              </span>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {buildResult.success && buildResult.signedBlob && isNative && (
                <button
                  type="button"
                  onClick={handleNativeInstall}
                  className="flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium bg-sky-600 hover:bg-sky-500 text-white rounded whitespace-nowrap shrink-0"
                >
                  <Smartphone className="w-3 h-3" />
                  Instalar
                </button>
              )}
              {buildResult.success && buildResult.signedBlob && (
                <button
                  type="button"
                  onClick={handleDownloadApk}
                  className="flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium bg-emerald-600 hover:bg-emerald-500 text-white rounded whitespace-nowrap shrink-0"
                >
                  <Download className="w-3 h-3" />
                  Baixar APK
                </button>
              )}
              <button
                type="button"
                onClick={() => onToggleBuildDrawer(false)}
                aria-label="Fechar console"
                className="p-1 text-slate-400 hover:text-slate-200 rounded"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto px-3 py-2 space-y-1.5 text-[11px] font-mono">
            {nativeInstallError && <div className="text-rose-300">{nativeInstallError}</div>}
            {buildResult.logs.map((log, i) => (
              <div key={i} className="text-slate-300">
                {log}
              </div>
            ))}

            {buildResult.diagnostics.map((diag, i) => (
              <div
                key={i}
                className="p-2 rounded bg-rose-500/10 border border-rose-500/25 flex flex-wrap items-center justify-between gap-2"
              >
                <button
                  type="button"
                  onClick={() => onSelectFile(diag.filePath)}
                  className="text-left text-rose-200 hover:underline font-sans text-xs"
                >
                  {diag.message}
                </button>
                <button
                  type="button"
                  onClick={() => onAskAiAboutBuildError(diag.message, diag.filePath)}
                  className="px-2 py-1 text-[11px] font-sans font-medium bg-rose-500/25 hover:bg-rose-500/35 text-rose-100 rounded whitespace-nowrap shrink-0"
                >
                  Corrigir com IA
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {!showBuildDrawer && buildResult && (
        <button
          type="button"
          onClick={() => onToggleBuildDrawer(true)}
          className="h-7 px-3 border-t border-slate-800 bg-slate-900/50 flex items-center justify-between text-[11px] text-slate-400 hover:text-slate-200 transition-colors shrink-0"
        >
          <span className="flex items-center gap-1.5">
            <Terminal className="w-3 h-3" />
            Resultado do build
          </span>
          <span className={buildResult.success ? 'text-emerald-400' : 'text-rose-400'}>
            {buildResult.success ? 'Pronto' : `${buildResult.diagnostics.length} erro(s)`}
          </span>
        </button>
      )}
    </div>
  );
}
