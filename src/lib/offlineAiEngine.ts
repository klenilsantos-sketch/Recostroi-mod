import type { ApkProject, ApkVirtualFile } from './apkEngine';

export type BuiltinAiModelId = 'instant-offline' | 'reverse-code-offline';

export interface BuiltinAiModelOption {
  id: BuiltinAiModelId;
  label: string;
  badge: string;
  description: string;
}

export const BUILTIN_AI_MODELS: BuiltinAiModelOption[] = [
  {
    id: 'instant-offline',
    label: 'IA 1 · Tutor Rápido UI & Recursos',
    badge: 'Pré-instalado · 0 MB',
    description:
      'Encontra botões, textos, cores, permissões, muda o nome do app e gera edições prontas em 1 clique.',
  },
  {
    id: 'reverse-code-offline',
    label: 'IA 2 · Especialista Smali, DEX & Assinatura',
    badge: 'Pré-instalado · 0 MB',
    description:
      'Faz análise profunda em classes.dex, .smali, URLs de API, assinatura original (META-INF) e erros de build.',
  },
];

export interface OfflineAiAction {
  type: 'navigate' | 'edit' | 'explain_error' | 'none';
  targetFile: string;
  highlightStartLine: number;
  highlightEndLine: number;
  searchTerm: string;
  proposedContent: string;
  editSummary: string;
}

export interface OfflineAiResponse {
  reply: string;
  action: OfflineAiAction;
  matchedSnippets: { filePath: string; startLine: number; endLine: number; preview: string }[];
}

const STOPWORDS = new Set([
  'o', 'a', 'os', 'as', 'um', 'uma', 'de', 'da', 'do', 'das', 'dos', 'em', 'no', 'na',
  'nos', 'nas', 'para', 'pra', 'por', 'com', 'sem', 'que', 'qual', 'quais', 'onde',
  'como', 'fica', 'ficam', 'esta', 'estao', 'faz', 'fazer', 'quero', 'mudar', 'alterar',
  'trocar', 'editar', 'me', 'mostre', 'mostrar', 'explica', 'explicar', 'isso', 'esse',
  'essa', 'este', 'esta', 'aqui', 'ali', 'la', 'eu', 'voce', 'aplicativo', 'app', 'apk',
  'codigo', 'arquivo', 'arquivos', 'linha', 'linhas', 'porfavor', 'favor', 'meu', 'minha',
]);

const SYNONYMS: Record<string, string[]> = {
  entrar: ['login', 'entrar', 'sign_in', 'signin', 'auth', 'autenticar', 'acessar'],
  login: ['login', 'entrar', 'sign_in', 'autenticar', 'usuario', 'senha'],
  senha: ['password', 'senha', 'esqueci', 'forgot'],
  comprar: ['comprar', 'buy', 'checkout', 'pedido', 'pagar', 'btn_comprar'],
  carrinho: ['carrinho', 'cart', 'cesta', 'sacola'],
  botao: ['button', 'btn', 'onclick', 'setonclicklistener', 'materialbutton', 'imagebutton'],
  cor: ['color', 'colors', 'backgroundtint', 'textcolor', 'background', 'tint', '#'],
  texto: ['text', 'string', 'strings', 'label', 'hint', 'title'],
  permissao: ['uses-permission', 'permission', 'camera', 'internet', 'storage', 'location'],
  permissoes: ['uses-permission', 'permission', 'camera', 'internet', 'storage'],
  tela: ['activity', 'layout', 'fragment', 'setcontentview'],
  telas: ['activity', 'layout', 'fragment'],
  api: ['http', 'https', 'baseurl', 'endpoint', 'url', 'api'],
  icone: ['ic_launcher', 'icon', 'mipmap', 'drawable'],
};

const COLOR_MAP_PT: Record<string, { hex: string; label: string }> = {
  verde: { hex: '#16A34A', label: 'verde' },
  azul: { hex: '#2563EB', label: 'azul' },
  vermelho: { hex: '#DC2626', label: 'vermelho' },
  laranja: { hex: '#EA580C', label: 'laranja' },
  roxo: { hex: '#7C3AED', label: 'roxo' },
  amarelo: { hex: '#CA8A04', label: 'amarelo' },
  preto: { hex: '#0F172A', label: 'preto' },
  branco: { hex: '#FFFFFF', label: 'branco' },
  cinza: { hex: '#475569', label: 'cinza' },
  rosa: { hex: '#DB2777', label: 'rosa' },
};

