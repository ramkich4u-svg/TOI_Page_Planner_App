import React, { useState } from 'react';
import { VersionHistory, PageLayout } from '../types';
import { History, Bookmark, RefreshCw, Trash2, Calendar, CheckSquare, Plus } from 'lucide-react';

interface VersionHistoryProps {
  versions: VersionHistory[];
  onRestoreVersion: (version: VersionHistory) => void;
  onSaveManualVersion: (name: string) => void;
  onDeleteVersion: (versionId: string) => void;
}

export const VersionHistoryList: React.FC<VersionHistoryProps> = ({
  versions,
  onRestoreVersion,
  onSaveManualVersion,
  onDeleteVersion
}) => {
  const [manualName, setManualName] = useState('');

  const handleCreateCheckpoint = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualName.trim()) return;
    onSaveManualVersion(manualName.trim());
    setManualName('');
  };

  const getRelativeTimeString = (isoStr: string): string => {
    try {
      const timeMs = new Date(isoStr).getTime();
      const diffS = Math.round((Date.now() - timeMs) / 1000);
      if (diffS < 60) return 'Just now';
      const diffM = Math.round(diffS / 60);
      if (diffM < 60) return `${diffM}m ago`;
      const diffH = Math.round(diffM / 60);
      if (diffH < 24) return `${diffH}h ago`;
      return new Date(isoStr).toLocaleDateString(undefined, {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      });
    } catch {
      return isoStr;
    }
  };

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 text-xs">
      <div className="flex items-center gap-2 pb-3.5 border-b border-slate-100 mb-4">
        <History size={18} className="text-amber-500 font-bold" />
        <div>
          <h3 className="font-bold text-slate-800 uppercase tracking-tight">Timeline & Version logs</h3>
          <p className="text-[10px] text-slate-400 font-medium">Automatic snap auto-saves and timeline restore checkpoints</p>
        </div>
      </div>

      {/* Manual Checkpoint Form */}
      <form onSubmit={handleCreateCheckpoint} className="mb-4">
        <label className="block text-[10px] uppercase text-slate-400 font-bold font-mono mb-1">Make Custom Backup Checkpoint:</label>
        <div className="flex items-center gap-1.5">
          <input
            type="text"
            value={manualName}
            onChange={(e) => setManualName(e.target.value)}
            placeholder="e.g. Pre-Editorial meeting checkout"
            className="flex-1 bg-slate-50 focus:bg-white text-xs border border-slate-200 rounded-lg px-2.5 py-1.5 text-slate-800 focus:outline-none focus:ring-1 focus:ring-amber-500"
          />
          <button
            type="submit"
            className="bg-amber-500 hover:bg-amber-600 font-bold text-white px-3 py-1.5 rounded-lg flex items-center gap-1 cursor-pointer shadow-sm shadow-amber-500/10 text-xs text-center"
          >
            <Plus size={13} />
            Commit
          </button>
        </div>
      </form>

      {/* Timeline items list */}
      <div className="space-y-2.5 max-h-[300px] overflow-y-auto pr-1">
        {versions.length === 0 ? (
          <div className="text-center py-8 text-slate-400 italic bg-slate-50 rounded-lg border border-dashed border-slate-200/80">
            No tracked changes logged on the server. Commit checkpoints to back up your work!
          </div>
        ) : (
          versions.map((ver, vIdx) => {
            const dateObj = new Date(ver.timestamp);
            const adCount = ver.pages.reduce((acc, p) => acc + p.ads.length, 0);

            return (
              <div 
                key={ver.id}
                className="bg-slate-50/60 p-3 rounded-lg border border-slate-150 relative group hover:border-amber-300 transition-colors"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="space-y-1 pr-6">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <h4 className="font-bold text-slate-800 leading-tight text-[11px] truncate">{ver.name}</h4>
                      {vIdx === 0 && (
                        <span className="bg-emerald-50 text-emerald-700 font-mono text-[8px] font-bold px-1.5 py-0.2 rounded border border-emerald-250">
                          LATEST
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 text-[9.5px] text-slate-450 font-mono">
                      <span>{getRelativeTimeString(ver.timestamp)}</span>
                      <span>•</span>
                      <span>{ver.pages.length} Pages</span>
                      <span>•</span>
                      <span>{adCount} Bookings</span>
                    </div>
                  </div>

                  <button
                    onClick={() => onRestoreVersion(ver)}
                    className="p-1 px-1.5 bg-white border border-slate-200 hover:bg-amber-500 hover:border-amber-500 text-slate-600 hover:text-white rounded text-[10px] font-bold shrink-0 shadow-sm cursor-pointer transition-all uppercase font-mono tracking-wider flex items-center gap-1"
                    title="Restore pagination sheet snapshot"
                  >
                    <RefreshCw size={10} />
                    Restore
                  </button>
                </div>

                {/* Trash delete checkpoint */}
                <button
                  onClick={() => onDeleteVersion(ver.id)}
                  className="absolute right-1 top-1 p-1 text-slate-300 hover:text-red-500 opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer duration-150"
                  title="Remove checkpoint"
                >
                  <Trash2 size={11} />
                </button>
              </div>
            );
          })
        )}
      </div>

      <div className="mt-4 pt-3 border-t border-slate-100 text-[9.5px] text-slate-400 font-medium font-sans">
        💡 Restore snapshots to recover accidental ad box spacing deletes, overlaps or grid resizing. Timeline slots are project specific.
      </div>
    </div>
  );
};
