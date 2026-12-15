import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api } from './api.js';
import { hasRole } from './roles.jsx';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [state, setState] = useState({ loading: true, session: null });
  const refresh = useCallback(async () => {
    try { setState({ loading: false, session: await api.session(), error: null }); }
    catch (e) { console.error('[login]', e); setState({ loading: false, session: null, error: e?.message || String(e) }); }
  }, []);
  useEffect(() => { refresh(); return api.onAuthChange(refresh); }, [refresh]);
  const profile = state.session?.profile || null;
  const value = {
    loading: state.loading,
    error: state.error || null,
    profile,
    signedIn: !!state.session,
    approved: profile?.status === 'approved',
    admin: profile?.status === 'approved' && hasRole(profile, 'admin'),
    raceManager: profile?.status === 'approved' && (hasRole(profile, 'race_manager') || hasRole(profile, 'admin')),
    manager: profile?.status === 'approved' && hasRole(profile, 'team_manager') && !!profile?.team_id,
    pilot: profile?.status === 'approved' && hasRole(profile, 'pilot'),
    refresh,
  };
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
