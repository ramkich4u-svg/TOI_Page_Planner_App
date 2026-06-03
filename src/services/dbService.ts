import { 
  collection, 
  doc, 
  getDoc, 
  getDocs, 
  setDoc, 
  deleteDoc, 
  query, 
  where, 
  orderBy, 
  serverTimestamp, 
  writeBatch 
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase/config';
import { Project, PageLayout, Ad, VersionHistory, UserRole } from '../types';

// Baseline sample data
const generateBlankPage = (projectId: string): PageLayout => ({
  id: "page-" + Date.now() + "-1",
  pageNumber: 1,
  width: 329,
  height: 525,
  comments: "Inaugural blank page draft",
  projectId: projectId,
  ads: [],
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString()
});

const generateDefaultPage = (projectId: string): PageLayout => ({
  id: "page-" + Date.now() + "-1",
  pageNumber: 1,
  width: 329,
  height: 525,
  comments: "Inaugural frontpage draft",
  projectId: projectId,
  ads: [
    {
      id: "ad-default-1",
      client: "Bloomingdale's Center Mall",
      revenue: 45000,
      width: 120,
      height: 180,
      x: 15,
      y: 250,
      category: "retail",
      notes: "Front page bento anchor spot",
      pageId: "page-" + Date.now() + "-1",
      projectId: projectId,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    }
  ],
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString()
});

// Resilient in-memory/localStorage backup database engine
class OfflineDatabase {
  private getStorage(): { projects: Project[] } {
    const data = localStorage.getItem('newspaper_ad_planner_layouts_v2');
    if (data) {
      try {
        const parsed = JSON.parse(data);
        if (parsed && Array.isArray(parsed.layouts)) {
          // Map to project schemas
          return {
            projects: parsed.layouts.map((l: any) => ({
              id: l.id,
              name: l.name,
              date: l.date || new Date().toISOString().split('T')[0],
              ownerId: l.ownerId || 'offline-sandbox-user',
              createdAt: l.createdAt || new Date().toISOString(),
              updatedAt: l.updatedAt || new Date().toISOString(),
              pages: l.pages || []
            }))
          };
        }
      } catch (e) {
        console.error("Local schema parsing error:", e);
      }
    }

    // Default startup offline seed
    const defaultProjectId = 'project-default';
    const seed: Project[] = [{
      id: defaultProjectId,
      name: 'Standard Newspaper Layout v1.0',
      date: new Date().toISOString().split('T')[0],
      ownerId: 'offline-sandbox-user',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      pages: [generateDefaultPage(defaultProjectId)]
    }];
    
    this.save(seed);
    return { projects: seed };
  }

  private save(projects: Project[]) {
    const payload = {
      layouts: projects.map(p => ({
        id: p.id,
        name: p.name,
        date: p.date,
        ownerId: p.ownerId || 'offline-sandbox-user',
        createdAt: p.createdAt || new Date().toISOString(),
        updatedAt: p.updatedAt || new Date().toISOString(),
        pages: p.pages || []
      })),
      activeLayoutId: projects[0]?.id || ''
    };
    localStorage.setItem('newspaper_ad_planner_layouts_v2', JSON.stringify(payload));
  }

  public getProjects(): Project[] {
    return this.getStorage().projects;
  }

  public getProject(id: string): Project | null {
    return this.getStorage().projects.find(p => p.id === id) || null;
  }

  public saveProject(project: Project): Project {
    const store = this.getStorage();
    const idx = store.projects.findIndex(p => p.id === project.id);
    if (idx !== -1) {
      store.projects[idx] = project;
    } else {
      store.projects.push(project);
    }
    this.save(store.projects);
    return project;
  }

  public deleteProject(id: string) {
    const store = this.getStorage();
    const filtered = store.projects.filter(p => p.id !== id);
    this.save(filtered);
  }
}

const offlineDb = new OfflineDatabase();

export const dbService = {
  // Fetch all projects for the owner or all if Admin
  async getUserProjects(userId: string, userRole: UserRole = 'sales', isSimulated: boolean = false): Promise<Project[]> {
    if (isSimulated || !userId) {
      const all = offlineDb.getProjects();
      if (userRole === 'admin') {
        return all;
      } else {
        const filtered = all.filter(p => p.ownerId === userId);
        if (filtered.length === 0) {
          const userName = userId.includes('@') ? userId.split('@')[0] : 'Sales';
          const capitalizedName = userName.charAt(0).toUpperCase() + userName.slice(1);
          const defaultProj = await this.createProject(userId, `${capitalizedName}'s Layout Sheet`, new Date().toISOString().split('T')[0], true);
          return [defaultProj];
        }
        return filtered;
      }
    }

    const path = 'projects';
    try {
      let q;
      if (userRole === 'admin') {
        q = query(
          collection(db, path)
        );
      } else {
        q = query(
          collection(db, path), 
          where('ownerId', '==', userId)
        );
      }
      const querySnap = await getDocs(q);
      const projects: Project[] = [];
      
      for (const docSnap of querySnap.docs) {
        const proj = docSnap.data() as Project;
        // Fetch subcollections in subsequent loading or inline if needed
        proj.pages = await this.getProjectPages(proj.id);
        projects.push(proj);
      }

      // Sort in-memory to prevent composite index requirement crashes
      projects.sort((a, b) => {
        const timeA = a.updatedAt ? new Date(a.updatedAt).getTime() : 0;
        const timeB = b.updatedAt ? new Date(b.updatedAt).getTime() : 0;
        return timeB - timeA;
      });
      
      // Seed if empty and salesperson
      if (projects.length === 0 && userRole !== 'admin') {
        const defaultProj = await this.createProject(userId, "Primary Issue v1.0", new Date().toISOString().split('T')[0]);
        return [defaultProj];
      }

      return projects;
    } catch (e) {
      console.warn("Firestore projects list fetch failed. Falling back to local offline sandbox.", e);
      const all = offlineDb.getProjects();
      if (userRole === 'admin') {
        return all;
      } else {
        const filtered = all.filter(p => p.ownerId === userId);
        if (filtered.length === 0) {
          const userName = userId.includes('@') ? userId.split('@')[0] : 'Sales';
          const capitalizedName = userName.charAt(0).toUpperCase() + userName.slice(1);
          const defaultProj = await this.createProject(userId, `${capitalizedName}'s Layout Sheet`, new Date().toISOString().split('T')[0], true);
          return [defaultProj];
        }
        return filtered;
      }
    }
  },

  // Create a new project
  async createProject(userId: string, name: string, date: string, isSimulated: boolean = false): Promise<Project> {
    const projectId = "project-" + Date.now();
    const newProject: Project = {
      id: projectId,
      name,
      date,
      ownerId: userId,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      pages: [generateBlankPage(projectId)]
    };

    if (isSimulated) {
      return offlineDb.saveProject(newProject);
    }

    try {
      // 1. Save Project document
      await setDoc(doc(db, 'projects', projectId), {
        id: newProject.id,
        name: newProject.name,
        date: newProject.date,
        ownerId: newProject.ownerId,
        createdAt: newProject.createdAt,
        updatedAt: newProject.updatedAt
      });

      // 2. Save Pages subcollection list
      for (const page of newProject.pages!) {
        const pageRef = doc(db, 'projects', projectId, 'pages', page.id);
        await setDoc(pageRef, {
          id: page.id,
          pageNumber: page.pageNumber,
          width: page.width,
          height: page.height,
          comments: page.comments,
          projectId: page.projectId,
          createdAt: page.createdAt,
          updatedAt: page.updatedAt
        });

        // Save ads subcollection
        for (const ad of page.ads) {
          const adRef = doc(db, 'projects', projectId, 'pages', page.id, 'ads', ad.id);
          await setDoc(adRef, ad);
        }
      }

      return newProject;
    } catch (e) {
      handleFirestoreError(e, OperationType.WRITE, `projects/${projectId}`);
      // Fallback
      return offlineDb.saveProject(newProject);
    }
  },

  // Fetch all pages and ads hierarchically for a project
  async getProjectPages(projectId: string): Promise<PageLayout[]> {
    const pagesPath = `projects/${projectId}/pages`;
    try {
      const pageSnap = await getDocs(collection(db, 'projects', projectId, 'pages'));
      const pages: PageLayout[] = [];

      for (const pageDoc of pageSnap.docs) {
        const pageData = pageDoc.data() as PageLayout;
        // Fetch ads
        const adsSnap = await getDocs(collection(db, 'projects', projectId, 'pages', pageDoc.id, 'ads'));
        pageData.ads = adsSnap.docs.map(d => d.data() as Ad);
        pages.push(pageData);
      }

      return pages.sort((a, b) => a.pageNumber - b.pageNumber);
    } catch (e) {
      console.warn("Firestore pages fetch error:", e);
      return [];
    }
  },

  // Save/Update full project state
  async saveFullProjectState(project: Project, isSimulated: boolean = false): Promise<Project> {
    project.updatedAt = new Date().toISOString();
    
    if (isSimulated) {
      return offlineDb.saveProject(project);
    }

    const projectId = project.id;
    try {
      // Create batch
      const batch = writeBatch(db);

      // Write Project Header
      const projRef = doc(db, 'projects', projectId);
      batch.set(projRef, {
        id: project.id,
        name: project.name,
        date: project.date,
        ownerId: project.ownerId,
        createdAt: project.createdAt,
        updatedAt: project.updatedAt
      });

      // Clean up deleted pages and their ads in Firestore
      const activePageIds = (project.pages || []).map(p => p.id);
      try {
        const existingPagesSnap = await getDocs(collection(db, 'projects', projectId, 'pages'));
        for (const pageDoc of existingPagesSnap.docs) {
          const pageId = pageDoc.id;
          if (!activePageIds.includes(pageId)) {
            // This page was deleted. Delete all its ads
            const adsSnap = await getDocs(collection(db, 'projects', projectId, 'pages', pageId, 'ads'));
            for (const adDoc of adsSnap.docs) {
              batch.delete(doc(db, 'projects', projectId, 'pages', pageId, 'ads', adDoc.id));
            }
            // Delete the page
            batch.delete(doc(db, 'projects', projectId, 'pages', pageId));
          } else {
            // Page is active, clean up any deleted ads on this page
            const targetPage = project.pages?.find(p => p.id === pageId);
            const activeAdIds = targetPage ? targetPage.ads.map(a => a.id) : [];
            const adsSnap = await getDocs(collection(db, 'projects', projectId, 'pages', pageId, 'ads'));
            for (const adDoc of adsSnap.docs) {
              if (!activeAdIds.includes(adDoc.id)) {
                // This ad was deleted
                batch.delete(doc(db, 'projects', projectId, 'pages', pageId, 'ads', adDoc.id));
              }
            }
          }
        }
      } catch (err) {
        console.warn("Error checking for deleted Firestore pages/ads:", err);
      }

      // Write Pages and Ads
      if (project.pages) {
        for (const page of project.pages) {
          const pageRef = doc(db, 'projects', projectId, 'pages', page.id);
          batch.set(pageRef, {
            id: page.id,
            pageNumber: page.pageNumber,
            width: page.width,
            height: page.height,
            comments: page.comments,
            projectId: page.projectId,
            createdAt: page.createdAt,
            updatedAt: page.updatedAt
          });

          // Create/update Ads
          for (const ad of page.ads) {
            const adRef = doc(db, 'projects', projectId, 'pages', page.id, 'ads', ad.id);
            batch.set(adRef, ad);
          }
        }
      }

      await batch.commit();
      return project;
    } catch (e) {
      console.warn("Batch project commit failed. Saving locally.", e);
      return offlineDb.saveProject(project);
    }
  },

  // Delete project
  async deleteProject(projectId: string, isSimulated: boolean = false): Promise<void> {
    if (isSimulated) {
      offlineDb.deleteProject(projectId);
      return;
    }

    try {
      await deleteDoc(doc(db, 'projects', projectId));
    } catch (e) {
      handleFirestoreError(e, OperationType.DELETE, `projects/${projectId}`);
    }
  },

  // Duplicate a project
  async duplicateProject(project: Project, newName: string, newDate: string, isSimulated: boolean = false): Promise<Project> {
    const newProjectId = "project-" + Date.now();
    const pagesCopy: PageLayout[] = (project.pages || []).map((page, pIdx) => {
      const newPageId = "page-" + Date.now() + "-" + pIdx;
      return {
        ...page,
        id: newPageId,
        projectId: newProjectId,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        ads: page.ads.map(ad => ({
          ...ad,
          id: "ad-" + Date.now() + "-" + Math.random().toString(36).substring(2, 6),
          pageId: newPageId,
          projectId: newProjectId,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString()
        }))
      };
    });

    const duplicatedProject: Project = {
      id: newProjectId,
      name: newName,
      date: newDate,
      ownerId: project.ownerId,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      pages: pagesCopy
    };

    return this.saveFullProjectState(duplicatedProject, isSimulated);
  },

  // Auto-saved versions management
  async saveProjectVersion(projectId: string, name: string, pages: PageLayout[], isSimulated: boolean = false): Promise<VersionHistory> {
    const versionId = "version-" + Date.now();
    const newVersion: VersionHistory = {
      id: versionId,
      name,
      timestamp: new Date().toISOString(),
      pages: JSON.parse(JSON.stringify(pages)), // Deep clone snapshot
      projectId
    };

    if (isSimulated) {
      const savedVersions = JSON.parse(localStorage.getItem(`newspaper_versions_${projectId}`) || '[]');
      savedVersions.unshift(newVersion);
      // Cap at 20 versions max local
      if (savedVersions.length > 20) savedVersions.pop();
      localStorage.setItem(`newspaper_versions_${projectId}`, JSON.stringify(savedVersions));
      return newVersion;
    }

    try {
      await setDoc(doc(db, 'projects', projectId, 'versions', versionId), newVersion);
      return newVersion;
    } catch (e) {
      console.warn("Firestore save version failed:", e);
      // Mirror local
      const savedVersions = JSON.parse(localStorage.getItem(`newspaper_versions_${projectId}`) || '[]');
      savedVersions.unshift(newVersion);
      localStorage.setItem(`newspaper_versions_${projectId}`, JSON.stringify(savedVersions));
      return newVersion;
    }
  },

  async getProjectVersions(projectId: string, isSimulated: boolean = false): Promise<VersionHistory[]> {
    if (isSimulated) {
      return JSON.parse(localStorage.getItem(`newspaper_versions_${projectId}`) || '[]');
    }

    try {
      const snap = await getDocs(collection(db, 'projects', projectId, 'versions'));
      const versions = snap.docs.map(d => d.data() as VersionHistory);
      return versions.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
    } catch (e) {
      console.warn("Firestore get versions failed. Loading local storage fallback:", e);
      return JSON.parse(localStorage.getItem(`newspaper_versions_${projectId}`) || '[]');
    }
  },

  async deleteProjectVersion(projectId: string, versionId: string, isSimulated: boolean = false): Promise<void> {
    if (isSimulated) {
      const savedVersions = JSON.parse(localStorage.getItem(`newspaper_versions_${projectId}`) || '[]');
      const filtered = savedVersions.filter((v: any) => v.id !== versionId);
      localStorage.setItem(`newspaper_versions_${projectId}`, JSON.stringify(filtered));
      return;
    }

    try {
      await deleteDoc(doc(db, 'projects', projectId, 'versions', versionId));
    } catch (e) {
      console.error(e);
    }
  }
};
