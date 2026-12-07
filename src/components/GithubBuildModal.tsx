import { CheckCircle2, FileCode2, GitBranch, X } from 'lucide-react';

interface GithubBuildModalProps {
  open: boolean;
  onClose: () => void;
}

const OPEN_SOURCE_STACK = [
  {
    file: 'REAndroid/ARSCLib (Maven Central · Apache-2.0)',
    detail: 'Biblioteca Java open-source incluída no build Android para manipular resources.arsc e XML binário offline.',
  },
  {
    file: 'Google baksmali / smali 3.0.10 (AOSP Open-Source)',
    detail: 'Desmontador e remontador DEX/Smali embutido diretamente no APK Android.',
  },
  {
    file: 'Google apksig 8.7.3 + Keystore PKCS12 local',
    detail: 'Assinador oficial v1/v2/v3 rodando offline no celular para gerar APKs instaláveis sem internet.',
  },
  {
    file: '@huggingface/transformers + Qwen2.5 (Apache-2.0)',
    detail: 'IA neural open-source executada localmente via WebGPU/WASM após cache único no armazenamento de 256 GB.',
  },
  {
    file: '.github/workflows/build-apk.yml',
    detail: 'Workflow alinhado com Node 22 + Java JDK 21 + Capacitor 9 + Gradle cache para compilar o APK sem erros no GitHub.',
  },
];

const COMMON_FAILURE_FIXES = [
  {
    cause: 'Erro de versão do Java (Unsupported class file major version)',
    fix: 'Capacitor 8/9 e AGP 8.13+ exigem JDK 21. O workflow trava java-version: "21" e node-version: "22".',
  },
  {
    cause: 'Erro "android/gradlew: No such file or directory"',
    fix: 'O workflow cria a pasta android automaticamente com npx cap add android antes de executar npx cap sync android.',
  },
  {
    cause: 'Erro mergeDebugJavaResource com bibliotecas Java open-source',
    fix: 'O workflow injeta packaging.resources.excludes no build.gradle para evitar conflito de arquivos META-INF/LICENSE* de ARSCLib/Smali/apksig.',
  },
  {
    cause: 'Dependência de internet ou chave paga dentro do APK',
    fix: 'Todo o motor de descompilação, assinatura e análise por IA roda 100% local e gratuito no seu aparelho Android.',
  },
];

export function GithubBuildModal({ open, onClose }: GithubBuildModalProps) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
      <div className="w-full max-w-2xl bg-slate-900 border border-slate-800 rounded-xl overflow-hidden flex flex-col max-h-[88vh]">
        <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <GitBranch className="w-4 h-4 text-sky-400" />
            <h3 className="text-sm font-semibold text-slate-100">
              Stack Open-Source Offline e Build APK no GitHub
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar janela de build GitHub"
            className="p-1 text-slate-400 hover:text-slate-200 rounded"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-5">
          <div className="space-y-2">
            <h4 className="text-xs font-semibold text-slate-200">
              Bibliotecas e IA Open-Source integradas (100% grátis e offline)
            </h4>
            <div className="divide-y divide-slate-800 border border-slate-800 rounded-lg bg-slate-950/50">
              {OPEN_SOURCE_STACK.map((item) => (
                <div key={item.file} className="px-3.5 py-2.5 flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <p className="text-xs font-mono text-slate-100">{item.file}</p>
                    <p className="text-xs text-slate-400 mt-0.5">{item.detail}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <h4 className="text-xs font-semibold text-slate-200">
              Proteções aplicadas para o build nunca falhar no GitHub Actions
            </h4>
            <div className="space-y-2">
              {COMMON_FAILURE_FIXES.map((item) => (
                <div
                  key={item.cause}
                  className="p-3 rounded-lg border border-slate-800 bg-slate-950/40 space-y-1"
                >
                  <p className="text-xs font-medium text-amber-300 flex items-center gap-1.5">
                    <FileCode2 className="w-3.5 h-3.5 shrink-0" />
                    {item.cause}
                  </p>
                  <p className="text-xs text-slate-400 leading-relaxed">{item.fix}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="p-3.5 rounded-lg bg-sky-500/10 border border-sky-500/25 text-xs text-sky-200 leading-relaxed">
            Para gerar o APK no GitHub: envie o repositório, abra a aba <strong>Actions</strong> e execute o workflow <strong>Build Android APK (Capacitor + Gradle)</strong>. Ao instalar no seu Android (8 GB RAM / 256 GB), tudo funciona offline sem servidor externo.
          </div>
        </div>
      </div>
    </div>
  );
}
