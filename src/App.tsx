import React, { useState, useEffect } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { dbService } from './services/dbService';
import { exportService } from './services/exportService';
import { Project, PageLayout, Ad, VersionHistory, UserRole } from './types';
import { AdCanvasEditor } from './components/AdCanvasEditor';
import { AdminRoleSettings } from './components/AdminRoleSettings';
import { VersionHistoryList } from './components/VersionHistoryList';
import { ProjectListModal } from './components/ProjectListModal';
import { 
  Newspaper, LogOut, Folder, Plus, Trash2, Copy, Save, FileDown, RotateCcw, 
  Settings, MessageSquare, AlertCircle, ShieldAlert, CheckCircle, Flame, 
  HelpCircle, Sparkles, BookOpen, UserCheck, ArrowLeft, X
} from 'lucide-react';

// Core layout orchestrator
const DashboardController: React.FC = () => {
  const { user, profile, role, logout, isSimulated } = useAuth();

  // Projects state
  const [projectsList, setProjectsList] = useState<Project[]>([]);
  const [activeProject, setActiveProject] = useState<Project | null>(null);
  const [loadingProjects, setLoadingProjects] = useState(true);

  // Versions history
  const [versionLogs, setVersionLogs] = useState<VersionHistory[]>([]);

  // Active fullscreen page editor ID modal
  const [activePageId, setActivePageId] = useState<string | null>(null);
  const [pageToDeleteConfirmId, setPageToDeleteConfirmId] = useState<string | null>(null);

  // Reset page deletion confirmation state when activePageId changes
  useEffect(() => {
    setPageToDeleteConfirmId(null);
  }, [activePageId]);

  // Modal controls
  const [showProjectsModal, setShowProjectsModal] = useState(false);
  const [showPageSizeModal, setShowPageSizeModal] = useState<string | null>(null);

  // Temp state for page modifier forms
  const [pageSizeWidth, setPageSizeWidth] = useState(329);
  const [pageSizeHeight, setPageSizeHeight] = useState(525);
  const [pageComments, setPageComments] = useState('');

  // Toast notices list
  const [toasts, setToasts] = useState<{ id: string; text: string; type: 'success' | 'info' | 'error' }[]>([]);

  // PDF generation progress
  const [pdfProgress, setPdfProgress] = useState<number | null>(null);

  // Create Toast
  const triggerToast = (text: string, type: 'success' | 'info' | 'error' = 'info') => {
    const id = Date.now().toString();
    setToasts(prev => [...prev, { id, text, type }]);
    setTimeout(() => {
      setToasts(prev => prev.filter(t => t.id !== id));
    }, 4500);
  };

  // Auto-saved helper bound to database persistence
  const updateAndSaveProject = async (newProj: Project) => {
    setActiveProject(newProj);
    try {
      await dbService.saveFullProjectState(newProj, isSimulated);
    } catch (e) {
      console.warn("Auto-saving to database failed", e);
    }
  };

  // Sync projects index
  const syncProjectsIndex = async () => {
    setLoadingProjects(true);
    try {
      const activeUserId = profile?.uid || user?.uid || 'offline-sandbox-user';
      const projs = await dbService.getUserProjects(activeUserId, role, isSimulated);
      setProjectsList(projs);
      
      // Load active project workspace
      if (projs.length > 0) {
        // Retrieve previously active project workspace or default
        const savedActiveId = localStorage.getItem('active_project_id');
        const candidate = projs.find(p => p.id === savedActiveId) || projs[0];
        setActiveProject(candidate);
        // Load its versions timeline
        const vers = await dbService.getProjectVersions(candidate.id, isSimulated);
        setVersionLogs(vers);
      } else {
        setActiveProject(null);
      }
    } catch (e) {
      triggerToast("Error downloading project planner sheets", "error");
    } finally {
      setLoadingProjects(false);
    }
  };

  useEffect(() => {
    syncProjectsIndex();
  }, [user, profile, role, isSimulated]);

  // Synchronize versions timeline whenever project changes
  useEffect(() => {
    if (activeProject) {
      localStorage.setItem('active_project_id', activeProject.id);
      dbService.getProjectVersions(activeProject.id, isSimulated)
        .then(setVersionLogs)
        .catch(() => triggerToast("Error loading timeline records", "error"));
    }
  }, [activeProject]);

  // Handle Switch Project Workspace
  const handleSwitchProject = (projectId: string) => {
    const found = projectsList.find(p => p.id === projectId);
    if (found) {
      setActiveProject(found);
      triggerToast(`Loaded planning board: "${found.name}"`, "success");
    }
  };

  // Create Project Workspace
  const handleCreateProject = async (name: string, date: string) => {
    try {
      const newProj = await dbService.createProject(user?.uid || 'offline-sandbox-user', name, date, isSimulated);
      setProjectsList(prev => [newProj, ...prev]);
      setActiveProject(newProj);
      setShowProjectsModal(false);
      triggerToast(`Created issue planners: ${name}`, "success");
    } catch (e) {
      triggerToast("Failed to compile new project layout", "error");
    }
  };

  // Delete project
  const handleDeleteProject = async (projectId: string) => {
    try {
      await dbService.deleteProject(projectId, isSimulated);
      setProjectsList(prev => prev.filter(p => p.id !== projectId));
      triggerToast("Project deleted from servers", "info");
      
      if (activeProject?.id === projectId) {
        setActiveProject(null);
        // Refresh
        syncProjectsIndex();
      }
    } catch (e) {
      triggerToast("Authentication boundary error on deleting", "error");
    }
  };

  // Duplicate project
  const handleDuplicateProject = async (project: Project, name: string, date: string) => {
    try {
      const duplicated = await dbService.duplicateProject(project, name, date, isSimulated);
      setProjectsList(prev => [duplicated, ...prev]);
      setActiveProject(duplicated);
      triggerToast(`Duplicated project into "${name}"`, "success");
    } catch (e) {
      triggerToast("Failed to copy project metrics", "error");
    }
  };

  // Save layout online
  const handlePushToDatabase = async () => {
    if (!activeProject) return;
    try {
      await dbService.saveFullProjectState(activeProject, isSimulated);
      triggerToast("Ad planning drafts committed online successfully!", "success");
      
      // Auto save version timeline log for changes
      const snapshotName = `Online Save - ${new Date().toLocaleTimeString()}`;
      const snap = await dbService.saveProjectVersion(activeProject.id, snapshotName, activeProject.pages || [], isSimulated);
      setVersionLogs(prev => [snap, ...prev]);
    } catch (e) {
      triggerToast("Save process cancelled. Storing locally.", "info");
    }
  };

  // Manual commits checkpoint
  const handleSaveTimelineCheckpoint = async (name: string) => {
    if (!activeProject || !activeProject.pages) return;
    try {
      const snap = await dbService.saveProjectVersion(activeProject.id, name, activeProject.pages, isSimulated);
      setVersionLogs(prev => [snap, ...prev]);
      triggerToast(`Committed timeline snapshot: "${name}"`, "success");
    } catch (e) {
      triggerToast("Version rollback limits. Sandbox limit reached.", "error");
    }
  };

  // Restore timeline checkpoint
  const handleRestoreTimelineCheckpoint = (snap: VersionHistory) => {
    if (!activeProject) return;
    const restoredProj: Project = {
      ...activeProject,
      pages: JSON.parse(JSON.stringify(snap.pages)), // Deep clone restore
      updatedAt: new Date().toISOString()
    };
    updateAndSaveProject(restoredProj);
    triggerToast(`Restored layout state to: "${snap.name}"`, "success");
  };

  // Delete timeline list item
  const handleDeleteTimelineSnapshot = async (vid: string) => {
    if (!activeProject) return;
    try {
      await dbService.deleteProjectVersion(activeProject.id, vid, isSimulated);
      setVersionLogs(prev => prev.filter(v => v.id !== vid));
      triggerToast("Snapshot removed", "info");
    } catch (e) {
      triggerToast("Security rules denied delete", "error");
    }
  };

  // Clean physical reset planner
  const handleResetEntireDatabasePlan = () => {
    if (!activeProject) return;

    const cleared: Project = {
      ...activeProject,
      updatedAt: new Date().toISOString(),
      pages: [
        {
          id: "page-" + Date.now() + "-1",
          pageNumber: 1,
          width: 329,
          height: 525,
          comments: "Reset blank workspace sheet",
          projectId: activeProject.id,
          ads: [],
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString()
        }
      ]
    };
    updateAndSaveProject(cleared);
    triggerToast("Workspace plan cleared to a single standard page", "info");
  };

  // Broad Sheet operations
  const handleAddNewBroadsheetPage = () => {
    if (!activeProject || !activeProject.pages) return;

    const currentPages = activeProject.pages;
    const nextNum = currentPages.length > 0 ? Math.max(...currentPages.map(p => p.pageNumber)) + 1 : 1;
    const newPage: PageLayout = {
      id: "page-" + Date.now(),
      pageNumber: nextNum,
      width: 329,
      height: 525,
      comments: "",
      projectId: activeProject.id,
      ads: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    const updatedProjects: Project = {
      ...activeProject,
      pages: [...currentPages, newPage]
    };
    updateAndSaveProject(updatedProjects);
    triggerToast(`Created newspaper broadsheet Page ${nextNum}`, "success");
  };

  // Delete Broad Sheet
  const handleDeletePage = (pageId: string) => {
    if (!activeProject || !activeProject.pages) return;

    if (activeProject.pages.length <= 1) {
      triggerToast("Validation blocker: Newspaper requires maintaining at least 1 active page", "error");
      return;
    }

    const filtered = activeProject.pages
      .filter(p => p.id !== pageId)
      .map((p, idx) => ({
        ...p,
        pageNumber: idx + 1
      }));

    if (activePageId === pageId) {
      setActivePageId(null);
    }

    updateAndSaveProject({
      ...activeProject,
      pages: filtered
    });
    triggerToast("Page removed permanently", "info");
  };

  // Trigger Open Page Space Configurations Settings
  const handleOpenPageSettings = (page: PageLayout) => {
    setShowPageSizeModal(page.id);
    setPageSizeWidth(page.width);
    setPageSizeHeight(page.height);
    setPageComments(page.comments || '');
  };

  // Save page size settings properties
  const handleSavePageSettingsFromModal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProject || !activeProject.pages || !showPageSizeModal) return;

    const targetPage = activeProject.pages.find(p => p.id === showPageSizeModal);
    if (!targetPage) return;

    // Boundary check if existing ads exceed new dimensions
    const outOfBoundsAd = targetPage.ads.find(ad => (ad.x + ad.width > pageSizeWidth) || (ad.y + ad.height > pageSizeHeight));
    if (outOfBoundsAd) {
      triggerToast(`Save blocked! "${outOfBoundsAd.client}" ad exceeds custom dimensions. Resize ad first.`, "error");
      return;
    }

    const updatedPages = activeProject.pages.map(p => {
      if (p.id === showPageSizeModal) {
        return {
          ...p,
          width: pageSizeWidth,
          height: pageSizeHeight,
          comments: pageComments,
          updatedAt: new Date().toISOString()
        };
      }
      return p;
    });

    updateAndSaveProject({
      ...activeProject,
      pages: updatedPages
    });

    setShowPageSizeModal(null);
    triggerToast(`Saved Page ${targetPage.pageNumber} space bounds!`, "success");
  };

  // Canvas Actions mapping
  const handleAddAdToCanvas = (newAdData: Omit<Ad, 'id' | 'createdAt' | 'updatedAt' | 'pageId' | 'projectId'>) => {
    if (!activeProject || !activeProject.pages || !activePageId) return;

    const adId = "ad-" + Date.now();
    const newAd: Ad = {
      ...newAdData,
      id: adId,
      pageId: activePageId,
      projectId: activeProject.id,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    const updatedPages = activeProject.pages.map(page => {
      if (page.id === activePageId) {
        return {
          ...page,
          ads: [...page.ads, newAd],
          updatedAt: new Date().toISOString()
        };
      }
      return page;
    });

    updateAndSaveProject({
      ...activeProject,
      pages: updatedPages
    });

    triggerToast(`Ad block loaded: "${newAd.client}"`, "success");
  };

  const handleUpdateAdInCanvas = (adId: string, updates: Partial<Ad>) => {
    if (!activeProject || !activeProject.pages || !activePageId) return;

    const updatedPages = activeProject.pages.map(page => {
      if (page.id === activePageId) {
        const updatedAds = page.ads.map(ad => {
          if (ad.id === adId) {
            return {
              ...ad,
              ...updates,
              updatedAt: new Date().toISOString()
            };
          }
          return ad;
        });
        return {
          ...page,
          ads: updatedAds,
          updatedAt: new Date().toISOString()
        };
      }
      return page;
    });

    updateAndSaveProject({
      ...activeProject,
      pages: updatedPages
    });
  };

  const handleDeleteAdFromCanvas = (adId: string) => {
    if (!activeProject || !activeProject.pages || !activePageId) return;

    const targetPage = activeProject.pages.find(p => p.id === activePageId);
    const targetAd = targetPage?.ads.find(a => a.id === adId);

    const updatedPages = activeProject.pages.map(page => {
      if (page.id === activePageId) {
        return {
          ...page,
          ads: page.ads.filter(ad => ad.id !== adId),
          updatedAt: new Date().toISOString()
        };
      }
      return page;
    });

    updateAndSaveProject({
      ...activeProject,
      pages: updatedPages
    });

    if (targetAd) {
      triggerToast(`Removed advertisement: "${targetAd.client}"`, "info");
    }
  };

  const handleDeleteAdFromPage = (pageId: string, adId: string) => {
    if (!activeProject || !activeProject.pages) return;

    const targetPage = activeProject.pages.find(p => p.id === pageId);
    const targetAd = targetPage?.ads.find(a => a.id === adId);

    const updatedPages = activeProject.pages.map(page => {
      if (page.id === pageId) {
        return {
          ...page,
          ads: page.ads.filter(ad => ad.id !== adId),
          updatedAt: new Date().toISOString()
        };
      }
      return page;
    });

    updateAndSaveProject({
      ...activeProject,
      pages: updatedPages
    });

    if (targetAd) {
      triggerToast(`Removed advertisement: "${targetAd.client}"`, "info");
    }
  };

  const handleUpdatePageSizeInCanvas = (width: number, height: number, comments?: string): string | null => {
    if (!activeProject || !activeProject.pages || !activePageId) return "No active project page";

    const targetPage = activeProject.pages.find(p => p.id === activePageId);
    if (!targetPage) return "Page not found";

    const dy = height - targetPage.height;

    // Boundary check if existing ads exceed new dimensions under bottom-alignment
    const outOfBoundsAd = targetPage.ads.find(ad => {
      const newY = ad.y + dy;
      return (ad.x + ad.width > width) || (newY < 0) || (newY + ad.height > height);
    });

    if (outOfBoundsAd) {
      const newY = outOfBoundsAd.y + dy;
      if (newY < 0) {
        return `Resize blocked! "${outOfBoundsAd.client}" ad would exceed the top border under bottomline alignment.`;
      }
      return `Resize blocked! "${outOfBoundsAd.client}" ad exceeds custom dimensions.`;
    }

    const updatedPages = activeProject.pages.map(p => {
      if (p.id === activePageId) {
        const shiftedAds = p.ads.map(ad => ({
          ...ad,
          y: ad.y + dy
        }));
        return {
          ...p,
          width,
          height,
          ads: shiftedAds,
          comments: comments !== undefined ? comments : p.comments,
          updatedAt: new Date().toISOString()
        };
      }
      return p;
    });

    updateAndSaveProject({
      ...activeProject,
      pages: updatedPages
    });

    triggerToast(`Milled page sizes successfully to bottomline-aligned for Page ${targetPage.pageNumber}!`, "success");
    return null;
  };

  // Re-order and transfer ad blocks from page cards dropdowns
  const handleTransferAdAcrossPages = (fromPageId: string, adId: string, toPageId: string) => {
    if (!activeProject || !activeProject.pages) return;

    const fromPage = activeProject.pages.find(p => p.id === fromPageId);
    const toPage = activeProject.pages.find(p => p.id === toPageId);
    if (!fromPage || !toPage) return;

    const adIndex = fromPage.ads.findIndex(a => a.id === adId);
    if (adIndex === -1) return;

    const targetAd = fromPage.ads[adIndex];

    // Find custom non-overlap space inside the landing page
    let foundX = 0;
    let foundY = 0;
    let resolved = false;

    // Scan steps to find free coordinates space
    const step = 10;
    for (let y = 0; y <= toPage.height - targetAd.height; y += step) {
      for (let x = 0; x <= toPage.width - targetAd.width; x += step) {
        // Overlap constraint checks against target page
        const hasCollision = toPage.ads.some(other => {
          const bufferMm = 3;
          const collidesX = (x < other.x + other.width + bufferMm) && (x + targetAd.width + bufferMm > other.x);
          const collidesY = (y < other.y + other.height + bufferMm) && (y + targetAd.height + bufferMm > other.y);
          return collidesX && collidesY;
        });

        if (!hasCollision) {
          foundX = x;
          foundY = y;
          resolved = true;
          break;
        }
      }
      if (resolved) break;
    }

    // Centering fallback if no free layout block was found
    if (!resolved) {
      triggerToast(`Transfer Blocked: Space limits exceeded on Page ${toPage.pageNumber} for size ${targetAd.width}x${targetAd.height}mm.`, "error");
      return;
    }

    // Execute transfer
    const updatedPages = activeProject.pages.map(page => {
      if (page.id === fromPageId) {
        return {
          ...page,
          ads: page.ads.filter(ad => ad.id !== adId),
          updatedAt: new Date().toISOString()
        };
      }
      if (page.id === toPageId) {
        const transferredAd: Ad = {
          ...targetAd,
          x: foundX,
          y: foundY,
          pageId: toPageId,
          updatedAt: new Date().toISOString()
        };
        return {
          ...page,
          ads: [...page.ads, transferredAd],
          updatedAt: new Date().toISOString()
        };
      }
      return page;
    });

    updateAndSaveProject({
      ...activeProject,
      pages: updatedPages
    });

    triggerToast(`Transferred "${targetAd.client}" ad successfully to Page ${toPage.pageNumber}!`, "success");
  };

  // Perform High-Resolution PDF export with summary report sheet
  const handleExportPrintPdf = async () => {
    if (!activeProject) return;
    setPdfProgress(10);
    try {
      await exportService.exportProjectToPdf(activeProject, (percent) => {
        setPdfProgress(percent);
      });
      triggerToast(`PDF layout compiles complete. Downloads initialized!`, "success");
    } catch (e: any) {
      triggerToast(`Print compilation failed: ${e.message}`, "error");
    } finally {
      setPdfProgress(null);
    }
  };

  // Statistics summaries calculations
  const totalPlannedPages = activeProject?.pages?.length || 0;
  let totalAdVolumeSqcm = 0;
  let totalEditVolumeSqcm = 0;
  let totalPageAreaVolumeSqcm = 0;
  let totalBookedAdCount = 0;
  let totalFinancialValue = 0;
  let averageOccupancyPercentage = 0;

  if (activeProject && activeProject.pages) {
    let accumulatedFillRate = 0;
    activeProject.pages.forEach(p => {
      const pageAreaMm2 = p.width * p.height;
      totalPageAreaVolumeSqcm += pageAreaMm2 / 100;
      
      let filledPageAreaMm2 = 0;
      p.ads.forEach(ad => {
        filledPageAreaMm2 += ad.width * ad.height;
        totalFinancialValue += ad.revenue || 0;
        totalBookedAdCount++;
      });

      totalAdVolumeSqcm += filledPageAreaMm2 / 100;
      const fillRate = pageAreaMm2 > 0 ? (filledPageAreaMm2 / pageAreaMm2) * 100 : 0;
      accumulatedFillRate += Math.min(100, fillRate);
    });

    totalEditVolumeSqcm = totalPageAreaVolumeSqcm - totalAdVolumeSqcm;
    averageOccupancyPercentage = totalPlannedPages > 0 ? Math.round(accumulatedFillRate / totalPlannedPages) : 0;
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-800 font-sans selection:bg-blue-150">
      
      {/* Dynamic Toast stacks */}
      <div className="fixed top-4 right-4 z-50 pointer-events-none space-y-2 max-w-sm w-full">
        {toasts.map(t => (
          <div 
            key={t.id} 
            className={`p-3.5 rounded-xl shadow-xl flex items-start gap-2.5 pointer-events-auto border transition-all animate-bounce ${
              t.type === 'success' ? 'bg-emerald-600 text-white border-emerald-500' :
              t.type === 'error' ? 'bg-rose-600 text-white border-rose-500' :
              'bg-slate-800 text-white border-slate-700'
            }`}
          >
            {t.type === 'success' && <CheckCircle size={16} className="shrink-0 mt-0.5" />}
            {t.type === 'error' && <AlertCircle size={16} className="shrink-0 mt-0.5" />}
            <span>{t.text}</span>
          </div>
        ))}
      </div>

      {/* Progress visual bar overlay during PDF Compilations */}
      {pdfProgress !== null && (
        <div className="fixed inset-0 bg-slate-900/60 flex flex-col items-center justify-center p-4 z-[99] select-none text-xs">
          <div className="bg-white p-6 rounded-2xl max-w-sm w-full border border-slate-200 text-center space-y-4 shadow-2xl">
            <Sparkles size={36} className="mx-auto text-rose-500 animate-spin" />
            <h3 className="font-bold text-slate-800 uppercase tracking-widest text-xs">Compiling High-Resolution Print Layout PDF</h3>
            <p className="text-slate-550">Processing pages snapshots & compiling final vector ad summaries data...</p>
            <div className="w-full bg-slate-100 rounded-full h-2.5 overflow-hidden">
              <div className="bg-rose-500 h-full transition-all duration-300" style={{ width: `${pdfProgress}%` }} />
            </div>
            <span className="font-mono font-bold text-slate-600">{pdfProgress}% completed</span>
          </div>
        </div>
      )}

      {/* Main Header navigation */}
      <header className="bg-white border-b border-slate-200 sticky top-0 shrink-0 z-30 shadow-sm leading-none">
        <div className="max-w-7xl mx-auto px-4 py-2 md:py-3 sm:px-6 lg:px-8 flex flex-col md:flex-row md:items-center md:justify-between gap-2.5 md:gap-4">
          <div className="flex items-center gap-2.5">
            <div className="p-1.5 md:p-2 bg-slate-900 rounded-lg md:rounded-xl text-white shadow-sm ring-1 ring-slate-800">
              <Newspaper className="text-blue-400 w-4.5 h-4.5 md:w-6 md:h-6" />
            </div>
            <div>
              <h1 className="text-sm md:text-lg font-bold font-display text-slate-900 flex items-center gap-1.5 leading-none">
                Newspaper Ad Planner Pro
                <span className="text-[9px] md:text-[10px] bg-blue-50 text-blue-600 px-1.5 py-0.5 rounded border border-blue-200 uppercase font-mono font-bold">v1.2</span>
              </h1>
              <p className="text-[9px] md:text-[10px] text-slate-450 uppercase font-mono tracking-widest mt-0.5 font-bold hidden sm:block">Professional Pagination & Dummy layouts Desk</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 md:gap-2">
            
            {/* Active Switcher button */}
            <button 
              onClick={() => setShowProjectsModal(true)}
              className="flex items-center gap-1 px-2.5 py-1.5 bg-slate-50 hover:bg-slate-100 border border-slate-250 hover:border-slate-300 text-slate-700 font-bold text-[10px] md:text-xs rounded-lg transition-transform focus:scale-[0.98] shadow-sm cursor-pointer"
            >
              <Folder size={12} className="text-slate-500" />
              <span>Create New Plan</span>
            </button>

            <button 
              onClick={handlePushToDatabase}
              className="flex items-center gap-1 px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-45 text-white font-bold text-[10px] md:text-xs rounded-lg transition-colors shadow shadow-emerald-600/10 cursor-pointer"
              title="Commit active sheet to secure cloud servers"
            >
              <Save size={12} />
              <span>Save Plan</span>
            </button>

            <button 
              onClick={handleExportPrintPdf}
              className="flex items-center gap-1 px-2.5 py-1.5 bg-rose-600 hover:bg-rose-700 text-white font-bold text-[10px] md:text-xs rounded-lg transition-colors shadow shadow-rose-600/10 cursor-pointer"
              title="Download page layout sheets and pagination report"
            >
              <FileDown size={12} />
              <span>Export PDF Layout</span>
            </button>

            <div className="h-5 w-[1px] bg-slate-200 mx-0.5 hidden sm:block"></div>

            <button 
              onClick={handleResetEntireDatabasePlan}
              className="flex items-center gap-1 px-2.5 py-1.5 bg-white border border-slate-200 hover:bg-rose-50 hover:border-rose-100 text-slate-550 hover:text-red-700 font-bold text-[10px] md:text-xs rounded-lg transition-all cursor-pointer"
              title="Reset workspace"
            >
              <RotateCcw size={12} />
              <span>Reset</span>
            </button>
            
            <button 
              onClick={logout}
              className="p-1.5 text-slate-400 hover:text-slate-600 border border-slate-150 rounded-lg hover:bg-slate-50 transition-colors"
              title="Exit application catalog"
            >
              <LogOut size={12} />
            </button>

          </div>
        </div>
      </header>

      {/* Main Container Layout split panels */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-3 py-4 md:px-6 md:py-6 lg:px-8 space-y-4 md:space-y-6 overflow-y-auto">
        
        {/* Statistics section banner */}
        {activeProject && (
          <section className="bg-slate-50 md:bg-white rounded-xl md:rounded-2xl border border-slate-200 shadow-sm p-2 sm:p-3 md:p-5 flex flex-col md:flex-row md:items-center justify-between gap-3 md:gap-5 select-none leading-none">
            <div className="flex flex-col md:flex-row md:items-center gap-2.5 md:gap-6 md:divide-x md:divide-slate-150 w-full">
              {/* Selected Issue detail - Compact horizontal layout on mobile */}
              <div className="flex items-center justify-between md:justify-start gap-2 bg-white md:bg-transparent border md:border-0 border-slate-200/60 rounded-lg px-2.5 py-1.5 md:p-0">
                <div className="space-y-1 min-w-0">
                  <span className="block text-[8px] md:text-[10px] uppercase text-slate-450 font-bold font-mono tracking-wider leading-none">Selected Issue</span>
                  <span className="text-xs md:text-sm lg:text-base font-bold text-slate-900 leading-none truncate max-w-[150px] sm:max-w-xs md:max-w-[200px] block" title={activeProject.name}>
                    {activeProject.name}
                  </span>
                </div>
                <span className="md:hidden text-[8px] uppercase tracking-wider font-extrabold bg-blue-50 text-blue-700 px-1.5 py-0.5 rounded border border-blue-100">
                  Active
                </span>
              </div>

              {/* 4 numeric indicators: formatted horizontally as 4 grid columns to avoid stacking */}
              <div className="grid grid-cols-4 gap-1.5 sm:gap-3 md:pl-6 w-full md:w-auto flex-1 md:divide-x md:divide-slate-150 select-none">
                <div className="bg-white md:bg-transparent border md:border-0 border-slate-200/60 rounded-lg p-1.5 md:p-0 flex flex-col justify-center items-center md:items-start space-y-0.5 md:space-y-1 text-center md:text-left min-w-0">
                  <span className="block text-[7.5px] md:text-[10px] uppercase text-slate-400 md:text-slate-450 font-bold font-mono tracking-wider leading-none truncate w-full">Pages</span>
                  <span className="text-xs md:text-xl font-bold font-display text-slate-900 leading-none">{totalPlannedPages}</span>
                </div>

                <div className="bg-white md:bg-transparent border md:border-0 border-slate-200/60 rounded-lg p-1.5 md:p-0 flex flex-col justify-center items-center md:items-start space-y-0.5 md:space-y-1 text-center md:text-left min-w-0 md:pl-6">
                  <span className="block text-[7.5px] md:text-[10px] uppercase text-slate-400 md:text-slate-450 font-bold font-mono tracking-wider leading-none truncate w-full">Bookings</span>
                  <span className="text-xs md:text-xl font-bold font-display text-blue-600 leading-none">{totalBookedAdCount}</span>
                </div>

                <div className="bg-white md:bg-transparent border md:border-0 border-slate-200/60 rounded-lg p-1.5 md:p-0 flex flex-col justify-center items-center md:items-start space-y-0.5 md:space-y-1 text-center md:text-left min-w-0 md:pl-6">
                  <span className="block text-[7.5px] md:text-[10px] uppercase text-slate-400 md:text-slate-450 font-bold font-mono tracking-wider leading-none truncate w-full">Fill Space</span>
                  <span className="text-xs md:text-xl font-bold font-display text-indigo-600 leading-none">{averageOccupancyPercentage}%</span>
                </div>

                <div className="bg-white md:bg-transparent border md:border-0 border-slate-200/60 rounded-lg p-1.5 md:p-0 flex flex-col justify-center items-center md:items-start space-y-0.5 md:space-y-1 text-center md:text-left min-w-0 md:pl-6">
                  <span className="block text-[7.5px] md:text-[10px] uppercase text-slate-400 md:text-slate-450 font-bold font-mono tracking-wider leading-none truncate w-full">Revenue</span>
                  <span className="text-xs md:text-xl font-bold font-display text-emerald-600 leading-none truncate w-full">
                    {totalFinancialValue >= 100000 ? `₹${(totalFinancialValue / 1000).toFixed(0)}k` : `₹${totalFinancialValue.toLocaleString()}`}
                  </span>
                </div>
              </div>
            </div>
            <div className="text-[11px] text-slate-500 max-w-sm leading-relaxed border-t md:border-t-0 md:border-l border-slate-100 pt-3 md:pt-0 md:pl-5 hidden lg:block">
              🚀 A full digital-paper workspace. Each sheet features <strong>329 mm x 525 mm</strong> limits. Open any sheet card to edit dummy block layout placements.
            </div>
          </section>
        )}

        {/* Dashboard grid columns splitting Flatplans from Sidebar settings panels */}
        <div className="grid grid-cols-1 xl:grid-cols-4 gap-4 md:gap-6 items-start">
          
          {/* Main layout broadsheet grid - Columns span 3 */}
          <div className="space-y-4 xl:col-span-3">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2 md:pb-3">
              <h2 className="text-[11px] md:text-xs font-bold uppercase text-slate-500 tracking-wider flex items-center gap-1 md:gap-1.5 leading-none">
                <BookOpen className="text-slate-400 w-3.5 h-3.5" />
                <span><span className="hidden sm:inline">Newspaper </span>Broadsheet Flatplan</span>
                <span className="text-[9px] md:text-[10px] bg-slate-100 text-slate-600 px-2 py-0.5 rounded-full font-bold ml-1 font-mono">{totalPlannedPages} Pages</span>
              </h2>

              <button 
                onClick={handleAddNewBroadsheetPage}
                className="flex items-center gap-1 px-2.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white font-bold text-[10px] md:text-xs rounded-lg shadow-sm shadow-blue-500/15 cursor-pointer leading-none"
              >
                <Plus size={12} />
                <span><span className="hidden xs:inline">Add New </span>Sheet</span>
              </button>
            </div>

            {/* Flatplans card list */}
            {activeProject && activeProject.pages && activeProject.pages.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 md:gap-6">
                {activeProject.pages.map(page => {
                  const filledPercentage = activeProject.pages ? (() => {
                    const pageArea = page.width * page.height;
                    let filledArea = 0;
                    page.ads.forEach(ad => filledArea += ad.width * ad.height);
                    return pageArea > 0 ? Math.min(100, Math.round((filledArea / pageArea) * 100)) : 0;
                  })() : 0;

                  return (
                    <div 
                      key={page.id}
                      className="group bg-white border border-slate-200 rounded-xl p-3 md:p-4 flex flex-col hover:border-blue-500/30 hover:shadow-md transition-all shadow-sm select-none"
                    >
                      <div className="flex justify-between items-center mb-2 leading-none shrink-0 border-b border-slate-50 pb-2">
                        <span className="text-xs font-bold text-slate-800 uppercase tracking-tight">Broadsheet Page {page.pageNumber}</span>
                        <span className="text-[9px] font-mono font-bold bg-slate-100 text-slate-500 border border-slate-200 px-1.5 py-0.5 rounded">329 x 525mm</span>
                      </div>

                      {/* Broad sheet visual thumbnail */}
                      <div 
                        onClick={() => setActivePageId(page.id)}
                        className="relative mx-auto rounded border border-slate-200 bg-white overflow-hidden flex items-center justify-center cursor-pointer shadow-inner mb-3 transition-shadow group-hover:shadow-blue-500/5 aspect-[329/525] w-full max-w-[190px]"
                      >
                        {/* Newsprint Mesh effect and ad items */}
                        <div className="newsprint-grid absolute inset-0 w-full h-full border border-slate-150">
                          {/* 8 Column guide elements for visual feedback inside page cards */}
                          {Array.from({ length: 7 }).map((_, idx) => (
                            <div 
                              key={idx} 
                              className="absolute top-0 bottom-0 border-l border-dashed border-slate-100" 
                              style={{ left: `${((idx + 1) * 12.5)}%` }}
                            />
                          ))}

                          {/* Miniature Ad blocks inside thumbnails */}
                          {page.ads.map(ad => {
                            const mapCols: Record<string, string> = {
                              retail: '#3b82f6', classified: '#10b981', editorial: '#f59e0b',
                              political: '#f43f5e', finance: '#6366f1', special: '#8b5cf6'
                            };
                            const colHex = mapCols[ad.category] || '#3b82f6';
                            
                            // Visual percentage coordinates modifiers
                            const leftPct = (ad.x / page.width) * 100;
                            const topPct = (ad.y / page.height) * 100;
                            const widthPct = (ad.width / page.width) * 100;
                            const heightPct = (ad.height / page.height) * 100;

                            return (
                              <div
                                key={ad.id}
                                className="absolute rounded-[1px] border text-[5px] flex items-center justify-center p-0.5 font-bold text-slate-700 leading-none truncate overflow-hidden"
                                style={{
                                  left: `${leftPct}%`,
                                  top: `${topPct}%`,
                                  width: `${widthPct}%`,
                                  height: `${heightPct}%`,
                                  borderColor: colHex,
                                  backgroundColor: `${colHex}12`,
                                  borderWidth: '0.45px'
                                }}
                              >
                                <span className="transform scale-[0.75] whitespace-nowrap text-center select-none block max-w-full truncate">{ad.client}</span>
                              </div>
                            );
                          })}
                        </div>

                        {/* HOVER OVERLAY OR DELETE CONFIRM OVERLAY */}
                        {pageToDeleteConfirmId === page.id ? (
                          <div 
                            onClick={(e) => e.stopPropagation()} 
                            className="absolute inset-0 bg-rose-950/95 flex flex-col items-center justify-center p-3 text-center transition-opacity duration-150 rounded z-20"
                          >
                            <p className="text-white font-extrabold text-[11px] uppercase tracking-wider mb-2">Delete Page {page.pageNumber}?</p>
                            <p className="text-white/70 text-[9px] mb-3 leading-tight font-sans">This removes all {page.ads.length} ads scheduled here.</p>
                            <div className="flex gap-2">
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleDeletePage(page.id);
                                  setPageToDeleteConfirmId(null);
                                }}
                                className="bg-rose-600 hover:bg-rose-700 text-white font-bold px-3 py-1.5 text-[10px] uppercase rounded cursor-pointer transition-colors"
                              >
                                Delete
                              </button>
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setPageToDeleteConfirmId(null);
                                }}
                                className="bg-slate-700 hover:bg-slate-650 text-white font-bold px-3 py-1.5 text-[10px] uppercase rounded cursor-pointer transition-colors"
                              >
                                Cancel
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div 
                            onClick={(e) => { e.stopPropagation(); setActivePageId(page.id); }}
                            className="absolute inset-0 bg-slate-900/60 opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto flex flex-col items-center justify-center gap-2 transition-opacity duration-150 rounded cursor-pointer"
                          >
                            <button 
                              className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 rounded text-[11px] font-bold text-white shadow flex items-center gap-1 cursor-pointer transition-transform scale-95 hover:scale-100 font-sans"
                              onClick={(e) => { e.stopPropagation(); setActivePageId(page.id); }}
                            >
                              Edit Layout
                            </button>
                            <button 
                              onClick={(e) => { 
                                e.stopPropagation(); 
                                setPageToDeleteConfirmId(page.id); 
                              }}
                              className="px-3.5 py-1.5 bg-rose-700 hover:bg-rose-800 rounded text-[11px] font-bold text-white shadow cursor-pointer transition-transform scale-95 hover:scale-100 select-none font-sans"
                            >
                              Delete Page
                            </button>
                          </div>
                        )}
                      </div>

                      {/* Statistics detail summaries */}
                      <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[10px] text-slate-500 font-mono mb-2">
                        <span className="font-semibold text-slate-650">{page.ads.length} Advertisements</span>
                        <span className={`font-bold ${filledPercentage > 75 ? 'text-rose-600' : filledPercentage > 45 ? 'text-amber-500' : 'text-blue-600'}`}>
                          {filledPercentage}% Occupied
                        </span>
                      </div>

                      {page.comments && (
                        <div className="mb-3 text-[10px] text-amber-900 bg-amber-50/40 border border-amber-100 rounded-lg p-2 flex gap-1.5 select-none hover:bg-amber-50">
                          <MessageSquare size={12} className="text-amber-500 shrink-0 mt-0.5" />
                          <p className="italic line-clamp-2 leading-relaxed" title={page.comments}>{page.comments}</p>
                        </div>
                      )}

                      {/* Booked list segment inside flatplan cards */}
                      <div className="bg-slate-50/70 p-2.5 rounded-lg border border-slate-200/50 space-y-1.5 flex-1 flex flex-col justify-between">
                        <h4 className="text-[9px] uppercase text-slate-400 font-bold font-mono tracking-wider">Booked Advertisement</h4>
                        {page.ads.length === 0 ? (
                          <p className="text-[10px] text-slate-400 italic text-center py-2 border border-dashed border-slate-200 rounded-lg bg-white bg-slate-50/30">No advertisement dummies scheduled</p>
                        ) : (
                          <div className="space-y-1 max-h-[110px] overflow-y-auto pr-0.5 mb-2">
                            {page.ads.map(ad => (
                              <div key={ad.id} className="flex justify-between items-center text-[10px] bg-white border border-slate-150 p-1.5 rounded shadow-inner gap-2 hover:border-slate-300">
                                <div className="truncate min-w-0">
                                  <p className="font-bold text-slate-700 truncate">{ad.client}</p>
                                  <p className="font-mono text-[8px] text-slate-450">{ad.width}x{ad.height}mm {ad.revenue ? `• ₹${ad.revenue.toLocaleString()}` : ''}</p>
                                </div>

                                <div className="flex items-center gap-1 shrink-0">
                                  <select
                                    onChange={(e) => handleTransferAdAcrossPages(page.id, ad.id, e.target.value)}
                                    className="text-[9px] bg-slate-50 border border-slate-200 rounded px-1.5 py-0.5 focus:outline-none cursor-pointer max-w-[85px] truncate text-slate-500"
                                  >
                                    <option value="">Move...</option>
                                    {activeProject.pages!.filter(p => p.id !== page.id).map(p => (
                                      <option key={p.id} value={p.id}>Page {p.pageNumber}</option>
                                    ))}
                                  </select>

                                  {role !== 'viewer' && (
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteAdFromPage(page.id, ad.id)}
                                      className="w-5 h-5 flex items-center justify-center bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-100 rounded transition-colors cursor-pointer shrink-0"
                                      title="Delete ad block"
                                    >
                                      <Trash2 size={11} />
                                    </button>
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}

                        <button
                          onClick={() => handleOpenPageSettings(page)}
                          className="w-full text-center py-1 bg-white hover:bg-slate-100 border border-slate-200 rounded text-[9.5px] font-bold text-slate-600 transition-colors cursor-pointer flex items-center justify-center gap-1 uppercase"
                        >
                          <Settings size={11} />
                          Page Space Settings
                        </button>
                      </div>

                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="py-24 text-center border-2 border-dashed border-slate-200 bg-white rounded-2xl flex flex-col items-center justify-center space-y-3">
                <ShieldAlert size={36} className="text-slate-300" />
                <h3 className="font-bold text-slate-700">No Pages planned yet</h3>
                <p className="text-slate-400 max-w-sm text-xs">Create your issue sheets planning workflow to start laying out broadsheets dummies.</p>
                <button 
                  onClick={handleAddNewBroadsheetPage}
                  className="px-4 py-2 bg-blue-600 text-white rounded-lg font-bold text-xs"
                >
                  Create First Broad Sheet page
                </button>
              </div>
            )}
          </div>

          {/* Right sidebar segment holding Access Control and Timelines - Columns span 1 */}
          <aside className="space-y-6 xl:col-span-1">
            
            {/* Access control */}
            <AdminRoleSettings 
              projects={projectsList}
              activeProjectId={activeProject?.id || ''}
              onSwitchProject={handleSwitchProject}
            />

            {/* Timelines history checkpoints list */}
            <VersionHistoryList
              versions={versionLogs}
              onRestoreVersion={handleRestoreTimelineCheckpoint}
              onSaveManualVersion={handleSaveTimelineCheckpoint}
              onDeleteVersion={handleDeleteTimelineSnapshot}
            />

          </aside>

        </div>
      </main>

      {/* FOOTER BAR BRANDING */}
      <footer className="shrink-0 bg-white border-t border-slate-200 py-3 mt-6 text-center text-[10px] text-slate-400 font-mono select-none">
        NEWSPAPER PLANNERS SYSTEM • ENTERPRISE EDITION V1.2.9 • CONNECTED TO FIRESTORE DATABASE
      </footer>

      {/* FULL-SCREEN ACTIVE WORKSPACE EDITOR MODE (MODAL ENTRANCE) */}
      {activePageId && activeProject && activeProject.pages && (
        (() => {
          const editorPage = activeProject.pages.find(p => p.id === activePageId);
          if (!editorPage) return null;

          return (
            <div className="fixed inset-0 bg-slate-100 z-50 flex flex-col overflow-hidden select-none">
              
              {/* Modal editor banner header close controls */}
              <nav className="bg-white border-b border-slate-200 px-3 py-2 flex shrink-0 items-center justify-between select-none shadow-sm z-30">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="min-w-0">
                    <h3 className="font-extrabold text-slate-850 uppercase tracking-widest text-xs md:text-sm leading-tight flex items-center gap-1.5 truncate">
                      <span className="bg-blue-600 text-white px-2 py-0.5 rounded text-[10px] font-mono font-black leading-none">PAGE {editorPage.pageNumber}</span>
                      <span className="hidden xs:inline text-slate-500 font-normal">Canvas Layout</span>
                    </h3>
                    <p className="text-[9px] md:text-[10px] text-slate-400 font-mono font-medium leading-none mt-0.5 truncate max-w-[120px] xs:max-w-none">
                      Issue: {activeProject.name} <span className="hidden md:inline">| Role: {role.toUpperCase()}</span>
                    </p>
                  </div>
                </div>

              </nav>

              {/* Central Fabric editor view workspace */}
              <div className="flex-1 min-h-0 w-full">
                <AdCanvasEditor
                  page={editorPage}
                  allAdsOnPage={editorPage.ads}
                  onAddAd={handleAddAdToCanvas}
                  onUpdateAd={handleUpdateAdInCanvas}
                  onDeleteAd={handleDeleteAdFromCanvas}
                  onUpdatePageSize={handleUpdatePageSizeInCanvas}
                  userRole={role}
                  onClose={() => { setActivePageId(null); syncProjectsIndex(); }}
                  onDeletePage={() => {
                    handleDeletePage(editorPage.id);
                  }}
                />
              </div>

            </div>
          );
        })()
      )}

      {/* Cloud switch Project Index Selector (Modal dialog) */}
      {showProjectsModal && (
        <ProjectListModal
          projects={projectsList}
          activeProjectId={activeProject?.id || ''}
          userRole={role}
          onSwitchProject={handleSwitchProject}
          onCreateProject={handleCreateProject}
          onDeleteProject={handleDeleteProject}
          onDuplicateProject={handleDuplicateProject}
          onClose={() => setShowProjectsModal(false)}
        />
      )}

      {/* Custom size space boundaries Modifier popup overlay modal */}
      {showPageSizeModal && (
        <div className="fixed inset-0 bg-slate-900/60 z-[60] flex items-center justify-center p-4 select-none text-xs">
          <div className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-sm overflow-hidden p-5 space-y-4">
            <h3 className="font-bold text-slate-800 uppercase tracking-tight pb-2 border-b border-slate-100">Adjust page limits space budget</h3>
            
            <form onSubmit={handleSavePageSettingsFromModal} className="space-y-4">
              <div className="grid grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-[10px] font-mono text-slate-450 uppercase font-bold mb-1">Width size (mm)</label>
                  <input
                    type="number"
                    min="100"
                    max="800"
                    value={pageSizeWidth}
                    onChange={(e) => setPageSizeWidth(Number(e.target.value))}
                    className="w-full bg-slate-50 border border-slate-200 rounded px-2.5 py-1.5 text-xs font-mono font-bold"
                    required
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-mono text-slate-450 uppercase font-bold mb-1">Height size (mm)</label>
                  <input
                    type="number"
                    min="100"
                    max="1200"
                    value={pageSizeHeight}
                    onChange={(e) => setPageSizeHeight(Number(e.target.value))}
                    className="w-full bg-slate-50 border border-slate-200 rounded px-2.5 py-1.5 text-xs font-mono font-bold"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-mono text-slate-450 uppercase font-bold mb-1">Page Editorial Notes / Column instructions</label>
                <textarea
                  rows={3}
                  value={pageComments}
                  onChange={(e) => setPageComments(e.target.value)}
                  placeholder="e.g. Columns 1-4 reserved for local announcements, double spacing on classified block..."
                  className="w-full bg-slate-50 border border-slate-200 focus:outline-none rounded p-2 text-[11px] leading-relaxed"
                />
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowPageSizeModal(null)}
                  className="flex-1 py-2 bg-slate-100 hover:bg-slate-200 rounded text-slate-800 border font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded font-bold shadow"
                >
                  Save Bounds
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  );
};

// Simple visual high contrast Login and registration entry card
const AuthFormScreen: React.FC = () => {
  const { loginWithGoogle, loginWithEmail, registerWithEmail, setSimulatedRole } = useAuth();
  const [isRegisterMode, setIsRegisterMode] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [loading, setLoading] = useState(false);

  const handleActionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('');
    setLoading(true);
    try {
      if (isRegisterMode) {
        await registerWithEmail(email, password, name || 'Press Contributor');
      } else {
        await loginWithEmail(email, password);
      }
    } catch (err: any) {
      setErrorMessage(err.message || 'Operation failed. Please verify credentials.');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleBtnClick = async () => {
    setErrorMessage('');
    try {
      await loginWithGoogle();
    } catch (err: any) {
      console.warn("Google Auth Flow Exception:", err);
      const isIframe = window.self !== window.top;
      const errMsg = err?.message || String(err);
      
      if (
        errMsg.toLowerCase().includes('abort') || 
        errMsg.toLowerCase().includes('cancel') || 
        errMsg.toLowerCase().includes('closed-by-user') || 
        errMsg.toLowerCase().includes('popup') ||
        (err?.code && String(err.code).includes('popup'))
      ) {
        if (isIframe) {
          setErrorMessage(
            'Google Sign-In was blocked/aborted. Because you are inside the AI Studio preview iframe, browser security policies restrict popups. Please login with email, open this app in a new tab, or use the Simulated Sandbox below.'
          );
        } else {
          setErrorMessage(
            'The Sign-In popup was aborted or closed before finishing. Please try clicking again and completing the Google authorization window.'
          );
        }
      } else {
        setErrorMessage(errMsg || 'Google authentication encountered an unexpected error.');
      }
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center py-12 px-4 sm:px-6 lg:px-8 select-none text-xs">
      <div className="sm:mx-auto sm:w-full sm:max-w-md text-center space-y-3">
        <div className="inline-flex p-3 bg-slate-900 rounded-2xl text-white shadow shadow-slate-900/10">
          <Newspaper size={32} className="text-blue-400" />
        </div>
        <h2 className="text-2xl font-bold tracking-tight text-slate-950 font-display">
          Newspaper Ad Planner Pro
        </h2>
        <p className="text-slate-500 max-w-sm mx-auto">
          Sign in to secure pagination timelines and share live broadsheet dummies layouts
        </p>
      </div>

      <div className="mt-8 sm:mx-auto sm:w-full sm:max-w-md">
        <div className="bg-white py-8 px-4 border border-slate-200 shadow-xl rounded-2xl sm:px-10 space-y-6">
          
          {errorMessage && (
            <div className={`p-4 rounded-xl border flex flex-col gap-3 ${
              errorMessage.toLowerCase().includes('abort') || errorMessage.toLowerCase().includes('popup') || errorMessage.toLowerCase().includes('cancel')
              ? 'bg-amber-50 border-amber-200 text-amber-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
            }`}>
              <div className="flex items-start gap-2 text-xs">
                <AlertCircle size={16} className={`shrink-0 mt-0.5 ${
                  errorMessage.toLowerCase().includes('abort') || errorMessage.toLowerCase().includes('popup') || errorMessage.toLowerCase().includes('cancel')
                  ? 'text-amber-600'
                  : 'text-rose-600'
                }`} />
                <div className="flex-1 space-y-1">
                  <p className="font-bold underline uppercase tracking-wider text-[10px] font-mono leading-none">
                    {errorMessage.toLowerCase().includes('abort') || errorMessage.toLowerCase().includes('popup') || errorMessage.toLowerCase().includes('cancel')
                      ? 'Connection Hint (Iframe Sandbox Security)'
                      : 'Operation Error'
                    }
                  </p>
                  <p className="font-semibold text-[11px] leading-snug">
                    {errorMessage}
                  </p>
                </div>
              </div>
              
              {(errorMessage.toLowerCase().includes('abort') || errorMessage.toLowerCase().includes('popup') || errorMessage.toLowerCase().includes('cancel')) && (
                <div className="pt-2.5 border-t border-amber-200 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2">
                  <span className="text-[10px] font-medium text-amber-700">
                    Bypass Google login and enter directly:
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setErrorMessage('');
                      setSimulatedRole('admin');
                    }}
                    className="shrink-0 px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-md font-bold text-[10px] uppercase tracking-wider transition-colors shadow-sm cursor-pointer"
                  >
                    🚀 Enter Admin Sandbox
                  </button>
                </div>
              )}
            </div>
          )}

          <form className="space-y-4" onSubmit={handleActionSubmit}>
            {isRegisterMode && (
              <div>
                <label className="block text-[10px] font-mono text-slate-500 font-bold uppercase tracking-wider mb-1">Human Name *</label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. John Doe"
                  className="w-full bg-slate-50 hover:bg-slate-50/50 border border-slate-250 focus:border-blue-500 rounded-lg px-2.5 py-2 placeholder-slate-400 font-semibold"
                  required
                />
              </div>
            )}

            <div>
              <label className="block text-[10px] font-mono text-slate-500 font-bold uppercase tracking-wider mb-1">Email Address *</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="editor@gazette.com"
                className="w-full bg-slate-50 hover:bg-slate-50/50 border border-slate-250 focus:border-blue-500 rounded-lg px-2.5 py-2 placeholder-slate-400 font-semibold"
                required
              />
            </div>

            <div>
              <label className="block text-[10px] font-mono text-slate-500 font-bold uppercase tracking-wider mb-1">Password *</label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full bg-slate-50 hover:bg-slate-50/50 border border-slate-250 focus:border-blue-500 rounded-lg px-2.5 py-2 font-semibold"
                required
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 bg-slate-900 border border-slate-800 text-white font-bold rounded-lg cursor-pointer hover:bg-slate-800 shadow"
            >
              {loading ? 'Processing...' : isRegisterMode ? 'Create Designer profile' : 'Sign In'}
            </button>
          </form>

          <div className="flex items-center justify-between">
            <div className="h-[1px] bg-slate-200 flex-1" />
            <span className="text-[10px] font-bold text-slate-400 font-mono uppercase px-3">or</span>
            <div className="h-[1px] bg-slate-200 flex-1" />
          </div>

          <button
            onClick={handleGoogleBtnClick}
            className="w-full py-2.5 bg-white border border-slate-250 hover:bg-slate-50 rounded-lg cursor-pointer transition-colors shadow-sm font-bold flex items-center justify-center gap-2 text-slate-700"
          >
            {/* Google Vector Icon */}
            <svg className="w-4 h-4" viewBox="0 0 48 48">
              <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
              <path fill="#4285F4" d="M46.5 24c0-1.55-.15-3.24-.47-4.75H24v9h12.75c-.55 2.94-2.22 5.44-4.72 7.11l7.30 5.66C43.6 36.85 46.5 31.02 46.5 24z" />
              <path fill="#FBBC05" d="M10.54 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.98-6.19z" />
              <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.30-5.66c-2.11 1.41-4.81 2.27-8.59 2.27-6.26 0-11.57-4.22-13.46-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
            </svg>
            Sign In with Google
          </button>

          {/* SIMULATED ROLES SANDBOX PLAYROOMS MARKUP */}
          <div className="pt-4 border-t border-slate-150">
            <div className="flex items-center gap-1.5 mb-2.5">
              <Sparkles size={14} className="text-indigo-600 font-bold" />
              <span className="font-bold text-slate-800 text-[11px] uppercase tracking-wide">⚡ Simulated Playrooms Sandbox</span>
            </div>
            <p className="text-slate-400 leading-relaxed text-[10.5px] mb-3">
              Instantly bypass Firebase setup to view, play, test controls, and explore all operations as Admin or Salesperson:
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button 
                onClick={() => setSimulatedRole('admin', 'admin@gazette.com')}
                className="py-2.5 bg-indigo-50 border border-indigo-200 text-indigo-700 hover:bg-indigo-100 font-bold rounded-lg cursor-pointer tracking-wider text-center flex items-center justify-center gap-1 uppercase text-[9.5px]"
              >
                <UserCheck size={12} />
                Admin Desk
              </button>
              <button 
                onClick={() => setSimulatedRole('sales', 'sales.rep@gazette.com')}
                className="py-2.5 bg-emerald-50 border border-emerald-200 text-emerald-750 hover:bg-emerald-100 font-bold rounded-lg cursor-pointer tracking-wider text-center flex items-center justify-center gap-1 uppercase text-[9.5px]"
              >
                <UserCheck size={12} />
                Sales Book
              </button>
            </div>
          </div>

          <div className="text-center shrink-0 pt-2 border-t border-slate-100">
            <button
              type="button"
              className="text-indigo-600 hover:underline font-bold text-[10px] uppercase font-mono tracking-widest cursor-pointer"
              onClick={() => setIsRegisterMode(!isRegisterMode)}
            >
              {isRegisterMode ? 'Already have an account? Sign In &larr;' : "Don't have an account? Make Account &rarr;"}
            </button>
          </div>

        </div>
      </div>
    </div>
  );
};

const WorkspaceGate: React.FC = () => {
  const { user, loading, isSimulated } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col justify-center items-center space-y-4">
        <Sparkles size={48} className="text-blue-600 animate-spin" />
        <h3 className="text-slate-800 font-bold font-display uppercase tracking-widest text-xs">Loading Ad planner Desk</h3>
        <p className="text-slate-400 text-xs">Parsing layout databases & connecting secure credentials...</p>
      </div>
    );
  }

  // Allow workspace load if authenticated to firebase or inside offline simulated playroom
  return (user || isSimulated) ? <DashboardController /> : <AuthFormScreen />;
};

export default function App() {
  return (
    <AuthProvider>
      <WorkspaceGate />
    </AuthProvider>
  );
}
