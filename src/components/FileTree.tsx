import { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  FileCode2,
  FileImage,
  FileJson,
  FileText,
  Folder,
  FolderOpen,
  Search,
  X,
} from 'lucide-react';
import type { ApkVirtualFile } from '../lib/apkEngine';

interface TreeNode {
  name: string;
  path: string;
  isDir: boolean;
  children: TreeNode[];
  file?: ApkVirtualFile;
}

interface FileTreeProps {
  files: Record<string, ApkVirtualFile>;
  orderedPaths: string[];
  activeFilePath: string | null;
  onSelectFile: (path: string) => void;
  onClose?: () => void;
  className?: string;
}

function buildTree(
  orderedPaths: string[],
  files: Record<string, ApkVirtualFile>,
  query: string
): TreeNode[] {
  const root: TreeNode = { name: '', path: '', isDir: true, children: [] };
  const q = query.trim().toLowerCase();

  for (const fullPath of orderedPaths) {
    if (q && !fullPath.toLowerCase().includes(q)) {
      continue;
    }
    const parts = fullPath.split('/');
    let current = root;
    let runningPath = '';

    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      runningPath = runningPath ? `${runningPath}/${part}` : part;
      const isLast = i === parts.length - 1;

      let child = current.children.find((c) => c.name === part && c.isDir === !isLast);
      if (!child) {
        child = {
          name: part,
          path: runningPath,
          isDir: !isLast,
          children: [],
          file: isLast ? files[fullPath] : undefined,
        };
        current.children.push(child);
      }
      current = child;
    }
  }

  const sortNodes = (nodes: TreeNode[]) => {
    nodes.sort((a, b) => {
      if (a.isDir !== b.isDir) return a.isDir ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
    for (const n of nodes) {
      if (n.isDir) sortNodes(n.children);
    }
  };
  sortNodes(root.children);
  return root.children;
}

function FileIcon({ file }: { file?: ApkVirtualFile }) {
  if (!file) return <FileText className="w-3.5 h-3.5 text-slate-400 shrink-0" />;
  if (file.kind === 'xml') return <FileCode2 className="w-3.5 h-3.5 text-amber-400 shrink-0" />;
  if (file.kind === 'code' || file.kind === 'dex') {
    return <FileCode2 className="w-3.5 h-3.5 text-sky-400 shrink-0" />;
  }
  if (file.kind === 'image') return <FileImage className="w-3.5 h-3.5 text-emerald-400 shrink-0" />;
  if (file.name.endsWith('.json')) return <FileJson className="w-3.5 h-3.5 text-violet-400 shrink-0" />;
  return <FileText className="w-3.5 h-3.5 text-slate-400 shrink-0" />;
}

export function FileTree({
  files,
  orderedPaths,
  activeFilePath,
  onSelectFile,
  onClose,
  className = '',
}: FileTreeProps) {
  const [search, setSearch] = useState('');
  const [collapsedDirs, setCollapsedDirs] = useState<Record<string, boolean>>({});

  const tree = useMemo(
    () => buildTree(orderedPaths, files, search),
    [orderedPaths, files, search]
  );

  const toggleDir = (dirPath: string) => {
    setCollapsedDirs((prev) => ({ ...prev, [dirPath]: !prev[dirPath] }));
  };

  const renderNodes = (nodes: TreeNode[], depth: number) => {
    return nodes.map((node) => {
      if (node.isDir) {
        const isCollapsed = search.trim() ? false : !!collapsedDirs[node.path];
        return (
          <div key={`dir:${node.path}`}>
            <button
              type="button"
              onClick={() => toggleDir(node.path)}
              style={{ paddingLeft: `${depth * 12 + 10}px` }}
              className="w-full flex items-center gap-1.5 py-1.5 pr-2 text-left text-xs font-medium text-slate-300 hover:bg-slate-800/70 transition-colors"
            >
              {isCollapsed ? (
                <ChevronRight className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              )}
              {isCollapsed ? (
                <Folder className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              ) : (
                <FolderOpen className="w-3.5 h-3.5 text-sky-400/90 shrink-0" />
              )}
              <span className="truncate">{node.name}</span>
            </button>
            {!isCollapsed && <div>{renderNodes(node.children, depth + 1)}</div>}
          </div>
        );
      }

      const isActive = node.path === activeFilePath;
      const isModified = node.file ? node.file.content !== node.file.originalContent : false;

      return (
        <button
          key={`file:${node.path}`}
          type="button"
          onClick={() => onSelectFile(node.path)}
          style={{ paddingLeft: `${depth * 12 + 24}px` }}
          className={`w-full flex items-center justify-between gap-2 py-1.5 pr-2.5 text-left text-xs transition-colors ${
            isActive
              ? 'bg-sky-500/15 text-sky-200 font-medium'
              : 'text-slate-300 hover:bg-slate-800/60'
          }`}
        >
          <span className="flex items-center gap-1.5 min-w-0">
            <FileIcon file={node.file} />
            <span className="truncate">{node.name}</span>
          </span>
          {isModified && (
            <span
              title="Arquivo modificado"
              className="text-[11px] font-mono text-amber-400 shrink-0"
            >
              M
            </span>
          )}
        </button>
      );
    });
  };

  return (
    <aside
      className={`border-r border-slate-800 bg-slate-900 flex flex-col min-h-0 ${className}`}
    >
      <div className="p-2 border-b border-slate-800 flex items-center gap-1.5">
        <div className="relative flex-1 min-w-0">
          <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filtrar..."
            aria-label="Filtrar arquivos do APK"
            className="w-full bg-slate-950/90 border border-slate-800 rounded-md pl-7 pr-2 py-1 text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-sky-500/60"
          />
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar árvore de arquivos"
            className="p-1.5 text-slate-400 hover:text-slate-100 rounded-md hover:bg-slate-800 shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      <div className="flex-1 overflow-y-auto py-1">
        {tree.length === 0 ? (
          <p className="px-3 py-4 text-xs text-slate-500">Nenhum arquivo encontrado.</p>
        ) : (
          renderNodes(tree, 0)
        )}
      </div>
    </aside>
  );
}
