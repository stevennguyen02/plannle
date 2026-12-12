import React, { useState } from 'react';
import {
  ChevronRight,
  ChevronDown,
  Folder,
  FolderOpen,
  FolderPlus,
  Plus,
  Pencil,
  Trash2,
  Check,
  X,
} from 'lucide-react';
import type { LevelTreeNode } from '../../shared/types';

interface LevelTreeSidebarProps {
  tree: LevelTreeNode[];
  selectedRelPath: string | null;
  onSelectLevel: (relPath: string) => void;
  onCreateLevel: (parentRelPath: string, name: string) => Promise<void>;
  onRenameLevel: (relPath: string, newName: string) => Promise<void>;
  onDeleteLevel: (relPath: string) => Promise<void>;
}

export const LevelTreeSidebar: React.FC<LevelTreeSidebarProps> = ({
  tree,
  selectedRelPath,
  onSelectLevel,
  onCreateLevel,
  onRenameLevel,
  onDeleteLevel,
}) => {
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [creatingUnder, setCreatingUnder] = useState<string | null>(null);
  const [newLevelName, setNewLevelName] = useState('');
  const [renamingPath, setRenamingPath] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');

  const toggleExpand = (relPath: string) => {
    setExpanded((prev) => ({ ...prev, [relPath]: !(prev[relPath] ?? true) }));
  };

  const startCreate = (parentRelPath: string) => {
    setCreatingUnder(parentRelPath);
    setNewLevelName('');
    if (parentRelPath) {
      setExpanded((prev) => ({ ...prev, [parentRelPath]: true }));
    }
  };

  const commitCreate = async () => {
    if (creatingUnder === null) return;
    const trimmed = newLevelName.trim();
    if (trimmed) {
      await onCreateLevel(creatingUnder, trimmed);
    }
    setCreatingUnder(null);
    setNewLevelName('');
  };

  const startRename = (node: LevelTreeNode) => {
    setRenamingPath(node.relPath);
    setRenameValue(node.name);
  };

  const commitRename = async () => {
    if (!renamingPath) return;
    const trimmed = renameValue.trim();
    if (trimmed) {
      await onRenameLevel(renamingPath, trimmed);
    }
    setRenamingPath(null);
    setRenameValue('');
  };

  const renderNode = (node: LevelTreeNode, depth: number) => {
    const isSelected = selectedRelPath === node.relPath;
    const isExpanded = expanded[node.relPath] ?? true;
    const hasChildren = node.children.length > 0;
    const isRenaming = renamingPath === node.relPath;

    return (
      <div key={node.relPath}>
        <div
          className={`group flex items-center gap-1.5 py-1.5 pr-2 rounded-lg text-xs cursor-pointer transition-colors ${
            isSelected
              ? 'bg-sky-500/15 text-sky-200 border border-sky-500/30'
              : 'text-zinc-300 hover:bg-zinc-800/70 border border-transparent'
          }`}
          style={{ paddingLeft: `${depth * 14 + 8}px` }}
          onClick={() => onSelectLevel(node.relPath)}
        >
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              toggleExpand(node.relPath);
            }}
            className="w-4 h-4 flex items-center justify-center text-zinc-500 hover:text-zinc-200 shrink-0"
          >
            {hasChildren ? (
              isExpanded ? (
                <ChevronDown className="w-3.5 h-3.5" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5" />
              )
            ) : (
              <span className="w-3.5" />
            )}
          </button>

          {isExpanded && hasChildren ? (
            <FolderOpen className="w-3.5 h-3.5 text-sky-400 shrink-0" />
          ) : (
            <Folder className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
          )}

          {isRenaming ? (
            <div
              className="flex-1 flex items-center gap-1"
              onClick={(e) => e.stopPropagation()}
            >
              <input
                autoFocus
                value={renameValue}
                onChange={(e) => setRenameValue(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') commitRename();
                  if (e.key === 'Escape') setRenamingPath(null);
                }}
                className="flex-1 min-w-0 bg-zinc-950 border border-sky-500 rounded px-1.5 py-0.5 text-xs text-zinc-100 focus:outline-none"
              />
              <button
                type="button"
                onClick={commitRename}
                className="p-0.5 text-emerald-400 hover:text-emerald-300"
              >
                <Check className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setRenamingPath(null)}
                className="p-0.5 text-zinc-500 hover:text-zinc-300"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <>
              <span className="flex-1 truncate font-medium">{node.name}</span>
              <div className="hidden group-hover:flex items-center gap-0.5 shrink-0">
                <button
                  type="button"
                  title="New sub-level inside this folder"
                  onClick={(e) => {
                    e.stopPropagation();
                    startCreate(node.relPath);
                  }}
                  className="p-1 rounded hover:bg-zinc-700 text-zinc-400 hover:text-sky-300"
                >
                  <FolderPlus className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  title="Rename level"
                  onClick={(e) => {
                    e.stopPropagation();
                    startRename(node);
                  }}
                  className="p-1 rounded hover:bg-zinc-700 text-zinc-400 hover:text-zinc-100"
                >
                  <Pencil className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  title="Delete level"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (
                      window.confirm(
                        `Delete level "${node.name}" and everything inside it?`,
                      )
                    ) {
                      onDeleteLevel(node.relPath);
                    }
                  }}
                  className="p-1 rounded hover:bg-zinc-700 text-zinc-400 hover:text-rose-400"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            </>
          )}
        </div>

        {creatingUnder === node.relPath && (
          <div
            className="flex items-center gap-1 py-1 pr-2"
            style={{ paddingLeft: `${(depth + 1) * 14 + 26}px` }}
          >
            <input
              autoFocus
              value={newLevelName}
              onChange={(e) => setNewLevelName(e.target.value)}
              placeholder="Sub-level name…"
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitCreate();
                if (e.key === 'Escape') setCreatingUnder(null);
              }}
              className="flex-1 min-w-0 bg-zinc-950 border border-sky-500 rounded px-2 py-1 text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none"
            />
            <button
              type="button"
              onClick={commitCreate}
              className="p-1 text-emerald-400 hover:text-emerald-300"
            >
              <Check className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setCreatingUnder(null)}
              className="p-1 text-zinc-500 hover:text-zinc-300"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {isExpanded &&
          node.children.map((child) => renderNode(child, depth + 1))}
      </div>
    );
  };

  return (
    <aside className="w-60 shrink-0 border-r border-zinc-800/80 bg-zinc-900/40 flex flex-col">
      <div className="px-3 py-2.5 border-b border-zinc-800/80 flex items-center justify-between">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
          Level Tree
        </span>
        <button
          type="button"
          onClick={() => startCreate('')}
          title="New top-level folder"
          className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-[11px] font-medium transition-colors cursor-pointer"
        >
          <Plus className="w-3 h-3" />
          New
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-2 space-y-0.5">
        {creatingUnder === '' && (
          <div className="flex items-center gap-1 px-2 py-1">
            <input
              autoFocus
              value={newLevelName}
              onChange={(e) => setNewLevelName(e.target.value)}
              placeholder="Level name…"
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitCreate();
                if (e.key === 'Escape') setCreatingUnder(null);
              }}
              className="flex-1 min-w-0 bg-zinc-950 border border-sky-500 rounded px-2 py-1 text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none"
            />
            <button
              type="button"
              onClick={commitCreate}
              className="p-1 text-emerald-400 hover:text-emerald-300"
            >
              <Check className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setCreatingUnder(null)}
              className="p-1 text-zinc-500 hover:text-zinc-300"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {tree.length === 0 && creatingUnder === null ? (
          <div className="text-center py-10 px-4 text-xs text-zinc-500">
            No levels yet. Click <span className="text-zinc-300">New</span> to
            create your first level folder.
          </div>
        ) : (
          tree.map((node) => renderNode(node, 0))
        )}
      </div>
    </aside>
  );
};
