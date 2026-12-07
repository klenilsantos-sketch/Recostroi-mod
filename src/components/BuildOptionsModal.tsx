import { useEffect, useState } from 'react';
import { Hammer, KeyRound, RefreshCw, ShieldCheck, X } from 'lucide-react';
import type {
  ApkProjectMeta,
  ApkSignatureMode,
  SignatureBuildOptions,
} from '../lib/apkEngine';

interface BuildOptionsModalProps {
  open: boolean;
  meta: ApkProjectMeta;
  isCompiling: boolean;
  onClose: () => void;
  onConfirmBuild: (options: SignatureBuildOptions) => void;
}

export function BuildOptionsModal({
  open,
  meta,
  isCompiling,
  onClose,
  onConfirmBuild,
}: BuildOptionsModalProps) {
  const [appName, setAppName] = useState(meta.appName || '');
  const [packageName, setPackageName] = useState(meta.packageName || '');
  const [signatureMode, setSignatureMode] = useState<ApkSignatureMode>(
    meta.originalSignature ? 'recreate-original' : 'dexlens-debug'
  );
  const [customSignerName, setCustomSignerName] = useState('MinhaAssinatura');

  useEffect(() => {
    if (!open) return;
    setAppName(meta.appName || '');
    setPackageName(meta.packageName || '');
    setSignatureMode(meta.originalSignature ? 'recreate-original' : 'dexlens-debug');
  }, [open, meta.appName, meta.packageName, meta.originalSignature]);

  if (!open) return null;

  const generateRandomSigner = () => {
    const suffix = Math.random().toString(36).slice(2, 7).toUpperCase();
    setCustomSignerName(`Chave_${suffix}`);
    setSignatureMode('new-custom');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onConfirmBuild({
      appName: appName.trim() || meta.appName,
      packageName: packageName.trim() || meta.packageName,
      signatureMode,
      customSignerName: customSignerName.trim(),
    });
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-3">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-lg bg-slate-900 border border-slate-800 rounded-xl overflow-hidden flex flex-col max-h-[90dvh]"
      >
        <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <Hammer className="w-4 h-4 text-sky-400 shrink-0" />
            <h3 className="text-sm font-semibold text-slate-100 truncate">
              Compilar, Mudar Nome e Assinatura
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar opções de compilação"
            className="p-1 text-slate-400 hover:text-white rounded"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 overflow-y-auto space-y-4">
          {/* App Name & Package Name */}
          <div className="space-y-2.5">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-200">
                Nome do aplicativo (aparece na tela do celular)
              </span>
              <input
                type="text"
                value={appName}
                onChange={(e) => setAppName(e.target.value)}
                placeholder="Ex: Meu App Editado"
                className="w-full bg-slate-950 border border-slate-800 rounded-md px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-sky-500"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-[11px] text-slate-400">
                ID do pacote (opcional — mude apenas se quiser clonar o app)
              </span>
              <input
                type="text"
                value={packageName}
                onChange={(e) => setPackageName(e.target.value)}
                placeholder="com.exemplo.app"
                className="w-full bg-slate-950 border border-slate-800 rounded-md px-3 py-1.5 text-xs font-mono text-slate-200 focus:outline-none focus:border-sky-500"
              />
            </label>
          </div>

          {/* Signature Options */}
          <div className="space-y-2">
            <p className="text-xs font-medium text-slate-200 flex items-center gap-1.5">
              <KeyRound className="w-3.5 h-3.5 text-amber-400" />
              Modo de assinatura do APK
            </p>

            {/* Option 1: Recreate / Preserve Original App Signature */}
            <label
              className={`block p-3 rounded-lg border cursor-pointer transition-colors ${
                signatureMode === 'recreate-original'
                  ? 'border-sky-500/70 bg-sky-500/10'
                  : 'border-slate-800 bg-slate-950/50 hover:bg-slate-950'
              }`}
            >
              <div className="flex items-start gap-2.5">
                <input
                  type="radio"
                  name="sigMode"
                  checked={signatureMode === 'recreate-original'}
                  onChange={() => setSignatureMode('recreate-original')}
                  className="mt-0.5 accent-sky-500"
                />
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="text-xs font-semibold text-slate-100">
                    Refazer / manter assinatura do próprio aplicativo
                  </p>
                  <p className="text-[11px] text-slate-400 leading-snug">
                    {meta.originalSignature
                      ? `Usa a identidade original (${meta.originalSignature.subject}). Se nenhum arquivo foi editado, preserva a assinatura original exata.`
                      : 'Refaz os blocos de assinatura com a identidade declarada do próprio pacote.'}
                  </p>
                  {meta.originalSignature?.sha256 && (
                    <p className="text-[10px] font-mono text-slate-500 truncate">
                      Original: {meta.originalSignature.sha256.slice(0, 35)}...
                    </p>
                  )}
                </div>
              </div>
            </label>

            {/* Option 2: Change to New Custom Signature */}
            <div
              onClick={() => setSignatureMode('new-custom')}
              className={`p-3 rounded-lg border cursor-pointer transition-colors space-y-2 ${
                signatureMode === 'new-custom'
                  ? 'border-sky-500/70 bg-sky-500/10'
                  : 'border-slate-800 bg-slate-950/50 hover:bg-slate-950'
              }`}
            >
              <div className="flex items-start gap-2.5">
                <input
                  type="radio"
                  name="sigMode"
                  checked={signatureMode === 'new-custom'}
                  onChange={() => setSignatureMode('new-custom')}
                  className="mt-0.5 accent-sky-500"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-slate-100">
                    Mudar para nova assinatura personalizada
                  </p>
                  <p className="text-[11px] text-slate-400">
                    Cria uma nova chave de assinatura exclusiva (muda o certificado SHA-256).
                  </p>
                </div>
              </div>

              {signatureMode === 'new-custom' && (
                <div className="pl-6 flex items-center gap-1.5">
                  <input
                    type="text"
                    value={customSignerName}
                    onChange={(e) => setCustomSignerName(e.target.value)}
                    placeholder="Nome da nova assinatura"
                    className="flex-1 min-w-0 bg-slate-950 border border-slate-700 rounded px-2.5 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-sky-500"
                  />
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      generateRandomSigner();
                    }}
                    className="px-2.5 py-1.5 text-[11px] font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 rounded flex items-center gap-1 shrink-0"
                  >
                    <RefreshCw className="w-3 h-3" />
                    Nova
                  </button>
                </div>
              )}
            </div>

            {/* Option 3: Built-in DexLens Keystore */}
            <label
              className={`block p-3 rounded-lg border cursor-pointer transition-colors ${
                signatureMode === 'dexlens-debug'
                  ? 'border-sky-500/70 bg-sky-500/10'
                  : 'border-slate-800 bg-slate-950/50 hover:bg-slate-950'
              }`}
            >
              <div className="flex items-start gap-2.5">
                <input
                  type="radio"
                  name="sigMode"
                  checked={signatureMode === 'dexlens-debug'}
                  onChange={() => setSignatureMode('dexlens-debug')}
                  className="mt-0.5 accent-sky-500"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-slate-100 flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                    Assinatura Padrão DexLens (v1/v2/v3)
                  </p>
                  <p className="text-[11px] text-slate-400">
                    Usa o certificado local pré-instalado no DexLens para instalação imediata no Android.
                  </p>
                </div>
              </div>
            </label>
          </div>
        </div>

        <div className="px-4 py-3 border-t border-slate-800 bg-slate-950/60 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 text-xs font-medium text-slate-300 hover:text-white bg-slate-800 rounded-md"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={isCompiling}
            className="px-4 py-1.5 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-500 disabled:opacity-50 rounded-md flex items-center gap-1.5"
          >
            <Hammer className="w-3.5 h-3.5" />
            {isCompiling ? 'Compilando...' : 'Gerar APK Assinado'}
          </button>
        </div>
      </form>
    </div>
  );
}
