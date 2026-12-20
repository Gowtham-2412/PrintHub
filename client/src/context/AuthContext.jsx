import { createContext, useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import api, {
  getAccessToken,
  refreshSession,
  registerTokenRefreshListener,
  registerUnauthorizedHandler,
  setAccessToken,
} from '../services/AxiosSetup';

export const AuthContext = createContext();

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [shop, setShop] = useState(null);
  const [accessToken, setTokenState] = useState(null);
  const [loading, setLoading] = useState(true);

  const applySession = useCallback((data) => {
    const token = data?.accessToken || null;
    setAccessToken(token);
    setTokenState(token);
    setUser(data?.user || null);
    setShop(data?.user?.shop || null);
  }, []);

  const clearSession = useCallback(() => {
    setAccessToken(null);
    setTokenState(null);
    setUser(null);
    setShop(null);
  }, []);

  const refreshShop = useCallback(async () => {
    if (!getAccessToken()) return null;
    try {
      const { data } = await api.get('/shops/me');
      setShop(data.shop);
      return data.shop;
    } catch (error) {
      if (error.response?.status === 404) {
        setShop(null);
      }
      return null;
    }
  }, []);

  useEffect(() => {
    // Purge legacy localStorage JWT storage if present from older builds
    try {
      localStorage.removeItem('user');
    } catch {
      // Ignore
    }

    let active = true;

    registerUnauthorizedHandler(() => {
      if (active) clearSession();
    });

    registerTokenRefreshListener((data) => {
      if (!active || !data?.accessToken) return;
      setTokenState(data.accessToken);
      if (data.user) {
        setUser(data.user);
      }
    });

    const bootstrapSession = async (attempt = 0) => {
      try {
        const data = await refreshSession();
        if (!active) return;
        applySession(data);
        if (data?.user?.shop) {
          await refreshShop();
        }
        if (active) setLoading(false);
      } catch (err) {
        const status = err?.response?.status;
        // Retry once on transient proxy/restart errors before clearing the session
        if ((!status || status >= 500) && attempt < 1 && active) {
          setTimeout(() => {
            if (active) bootstrapSession(attempt + 1);
          }, 600);
          return;
        }
        if (active) {
          clearSession();
          setLoading(false);
        }
      }
    };

    bootstrapSession();

    return () => {
      active = false;
    };
  }, [applySession, clearSession, refreshShop]);

  const login = async (email, password) => {
    const { data } = await api.post('/auth/login', { email, password });
    applySession(data);
    if (data?.user?.shop) {
      await refreshShop();
    }
    return data;
  };

  const register = async (userData) => {
    const { data } = await api.post('/auth/register', userData);
    applySession(data);
    if (data?.user?.shop) {
      await refreshShop();
    }
    return data;
  };

  const logout = async () => {
    try {
      await api.post('/auth/logout');
    } catch {
      // Always clear local memory state
    }
    clearSession();
    toast.success('Logged out successfully');
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        shop,
        setShop,
        accessToken,
        login,
        register,
        logout,
        refreshShop,
        loading,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};
