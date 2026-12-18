import { API_BASE_URL } from '@/services/api';

let isRedirectingToAuth = false;

const clearAuthStorage = () => {
  localStorage.removeItem('auth_token');
  localStorage.removeItem('auth_refresh_token');
  localStorage.removeItem('auth_user');
};

const redirectToAuth = () => {
  if (isRedirectingToAuth) return;
  isRedirectingToAuth = true;

  clearAuthStorage();

  if (window.location.pathname !== '/auth') {
    window.location.replace('/auth');
    return;
  }

  isRedirectingToAuth = false;
};

const isAuthEndpoint = (url: string) => {
  return (
    url.includes('/auth/login') ||
    url.includes('/auth/register') ||
    url.includes('/auth/refresh') ||
    url.includes('/auth/forgot-password') ||
    url.includes('/auth/reset-password')
  );
};

export const installAuthInterceptor = () => {
  if (typeof window === 'undefined') return;

  const globalWithInterceptor = window as typeof window & { __authInterceptorInstalled?: boolean };
  if (globalWithInterceptor.__authInterceptorInstalled) return;
  globalWithInterceptor.__authInterceptorInstalled = true;

  const originalFetch = window.fetch.bind(window);

  window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const response = await originalFetch(input, init);

    const requestUrl = typeof input === 'string'
      ? input
      : input instanceof URL
        ? input.toString()
        : input.url;

    const isApiCall = requestUrl.includes(API_BASE_URL) || requestUrl.includes('/api/');

    if (!isApiCall || response.status !== 401 || isAuthEndpoint(requestUrl)) {
      return response;
    }

    try {
      const body = await response.clone().json();
      const message = String(body?.error?.message || body?.message || '').toLowerCase();
      const code = String(body?.error?.code || '').toUpperCase();
      const isExpiredToken =
        message.includes('jwt expired') ||
        message.includes('token expired') ||
        code === 'TOKEN_EXPIRED' ||
        code === 'INVALID_TOKEN';

      if (isExpiredToken) {
        redirectToAuth();
      }
    } catch {
      // If response is not JSON, still treat unauthorized API response as session end.
      redirectToAuth();
    }

    return response;
  };
};
