import React, { useState } from 'react';
import { Project, UserRole } from '../types';
import { FolderOpen, Plus, Calendar, Settings, Trash2, Copy, FileText, CheckCircle } from 'lucide-react';

interface ProjectListModalProps {
  projects: Project[];
  activeProjectId: string;
  userRole: UserRole;
  onSwitchProject: (projectId: string) => void;
  onCreateProject: (name: string, date: string) => void;
  onDeleteProject: (projectId: string) => void;
  onDuplicateProject: (project: Project, name: string, date: string) => void;
  onClose: () => void;
}

export const ProjectListModal: React.FC<ProjectListModalProps> = ({
  projects,
  activeProjectId,
  userRole,
  onSwitchProject,
  onCreateProject,
  onDeleteProject,
  onDuplicateProject,
  onClose
}) => {
  const [newProjName, setNewProjName] = useState('');
  const [newProjDate, setNewProjDate] = useState(() => new Date().toISOString().split('T')[0]);

  const [duplTarget, setDuplTarget] = useState<Project | null>(null);
  const [duplName, setDuplName] = useState('');
  const [duplDate, setDuplDate] = useState(() => new Date().toISOString().split('T')[0]);

  const [selectedOwnerFilter, setSelectedOwnerFilter] = useState<string>('all');
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState('');

  const uniqueOwners = Array.from(new Set(projects.map(p => p.ownerId || 'offline-sandbox-user')));

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newProjName.trim()) return;
    onCreateProject(newProjName.trim(), newProjDate);
    setNewProjName('');
  };

  const handleTriggerDuplicate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!duplTarget || !duplName.trim()) return;
    onDuplicateProject(duplTarget, duplName.trim(), duplDate);
    setDuplTarget(null);
  };

  const getAdCountForProj = (p: Project): number => {
    if (!p.pages) return 0;
    return p.pages.reduce((acc, pg) => acc + (pg.ads ? pg.ads.length : 0), 0);
  };

  const filteredProjects = selectedOwnerFilter === 'all'
    ? projects
    : projects.filter(p => (p.ownerId || 'offline-sandbox-user') === selectedOwnerFilter);

  return (
    <div className="fixed inset-0 bg-slate-900/65 flex items-center justify-center p-4 z-[50] select-none text-xs">
      <div className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-4xl overflow-hidden flex flex-col md:flex-row max-h-[90vh]">
        
        {/* Left pane - Add Project Form */}
        <div className="w-full md:w-80 border-r border-slate-150 p-5 bg-slate-50/50 space-y-5">
          <div className="flex items-center gap-1.5 pb-2.5 border-b border-slate-200">
            <Plus size={16} className="text-blue-600 font-bold" />
            <h3 className="font-bold text-slate-800 uppercase tracking-tight">Create Issue Draft</h3>
          </div>

          <form onSubmit={handleCreate} className="space-y-4">
            <div>
              <label className="block text-[10px] font-mono font-bold uppercase tracking-wider text-slate-500 mb-1">Issue Plan Name *</label>
              <input
                type="text"
                value={newProjName}
                onChange={(e) => setNewProjName(e.target.value)}
                placeholder="e.g. Daily Chronicle Editorial v1"
                className="w-full bg-white border border-slate-200 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500 rounded-lg px-2.5 py-2 text-slate-800 font-semibold"
                required
              />
            </div>

            <div>
              <label className="block text-[10px] font-mono font-bold uppercase tracking-wider text-slate-500 mb-1">Publication Date *</label>
              <input
                type="date"
                value={newProjDate}
                onChange={(e) => setNewProjDate(e.target.value)}
                className="w-full bg-white border border-slate-200 focus:border-blue-500 focus:outline-none rounded-lg px-2.5 py-1.5 text-slate-800 font-mono font-semibold"
                required
              />
            </div>

            <button
              type="submit"
              className="w-full py-2 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-lg cursor-pointer transition-colors text-center shadow shadow-blue-500/10 uppercase"
            >
              Start New Issue
            </button>
          </form>

          {/* Duplicator Inner Block */}
          {duplTarget && (
            <div className="border-t border-slate-200 pt-4 space-y-3.5">
              <div className="flex items-center gap-1">
                <Copy size={13} className="text-emerald-600" />
                <span className="font-bold text-slate-700">Duplicate: {duplTarget.name}</span>
              </div>
              <form onSubmit={handleTriggerDuplicate} className="space-y-3">
                <div>
                  <label className="block text-[9px] uppercase text-slate-400 font-mono font-bold">New Duplicate Name:</label>
                  <input
                    type="text"
                    value={duplName}
                    onChange={(e) => setDuplName(e.target.value)}
                    className="w-full bg-white border border-slate-200 rounded px-2 py-1 text-xs"
                    required
                  />
                </div>
                <div>
                  <label className="block text-[9px] uppercase text-slate-400 font-mono font-bold">New Dub Date:</label>
                  <input
                    type="date"
                    value={duplDate}
                    onChange={(e) => setDuplDate(e.target.value)}
                    className="w-full bg-white border border-slate-200 rounded px-2 py-1 text-xs"
                    required
                  />
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setDuplTarget(null)}
                    className="flex-1 py-1 text-slate-550 hover:bg-slate-200 rounded text-[10px]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="flex-1 py-1 bg-emerald-600 font-semibold hover:bg-emerald-700 text-white rounded text-[10px]"
                  >
                    Duplicate
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>

        {/* Right pane - Projects manager log list */}
        <div className="flex-1 flex flex-col p-5 max-h-full">
          <div className="flex items-center justify-between pb-3.5 border-b border-slate-100 mb-4 shrink-0">
            <div className="flex items-center gap-1.5">
              <FolderOpen size={18} className="text-blue-600" />
              <div>
                <h3 className="font-bold text-slate-800 uppercase tracking-tight">Active Plan Index</h3>
                <p className="text-[10px] text-slate-400">Load or switch planned broadsheet layouts from cloud vault</p>
              </div>
            </div>
            
            <button
              onClick={onClose}
              className="text-slate-400 hover:text-slate-650 cursor-pointer font-bold border border-slate-200 rounded-lg p-1 px-2.5 hover:bg-slate-50 transition-colors"
            >
              Close
            </button>
          </div>

          {userRole === 'admin' && uniqueOwners.length > 0 && (
            <div className="mb-4 bg-indigo-50/50 p-2.5 rounded-lg border border-indigo-100 flex flex-col sm:flex-row items-center justify-between gap-2.5 shrink-0 select-none">
              <span className="font-bold text-[10px] text-indigo-700 uppercase tracking-wide font-mono flex items-center gap-1">
                🕵️ Admin Access • Filter by salesperson:
              </span>
              <select
                value={selectedOwnerFilter}
                onChange={(e) => setSelectedOwnerFilter(e.target.value)}
                className="bg-white border border-slate-200 text-[11px] rounded px-2.5 py-1 font-bold text-slate-700 focus:outline-none focus:ring-1 focus:ring-indigo-500 cursor-pointer"
              >
                <option value="all">Show All Salespersons ({projects.length} Layouts)</option>
                {uniqueOwners.map(owner => (
                  <option key={owner} value={owner}>
                    {owner} ({projects.filter(p => (p.ownerId || 'offline-sandbox-user') === owner).length} creations)
                  </option>
                ))}
              </select>
            </div>
          )}

          {errorMsg && (
            <div className="mb-3 bg-rose-50 text-rose-600 border border-rose-100 rounded-lg p-2.5 px-3 font-semibold text-[11px] animate-pulse flex items-center gap-1.5 shrink-0">
              <span>🛑</span> <span>{errorMsg}</span>
            </div>
          )}

          <div className="flex-1 overflow-y-auto space-y-2.5 pr-1 py-1">
            {filteredProjects.length === 0 ? (
              <div className="text-center py-16 text-slate-400 italic">No historical plans found matching search criteria.</div>
            ) : (
              filteredProjects.map(proj => {
                const isActive = proj.id === activeProjectId;
                const bookCount = getAdCountForProj(proj);

                return (
                  <div 
                    key={proj.id}
                    className={`p-3.5 rounded-lg border transition-all flex items-center justify-between gap-4 ${
                      isActive 
                        ? 'border-blue-600 bg-blue-50/20 shadow-inner' 
                     : 'border-slate-150 hover:border-blue-300 hover:shadow-sm bg-white'
                    }`}
                  >
                    <div className="space-y-1 pr-4 min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                        <span className="font-bold text-slate-855 leading-tight text-sm truncate">{proj.name}</span>
                        {isActive && (
                          <span className="bg-blue-600 text-white font-bold font-mono text-[8px] px-1.5 py-0.2 rounded uppercase flex items-center gap-0.5 shrink-0">
                            <CheckCircle size={8} />
                            Active workspace
                          </span>
                        )}
                        {proj.ownerId && (
                          <span className="bg-slate-100 border border-slate-200 text-slate-600 font-mono text-[8.5px] font-bold px-1.5 rounded truncate shrink-0 max-w-[150px]" title={`Owner: ${proj.ownerId}`}>
                            By: {proj.ownerId.includes('@') ? proj.ownerId.split('@')[0] : proj.ownerId}
                          </span>
                        )}
                      </div>
                      
                      <div className="flex items-center gap-2.5 text-[10px] text-slate-450 font-mono flex-wrap">
                        <span className="flex items-center gap-0.5">
                          <Calendar size={11} className="text-slate-400" />
                          Issue Date: {proj.date}
                        </span>
                        <span>•</span>
                        <span>{proj.pages ? proj.pages.length : 0} Sheet Pages</span>
                        <span>•</span>
                        <span>{bookCount} Placed Ads</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {!isActive && (
                        <button
                          onClick={() => {
                            onSwitchProject(proj.id);
                            onClose();
                          }}
                          className="px-2.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded cursor-pointer transition-colors shadow-sm text-[10px] uppercase font-mono"
                        >
                          Open Plan
                        </button>
                      )}

                      <button
                        onClick={() => {
                          setDuplTarget(proj);
                          setAdNameFields(proj);
                        }}
                        className="p-1 px-1.5 text-slate-500 hover:text-emerald-600 bg-slate-50 hover:bg-emerald-50 border border-slate-205 hover:border-emerald-200 rounded cursor-pointer font-bold leading-none"
                        title="Duplicate plan issue"
                      >
                        <Copy size={12} />
                      </button>

                      {deleteConfirmId === proj.id ? (
                        <div className="flex items-center gap-1 bg-rose-50 border border-rose-200 rounded p-0.5 px-1 shrink-0">
                          <span className="text-[9px] font-bold text-rose-600 uppercase font-mono mr-1 animate-pulse">Delete?</span>
                          <button
                            onClick={() => {
                              onDeleteProject(proj.id);
                              setDeleteConfirmId(null);
                            }}
                            className="px-1.5 py-0.5 text-[9px] font-bold bg-rose-600 hover:bg-rose-700 text-white rounded cursor-pointer uppercase transition-colors"
                          >
                            Yes
                          </button>
                          <button
                            onClick={() => setDeleteConfirmId(null)}
                            className="px-1.5 py-0.5 text-[9px] font-bold bg-slate-200 hover:bg-slate-300 text-slate-700 rounded cursor-pointer uppercase transition-colors"
                          >
                            No
                          </button>
                        </div>
                      ) : (
                        <button
                          onClick={() => {
                            if (projects.length <= 1) {
                              setErrorMsg("Cannot delete only active project workspace!");
                              setTimeout(() => setErrorMsg(''), 4000);
                              return;
                            }
                            setDeleteConfirmId(proj.id);
                          }}
                          className="p-1 px-1.5 text-slate-400 hover:text-red-600 bg-slate-50 hover:bg-red-50 border border-slate-205 hover:border-red-200 rounded cursor-pointer leading-none"
                          title="Delete permanently"
                        >
                          <Trash2 size={12} />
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
    </div>
  );

  // Helper inside to copy project titles
  function setAdNameFields(p: Project) {
    setDuplName(`${p.name} (Copy)`);
    setDuplDate(p.date);
  }
};
