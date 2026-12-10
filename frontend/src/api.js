const base = (token) => `/api/p/${encodeURIComponent(token)}`;

async function req(url, opts = {}) {
  let res;
  try {
    res = await fetch(url, opts);
  } catch {
    throw new Error('Tidak bisa terhubung ke server');
  }
  if (!res.ok) {
    let msg = `Gagal (${res.status})`;
    try { msg = (await res.json()).error || msg; } catch { /* bukan JSON */ }
    const e = new Error(msg);
    e.status = res.status;
    throw e;
  }
  return res.json();
}

const json = (method, body) => ({ method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body ?? {}) });

export const api = {
  createProject: (name) => req('/api/projects', json('POST', { name })),
  getProject: (token, po) => req(base(token), po ? { headers: { 'x-po-token': po } } : undefined),
  claimPo: (token, name) => req(`${base(token)}/po`, json('POST', { name })),
  approve: (token, po, rev) => req(`${base(token)}/approve`, json('POST', { po, rev })),
  deleteProject: (token) => req(base(token), { method: 'DELETE' }),
  renameProject: (token, name) => req(base(token), json('PATCH', { name })),
  addItem: (token, fields) => req(`${base(token)}/items`, json('POST', fields)),
  updateItem: (token, id, fields) => req(`${base(token)}/items/${id}`, json('PATCH', fields)),
  deleteItem: (token, id) => req(`${base(token)}/items/${id}`, { method: 'DELETE' }),
  reorder: (token, ids) => req(`${base(token)}/items/reorder`, json('POST', { ids })),
  uploadFile: (token, itemId, file) => {
    const fd = new FormData();
    fd.append('file', file, file.name || 'screenshot.png');
    return req(`${base(token)}/items/${itemId}/attachments`, { method: 'POST', body: fd });
  },
  deleteAttachment: (token, id) => req(`${base(token)}/attachments/${id}`, { method: 'DELETE' }),
  fileUrl: (token, id) => `${base(token)}/files/${id}`,
  thumbUrl: (token, id) => `${base(token)}/files/${id}/thumb`,
  pdfUrl: (token, type = 'bug') => `${base(token)}/export.pdf?type=${type}`,
};

export const MAX_UPLOAD = 10 * 1024 * 1024;
export const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];

// Simpan project yang pernah dibuka di browser ini (hanya di localStorage).
const KEY = 'pandora.projects';
export function getRecent() {
  try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch { return []; }
}
export function rememberProject(token, name) {
  const list = getRecent().filter((p) => p.token !== token);
  list.unshift({ token, name, at: Date.now() });
  try { localStorage.setItem(KEY, JSON.stringify(list.slice(0, 20))); } catch { /* penuh/diblokir */ }
}
export function forgetProject(token) {
  try { localStorage.setItem(KEY, JSON.stringify(getRecent().filter((p) => p.token !== token))); } catch { /* abaikan */ }
}
