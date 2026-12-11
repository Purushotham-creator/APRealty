const API_BASE_URL = typeof process !== 'undefined' && process.env?.EXPO_PUBLIC_API_URL
  ? process.env.EXPO_PUBLIC_API_URL.replace(/\/+$/, '')
  : '';

async function parseResponse(response) {
  if (response.status === 204) return null;
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(result.error || `CRM request failed (${response.status}).`);
    error.status = response.status;
    throw error;
  }
  return result;
}

async function crmRequest(path, { method = 'GET', body } = {}) {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    method,
    credentials: 'include',
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  return parseResponse(response);
}

async function crmUpload(path, formData) {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    method:'POST',
    credentials:'include',
    body:formData
  });
  return parseResponse(response);
}

module.exports = { API_BASE_URL, crmRequest, crmUpload };
