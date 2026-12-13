import React, { useEffect, useState, useCallback } from 'react';
import {
  Layers,
  Sun,
  Music,
  Layout,
  FolderOpen,
  ExternalLink,
  Map,
  Box,
} from 'lucide-react';
import type {
  LevelMeta,
  LevelTreeNode,
  LoadedLevel,
  PoiData,
  ProjectSummary,
  RecentProject,
  StickyNoteData,
} from '../shared/types';
import { ProjectLauncher } from './components/ProjectLauncher';
import { LevelTreeSidebar } from './components/LevelTreeSidebar';
import { FloorPlan2D } from './components/FloorPlan2D';
import { Walkthrough3D } from './components/Walkthrough3D';
import { LightStudio3D } from './components/LightStudio3D';
import { DawStudio } from './components/DawStudio';
import { SettingsCogButton } from './components/SettingsCogButton';
import { StudioStub, type StudioTab } from './components/StudioStub';

function findFirstLevel(nodes: LevelTreeNode[]): string | null {
  for (const n of nodes) {
    if (n.hasLevelData) return n.relPath;
    const child = findFirstLevel(n.children);
    if (child) return child;
  }
  return nodes[0]?.relPath ?? null;
}

export default function App() {
  const [project, setProject] = useState<ProjectSummary | null>(null);
  const [recentProjects, setRecentProjects] = useState<RecentProject[]>([]);
  const [studio, setStudio] = useState<StudioTab>('levels');
  const [levelView, setLevelView] = useState<'2d' | '3d'>('2d');

  const [levelTree, setLevelTree] = useState<LevelTreeNode[]>([]);
  const [selectedLevelPath, setSelectedLevelPath] = useState<string | null>(
    null,
  );
  const [loadedLevel, setLoadedLevel] = useState<LoadedLevel | null>(null);

  const refreshRecent = useCallback(async () => {
    const list = await window.plannle.getRecentProjects();
    setRecentProjects(list);
  }, []);

  const refreshTreeAndSelect = useCallback(
    async (preferredRelPath?: string | null) => {
      const tree = await window.plannle.getLevelTree();
      setLevelTree(tree);
      const nextPath = preferredRelPath ?? findFirstLevel(tree);
      setSelectedLevelPath(nextPath);
      if (nextPath) {
        const lvl = await window.plannle.loadLevel(nextPath);
        setLoadedLevel(lvl);
      } else {
        setLoadedLevel(null);
      }
    },
    [],
  );

  useEffect(() => {
    refreshRecent();
    window.plannle.getCurrentProject().then((curr) => {
      if (curr) {
        setProject(curr);
        refreshTreeAndSelect();
      }
    });
  }, [refreshRecent, refreshTreeAndSelect]);

  const handleCreateProject = async (name: string) => {
    const created = await window.plannle.createProject(name);
    if (created) {
      setProject(created);
      setStudio('levels');
      setLevelView('2d');
      await refreshRecent();
      await refreshTreeAndSelect();
    }
  };

  const handleOpenProject = async (dirPath?: string) => {
    const opened = await window.plannle.openProject(dirPath);
    if (opened) {
      setProject(opened);
      setStudio('levels');
      setLevelView('2d');
      await refreshRecent();
      await refreshTreeAndSelect();
    }
  };

  const handleSelectLevel = async (relPath: string) => {
    setSelectedLevelPath(relPath);
    const lvl = await window.plannle.loadLevel(relPath);
    setLoadedLevel(lvl);
  };

  const handleCreateLevel = async (parentRelPath: string, name: string) => {
    const node = await window.plannle.createLevel(parentRelPath, name);
    await refreshTreeAndSelect(node.relPath);
    setLevelView('2d');
  };

  const handleRenameLevel = async (relPath: string, newName: string) => {
    const updated = await window.plannle.renameLevel(relPath, newName);
    const nextSel =
      selectedLevelPath === relPath ? updated.relPath : selectedLevelPath;
    await refreshTreeAndSelect(nextSel);
  };

  const handleDeleteLevel = async (relPath: string) => {
    await window.plannle.deleteLevel(relPath);
    const nextSel = selectedLevelPath === relPath ? null : selectedLevelPath;
    await refreshTreeAndSelect(nextSel);
  };

  const handleSaveMeta = async (meta: LevelMeta) => {
    if (!selectedLevelPath) return;
    const saved = await window.plannle.saveLevelMeta(selectedLevelPath, meta);
    setLoadedLevel((prev) => (prev ? { ...prev, meta: saved } : prev));
  };

  const handleSavePoi = async (
    poi: Omit<PoiData, 'imageUrls'>,
  ): Promise<PoiData> => {
    if (!selectedLevelPath) throw new Error('No level selected');
    const saved = await window.plannle.savePoi(selectedLevelPath, poi);
    setLoadedLevel((prev) => {
      if (!prev) return prev;
      const exists = prev.pois.some((p) => p.id === saved.id);
      return {
        ...prev,
        pois: exists
          ? prev.pois.map((p) => (p.id === saved.id ? saved : p))
          : [...prev.pois, saved],
      };
    });
    return saved;
  };

  const handleDeletePoi = async (poiId: string) => {
    if (!selectedLevelPath) return;
    await window.plannle.deletePoi(selectedLevelPath, poiId);
    setLoadedLevel((prev) =>
      prev ? { ...prev, pois: prev.pois.filter((p) => p.id !== poiId) } : prev,
    );
  };

  const handleAttachPoiImages = async (poiId: string) => {
    if (!selectedLevelPath) return;
    const updated = await window.plannle.attachImagesToPoi(
      selectedLevelPath,
      poiId,
    );
    if (!updated) return;
    setLoadedLevel((prev) =>
      prev
        ? {
            ...prev,
            pois: prev.pois.map((p) => (p.id === updated.id ? updated : p)),
          }
        : prev,
    );
  };

  const handleRemovePoiImage = async (poiId: string, filename: string) => {
    if (!selectedLevelPath) return;
    const updated = await window.plannle.removeImageFromPoi(
      selectedLevelPath,
      poiId,
      filename,
    );
    setLoadedLevel((prev) =>
      prev
        ? {
            ...prev,
            pois: prev.pois.map((p) => (p.id === updated.id ? updated : p)),
          }
        : prev,
    );
  };

  const handleSaveSticky = async (
    sticky: Omit<StickyNoteData, 'imageUrls'>,
  ): Promise<StickyNoteData> => {
    if (!selectedLevelPath) throw new Error('No level selected');
    const saved = await window.plannle.saveSticky(selectedLevelPath, sticky);
    setLoadedLevel((prev) => {
      if (!prev) return prev;
      const exists = prev.stickies.some((s) => s.id === saved.id);
      return {
        ...prev,
        stickies: exists
          ? prev.stickies.map((s) => (s.id === saved.id ? saved : s))
          : [...prev.stickies, saved],
      };
    });
    return saved;
  };

  const handleDeleteSticky = async (stickyId: string) => {
    if (!selectedLevelPath) return;
    await window.plannle.deleteSticky(selectedLevelPath, stickyId);
    setLoadedLevel((prev) =>
      prev
        ? {
            ...prev,
            stickies: prev.stickies.filter((s) => s.id !== stickyId),
          }
        : prev,
    );
  };

  const handleAttachStickyImages = async (stickyId: string) => {
    if (!selectedLevelPath) return;
    const updated = await window.plannle.attachImagesToSticky(
      selectedLevelPath,
      stickyId,
    );
    if (!updated) return;
    setLoadedLevel((prev) =>
      prev
        ? {
            ...prev,
            stickies: prev.stickies.map((s) =>
              s.id === updated.id ? updated : s,
            ),
          }
        : prev,
    );
  };

  const handleRemoveStickyImage = async (
    stickyId: string,
    filename: string,
  ) => {
    if (!selectedLevelPath) return;
    const updated = await window.plannle.removeImageFromSticky(
      selectedLevelPath,
      stickyId,
      filename,
    );
    setLoadedLevel((prev) =>
      prev
        ? {
            ...prev,
            stickies: prev.stickies.map((s) =>
              s.id === updated.id ? updated : s,
            ),
          }
        : prev,
    );
  };

  if (!project) {
    return (
      <ProjectLauncher
        recentProjects={recentProjects}
        onCreateProject={handleCreateProject}
        onOpenProject={handleOpenProject}
      />
    );
  }

  return (
    <div className="h-full w-full flex flex-col bg-zinc-950 text-zinc-100 overflow-hidden">
      {/* Top Studio Bar */}
      <header className="h-12 shrink-0 border-b border-zinc-800/80 bg-zinc-900/70 titlebar-drag flex items-center justify-between pl-20 pr-3">
        {/* Left: Project badge */}
        <div className="flex items-center gap-2 titlebar-no-drag min-w-0">
          <span className="text-sm font-bold tracking-tight text-white truncate max-w-[200px]">
            {project.meta.name}
          </span>
          <button
            type="button"
            onClick={() => window.plannle.revealInFinder()}
            title="Reveal pseudo-project folder on disk"
            className="p-1.5 rounded-md text-zinc-400 hover:text-sky-300 hover:bg-zinc-800 cursor-pointer transition-colors"
          >
            <ExternalLink className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setProject(null)}
            title="Switch or create project"
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 cursor-pointer transition-colors"
          >
            <FolderOpen className="w-3.5 h-3.5" />
            Projects
          </button>
        </div>

        {/* Center: Studio Switcher */}
        <nav className="flex items-center gap-1 bg-zinc-950/90 p-1 rounded-xl border border-zinc-800 titlebar-no-drag">
          {(
            [
              { id: 'levels', label: 'Levels', icon: Layers },
              { id: 'lighting', label: 'Light Studio', icon: Sun },
              { id: 'daw', label: 'DAW', icon: Music },
              { id: 'ui', label: 'UI Studio', icon: Layout },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = studio === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStudio(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
                  active
                    ? 'bg-zinc-800 text-white shadow-sm'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <Icon
                  className={`w-3.5 h-3.5 ${active ? 'text-sky-400' : ''}`}
                />
                {tab.label}
              </button>
            );
          })}
        </nav>

        {/* Right: 2D / 3D Quick Toggle when in Levels */}
        <div className="flex items-center gap-2 titlebar-no-drag w-44 justify-end">
          {studio === 'levels' && loadedLevel && (
            <div className="flex bg-zinc-950 p-0.5 rounded-lg border border-zinc-800">
              <button
                type="button"
                onClick={() => setLevelView('2d')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                  levelView === '2d'
                    ? 'bg-zinc-800 text-white'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <Map className="w-3.5 h-3.5" />
                2D
              </button>
              <button
                type="button"
                onClick={() => setLevelView('3d')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                  levelView === '3d'
                    ? 'bg-sky-500 text-zinc-950 font-semibold'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <Box className="w-3.5 h-3.5" />
                3D
              </button>
            </div>
          )}
          <SettingsCogButton />
        </div>
      </header>

      {/* Main Workspace */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {studio === 'levels' ? (
          <>
            {levelView === '2d' && (
              <LevelTreeSidebar
                tree={levelTree}
                selectedRelPath={selectedLevelPath}
                onSelectLevel={handleSelectLevel}
                onCreateLevel={handleCreateLevel}
                onRenameLevel={handleRenameLevel}
                onDeleteLevel={handleDeleteLevel}
              />
            )}

            {loadedLevel ? (
              levelView === '2d' ? (
                <FloorPlan2D
                  level={loadedLevel}
                  onSaveMeta={handleSaveMeta}
                  onSavePoi={handleSavePoi}
                  onDeletePoi={handleDeletePoi}
                  onAttachPoiImages={handleAttachPoiImages}
                  onRemovePoiImage={handleRemovePoiImage}
                  onSaveSticky={handleSaveSticky}
                  onDeleteSticky={handleDeleteSticky}
                  onAttachStickyImages={handleAttachStickyImages}
                  onRemoveStickyImage={handleRemoveStickyImage}
                />
              ) : (
                <Walkthrough3D
                  level={loadedLevel}
                  onSavePoi={handleSavePoi}
                  onDeletePoi={handleDeletePoi}
                  onAttachPoiImages={handleAttachPoiImages}
                  onRemovePoiImage={handleRemovePoiImage}
                  onSaveSticky={handleSaveSticky}
                  onDeleteSticky={handleDeleteSticky}
                  onAttachStickyImages={handleAttachStickyImages}
                  onRemoveStickyImage={handleRemoveStickyImage}
                />
              )
            ) : (
              <div className="flex-1 flex items-center justify-center text-sm text-zinc-500">
                Select or create a level folder from the Level Tree to begin.
              </div>
            )}
          </>
        ) : studio === 'lighting' ? (
          <LightStudio3D levelTree={levelTree} />
        ) : studio === 'daw' ? (
          <DawStudio />
        ) : (
          <StudioStub studio={studio} />
        )}
      </div>
    </div>
  );
}
