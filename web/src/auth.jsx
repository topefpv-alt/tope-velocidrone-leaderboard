import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api } from './api.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [state, setState] = useState({ loading: true, session: null });
  const refresh = useCallback(async () => {
    try { setState({ loading: false, session: await api.session() }); }
    catch { setState({ loading: false, session: null }); }
  }, []);
  useEffect(() => { refresh(); return api.onAuthChange(refresh); }, [refresh]);
  const profile = state.session?.profile || null;
  const value = {
    loading: state.loading,
    profile,
    signedIn: !!state.session,
    approved: profile?.status === 'approved',
    admin: profile?.status === 'approved' && profile?.role === 'admin',
    manager: profile?.status === 'approved' && profile?.role === 'manager' && !!profile?.team_id,
    refresh,
  };
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
