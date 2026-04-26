function getWindowLocationOrigin() {
  if (typeof window === 'undefined') {
    return '';
  }
  return window.location.origin.replace(/\/$/, '');
}

export function getBackendBaseUrl() {
  const adminHost = typeof window !== 'undefined' && window.location.hostname.toLowerCase().startsWith('admin.');
  const adminBackendUrl = (process.env.REACT_APP_ADMIN_BACKEND_URL || '').trim().replace(/\/$/, '');
  const backendUrl = (process.env.REACT_APP_BACKEND_URL || '').trim().replace(/\/$/, '');

  if (adminHost) {
    return adminBackendUrl || getWindowLocationOrigin();
  }

  return backendUrl || getWindowLocationOrigin();
}
