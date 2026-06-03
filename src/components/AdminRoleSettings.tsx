import React from 'react';
import { useAuth } from '../context/AuthContext';
import { Shield, User, Users, Check, Folder } from 'lucide-react';
import { UserRole, Project } from '../types';

interface AdminRoleSettingsProps {
  projects?: Project[];
  activeProjectId?: string;
  onSwitchProject?: (projectId: string) => void;
}

export const AdminRoleSettings: React.FC<AdminRoleSettingsProps> = ({
  projects = [],
  activeProjectId = '',
  onSwitchProject
}) => {
  const { role, isSimulated, user } = useAuth();

  // Filter out the active project to only show "other layouts"
  const otherProjects = projects.filter(p => p.id !== activeProjectId);

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 text-xs">
      <div className="flex items-center gap-2 pb-3.5 border-b border-slate-100 mb-4">
        <Shield size={18} className="text-indigo-600" />
        <div>
          <h3 className="font-bold text-slate-800 uppercase tracking-tight">Workspace Identity & Access Desk</h3>
          <p className="text-[10px] text-slate-400">Manage salesperson workspaces & admin permissions boundaries</p>
        </div>
      </div>

      <div className="bg-indigo-50/50 border border-indigo-100 p-3 rounded-lg mb-4 flex gap-2">
        <Users size={15} className="text-indigo-600 shrink-0 mt-0.5" />
        <div className="leading-normal min-w-0 flex-1">
          <p className="font-bold text-indigo-900 truncate">Identity: {user?.email || 'Offline Sandbox'}</p>
          <div className="mt-1 flex items-center gap-1.5 flex-wrap">
            <span className="bg-indigo-600 text-white font-mono text-[9px] font-bold px-2 py-0.5 rounded uppercase shrink-0">
              Role: {role.toUpperCase()}
            </span>
            {isSimulated && (
              <span className="bg-amber-100 text-amber-800 font-bold font-mono text-[8.5px] px-1.5 py-0.5 rounded border border-amber-200 shrink-0">
                SIMULATED USER
              </span>
            )}
          </div>
        </div>
      </div>

      <div className="space-y-3">
        <div className="flex items-center gap-1">
          <Folder size={13} className="text-blue-500" />
          <label className="block text-[10px] font-mono text-slate-400 font-bold uppercase tracking-wider">
            Other Layouts / Historical Issues:
          </label>
        </div>
        
        <div className="grid grid-cols-1 gap-2.5">
          {otherProjects.length === 0 ? (
            <div className="text-center py-5 border border-dashed border-slate-200 bg-slate-50/55 rounded-lg text-slate-400 italic text-[11px]">
              No other layouts found in index
            </div>
          ) : (
            otherProjects.map(proj => {
              const bookCount = proj.pages ? proj.pages.reduce((acc, pg) => acc + (pg.ads ? pg.ads.length : 0), 0) : 0;
              return (
                <button
                  key={proj.id}
                  onClick={() => onSwitchProject && onSwitchProject(proj.id)}
                  className="text-left p-3 rounded-lg border border-slate-150 bg-white hover:bg-slate-50/60 hover:border-slate-300 transition-all flex flex-col gap-1.5 cursor-pointer w-full"
                >
                  <div className="flex items-center justify-between gap-2 min-w-0 w-full">
                    <span className="text-slate-800 font-bold text-[11.5px] truncate">{proj.name}</span>
                    <span className="text-[9px] font-mono text-slate-450 shrink-0">{proj.date}</span>
                  </div>
                  <div className="flex items-center justify-between text-[9px] text-slate-450 font-mono w-full">
                    <span>{proj.pages ? proj.pages.length : 0} Sheets • {bookCount} Placed Ads</span>
                    {proj.ownerId && (
                      <span className="text-[8px] uppercase font-bold text-slate-400 truncate max-w-[80px]" title={proj.ownerId}>
                        Owner: {proj.ownerId.includes('@') ? proj.ownerId.split('@')[0] : proj.ownerId}
                      </span>
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>

      <div className="mt-4 pt-3.5 border-t border-slate-100 text-[10px] text-slate-450 leading-relaxed space-y-1">
        <p>🔒 <strong>Salesperson:</strong> Can view their own layouts only, with permissions to reopen, duplicate, expand, and modify them for further use.</p>
        <p>🕵️ <strong>Admin:</strong> Can view and filter all layouts across all salespersons.</p>
      </div>
    </div>
  );
};
