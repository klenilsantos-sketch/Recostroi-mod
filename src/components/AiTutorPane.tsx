import { useEffect, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Bot,
  Check,
  ChevronDown,
  ChevronUp,
  Cpu,
  Download,
  Loader2,
  Send,
  Wand2,
} from 'lucide-react';
import { BUILTIN_AI_MODELS } from '../lib/offlineAiEngine';
import {
  getCachedAiModelIds,
  LOCAL_MODEL_OPTIONS,
  type LocalLlmProgress,
} from '../lib/localLlmService';

export interface AiActionPayload {
  type: 'navigate' | 'edit' | 'explain_error' | 'none' | string;
  targetFile: string;
  highlightStartLine: number;
  highlightEndLine: number;
  searchTerm: string;
  proposedContent: string;
  editSummary: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  action?: AiActionPayload;
  applied?: boolean;
}

interface AiTutorPaneProps {
  messages: ChatMessage[];
  isLoading: boolean;
  error: string | null;
  selectedAiModelId: string;
  llmProgress: LocalLlmProgress;
  isCompactLandscape: boolean;
  onSelectAiModel: (modelId: string) => void;
  onLoadLocalModel: (modelId: string) => void;
  onSendMessage: (text: string) => void;
  onJumpToAction: (action: AiActionPayload) => void;
  onApplyProposedEdit: (messageId: string, action: AiActionPayload) => void;
}

const STARTER_PROMPTS = [
  'Onde fica o botão de entrar?',
  'Mude a cor do botão Comprar Agora para verde',
  'Quais permissões o app pede?',
];

