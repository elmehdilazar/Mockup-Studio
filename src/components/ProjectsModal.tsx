import { useState } from 'react';
import { Cloud, Copy, Edit2, FolderOpen, Plus, Search, Trash2, X } from 'lucide-react';
import { PROJECT_SYNC_STATUS_LABELS } from '../lib/autoSyncEngine';
import { countProjectScreenshots } from '../lib/projectStorage';
import { TEMPLATES } from '../lib/templates';
import type { MockupProject, ProjectSyncStatus } from '../types/mockup';

interface ProjectsModalProps {
  isOpen: boolean;
  onClose: () => void;
  projects: MockupProject[];
  activeProjectId: string;
  onSelectProject: (projectId: string) => void;
  onCreateProject: () => void;
  onRenameProject: (projectId: string, newName: string) => void;
  onDuplicateProject: (projectId: string) => void;
  onDeleteProject: (projectId: string) => void;
  driveConnected?: boolean;
  onOpenCloudStorage?: () => void;
  getProjectSyncStatus?: (project: MockupProject) => ProjectSyncStatus;
}

export function ProjectsModal({
  isOpen,
  onClose,
  projects,
  activeProjectId,
  onSelectProject,
  onCreateProject,
  onRenameProject,
  onDuplicateProject,
  onDeleteProject,
  driveConnected = false,
  onOpenCloudStorage,
  getProjectSyncStatus,
}: ProjectsModalProps) {
  const [query, setQuery] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');

  if (!isOpen) return null;

  const filtered = projects.filter((p) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return p.name.toLowerCase().includes(q) || p.websiteUrl.toLowerCase().includes(q);
  });

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="projects-modal-title"
    >
      <div className="w-full max-w-2xl rounded-xl border border-zinc-800 bg-[#111114] shadow-2xl overflow-hidden flex flex-col max-h-[82vh]">
        <div className="px-5 py-4 border-b border-zinc-800 flex items-center justify-between gap-4">
          <div>
            <h2 id="projects-modal-title" className="text-base font-semibold text-zinc-100">
              My Projects
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              Saved locally in your browser (IndexedDB) with captured screenshots and layout settings.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close projects modal"
            className="h-8 w-8 rounded-lg hover:bg-zinc-800 text-zinc-400 hover:text-zinc-100 inline-flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="px-5 py-3 border-b border-zinc-800/80 flex items-center justify-between gap-3 bg-[#0C0C0F]">
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search projects by name or URL..."
              className="w-full h-8 pl-8 pr-3 rounded-lg bg-zinc-950 border border-zinc-800 text-xs text-zinc-100 placeholder:text-zinc-500 outline-none focus:border-blue-500"
            />
          </div>
          {onOpenCloudStorage && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenCloudStorage();
              }}
              className={`h-8 px-3 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
                driveConnected
                  ? 'border-emerald-500/35 bg-emerald-950/30 text-emerald-200 hover:bg-emerald-950/50'
                  : 'border-zinc-700 bg-zinc-900 hover:bg-zinc-800 text-zinc-200'
              }`}
            >
              <Cloud className="w-3.5 h-3.5" aria-hidden="true" />
              Google Drive
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              onCreateProject();
              onClose();
            }}
            className="h-8 px-3 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            New Project
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-2">
          {filtered.length === 0 ? (
            <div className="py-12 text-center text-xs text-zinc-500">
              No matching projects found.
            </div>
          ) : (
            filtered.map((proj) => {
              const isCurrent = proj.id === activeProjectId;
              const tpl = TEMPLATES.find((t) => t.id === proj.templateId);
              const shotCount = proj.screenshotCount ?? countProjectScreenshots(proj);
              const isEditing = editingId === proj.id;
              const syncStatus: ProjectSyncStatus = getProjectSyncStatus
                ? getProjectSyncStatus(proj)
                : proj.cloudSync?.lastSyncedAt
                  ? 'synced'
                  : 'saved-locally';
              const syncColor =
                syncStatus === 'synced'
                  ? 'text-emerald-400'
                  : syncStatus === 'uploading'
                    ? 'text-blue-400'
                    : syncStatus === 'sync-failed'
                      ? 'text-red-400'
                      : syncStatus === 'auth-required' || syncStatus === 'pending-sync'
                        ? 'text-amber-400'
                        : 'text-zinc-500';

              return (
                <div
                  key={proj.id}
                  className={`rounded-lg border p-3 flex items-center justify-between gap-3 transition-colors ${
                    isCurrent
                      ? 'border-blue-500/70 bg-blue-950/20'
                      : 'border-zinc-800/80 bg-zinc-950/60 hover:border-zinc-700'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    {isEditing ? (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          if (draftName.trim()) {
                            onRenameProject(proj.id, draftName.trim());
                          }
                          setEditingId(null);
                        }}
                        className="flex items-center gap-2"
                      >
                        <input
                          type="text"
                          value={draftName}
                          onChange={(e) => setDraftName(e.target.value)}
                          autoFocus
                          className="h-7 px-2 rounded bg-zinc-900 border border-blue-500 text-xs text-zinc-100 outline-none"
                        />
                        <button
                          type="submit"
                          className="h-7 px-2.5 rounded bg-blue-600 text-white text-[11px] font-medium cursor-pointer"
                        >
                          Save
                        </button>
                      </form>
                    ) : (
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-zinc-100 truncate">
                          {proj.name}
                        </span>
                        {isCurrent && (
                          <span className="text-[11px] font-medium text-blue-400">· Current</span>
                        )}
                      </div>
                    )}
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-zinc-400">
                      <span className="truncate max-w-[220px]">
                        {proj.websiteUrl || 'No URL captured yet'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{tpl?.name || 'Custom'}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{shotCount}/4 screens</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {new Date(proj.updatedAt).toLocaleDateString()}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className={`inline-flex items-center gap-1 font-medium ${syncColor}`}>
                        <Cloud className="w-3 h-3" aria-hidden="true" />
                        {PROJECT_SYNC_STATUS_LABELS[syncStatus]}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {!isCurrent && (
                      <button
                        type="button"
                        onClick={() => {
                          onSelectProject(proj.id);
                          onClose();
                        }}
                        className="h-8 px-3 rounded-md bg-zinc-800 hover:bg-zinc-700 text-zinc-100 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <FolderOpen className="w-3.5 h-3.5" aria-hidden="true" />
                        Open
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(proj.id);
                        setDraftName(proj.name);
                      }}
                      aria-label={`Rename ${proj.name}`}
                      title="Rename project"
                      className="h-8 w-8 rounded-md border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-zinc-100 inline-flex items-center justify-center cursor-pointer"
                    >
                      <Edit2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDuplicateProject(proj.id)}
                      aria-label={`Duplicate ${proj.name}`}
                      title="Duplicate project"
                      className="h-8 w-8 rounded-md border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-zinc-100 inline-flex items-center justify-center cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                    {projects.length > 1 && (
                      <button
                        type="button"
                        onClick={() => onDeleteProject(proj.id)}
                        aria-label={`Delete ${proj.name}`}
                        title="Delete project"
                        className="h-8 w-8 rounded-md border border-zinc-800 bg-zinc-900 hover:bg-red-950/60 text-zinc-400 hover:text-red-300 inline-flex items-center justify-center cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