function normalizeText(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function extractSearchTerms(query: string): string[] {
  const norm = normalizeText(query).replace(/[^a-z0-9_#.]/g, ' ');
  const rawTokens = norm.split(/\s+/).filter((t) => t.length >= 2 && !STOPWORDS.has(t));
  const expanded = new Set<string>();

  for (const tok of rawTokens) {
    expanded.add(tok);
    const syns = SYNONYMS[tok];
    if (syns) {
      for (const s of syns) expanded.add(s);
    }
  }
  return Array.from(expanded);
}

function filePriorityBonus(path: string): number {
  if (path.startsWith('res/layout/')) return 4;
  if (path === 'AndroidManifest.xml') return 3.5;
  if (path.startsWith('res/values/')) return 3;
  if (path.startsWith('smali/')) return 2.5;
  if (path.endsWith('.dex')) return 2;
  if (path.startsWith('assets/')) return 2;
  return 1;
}

function expandBlockRange(lines: string[], hitIndex: number): { startLine: number; endLine: number } {
  let start = hitIndex;
  let end = hitIndex;

  // Walk upward to opening XML tag or Smali method
  for (let i = hitIndex; i >= Math.max(0, hitIndex - 12); i--) {
    const t = lines[i].trim();
    if (
      t.startsWith('<Button') ||
      t.startsWith('<TextView') ||
      t.startsWith('<EditText') ||
      t.startsWith('<ImageView') ||
      t.startsWith('<activity') ||
      t.startsWith('<uses-permission') ||
      t.startsWith('<string ') ||
      t.startsWith('<color ') ||
      t.startsWith('.method ')
    ) {
      start = i;
      break;
    }
  }

  // Walk downward to closing tag or method end
  for (let i = hitIndex; i <= Math.min(lines.length - 1, hitIndex + 12); i++) {
    const t = lines[i].trim();
    if (
      t.endsWith('/>') ||
      t.startsWith('</') ||
      t === '.end method' ||
      t.endsWith('</string>') ||
      t.endsWith('</color>')
    ) {
      end = i;
      break;
    }
    end = i;
  }

  return { startLine: start + 1, endLine: Math.max(start + 1, end + 1) };
}

export function searchApkSnippets(
  project: ApkProject,
  query: string,
  activeFilePath: string | null
): { filePath: string; startLine: number; endLine: number; score: number; preview: string }[] {
  const terms = extractSearchTerms(query);
  const results: {
    filePath: string;
    startLine: number;
    endLine: number;
    score: number;
    preview: string;
  }[] = [];

  for (const path of project.orderedPaths) {
    const file = project.files[path];
    if (!file || file.kind === 'image' || file.kind === 'binary') continue;

    const lines = file.content.split('\n');
    const bonus = filePriorityBonus(path) + (path === activeFilePath ? 1.2 : 0);

    let bestLineIdx = -1;
    let bestLineScore = 0;

    for (let i = 0; i < lines.length; i++) {
      const lineNorm = normalizeText(lines[i]);
      if (!lineNorm.trim()) continue;
      let score = 0;
      for (const term of terms) {
        if (lineNorm.includes(term)) {
          score += term.length >= 5 ? 3 : 2;
        }
      }
      if (score > bestLineScore) {
        bestLineScore = score;
        bestLineIdx = i;
      }
    }

    if (bestLineIdx >= 0 && bestLineScore > 0) {
      const range = expandBlockRange(lines, bestLineIdx);
      const preview = lines.slice(range.startLine - 1, range.endLine).join('\n');
      results.push({
        filePath: path,
        startLine: range.startLine,
        endLine: range.endLine,
        score: bestLineScore + bonus,
        preview,
      });
    }
  }

  return results.sort((a, b) => b.score - a.score).slice(0, 4);
}

function tryBuildOfflineColorOrTextEdit(
  project: ApkProject,
  query: string,
  topHits: { filePath: string; startLine: number; endLine: number; preview: string }[]
): OfflineAiResponse | null {
  const norm = normalizeText(query);
  const wantsEdit =
    norm.includes('mudar') ||
    norm.includes('mude') ||
    norm.includes('trocar') ||
    norm.includes('troque') ||
    norm.includes('alterar') ||
    norm.includes('altere') ||
    norm.includes('corrigir') ||
    norm.includes('colocar');

  if (!wantsEdit) return null;

  // 1) Color edit attempt
  const hexMatch = query.match(/#[0-9a-fA-F]{6,8}/);
  let targetColorHex = hexMatch?.[0].toUpperCase() || '';
  let targetColorLabel = targetColorHex;

  if (!targetColorHex) {
    for (const [ptWord, info] of Object.entries(COLOR_MAP_PT)) {
      if (norm.includes(ptWord)) {
        targetColorHex = info.hex;
        targetColorLabel = `${info.label} (${info.hex})`;
        break;
      }
    }
  }

  if (targetColorHex && (norm.includes('cor') || norm.includes('fundo') || hexMatch)) {
    // Check if the referenced layout button points to @color/...
    const layoutHit = topHits.find((h) => h.filePath.startsWith('res/layout/'));
    const colorRefMatch = layoutHit?.preview.match(/@color\/([a-zA-Z0-9_]+)/);
    const colorsFile = project.files['res/values/colors.xml'];

    if (colorRefMatch && colorsFile) {
      const colorName = colorRefMatch[1];
      const lines = colorsFile.content.split('\n');
      const idx = lines.findIndex((l) => l.includes(`name="${colorName}"`));
      if (idx >= 0) {
        const updatedLines = [...lines];
        updatedLines[idx] = updatedLines[idx].replace(/>[^<]+</, `>${targetColorHex}<`);
        return {
          reply: `Encontrei a cor usada por esse elemento em "res/values/colors.xml" (na variável "${colorName}", linha ${idx + 1}).\n\nPreparei a alteração pronta para mudar a cor para ${targetColorLabel}. Clique em "Aplicar edição sugerida" aqui embaixo e depois em "Recompilar e Assinar".`,
          action: {
            type: 'edit',
            targetFile: 'res/values/colors.xml',
            highlightStartLine: idx + 1,
            highlightEndLine: idx + 1,
            searchTerm: colorName,
            proposedContent: updatedLines.join('\n'),
            editSummary: `Altera a cor "${colorName}" para ${targetColorHex}`,
          },
          matchedSnippets: topHits,
        };
      }
    }
  }

  // 2) Text edit attempt (quoted replacement like "Acessar")
  const quotedMatch = query.match(/["“']([^"”']{2,60})["”']/) || query.match(/para\s+([A-Za-zÀ-ÿ0-9\s]{2,40})$/i);
  if (quotedMatch && (norm.includes('texto') || norm.includes('nome') || norm.includes('titulo'))) {
    const newText = quotedMatch[1].trim();
    const layoutHit = topHits.find((h) => h.filePath.startsWith('res/layout/'));
    const stringRefMatch = layoutHit?.preview.match(/@string\/([a-zA-Z0-9_]+)/);
    const stringsFile = project.files['res/values/strings.xml'];

    if (stringRefMatch && stringsFile) {
      const strName = stringRefMatch[1];
      const lines = stringsFile.content.split('\n');
      const idx = lines.findIndex((l) => l.includes(`name="${strName}"`));
      if (idx >= 0) {
        const updatedLines = [...lines];
        updatedLines[idx] = updatedLines[idx].replace(/>[^<]+</, `>${newText}<`);
        return {
          reply: `O texto desse elemento fica guardado em "res/values/strings.xml" na chave "${strName}" (linha ${idx + 1}).\n\nPreparei a edição para trocar o texto para "${newText}". Clique em "Aplicar edição sugerida" abaixo para aplicar.`,
          action: {
            type: 'edit',
            targetFile: 'res/values/strings.xml',
            highlightStartLine: idx + 1,
            highlightEndLine: idx + 1,
            searchTerm: strName,
            proposedContent: updatedLines.join('\n'),
            editSummary: `Altera o texto "${strName}" para "${newText}"`,
          },
          matchedSnippets: topHits,
        };
      }
    }
  }

  return null;
}

function summarizeFileInPortuguese(file: ApkVirtualFile): string {
  if (file.path === 'AndroidManifest.xml') {
    const pkg = file.content.match(/package="([^"]+)"/)?.[1] || 'desconhecido';
    const perms = Array.from(file.content.matchAll(/android:name="([^"]+permission[^"]+)"/g)).map((m) => m[1]);
    const acts = Array.from(file.content.matchAll(/<activity[^>]*android:name="([^"]+)"/g)).map((m) => m[1]);
    return `O arquivo "AndroidManifest.xml" é a ficha principal do aplicativo (${pkg}). Ele define as telas existentes (${acts.length > 0 ? acts.join(', ') : 'listadas no arquivo'}) e as permissões solicitadas ao Android (${perms.length > 0 ? perms.join(', ') : 'nenhuma listada'}).`;
  }
  if (file.path.startsWith('res/layout/')) {
    const buttons = Array.from(file.content.matchAll(/<Button[^>]*android:id="@\+id\/([^"]+)"/g)).map((m) => m[1]);
    const inputs = Array.from(file.content.matchAll(/<EditText[^>]*android:id="@\+id\/([^"]+)"/g)).map((m) => m[1]);
    return `Este arquivo (${file.path}) desenha o visual de uma tela do aplicativo.\n• Botões encontrados: ${buttons.length ? buttons.join(', ') : 'nenhum botão direto'}\n• Campos de digitação: ${inputs.length ? inputs.join(', ') : 'nenhum'}\n\nVocê pode clicar em "Editar" no topo para mudar textos, tamanhos ou referências de cores.`;
  }
  if (file.path === 'res/values/strings.xml') {
    return 'O arquivo "res/values/strings.xml" guarda os textos que aparecem na tela (títulos, nomes de botões, mensagens). Mudar um texto aqui altera o que aparece no botão ou tela correspondente sem quebrar a lógica do app.';
  }
  if (file.path === 'res/values/colors.xml') {
    return 'O arquivo "res/values/colors.xml" guarda a paleta de cores do aplicativo em formato hexadecimal (ex: #2563EB). Mudando uma cor aqui, todos os botões ou fundos ligados a ela mudam juntos.';
  }
  if (file.kind === 'code' || file.kind === 'dex') {
    return `Este arquivo (${file.path}) contém a lógica interna de programação (código Dalvik/Smali). Ele conecta os cliques dos botões da tela às ações reais do aplicativo, como abrir outra tela ou enviar dados.`;
  }
  return `O arquivo "${file.path}" faz parte dos recursos internos do pacote (${file.kind.toUpperCase()}, ${(file.sizeBytes / 1024).toFixed(1)} KB).`;
}

export function runOfflineStaticAnalysis(
  project: ApkProject,
  query: string,
  activeFilePath: string | null,
  buildErrors: string[] = [],
  aiModelId: string = 'instant-offline'
): OfflineAiResponse {
  const norm = normalizeText(query);
  const topHits = searchApkSnippets(project, query, activeFilePath);
  const isReverseSpecialist = aiModelId === 'reverse-code-offline';

  // Check for build error explanation requests
  if ((norm.includes('erro') || norm.includes('falha') || norm.includes('compil')) && buildErrors.length > 0) {
    const firstErr = buildErrors[0];
    const fileMatch = firstErr.match(/em\s+([^\s(]+)/);
    const lineMatch = firstErr.match(/linha\s+(\d+)/);
    const errFile = fileMatch?.[1] || activeFilePath || 'AndroidManifest.xml';
    const errLine = lineMatch ? Number(lineMatch[1]) : 1;

    return {
      reply: `O erro encontrado foi:\n"${firstErr}"\n\nEm arquivos XML do Android, isso acontece quase sempre quando falta fechar uma tag (como </Button> ou />), falta uma aspa dupla (") ou há um caractere "<" solto.\n\nAbri o arquivo "${errFile}" na linha ${errLine} aqui ao lado para você conferir e corrigir antes de clicar em "Compilar".`,
      action: {
        type: 'explain_error',
        targetFile: errFile,
        highlightStartLine: errLine,
        highlightEndLine: errLine + 2,
        searchTerm: '',
        proposedContent: '',
        editSummary: '',
      },
      matchedSnippets: topHits,
    };
  }

  // Check if user asked about signature / certificate
  if (norm.includes('assinatura') || norm.includes('certificado') || norm.includes('meta-inf')) {
    const sig = project.meta.originalSignature;
    const certFiles = project.orderedPaths.filter((p) => p.startsWith('META-INF/'));
    const target = certFiles[0] || 'AndroidManifest.xml';
    return {
      reply: sig
        ? `Identifiquei a assinatura original deste APK:\n• Arquivo: ${sig.certFile || 'META-INF'}\n• Titular: ${sig.subject || 'Certificado original do APK'}\n• SHA-256: ${sig.sha256 || 'Calculado no pacote'}\n\nPara trocar a assinatura ou refazer usando os dados do próprio app, clique em "Compilar" no topo e escolha o modo de assinatura desejado antes de gerar o APK.`
        : 'Este projeto ainda não possui bloco META-INF assinado ou usa assinatura de exemplo. Ao clicar em "Compilar", você pode escolher gerar uma nova assinatura personalizada ou usar a chave padrão.',
      action: {
        type: 'navigate',
        targetFile: target,
        highlightStartLine: 1,
        highlightEndLine: 10,
        searchTerm: 'SHA-256',
        proposedContent: '',
        editSummary: '',
      },
      matchedSnippets: topHits,
    };
  }

  // Check if user wants to rename the app directly via chat
  if ((norm.includes('nome') && (norm.includes('app') || norm.includes('aplicativo'))) &&
      (norm.includes('mudar') || norm.includes('mude') || norm.includes('trocar') || norm.includes('alterar'))) {
    const quoted = query.match(/["“']([^"”']{2,50})["”']/) || query.match(/para\s+([A-Za-zÀ-ÿ0-9\s._-]{2,40})$/i);
    const stringsFile = project.files['res/values/strings.xml'];
    if (quoted && stringsFile) {
      const nextName = quoted[1].trim();
      const lines = stringsFile.content.split('\n');
      const idx = lines.findIndex((l) => l.includes('name="app_name"'));
      if (idx >= 0) {
        const updated = [...lines];
        updated[idx] = updated[idx].replace(/>[^<]+</, `>${nextName}<`);
        return {
          reply: `Encontrei o nome atual do aplicativo em "res/values/strings.xml" (linha ${idx + 1}).\nPreparei a alteração para mudar o nome para "${nextName}". Clique em "Aplicar edição" abaixo (ou altere também na tela "Compilar" antes de gerar o APK).`,
          action: {
            type: 'edit',
            targetFile: 'res/values/strings.xml',
            highlightStartLine: idx + 1,
            highlightEndLine: idx + 1,
            searchTerm: 'app_name',
            proposedContent: updated.join('\n'),
            editSummary: `Altera o nome do aplicativo para "${nextName}"`,
          },
          matchedSnippets: topHits,
        };
      }
    }
  }

  // Check if user asked for folder structure overview
  if (norm.includes('pasta') || norm.includes('estrutura') || norm.includes('organizado')) {
    const xmlCount = project.orderedPaths.filter((p) => p.endsWith('.xml')).length;
    const codeCount = project.orderedPaths.filter((p) => p.endsWith('.smali') || p.endsWith('.dex')).length;
    const imgCount = project.orderedPaths.filter((p) => project.files[p]?.kind === 'image').length;

    return {
      reply: `Este APK (${project.meta.packageName}) está dividido assim:\n• AndroidManifest.xml: identidade do app, nome, telas e permissões\n• res/layout/ e res/values/: visual das telas, textos e cores (${xmlCount} arquivos XML)\n• smali/ e classes.dex: comportamento e lógica dos cliques (${codeCount} arquivos)\n• res/drawable e mipmap: ícones e imagens (${imgCount} arquivos)\n\nAbri o "AndroidManifest.xml" ao lado para você começar a explorar.`,
      action: {
        type: 'navigate',
        targetFile: project.files['AndroidManifest.xml'] ? 'AndroidManifest.xml' : project.orderedPaths[0] || '',
        highlightStartLine: 1,
        highlightEndLine: 12,
        searchTerm: 'package',
        proposedContent: '',
        editSummary: '',
      },
      matchedSnippets: topHits,
    };
  }

  // Check if user asked for permissions
  if (norm.includes('permiss')) {
    const perms = project.meta.permissions;
    const manifest = project.files['AndroidManifest.xml'];
    const permLine = manifest
      ? manifest.content.split('\n').findIndex((l) => l.includes('uses-permission')) + 1
      : 1;
    return {
      reply:
        perms.length > 0
          ? `Este aplicativo declara ${perms.length} permissão(ões) no AndroidManifest.xml:\n${perms.map((p) => `• ${p}`).join('\n')}\n\nDestaquei essas linhas no arquivo ao lado.`
          : 'Não encontrei tags <uses-permission> no AndroidManifest.xml deste pacote.',
      action: {
        type: 'navigate',
        targetFile: manifest ? 'AndroidManifest.xml' : '',
        highlightStartLine: Math.max(1, permLine),
        highlightEndLine: Math.max(1, permLine + Math.max(0, perms.length - 1)),
        searchTerm: 'uses-permission',
        proposedContent: '',
        editSummary: '',
      },
      matchedSnippets: topHits,
    };
  }

  // Try direct edit suggestion first if user requested a change
  const editSuggestion = tryBuildOfflineColorOrTextEdit(project, query, topHits);
  if (editSuggestion) {
    return editSuggestion;
  }

  // If user asked to explain the currently open file
  if (
    activeFilePath &&
    project.files[activeFilePath] &&
    (norm.includes('este arquivo') || norm.includes('esse arquivo') || norm.includes(normalizeText(activeFilePath)))
  ) {
    const file = project.files[activeFilePath];
    return {
      reply: summarizeFileInPortuguese(file),
      action: {
        type: 'navigate',
        targetFile: file.path,
        highlightStartLine: 1,
        highlightEndLine: Math.min(12, file.content.split('\n').length),
        searchTerm: '',
        proposedContent: '',
        editSummary: '',
      },
      matchedSnippets: topHits,
    };
  }

  // Best code/UI element hit across the APK
  if (topHits.length > 0) {
    const smaliPreferred = isReverseSpecialist
      ? topHits.find((h) => h.filePath.endsWith('.smali') || h.filePath.endsWith('.dex'))
      : undefined;
    const best = smaliPreferred || topHits[0];
    const idMatch = best.preview.match(/android:id="@\+id\/([^"]+)"/);
    const textMatch = best.preview.match(/android:text="([^"]+)"/);
    const smaliHit = topHits.find((h) => h.filePath.endsWith('.smali') || h.filePath.endsWith('.dex'));
    const urlMatch = best.preview.match(/https?:\/\/[^\s"'<>]+/);

    const details: string[] = [
      `${isReverseSpecialist ? '[Análise Smali/DEX] ' : ''}Encontrei o trecho correspondente em "${best.filePath}" (linhas ${best.startLine} a ${best.endLine}) e abri destacado ao lado.`,
    ];

    if (idMatch) {
      details.push(`• Identificador do elemento: "${idMatch[1]}"`);
    }
    if (textMatch) {
      details.push(`• Texto exibido: "${textMatch[1]}" (se começar com @string/, o texto real fica em res/values/strings.xml)`);
    }
    if (urlMatch) {
      details.push(`• Endereço/API encontrado no código: ${urlMatch[0]}`);
    }
    if (smaliHit && smaliHit.filePath !== best.filePath) {
      details.push(
        `• Ligação na lógica interna em "${smaliHit.filePath}" (linhas ${smaliHit.startLine}–${smaliHit.endLine}).`
      );
    }

    details.push(
      'Se quiser editar texto, cor ou nome do app, peça aqui (ex: "Mude a cor desse botão para verde") ou clique em "Editar" no painel de código.'
    );

    return {
      reply: details.join('\n\n'),
      action: {
        type: 'navigate',
        targetFile: best.filePath,
        highlightStartLine: best.startLine,
        highlightEndLine: best.endLine,
        searchTerm: idMatch?.[1] || '',
        proposedContent: '',
        editSummary: '',
      },
      matchedSnippets: topHits,
    };
  }

  return {
    reply:
      'Não encontrei exatamente esse termo nos arquivos de texto deste APK. Tente citar uma palavra que apareça na tela (como "entrar", "comprar", "senha", "cor", "assinatura", "permissões") ou selecione um arquivo na árvore e clique em "Explicar arquivo".',
    action: {
      type: 'none',
      targetFile: '',
      highlightStartLine: 0,
      highlightEndLine: 0,
      searchTerm: '',
      proposedContent: '',
      editSummary: '',
    },
    matchedSnippets: [],
  };
}
