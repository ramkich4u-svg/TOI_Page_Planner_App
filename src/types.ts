export type UserRole = 'admin' | 'sales';

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  createdAt: string;
  updatedAt: string;
}

export interface Ad {
  id: string;
  client: string;
  revenue: number;
  width: number;
  height: number;
  x: number;
  y: number;
  category: 'retail' | 'classified' | 'editorial' | 'political' | 'finance' | 'special';
  notes: string;
  pageId: string;
  projectId: string;
  createdAt: string;
  updatedAt: string;
}

export interface PageLayout {
  id: string;
  pageNumber: number;
  width: number; // in mm
  height: number; // in mm
  comments: string;
  projectId: string;
  ads: Ad[];
  createdAt: string;
  updatedAt: string;
}

export interface Project {
  id: string;
  name: string;
  date: string; // YYYY-MM-DD
  ownerId: string;
  createdAt: string;
  updatedAt: string;
  pages?: PageLayout[];
}

export interface VersionHistory {
  id: string;
  name: string;
  timestamp: string;
  pages: PageLayout[];
  projectId: string;
}
