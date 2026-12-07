import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type, ThinkingLevel } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

interface ChatTurn {
  role: 'user' | 'assistant';
  text: string;
}

interface FileContextItem {
  path: string;
  kind: string;
  contentPreview: string;
}

interface AnalyzeRequestBody {
  messages: ChatTurn[];
  appMeta?: {
    fileName?: string;
    packageName?: string;
    versionName?: string;
    minSdk?: string;
    targetSdk?: string;
    totalFiles?: number;
  };
  activeFile?: {
    path: string;
    content: string;
  } | null;
  filesContext?: FileContextItem[];
  buildErrors?: string[];
}

const SYSTEM_INSTRUCTION = `Você é o DexLens Copilot, um especialista paciente e didático em engenharia reversa de aplicativos Android (APK, AndroidManifest.xml, layouts XML, strings.xml, classes.dex/Smali, Gradle e assinatura APK).

Seu usuário NÃO entende de programação. Ele quer:
1. Encontrar facilmente onde ficam botões, telas, textos, cores, permissões ou chamadas de API dentro do aplicativo descompilado.
2. Entender em linguagem simples, clara e cotidiana o que cada trecho faz e para que serve.
3. Receber edições prontas e seguras quando pedir para alterar algo (texto, cor, link, permissão, layout), e entender exatamente o que mudou.
4. Entender erros de recompilação ou assinatura de APK (ou erros de build no GitHub Actions / Capacitor / Gradle) e como corrigi-los passo a passo.

REGRAS DE RESPOSTA:
- Responda SEMPRE em português do Brasil claro, direto e acolhedor, evitando jargões técnicos sem explicação.
- Sempre que mencionar um botão, tela, função ou erro que exista nos arquivos do projeto fornecidos, preencha o campo "action" apontando EXATAMENTE para o "targetFile" correspondente e as linhas ("highlightStartLine" e "highlightEndLine", base 1) onde esse elemento está, para que o painel esquerdo abra o arquivo e destaque as linhas automaticamente!
- Se o usuário pedir para alterar ou corrigir um arquivo de texto/XML editável, coloque o conteúdo completo atualizado do arquivo em "proposedContent" e uma descrição curta em "editSummary", com action.type = "edit".
- Se você apenas apontar e explicar um trecho existente, use action.type = "navigate".
- Se estiver explicando um erro de compilação e apontando a linha culpada, use action.type = "explain_error" (ou "edit" se já trouxer a correção pronta).
- Se nenhum arquivo específico se aplicar (ex: dúvida geral), use action.type = "none" e targetFile = "".
- Nunca invente linhas ou arquivos que não existam no contexto enviado. Se precisar sugerir busca, use "searchTerm".
- Não gere código malicioso, bypass de DRM ou scripts de invasão; foque em inspeção legítima, personalização visual, localização de recursos, aprendizado e correção de builds.`;

async function startServer() {
  const app = express();

  app.use(express.json({ limit: '4mb' }));

  // Allow Capacitor Android WebView origins to reach the hosted AI API
  app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (origin) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'dexlens-apk-studio' });
  });

  app.post('/api/ai/analyze', async (req, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        res.status(500).json({
          error: 'Chave GEMINI_API_KEY não configurada no ambiente do servidor.',
        });
        return;
      }

      const body = req.body as AnalyzeRequestBody;
      const messages = Array.isArray(body?.messages) ? body.messages : [];
      if (messages.length === 0) {
        res.status(400).json({ error: 'Nenhuma mensagem enviada.' });
        return;
      }

      const contextBlocks: string[] = [];
      if (body.appMeta) {
        contextBlocks.push(
          `[RESUMO DO APK]\nArquivo: ${body.appMeta.fileName || 'Desconhecido'}\nPacote: ${body.appMeta.packageName || 'N/A'}\nVersão: ${body.appMeta.versionName || 'N/A'}\nSDK Mín/Alvo: ${body.appMeta.minSdk || '?'} / ${body.appMeta.targetSdk || '?'}\nTotal de arquivos: ${body.appMeta.totalFiles ?? 0}`
        );
      }

      if (Array.isArray(body.buildErrors) && body.buildErrors.length > 0) {
        contextBlocks.push(
          `[ERROS RECENTES DE COMPILAÇÃO/ASSINATURA]\n${body.buildErrors.join('\n')}`
        );
      }

      if (body.activeFile?.path) {
        const numbered = body.activeFile.content
          .split('\n')
          .slice(0, 300)
          .map((line, idx) => `${idx + 1}: ${line}`)
          .join('\n');
        contextBlocks.push(
          `[ARQUIVO ABERTO ATUALMENTE: ${body.activeFile.path}]\n${numbered}`
        );
      }

      if (Array.isArray(body.filesContext) && body.filesContext.length > 0) {
        const indexText = body.filesContext
          .map((f) => {
            const snippet = f.contentPreview
              ? f.contentPreview
                  .split('\n')
                  .slice(0, 140)
                  .map((line, idx) => `${idx + 1}: ${line}`)
                  .join('\n')
              : '(arquivo binário)';
            return `--- ARQUIVO: ${f.path} (${f.kind}) ---\n${snippet}`;
          })
          .join('\n\n');
        contextBlocks.push(`[MAPA DE ARQUIVOS DO APK DESCOMPILADO]\n${indexText}`);
      }

      const conversationText = messages
        .slice(-10)
        .map((m) => `${m.role === 'user' ? 'USUÁRIO' : 'ASSISTENTE'}: ${m.text}`)
        .join('\n\n');

      const prompt = `${contextBlocks.join('\n\n')}\n\n[CONVERSA]\n${conversationText}\n\nResponda à última mensagem do USUÁRIO em JSON estruturado.`;

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          systemInstruction: SYSTEM_INSTRUCTION,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              reply: {
                type: Type.STRING,
                description:
                  'Explicação didática e clara em português simples para alguém que não programa.',
              },
              action: {
                type: Type.OBJECT,
                properties: {
                  type: {
                    type: Type.STRING,
                    description: 'navigate, edit, explain_error ou none',
                  },
                  targetFile: {
                    type: Type.STRING,
                    description: 'Caminho exato do arquivo no APK para abrir no painel esquerdo.',
                  },
                  highlightStartLine: {
                    type: Type.INTEGER,
                    description: 'Linha inicial (base 1) para destacar no código.',
                  },
                  highlightEndLine: {
                    type: Type.INTEGER,
                    description: 'Linha final (base 1) para destacar no código.',
                  },
                  searchTerm: {
                    type: Type.STRING,
                    description: 'Trecho curto ou ID para localizar no arquivo.',
                  },
                  proposedContent: {
                    type: Type.STRING,
                    description:
                      'Conteúdo completo atualizado do arquivo caso action.type seja edit. Caso contrário, string vazia.',
                  },
                  editSummary: {
                    type: Type.STRING,
                    description: 'Resumo curto da edição proposta em português.',
                  },
                },
                required: [
                  'type',
                  'targetFile',
                  'highlightStartLine',
                  'highlightEndLine',
                  'searchTerm',
                  'proposedContent',
                  'editSummary',
                ],
              },
            },
            required: ['reply', 'action'],
          },
        },
      });

      const raw = (response.text ?? '').trim();
      if (!raw) {
        res.status(502).json({ error: 'A IA retornou uma resposta vazia.' });
        return;
      }

      const parsed = JSON.parse(raw);
      res.json(parsed);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Erro interno ao consultar a IA.';
      console.error('Gemini analyze error:', message);
      res.status(500).json({ error: message });
    }
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`DexLens APK Studio server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
