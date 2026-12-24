const API_BASE = '/api';

export function getToken() {
  return localStorage.getItem('erp_token');
}

export function setToken(token) {
  if (token) localStorage.setItem('erp_token', token);
  else localStorage.removeItem('erp_token');
}

export function getImpersonatedTenantId() {
  return localStorage.getItem('erp_impersonated_tenant');
}

export function setImpersonatedTenantId(id) {
  if (id) localStorage.setItem('erp_impersonated_tenant', id);
  else localStorage.removeItem('erp_impersonated_tenant');
}

export async function apiFetch(path, options = {}) {
  const token = getToken();
  const impersonated = getImpersonatedTenantId();
  const headers = {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(impersonated ? { 'x-tenant-id': impersonated } : {}),
    ...(options.headers || {}),
  };

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}
