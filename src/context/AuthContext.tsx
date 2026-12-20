import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  EmailAuthProvider,
  getAuth,
  onAuthStateChanged,
  reauthenticateWithCredential,
  signInWithEmailAndPassword,
  signOut,
  updatePassword,
  type User,
} from 'firebase/auth';
import { initializeApp, getApps, getApp } from 'firebase/app';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
const auth = getAuth(app);

interface AuthActionResult {
  ok: boolean;
  error?: string;
}

interface AuthContextValue {
  isAdmin: boolean;
  configured: boolean;
  envOverride: boolean;
  loading: boolean;
  refreshStatus: () => Promise<void>;
  setupAdmin: (password: string) => Promise<AuthActionResult>;
  login: (email: string, password: string) => Promise<AuthActionResult>;
  logout: () => Promise<void>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<AuthActionResult>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function mapFirebaseAuthError(err: unknown): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code)
      : '';

  switch (code) {
    case 'auth/invalid-email':
      return 'Format email admin tidak valid.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Email atau password admin salah.';
    case 'auth/too-many-requests':
      return 'Terlalu banyak percobaan login. Coba lagi beberapa saat.';
    case 'auth/network-request-failed':
      return 'Koneksi jaringan ke Firebase gagal.';
    case 'auth/weak-password':
      return 'Password baru minimal 6 karakter.';
    case 'auth/requires-recent-login':
      return 'Sesi terlalu lama. Silakan logout lalu login ulang.';
    default:
      return err instanceof Error ? err.message : 'Autentikasi Firebase gagal.';
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setLoading(false);
    });
    return () => unsubscribe();
  }, []);

  const isAdmin = user !== null;

  const refreshStatus = useCallback(async () => {
    setUser(auth.currentUser);
    setLoading(false);
  }, []);

  const setupAdmin = useCallback(async (): Promise<AuthActionResult> => {
    return {
      ok: false,
      error: 'Akun admin dibuat melalui Firebase Console → Authentication → Users.',
    };
  }, []);

  const login = useCallback(async (email: string, password: string): Promise<AuthActionResult> => {
    try {
      await signInWithEmailAndPassword(auth, email.trim(), password);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: mapFirebaseAuthError(err) };
    }
  }, []);

  const logout = useCallback(async () => {
    await signOut(auth);
  }, []);

  const changePassword = useCallback(
    async (currentPassword: string, newPassword: string): Promise<AuthActionResult> => {
      const currentUser = auth.currentUser;
      if (!currentUser || !currentUser.email) {
        return { ok: false, error: 'Admin sign-in required.' };
      }
      try {
        const credential = EmailAuthProvider.credential(currentUser.email, currentPassword);
        await reauthenticateWithCredential(currentUser, credential);
        await updatePassword(currentUser, newPassword);
        return { ok: true };
      } catch (err) {
        return { ok: false, error: mapFirebaseAuthError(err) };
      }
    },
    []
  );

  return (
    <AuthContext.Provider
      value={{
        isAdmin,
        configured: true,
        envOverride: false,
        loading,
        refreshStatus,
        setupAdmin,
        login,
        logout,
        changePassword,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