export function AiTutorPane({
  messages,
  isLoading,
  error,
  selectedAiModelId,
  llmProgress,
  isCompactLandscape,
  onSelectAiModel,
  onLoadLocalModel,
  onSendMessage,
  onJumpToAction,
  onApplyProposedEdit,
}: AiTutorPaneProps) {
  const [input, setInput] = useState('');
  const [showModelPanel, setShowModelPanel] = useState(false);
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, isLoading]);

  const submit = () => {
    const trimmed = input.trim();
    if (!trimmed || isLoading) return;
    setInput('');
    onSendMessage(trimmed);
  };

  const isNeuralReady = llmProgress.status === 'ready';
  const isDownloading = llmProgress.status === 'downloading';
  const cachedModelIds = getCachedAiModelIds();
  const activeBuiltin = BUILTIN_AI_MODELS.find((m) => m.id === selectedAiModelId);

  return (
    <section className="flex-1 flex flex-col min-h-0 bg-slate-900/35">
      {/* Compact 1-line AI Header */}
      <div className="h-9 px-3 border-b border-slate-800 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <Bot className="w-3.5 h-3.5 text-sky-400 shrink-0" />
          <span className="text-xs font-semibold text-slate-100 truncate">
            Guia IA Offline
          </span>
          <span className="text-[11px] text-slate-500 hidden sm:inline truncate">
            · {isNeuralReady && selectedAiModelId.startsWith('onnx-') ? 'Qwen Local' : activeBuiltin ? activeBuiltin.label.split('·')[0].trim() : 'Pré-instalada'}
          </span>
        </div>

        <button
          type="button"
          onClick={() => setShowModelPanel((v) => !v)}
          className="flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-300 hover:text-white bg-slate-900 border border-slate-800 rounded transition-colors whitespace-nowrap shrink-0"
        >
          <Cpu className="w-3 h-3 text-sky-400" />
          <span>{selectedAiModelId === 'reverse-code-offline' ? 'IA 2 · Código' : isNeuralReady && selectedAiModelId.startsWith('onnx-') ? 'Qwen Ativo' : 'IA 1 · UI'}</span>
          {showModelPanel ? (
            <ChevronUp className="w-3 h-3 text-slate-400" />
          ) : (
            <ChevronDown className="w-3 h-3 text-slate-400" />
          )}
        </button>
      </div>

      {/* Collapsible Dual Preinstalled AI + Optional Qwen Drawer */}
      {showModelPanel && (
        <div className="px-3 py-2.5 border-b border-slate-800 bg-slate-950/80 space-y-2 shrink-0 max-h-56 overflow-y-auto">
          <p className="text-[11px] text-slate-400 leading-snug">
            Modelos de IA já pré-instalados (100% offline):
          </p>

          <div className="grid grid-cols-1 gap-1.5">
            {BUILTIN_AI_MODELS.map((m) => {
              const active = selectedAiModelId === m.id;
              return (
                <div
                  key={m.id}
                  className="p-2 rounded border border-slate-800 bg-slate-900/70 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="text-[11px] font-medium text-slate-100 truncate">
                      {m.label}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onSelectAiModel(m.id)}
                    className={`px-2.5 py-1 text-[11px] font-medium rounded flex items-center gap-1 whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                        : 'bg-slate-800 hover:bg-slate-700 text-slate-200'
                    }`}
                  >
                    {active && <Check className="w-3 h-3" />}
                    {active ? 'Ativa' : 'Usar'}
                  </button>
                </div>
              );
            })}

            {LOCAL_MODEL_OPTIONS.map((opt) => {
              const active = isNeuralReady && llmProgress.modelId === opt.id;
              return (
                <div
                  key={opt.id}
                  className="p-2 rounded border border-slate-800 bg-slate-900/70 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="text-[11px] font-medium text-slate-100 truncate">
                      {opt.label} ({opt.sizeLabel})
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={isDownloading || active}
                    onClick={() => onLoadLocalModel(opt.id)}
                    className={`px-2.5 py-1 text-[11px] font-medium rounded flex items-center gap-1 whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                        : 'bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white'
                    }`}
                  >
                    {active ? (
                      <>
                        <Check className="w-3 h-3" />
                        Pronto
                      </>
                    ) : (
                      <>
                        <Download className="w-3 h-3" />
                        {cachedModelIds.includes(opt.id) ? 'Carregar' : 'Baixar'}
                      </>
                    )}
                  </button>
                </div>
              );
            })}
          </div>

          {(isDownloading || llmProgress.status === 'error') && (
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px] text-slate-300">
                <span className="truncate">{llmProgress.detail}</span>
                {isDownloading && (
                  <span className="font-mono tabular-nums shrink-0">{llmProgress.percent}%</span>
                )}
              </div>
              {isDownloading && (
                <div className="h-1 w-full bg-slate-800 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-sky-500 transition-all"
                    style={{ width: `${llmProgress.percent}%` }}
                  />
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Chat Messages */}
      <div className="flex-1 overflow-y-auto p-3 space-y-3 min-h-0">
        {messages.length === 0 && (
          <div className="space-y-2.5">
            {!isCompactLandscape && (
              <p className="text-xs text-slate-400 leading-relaxed">
                Pergunte onde está um botão, texto ou erro. Eu abro o arquivo e marco as linhas automaticamente.
              </p>
            )}
            <div className="flex flex-col gap-1.5">
              {STARTER_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => onSendMessage(prompt)}
                  className="text-left px-2.5 py-2 text-xs text-slate-200 bg-slate-900/80 hover:bg-slate-800 border border-slate-800 rounded-md transition-colors"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((msg) => {
          const isUser = msg.role === 'user';
          const action = msg.action;
          const hasTarget = !!action && !!action.targetFile;
          const hasEdit =
            !!action &&
            action.type === 'edit' &&
            !!action.targetFile &&
            !!action.proposedContent?.trim();

          return (
            <div
              key={msg.id}
              className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
            >
              <div
                className={`max-w-[94%] rounded-lg px-3 py-2 text-xs leading-relaxed ${
                  isUser
                    ? 'bg-sky-600 text-white'
                    : 'bg-slate-900 border border-slate-800 text-slate-200'
                }`}
              >
                <div className="whitespace-pre-wrap">{msg.text}</div>

                {!isUser && hasTarget && (
                  <div className="mt-2 pt-2 border-t border-slate-800 flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onJumpToAction(action)}
                      className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-mono text-sky-300 bg-sky-500/10 hover:bg-sky-500/20 border border-sky-500/25 rounded transition-colors"
                    >
                      <ArrowUpRight className="w-3 h-3 shrink-0" />
                      <span className="truncate max-w-[180px]">{action.targetFile}</span>
                      {action.highlightStartLine > 0 && (
                        <span className="tabular-nums text-sky-400">
                          L{action.highlightStartLine}
                          {action.highlightEndLine > action.highlightStartLine
                            ? `-${action.highlightEndLine}`
                            : ''}
                        </span>
                      )}
                    </button>

                    {hasEdit && (
                      <button
                        type="button"
                        disabled={msg.applied}
                        onClick={() => onApplyProposedEdit(msg.id, action)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                          msg.applied
                            ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 cursor-default'
                            : 'bg-emerald-600 hover:bg-emerald-500 text-white'
                        }`}
                      >
                        {msg.applied ? (
                          <>
                            <Check className="w-3 h-3" />
                            Aplicado
                          </>
                        ) : (
                          <>
                            <Wand2 className="w-3 h-3" />
                            Aplicar edição
                          </>
                        )}
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          );
        })}

        {isLoading && (
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <Loader2 className="w-3.5 h-3.5 animate-spin text-sky-400" />
            <span>Analisando...</span>
          </div>
        )}

        {error && (
          <div className="p-2.5 rounded bg-rose-500/10 border border-rose-500/25 text-xs text-rose-200">
            {error}
          </div>
        )}

        <div ref={endRef} />
      </div>

      {/* Compact Composer */}
      <div className="p-2 border-t border-slate-800 bg-slate-950/70 shrink-0">
        <div className="flex items-center gap-1.5">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                submit();
              }
            }}
            placeholder="Pergunte algo sobre o app..."
            aria-label="Mensagem para o assistente offline"
            className="flex-1 min-w-0 bg-slate-900 border border-slate-800 rounded-md px-2.5 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-500/60"
          />
          <button
            type="button"
            onClick={submit}
            disabled={!input.trim() || isLoading}
            aria-label="Enviar pergunta"
            className="h-8 px-3 bg-sky-600 hover:bg-sky-500 disabled:opacity-40 text-white text-xs font-medium rounded-md flex items-center gap-1 transition-colors shrink-0"
          >
            <Send className="w-3.5 h-3.5" />
            {!isCompactLandscape && <span>Enviar</span>}
          </button>
        </div>
      </div>
    </section>
  );
}
