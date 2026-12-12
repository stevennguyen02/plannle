import React, { useState } from 'react';
import { FolderPlus, FolderOpen, Clock, Layers } from 'lucide-react';
import type { RecentProject } from '../../shared/types';

interface ProjectLauncherProps {
  recentProjects: RecentProject[];
  onCreateProject: (name: string) => Promise<void>;
  onOpenProject: (dirPath?: string) => Promise<void>;
}

export const ProjectLauncher: React.FC<ProjectLauncherProps> = ({
  recentProjects,
  onCreateProject,
  onOpenProject,
}) => {
  const [projectName, setProjectName] = useState('');
  const [busy, setBusy] = useState(false);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!projectName.trim() || busy) return;
    setBusy(true);
    try {
      await onCreateProject(projectName.trim());
    } finally {
      setBusy(false);
    }
  };

  const handleOpen = async (dirPath?: string) => {
    if (busy) return;
    setBusy(true);
    try {
      await onOpenProject(dirPath);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="h-full w-full flex flex-col bg-zinc-950 text-zinc-100 overflow-hidden">
      <div className="h-11 titlebar-drag shrink-0 border-b border-zinc-900 flex items-center justify-center">
        <span className="text-xs font-medium tracking-widest uppercase text-zinc-500">
          Plannle
        </span>
      </div>

      <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-5">
        {/* Left: Create / Open Pane */}
        <div className="md:col-span-3 bg-zinc-950 p-10 md:p-16 flex flex-col justify-center">
          <div className="w-full max-w-md mx-auto space-y-8">
            <h1 className="text-4xl font-bold tracking-tight text-white">
              Plannle
            </h1>

            <form onSubmit={handleCreate} className="space-y-3">
              <label className="block text-xs font-medium text-zinc-400 uppercase tracking-wider">
                New Project
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={projectName}
                  onChange={(e) => setProjectName(e.target.value)}
                  placeholder="Project name"
                  className="flex-1 bg-zinc-900 border border-zinc-800 rounded-lg px-3.5 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-sky-500 transition-colors"
                />
                <button
                  type="submit"
                  disabled={!projectName.trim() || busy}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-sky-500 hover:bg-sky-400 disabled:opacity-40 disabled:cursor-not-allowed text-zinc-950 font-semibold text-sm transition-colors cursor-pointer"
                >
                  <FolderPlus className="w-4 h-4" />
                  Create
                </button>
              </div>
            </form>

            <div className="pt-6 border-t border-zinc-800/80">
              <button
                type="button"
                onClick={() => handleOpen()}
                disabled={busy}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-100 text-sm font-medium transition-colors cursor-pointer"
              >
                <FolderOpen className="w-4 h-4 text-sky-400" />
                Open Existing Project…
              </button>
            </div>
          </div>
        </div>

        {/* Right: Recent Projects Pane */}
        <div className="md:col-span-2 bg-zinc-900/40 border-t md:border-t-0 md:border-l border-zinc-800/80 p-8 md:p-10 flex flex-col min-h-0">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-zinc-400 mb-5 shrink-0">
            <Clock className="w-3.5 h-3.5" />
            Recent Projects
          </div>

          {recentProjects.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center text-zinc-600">
              <Layers className="w-8 h-8 mb-2 opacity-40" />
              <p className="text-xs">No recent projects</p>
            </div>
          ) : (
            <div className="space-y-2 overflow-y-auto flex-1 pr-1">
              {recentProjects.map((proj) => (
                <button
                  key={proj.rootPath}
                  type="button"
                  onClick={() => handleOpen(proj.rootPath)}
                  className="w-full text-left p-3.5 rounded-xl bg-zinc-900/70 hover:bg-zinc-800 border border-zinc-800/80 hover:border-zinc-700 transition-colors cursor-pointer group"
                >
                  <div className="text-sm font-medium text-zinc-100 group-hover:text-sky-300 truncate">
                    {proj.name}
                  </div>
                  <div className="text-[11px] text-zinc-500 truncate mt-0.5 font-mono">
                    {proj.rootPath}
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
