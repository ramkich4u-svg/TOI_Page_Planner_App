import React, { createContext, useContext, useEffect, useState } from 'react';
import { 
  User, 
  signInWithPopup, 
  signOut, 
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  updateProfile
} from 'firebase/auth';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { auth, db, googleProvider, OperationType, handleFirestoreError } from '../firebase/config';
import { UserProfile, UserRole } from '../types';

interface AuthContextType {
  user: User | null;
  profile: UserProfile | null;
  loading: boolean;
  role: UserRole;
  isSimulated: boolean;
  loginWithGoogle: () => Promise<void>;
  loginWithEmail: (email: string, password: string) => Promise<void>;
  registerWithEmail: (email: string, password: string, name: string) => Promise<void>;
  logout: () => Promise<void>;
  setSimulatedRole: (role: UserRole, customEmail?: string) => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [role, setRole] = useState<UserRole>('sales'); // Default mock/fallback role to sales
  const [loading, setLoading] = useState<boolean>(true);
  const [isSimulated, setIsSimulated] = useState<boolean>(false);

  // Sync user profile from Firestore or local fallback
  const syncUserProfile = async (currentUser: User) => {
    try {
      const userRef = doc(db, 'users', currentUser.uid);
      const userSnap = await getDoc(userRef);
      
      const isAdminEmail = currentUser.email === 'ramkich4u@gmail.com' || currentUser.email === 'admin@gazette.com';

      if (userSnap.exists()) {
        const uProfile = userSnap.data() as UserProfile;
        const assignedRole: UserRole = isAdminEmail ? 'admin' : (uProfile.role === 'admin' ? 'admin' : 'sales');
        
        const updatedProfile = { ...uProfile, role: assignedRole };
        setProfile(updatedProfile);
        setRole(assignedRole);
        setIsSimulated(false);
      } else {
        const defaultRole: UserRole = isAdminEmail ? 'admin' : 'sales';
        // Create profiling doc inside Firestore with default role
        const newProfile: UserProfile = {
          uid: currentUser.uid,
          email: currentUser.email || '',
          displayName: currentUser.displayName || (isAdminEmail ? 'Admin Manager' : 'Sales Representative'),
          role: defaultRole,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString()
        };
        await setDoc(userRef, newProfile);
        setProfile(newProfile);
        setRole(defaultRole);
        setIsSimulated(false);
      }
    } catch (e) {
      console.warn("Unable to connect to live Firestore. Entering resilient simulated/offline state.", e);
      const isAdminEmail = currentUser.email === 'ramkich4u@gmail.com' || currentUser.email === 'admin@gazette.com';
      const defaultRole: UserRole = isAdminEmail ? 'admin' : 'sales';
      // Run offline fallback
      const offlineProfile: UserProfile = {
        uid: currentUser.uid,
        email: currentUser.email || 'offline@example.com',
        displayName: currentUser.displayName || (isAdminEmail ? 'Admin Manager' : 'Sales Representative'),
        role: defaultRole,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };
      setProfile(offlineProfile);
      setRole(defaultRole);
      setIsSimulated(true);
    }
  };

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      setLoading(true);
      if (currentUser) {
        setUser(currentUser);
        await syncUserProfile(currentUser);
      } else {
        setUser(null);
        setProfile(null);
        // Load simulated user if user wants offline sandbox play
        const savedOffline = localStorage.getItem('newspaper_offline_mode');
        if (savedOffline === 'true') {
          setIsSimulated(true);
          const savedRole = (localStorage.getItem('newspaper_offline_role') as UserRole) || 'sales';
          const savedEmail = localStorage.getItem('newspaper_offline_email') || (savedRole === 'admin' ? 'admin@gazette.com' : 'sales.person@gazette.com');
          setRole(savedRole);
          setProfile({
            uid: `offline-${savedEmail}`,
            email: savedEmail,
            displayName: savedRole === 'admin' ? 'Sandbox Admin Manager' : `Sales: ${savedEmail.split('@')[0]}`,
            role: savedRole,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString()
          });
        } else {
          setIsSimulated(false);
          setRole('sales');
        }
      }
      setLoading(false);
    });

    return unsubscribe;
  }, []);

  const loginWithGoogle = async () => {
    setLoading(true);
    try {
      localStorage.removeItem('newspaper_offline_mode');
      await signInWithPopup(auth, googleProvider);
    } catch (error) {
      console.error("Google Auth Flow Error:", error);
      setLoading(false);
      throw error;
    }
  };

  const loginWithEmail = async (email: string, password: string) => {
    setLoading(true);
    try {
      localStorage.removeItem('newspaper_offline_mode');
      await signInWithEmailAndPassword(auth, email, password);
    } catch (error) {
      setLoading(false);
      throw error;
    }
  };

  const registerWithEmail = async (email: string, password: string, name: string) => {
    setLoading(true);
    try {
      localStorage.removeItem('newspaper_offline_mode');
      const cred = await createUserWithEmailAndPassword(auth, email, password);
      if (cred.user) {
        await updateProfile(cred.user, { displayName: name });
        const isAdminEmail = email === 'ramkich4u@gmail.com' || email === 'admin@gazette.com';
        const defaultRole: UserRole = isAdminEmail ? 'admin' : 'sales';
        // Create user profiles document
        const newProfile: UserProfile = {
          uid: cred.user.uid,
          email: email,
          displayName: name,
          role: defaultRole,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString()
        };
        try {
          await setDoc(doc(db, 'users', cred.user.uid), newProfile);
        } catch (dbError) {
          console.warn("Skipping users profiles Firestore registration offline:", dbError);
        }
        setProfile(newProfile);
        setRole(defaultRole);
      }
    } catch (error) {
      setLoading(false);
      throw error;
    }
  };

  const logout = async () => {
    setLoading(true);
    localStorage.removeItem('newspaper_offline_mode');
    setIsSimulated(false);
    try {
      await signOut(auth);
    } catch (error) {
      console.error("Sign Out failed:", error);
    } finally {
      setUser(null);
      setProfile(null);
      setRole('sales');
      setLoading(false);
    }
  };

  const setSimulatedRole = (newRole: UserRole, customEmail?: string) => {
    const emailStr = customEmail || (newRole === 'admin' ? 'admin@gazette.com' : 'sales.rep@gazette.com');
    setRole(newRole);
    setIsSimulated(true);
    localStorage.setItem('newspaper_offline_mode', 'true');
    localStorage.setItem('newspaper_offline_role', newRole);
    localStorage.setItem('newspaper_offline_email', emailStr);
    setProfile({
      uid: `offline-${emailStr}`,
      email: emailStr,
      displayName: newRole === 'admin' ? 'Sandbox Admin Manager' : `Salesperson: ${emailStr.split('@')[0]}`,
      role: newRole,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    });
  };

  return (
    <AuthContext.Provider value={{ 
      user, 
      profile, 
      role, 
      loading, 
      isSimulated,
      loginWithGoogle, 
      loginWithEmail,
      registerWithEmail,
      logout,
      setSimulatedRole
    }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be wrapped inside AuthProvider');
  }
  return context;
};
