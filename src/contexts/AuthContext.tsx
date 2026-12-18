import { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import { authAPI } from '../services/api';

interface User {
  id: number;
  email: string | null;
  phoneNumber?: string | null;
  name: string;
  role: string;
  zoneId?: number | null;
  woredaId?: number | null;
  departmentId?: number | null;
  departmentName?: string | null;
  departmentLogoUrl?: string | null;
  zoneName?: string | null;
  woredaName?: string | null;
}

interface AuthContextType {
  user: User | null;
  token: string | null;
  isLoading: boolean;
  login: (identifier: string, password: string) => Promise<{ success: boolean; error?: string }>;
  register: (email: string, password: string, name: string) => Promise<{ success: boolean; error?: string }>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    // Check for existing session
    const storedToken = localStorage.getItem('auth_token');
    const storedUser = localStorage.getItem('auth_user');

    if (storedToken && storedUser) {
      setToken(storedToken);
      setUser(JSON.parse(storedUser));

      authAPI.getMe(storedToken)
        .then((me) => {
          if (me?.user) {
            setUser(me.user);
            localStorage.setItem('auth_user', JSON.stringify(me.user));
          }
        })
        .catch(() => {
          // Silent: fall back to stored session
        })
        .finally(() => setIsLoading(false));
      return;
    }

    setIsLoading(false);
  }, []);

  const register = async (email: string, password: string, name: string) => {
    try {
      const response = await authAPI.register(email, password, name);

      if (response.success) {
        return { success: true };
      }

      return { success: false, error: 'Registration failed' };
    } catch (error: any) {
      console.error('Registration error:', error);
      return { success: false, error: error.message || 'Registration failed' };
    }
  };

  const login = async (identifier: string, password: string) => {
    try {
      const response = await authAPI.login(identifier, password);

      if (response.success && response.token) {
        const userData: User = {
          id: response.user.id,
          email: response.user.email,
          phoneNumber: response.user.phoneNumber ?? null,
          name: response.user.name,
          role: response.user.role,
          zoneId: response.user.zoneId ?? null,
          woredaId: response.user.woredaId ?? null,
          departmentId: response.user.departmentId ?? null,
          departmentName: response.user.departmentName ?? response.user.department_name ?? null,
          departmentLogoUrl: response.user.departmentLogoUrl ?? response.user.department_logo_url ?? null,
          zoneName: response.user.zoneName ?? response.user.zone_name ?? null,
          woredaName: response.user.woredaName ?? response.user.woreda_name ?? null,
        };

        setUser(userData);
        setToken(response.token);

        // Store in localStorage
        localStorage.setItem('auth_token', response.token);
        localStorage.setItem('auth_refresh_token', response.refreshToken);
        localStorage.setItem('auth_user', JSON.stringify(userData));

        return { success: true };
      }

      return { success: false, error: 'Login failed' };
    } catch (error: any) {
      console.error('Login error:', error);
      return { success: false, error: error.message || 'Invalid email or password' };
    }
  };

  const logout = () => {
    const storedToken = localStorage.getItem('auth_token');
    const storedRefreshToken = localStorage.getItem('auth_refresh_token');

    // Call logout API if tokens exist
    if (storedToken && storedRefreshToken) {
      authAPI.logout(storedToken, storedRefreshToken).catch(console.error);
    }

    // Clear state and localStorage
    setUser(null);
    setToken(null);
    localStorage.removeItem('auth_token');
    localStorage.removeItem('auth_refresh_token');
    localStorage.removeItem('auth_user');

  };

  return (
    <AuthContext.Provider value={{ user, token, isLoading, login, register, logout }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
