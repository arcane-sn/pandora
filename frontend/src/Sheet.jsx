import React, { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import {
  Alert, Box, Button, ButtonBase, CircularProgress, Container, IconButton, InputAdornment, InputBase, Paper,
  Dialog, DialogActions, DialogContent, DialogTitle, Snackbar, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, TextField, Tooltip,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import AddPhotoAlternateOutlinedIcon from '@mui/icons-material/AddPhotoAlternateOutlined';
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpward';
import ArrowDownwardIcon from '@mui/icons-material/ArrowDownward';
import CheckIcon from '@mui/icons-material/Check';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutlined';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import FileDownloadOutlinedIcon from '@mui/icons-material/FileDownloadOutlined';
import SearchIcon from '@mui/icons-material/Search';
import { api, rememberProject, forgetProject, MAX_UPLOAD, IMAGE_TYPES } from './api.js';
import { CellModel } from './cellModel.js';
import { copyText, formatSize } from './util.js';
import { T, MONO, RADIUS } from './theme.js';
import { STATUS, SEVERITY, RESULT, Approval, AppHeader, SaveStatus, PillSelect, StatusTabs, TextCell, ConfirmDialog, DeleteProjectDialog, Lightbox } from './ui.jsx';
import ItemDrawer from './ItemDrawer.jsx';

const POLL_MS = 10000;

// Setiap baris tampil sebagai kartu: border tipis di sekeliling, sudut hanya di ujung kiri dan kanan.
const rowSx = (sel) => {
  const edge = `1px solid ${sel ? T.accent : T.line}`;
  return {
    '& > td': { bgcolor: T.surface, borderTop: edge, borderBottom: edge },
    '& > td:first-of-type': { borderLeft: edge, borderRadius: `${RADIUS.card} 0 0 ${RADIUS.card}` },
    '& > td:last-of-type': { borderRight: edge, borderLeft: `1px solid ${T.line}`, borderRadius: `0 ${RADIUS.card} ${RADIUS.card} 0` },
  };
};
const cellSx = { p: 0.25, height: 82, verticalAlign: 'top', borderLeft: `1px solid ${T.line}` };
const headSx = {
  bgcolor: T.bg, border: 0, borderBottom: `1px solid ${T.line}`, px: 1.5, py: 0.75, color: T.muted,
  fontFamily: MONO, fontSize: 11, fontWeight: 600, textTransform: 'uppercase', letterSpacing: 0.6,
};
const actionSx = { width: 30, height: 30 };

export default function Sheet({ token, goHome }) {
  const [project, setProject] = useState(null);
  const [items, setItems] = useState([]);
  const [error, setError] = useState(null); // {status, message}
  const [toast, setToast] = useState(null);
  const [selected, setSelected] = useState(null);
  const [statusFilter, setStatusFilter] = useState('all');
  const [query, setQuery] = useState('');
  const [lightbox, setLightbox] = useState(null); // {itemId, index}
  const [dragId, setDragId] = useState(null);
  const [uploading, setUploading] = useState(0);
  const [copied, setCopied] = useState(false);
  const [name, setName] = useState('');
  const [sync, setSync] = useState('ok'); // ok | offline
  const [cellCounts, setCellCounts] = useState({ pending: 0, failed: 0 });
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [confirmState, setConfirmState] = useState(null);
  const [drawerId, setDrawerId] = useState(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [tab, setTab] = useState(() => (new URLSearchParams(location.search).get('tab') === 'test' ? 'test' : 'bug'));
  // Token PO ada di #hash supaya tidak pernah ikut terkirim sebagai URL ke server/log.
  const [po, setPo] = useState(() => new URLSearchParams(location.hash.slice(1)).get('po'));
  const [claim, setClaim] = useState(null); // {name} saat mengisi, {link} setelah jadi
  const cellStates = useRef(new Map());
  const busy = useRef(0);
  const seq = useRef(0);
  const fileInput = useRef(null);
  const uploadTarget = useRef(null);
  const selectedRef = useRef(null);
  selectedRef.current = drawerOpen ? drawerId : selected; // tujuan Ctrl+V: drawer bila terbuka
  const itemsRef = useRef([]);

  const report = useCallback((key, status) => {
    const m = cellStates.current;
    if (status === 'idle') m.delete(key); else m.set(key, status);
    let pending = 0, failed = 0;
    for (const v of m.values()) { if (v === 'error') failed++; else pending++; }
    setCellCounts((c) => (c.pending === pending && c.failed === failed ? c : { pending, failed }));
  }, []);

  // Peringatan bila meninggalkan halaman dengan perubahan yang belum tersimpan.
  useEffect(() => {
    const on = (e) => {
      if (cellStates.current.size === 0) return;
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', on);
    return () => window.removeEventListener('beforeunload', on);
  }, []);

  useEffect(() => {
    document.title = project?.name ? `${project.name} – PANDORA` : 'PANDORA';
    return () => { document.title = 'PANDORA'; };
  }, [project?.name]);

  const say = useCallback((msg, kind = 'error') => {
    setToast((prev) => (kind === 'ok' && prev?.kind === 'error' && Date.now() - prev.at < 4000 ? prev : { msg, kind, at: Date.now() }));
  }, []);
  useEffect(() => {
    if (!toast) return undefined;
    const t = setTimeout(() => setToast(null), toast.kind === 'error' ? 6000 : 2500);
    return () => clearTimeout(t);
  }, [toast]);

  const load = useCallback(async () => {
    const mySeq = seq.current;
    try {
      const d = await api.getProject(token, po);
      if (busy.current > 0 || seq.current !== mySeq) return; // ada perubahan lokal yang sedang berjalan
      setProject(d.project);
      setName((n) => (document.activeElement?.id === 'proj-name' ? n : d.project.name));
      setItems(d.items);
      setError(null);
      setSync('ok');
      rememberProject(token, d.project.name);
    } catch (e) {
      if (e.status === 404) { setError({ status: 404, message: 'Project tidak ditemukan. Cek kembali link-nya.' }); forgetProject(token); }
      else if (!project) setError({ status: e.status || 0, message: e.message });
      else setSync('offline');
    }
  }, [token, po, project, say]);

  const loadRef = useRef(load);
  loadRef.current = load;
  useEffect(() => {
    loadRef.current();
    const t = setInterval(() => { if (!document.hidden) loadRef.current(); }, POLL_MS);
    const vis = () => { if (!document.hidden) loadRef.current(); };
    document.addEventListener('visibilitychange', vis);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', vis); };
  }, [token]);

  // Bungkus mutasi: cegah polling menimpa perubahan yang sedang berjalan.
  const mutate = useCallback(async (fn) => {
    busy.current += 1; seq.current += 1;
    try { return await fn(); } finally {
      busy.current -= 1; seq.current += 1;
      // Muat ulang supaya status approval & test_rev langsung mengikuti perubahan.
      if (!busy.current) setTimeout(() => loadRef.current(), 0);
    }
  }, []);

  const renumber = (list) => {
    const count = { bug: 0, test: 0 };
    return list.map((i) => { const no = ++count[i.type]; return i.no === no ? i : { ...i, no }; });
  };
  const isTest = tab === 'test';
  const titleLabel = isTest ? 'Skenario' : 'Judul';
  const groupLabel = isTest ? 'Modul' : 'Project';
  const tabItems = useMemo(() => items.filter((i) => i.type === tab), [items, tab]);

  function switchTab(next) {
    setTab(next); setStatusFilter('all'); setQuery(''); setSelected(null); // Ctrl+V tidak boleh jatuh ke baris tersembunyi
    history.replaceState(null, '', `${location.pathname}${next === 'test' ? '?tab=test' : ''}${location.hash}`);
  }
  const patchLocal = (id, fields) => setItems((list) => list.map((i) => (i.id === id ? { ...i, ...fields } : i)));

  async function saveField(item, field, value) {
    const prev = item[field];
    patchLocal(item.id, { [field]: value });
    try {
      await mutate(() => api.updateItem(token, item.id, { [field]: value }));
    } catch (e) {
      patchLocal(item.id, { [field]: prev });
      say(`Gagal menyimpan: ${e.message}`);
    }
  }

  // Dipanggil oleh sel teks (via CellModel). Melempar bila gagal supaya teks dipertahankan.
  const saveText = useCallback(async (id, field, value) => {
    await mutate(() => api.updateItem(token, id, { [field]: value }));
    patchLocal(id, { [field]: value });
    setSync('ok');
  }, [token, mutate]);

  // Satu CellModel per (item, field), dipakai bersama oleh sel grid dan drawer: satu antrean simpan, teks selalu sama.
  const models = useRef(new Map());
  const getModel = useCallback((item, field) => {
    const key = `${item.id}:${field}`;
    let m = models.current.get(key);
    if (!m) {
      m = new CellModel({
        value: item[field],
        save: (v) => saveText(item.id, field, v),
        onChange: (snap) => { if (models.current.get(key) === m) report(key, snap.status); },
      });
      models.current.set(key, m);
    }
    return m;
  }, [saveText, report]);
  useEffect(() => () => { for (const m of models.current.values()) m.dispose(); }, []);

  // Item yang sudah dihapus (oleh kita atau orang lain): hentikan simpan ulang dan tutup drawernya.
  useEffect(() => {
    if (!project) return;
    const ids = new Set(items.map((i) => String(i.id)));
    let lost = false;
    for (const [key, m] of models.current) {
      if (ids.has(key.slice(0, key.lastIndexOf(':')))) continue;
      if (m.dirty) lost = true;
      models.current.delete(key);
      m.revert();
      report(key, 'idle');
    }
    if (lost) say('Baris yang sedang diedit sudah dihapus; perubahan terakhirnya tidak tersimpan.');
    if (drawerOpen && !ids.has(String(drawerId))) setDrawerOpen(false);
  }, [items, project, drawerOpen, drawerId, report, say]);

  const openDrawer = (id) => { setSelected(id); setDrawerId(id); setDrawerOpen(true); };
  const pickFiles = (id) => { uploadTarget.current = id; setSelected(id); fileInput.current?.click(); };

  async function addRow() {
    // B7: baris baru harus terlihat; filter yang menyembunyikannya direset.
    if (statusFilter !== 'all' || query.trim()) {
      setStatusFilter('all'); setQuery('');
      say('Filter direset supaya baris baru terlihat', 'ok');
    }
    try {
      const it = await mutate(() => api.addItem(token, { type: tab }));
      setItems((l) => [...l, it]);
      setSelected(it.id);
      setTimeout(() => document.querySelector(`[data-row="${it.id}"] textarea[aria-label="${titleLabel}"]`)?.focus(), 30);
    } catch (e) { say(`Gagal menambah baris: ${e.message}`); }
  }

  function removeRow(item) {
    const n = item.attachments.length;
    setConfirmState({
      title: `Hapus baris #${item.no}?`,
      body: `${item.title ? `“${item.title}”` : 'Baris ini'}${n ? ` beserta ${n} screenshot` : ''} akan dihapus permanen. Tidak bisa dibatalkan.`,
      confirmLabel: 'Hapus baris',
      run: async () => {
        try {
          await mutate(() => api.deleteItem(token, item.id));
          setItems((l) => renumber(l.filter((i) => i.id !== item.id)));
          if (selectedRef.current === item.id) setSelected(null);
        } catch (e) { say(`Gagal menghapus: ${e.message}`); }
      },
    });
  }

  async function move(item, dir) {
    const idx = tabItems.findIndex((i) => i.id === item.id);
    const to = idx + dir;
    if (to < 0 || to >= tabItems.length) return;
    const next = [...tabItems];
    [next[idx], next[to]] = [next[to], next[idx]];
    const before = items;
    setItems(renumber([...items.filter((i) => i.type !== tab), ...next]));
    try { await mutate(() => api.reorder(token, next.map((i) => i.id))); }
    catch (e) { setItems(before); say(`Gagal mengurutkan: ${e.message}`); }
  }

  const uploadFiles = useCallback(async (itemId, files) => {
    if (itemId == null) { say('Pilih (klik) sebuah baris dulu, lalu tempel gambarnya.'); return; }
    for (const f of files) {
      if (!IMAGE_TYPES.includes(f.type)) { say(`“${f.name || 'file'}” bukan gambar yang didukung (png, jpg, webp, gif).`); continue; }
      if (f.size > MAX_UPLOAD) { say(`“${f.name || 'file'}” ${formatSize(f.size)} melebihi batas 10 MB.`); continue; }
      setUploading((n) => n + 1);
      try {
        const att = await mutate(() => api.uploadFile(token, itemId, f));
        setItems((l) => l.map((i) => (i.id === itemId ? { ...i, attachments: [...i.attachments, att] } : i)));
        say('Screenshot ditambahkan', 'ok');
      } catch (e) { say(`Upload gagal: ${e.message}`); }
      finally { setUploading((n) => n - 1); }
    }
  }, [token, mutate, say]);

  function removeAttachment(a) {
    setConfirmState({
      title: 'Hapus screenshot ini?',
      body: `${a.filename} akan dihapus permanen. Tidak bisa dibatalkan.`,
      confirmLabel: 'Hapus screenshot',
      run: async () => {
        try {
          await mutate(() => api.deleteAttachment(token, a.id));
          setItems((l) => l.map((i) => (i.id === a.item_id ? { ...i, attachments: i.attachments.filter((x) => x.id !== a.id) } : i)));
          setLightbox((lb) => {
            if (!lb) return lb;
            const it = itemsRef.current.find((i) => i.id === lb.itemId);
            const left = (it?.attachments.length ?? 1) - 1;
            return left <= 0 ? null : { ...lb, index: Math.min(lb.index, left - 1) };
          });
        } catch (e) { say(`Gagal menghapus screenshot: ${e.message}`); }
      },
    });
  }

  // Ctrl+V gambar dari clipboard -> baris terpilih. Teks biasa tetap normal.
  useEffect(() => {
    const onPaste = (e) => {
      const cd = e.clipboardData;
      if (!cd) return;
      let files = [...(cd.files || [])].filter((f) => f.type.startsWith('image/'));
      if (!files.length) files = [...(cd.items || [])].filter((it) => it.kind === 'file' && it.type.startsWith('image/')).map((it) => it.getAsFile()).filter(Boolean);
      if (!files.length) return;
      e.preventDefault();
      uploadFiles(selectedRef.current, files);
    };
    const stop = (e) => { if (e.dataTransfer?.types?.includes('Files')) e.preventDefault(); };
    document.addEventListener('paste', onPaste);
    window.addEventListener('dragover', stop);
    window.addEventListener('drop', stop);
    return () => { document.removeEventListener('paste', onPaste); window.removeEventListener('dragover', stop); window.removeEventListener('drop', stop); };
  }, [uploadFiles]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return tabItems.filter((i) => {
      if (statusFilter !== 'all' && i.status !== statusFilter) return false;
      if (!q) return true;
      return [String(i.no), i.project_name, i.title, i.description, i.expected, i.actual].some((s) => s.toLowerCase().includes(q));
    });
  }, [tabItems, statusFilter, query]);
  const filtering = statusFilter !== 'all' || query.trim() !== '';

  async function rename() {
    const n = name.trim();
    if (!n || n === project.name) { setName(project.name); return; }
    try {
      await mutate(() => api.renameProject(token, n));
      setProject((p) => ({ ...p, name: n }));
      rememberProject(token, n);
    } catch (e) { setName(project.name); say(`Gagal mengganti nama: ${e.message}`); }
  }

  async function copyLink() {
    await copyText(`${location.origin}/p/${token}${isTest ? '?tab=test' : ''}`); // tidak pernah memuat token PO
    setCopied(true); setTimeout(() => setCopied(false), 1500);
  }

  async function approve() {
    try {
      await mutate(() => api.approve(token, po, project.test_rev));
      say('Hasil test di-approve', 'ok');
    } catch (e) { say(e.message); }
  }

  async function claimPo() {
    try {
      const r = await mutate(() => api.claimPo(token, claim.name.trim()));
      history.replaceState(null, '', `${location.pathname}?tab=test#po=${r.po}`);
      setPo(r.po);
      setClaim({ link: location.href });
    } catch (e) { setClaim(null); say(e.message); }
  }

  itemsRef.current = items;

  if (error) {
    return (
      <Box sx={{ minHeight: '100vh' }}>
        <AppHeader goHome={goHome} />
        <Container maxWidth="sm" sx={{ py: 8 }}>
          <Paper variant="outlined" sx={{ p: 3, borderRadius: RADIUS.card }}>
            <Alert severity="error" role="alert" sx={{ mb: 2 }}>{error.message}</Alert>
            <Box sx={{ display: 'flex', gap: 1 }}>
              <Button variant="contained" onClick={goHome}>Ke beranda</Button>
              <Button color="inherit" variant="outlined" onClick={() => { setError(null); load(); }}>Coba lagi</Button>
            </Box>
          </Paper>
        </Container>
      </Box>
    );
  }
  if (!project) return <Box sx={{ display: 'grid', placeItems: 'center', height: '100vh' }}><CircularProgress /></Box>;

  const lbItem = lightbox && items.find((i) => i.id === lightbox.itemId);
  const drawerItem = items.find((i) => i.id === drawerId) || null;
  const centered = { width: '100%', maxWidth: 1600, mx: 'auto', px: { xs: 2, md: 3 } };

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', height: '100vh', bgcolor: T.bg }}>
      <AppHeader goHome={goHome}>
        <SaveStatus counts={cellCounts} sync={sync} />
      </AppHeader>

      <Box sx={{ ...centered, flexShrink: 0, pt: 1.5, display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 1 }}>
        <Box component="nav" aria-label="Breadcrumb" sx={{ display: 'flex', alignItems: 'center', gap: 0.75, flex: '1 1 320px', minWidth: 0 }}>
          <Box component="a" href="/" onClick={(e) => { e.preventDefault(); goHome(); }}
            sx={{ color: T.muted, textDecoration: 'none', fontWeight: 600, '&:hover': { color: T.text } }}>Projects</Box>
          <Box component="span" aria-hidden sx={{ color: T.lineHi }}>/</Box>
          {/* Lebar input mengikuti panjang nama supaya tidak terpotong. */}
          <Box sx={{ display: 'inline-grid', minWidth: 0, maxWidth: '100%', fontSize: 17, fontWeight: 700 }}>
            <Box component="span" aria-hidden sx={{ gridArea: '1 / 1', visibility: 'hidden', whiteSpace: 'pre', overflow: 'hidden', px: 1.25, height: 0 }}>{name || ' '}</Box>
            <InputBase id="proj-name" value={name} onChange={(e) => setName(e.target.value)} onBlur={rename}
              onKeyDown={(e) => { if (e.key === 'Enter') e.target.blur(); }}
              inputProps={{ 'aria-label': 'Nama project', maxLength: 200, size: 1 }}
              sx={{ gridArea: '1 / 1', width: '100%', minWidth: 60, font: 'inherit', px: 1, py: 0.25, borderRadius: RADIUS.control, border: '1px solid transparent',
                '& input': { textOverflow: 'ellipsis' }, '&:hover': { borderColor: T.lineHi }, '&.Mui-focused': { borderColor: T.accent, bgcolor: T.surface } }} />
          </Box>
        </Box>
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
          <Box role="group" aria-label="Jenis daftar" sx={{ display: 'flex', p: '3px', gap: '3px', mr: 1, border: `1px solid ${T.lineHi}`, borderRadius: RADIUS.control }}>
            {[['bug', 'Bug List'], ['test', 'Test Case']].map(([v, l]) => (
              <Button key={v} size="small" variant={tab === v ? 'contained' : 'text'} color={tab === v ? 'primary' : 'inherit'} aria-pressed={tab === v} onClick={() => switchTab(v)}>{l}</Button>
            ))}
          </Box>
          <Button color="inherit" variant="outlined" startIcon={copied ? <CheckIcon /> : <ContentCopyIcon />} onClick={copyLink}>{copied ? 'Tersalin' : 'Salin link'}</Button>
          <Button color="inherit" variant="outlined" component="a" href={api.pdfUrl(token, tab)} download startIcon={<FileDownloadOutlinedIcon />}>Export PDF</Button>
          <Tooltip title="Hapus project beserta semua isinya">
            <Button color="error" variant="outlined" startIcon={<DeleteOutlineIcon />} onClick={() => setDeleteOpen(true)}>Hapus project</Button>
          </Tooltip>
        </Box>
      </Box>

      <Box sx={{ flexShrink: 0, mt: 0.5, borderBottom: `1px solid ${T.line}` }}>
        <Box sx={{ ...centered, display: 'flex', alignItems: 'center', flexWrap: 'wrap', columnGap: 2 }}>
          <StatusTabs value={statusFilter} onChange={setStatusFilter} items={tabItems} statuses={isTest ? RESULT : STATUS} />
          {isTest && <Approval project={project} items={tabItems} onApprove={approve} onClaim={() => setClaim({ name: '' })} />}
          <Box sx={{ display: 'flex', gap: 1, flex: '1 1 320px', py: 1, justifyContent: 'flex-end' }}>
            <TextField type="search" placeholder={`Cari nomor, ${groupLabel.toLowerCase()}, ${titleLabel.toLowerCase()}…`} value={query} onChange={(e) => setQuery(e.target.value)}
              slotProps={{ htmlInput: { 'aria-label': 'Cari' }, input: { startAdornment: <InputAdornment position="start"><SearchIcon fontSize="small" sx={{ color: T.muted }} /></InputAdornment> } }}
              sx={{ flex: 1, maxWidth: 420, '& input': { fontSize: 13.5 } }} />
            <Button variant="contained" startIcon={<AddIcon />} onClick={addRow} sx={{ whiteSpace: 'nowrap' }}>Tambah baris</Button>
          </Box>
        </Box>
      </Box>

      <Box sx={{ ...centered, flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
        <TableContainer sx={{ flex: 1, minHeight: 0 }}>
          <Table stickyHeader size="small" sx={{ tableLayout: 'fixed', minWidth: 1220, borderCollapse: 'separate', borderSpacing: '0 6px', '& td': { border: 0, p: 0 } }}>
            <TableHead>
              <TableRow>
                <TableCell sx={{ ...headSx, width: 66, textAlign: 'center' }}>No</TableCell>
                <TableCell sx={{ ...headSx, width: 120 }}>{groupLabel}</TableCell>
                {[titleLabel, 'Langkah', 'Expected', 'Actual'].map((h) => <TableCell key={h} sx={headSx}>{h}</TableCell>)}
                <TableCell sx={{ ...headSx, width: 236 }}>Screenshot</TableCell>
                <TableCell sx={{ ...headSx, width: 136 }}>{isTest ? 'Hasil' : 'Status'}</TableCell>
                {!isTest && <TableCell sx={{ ...headSx, width: 112 }}>Severity</TableCell>}
                <TableCell aria-label="Aksi" sx={{ ...headSx, width: 74 }} />
              </TableRow>
            </TableHead>
            <TableBody>
              {visible.map((it) => (
                <TableRow key={it.id} data-row={it.id} aria-selected={selected === it.id} sx={rowSx(selected === it.id)}
                  onClick={() => setSelected(it.id)} onFocusCapture={() => setSelected(it.id)}>
                  <TableCell className="c-no" sx={{ height: 82, verticalAlign: 'top' }}>
                    <Tooltip title="Buka detail">
                      <ButtonBase aria-label={`Buka detail #${it.no}`} onClick={(e) => { e.stopPropagation(); openDrawer(it.id); }}
                        sx={{ width: '100%', height: '100%', minHeight: 80, display: 'flex', alignItems: 'flex-start', justifyContent: 'center', pt: 1.25, borderRadius: `${RADIUS.card} 0 0 ${RADIUS.card}`,
                          '&:hover span': { bgcolor: T.accent, color: '#fff' }, '&.Mui-focusVisible': { outline: `2px solid ${T.accentHi}`, outlineOffset: -2 } }}>
                        <Box component="span" sx={{ minWidth: 40, py: 0.4, px: 0.5, borderRadius: RADIUS.badge, bgcolor: T.accentSoft, color: '#a3a1ff', fontFamily: MONO, fontSize: 12, fontWeight: 700 }}>#{it.no}</Box>
                      </ButtonBase>
                    </Tooltip>
                  </TableCell>
                  <TableCell sx={cellSx}><TextCell label={groupLabel} maxLength={200} model={getModel(it, 'project_name')} value={it.project_name} /></TableCell>
                  <TableCell sx={cellSx}><TextCell strong label={titleLabel} model={getModel(it, 'title')} value={it.title} /></TableCell>
                  <TableCell sx={cellSx}><TextCell label="Langkah" model={getModel(it, 'description')} value={it.description} /></TableCell>
                  <TableCell sx={cellSx}><TextCell label="Expected" model={getModel(it, 'expected')} value={it.expected} /></TableCell>
                  <TableCell sx={cellSx}><TextCell label="Actual" model={getModel(it, 'actual')} value={it.actual} /></TableCell>
                  <TableCell className="c-shot"
                    sx={{ ...cellSx, ...(dragId === it.id ? { outline: `2px dashed ${T.accentHi}`, outlineOffset: -3 } : {}) }}
                    onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setDragId(it.id); } }}
                    onDragLeave={() => setDragId((d) => (d === it.id ? null : d))}
                    onDrop={(e) => { e.preventDefault(); setDragId(null); setSelected(it.id); uploadFiles(it.id, [...e.dataTransfer.files]); }}>
                    <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75, p: 0.75 }}>
                      {it.attachments.map((a, idx) => (
                        <ButtonBase key={a.id} className="thumb" title={a.filename} aria-label={`Lihat ${a.filename}`}
                          sx={{ height: 64, borderRadius: RADIUS.badge, overflow: 'hidden', border: `1px solid ${T.lineHi}`, bgcolor: T.bg, lineHeight: 0,
                            '&:hover': { borderColor: T.accentHi }, '&.Mui-focusVisible': { outline: `2px solid ${T.accentHi}` } }}
                          onClick={(e) => { e.stopPropagation(); setSelected(it.id); setLightbox({ itemId: it.id, index: idx }); }}>
                          <img src={api.thumbUrl(token, a.id)} alt={a.filename} loading="lazy" decoding="async"
                            style={{ display: 'block', height: 62, maxWidth: 80, minWidth: 36, width: 'auto', objectFit: 'cover' }} />
                        </ButtonBase>
                      ))}
                      <Tooltip title="Upload gambar (atau Ctrl+V / drag-drop)">
                        <IconButton aria-label="Upload screenshot" sx={{ width: 32, height: 64, border: `1px dashed ${T.lineHi}`, borderRadius: RADIUS.badge }}
                          onClick={(e) => { e.stopPropagation(); pickFiles(it.id); }}>
                          <AddPhotoAlternateOutlinedIcon fontSize="small" />
                        </IconButton>
                      </Tooltip>
                    </Box>
                  </TableCell>
                  <TableCell sx={{ ...cellSx, pt: 0.5 }}><PillSelect label="Status" value={it.status} options={isTest ? RESULT : STATUS} onOpen={() => setSelected(it.id)} onChange={(v) => saveField(it, 'status', v)} /></TableCell>
                  {!isTest && <TableCell sx={{ ...cellSx, pt: 0.5 }}><PillSelect label="Severity" value={it.severity} options={SEVERITY} onOpen={() => setSelected(it.id)} onChange={(v) => saveField(it, 'severity', v)} /></TableCell>}
                  <TableCell sx={{ verticalAlign: 'top' }}>
                    <Box sx={{ display: 'grid', gridTemplateColumns: '30px 30px', justifyContent: 'center', gap: 0.5, py: 0.75 }}>
                      <Tooltip title="Buka detail"><IconButton size="small" aria-label="Edit di panel" sx={actionSx} onClick={(e) => { e.stopPropagation(); openDrawer(it.id); }}><EditOutlinedIcon sx={{ fontSize: 17 }} /></IconButton></Tooltip>
                      <Tooltip title="Hapus baris"><IconButton size="small" aria-label="Hapus baris" sx={{ ...actionSx, '&:hover': { color: T.danger } }} onClick={(e) => { e.stopPropagation(); removeRow(it); }}><DeleteOutlineIcon sx={{ fontSize: 17 }} /></IconButton></Tooltip>
                      <Tooltip title="Naik"><span><IconButton size="small" aria-label="Naik" disabled={filtering} sx={actionSx} onClick={(e) => { e.stopPropagation(); move(it, -1); }}><ArrowUpwardIcon sx={{ fontSize: 17 }} /></IconButton></span></Tooltip>
                      <Tooltip title="Turun"><span><IconButton size="small" aria-label="Turun" disabled={filtering} sx={actionSx} onClick={(e) => { e.stopPropagation(); move(it, 1); }}><ArrowDownwardIcon sx={{ fontSize: 17 }} /></IconButton></span></Tooltip>
                    </Box>
                  </TableCell>
                </TableRow>
              ))}
              {!visible.length && (
                <TableRow sx={rowSx(false)}><TableCell colSpan={isTest ? 9 : 10} sx={{ textAlign: 'center', color: T.muted, '&&': { py: 5 } }}>
                  {tabItems.length ? 'Tidak ada baris yang cocok dengan filter.' : 'Belum ada baris. Klik “Tambah baris”.'}
                </TableCell></TableRow>
              )}
            </TableBody>
          </Table>
        </TableContainer>
        <Box className="hint" sx={{ flexShrink: 0, py: 0.75, fontSize: 12, color: T.muted }}>
          Klik sebuah baris lalu <kbd>Ctrl</kbd>/<kbd>⌘</kbd>+<kbd>V</kbd> untuk menempel screenshot, atau drag-drop ke kolom Screenshot. Klik nomor untuk membuka detail.
          <Box component="span" sx={{ fontFamily: MONO, ml: 1 }}>{tabItems.length} item{filtering ? ` · ${visible.length} tampil` : ''}{uploading > 0 ? ' · mengunggah…' : ''}</Box>
        </Box>
      </Box>

      <input ref={fileInput} type="file" accept={IMAGE_TYPES.join(',')} multiple hidden data-testid="file-input"
        onChange={(e) => { const fs = [...e.target.files]; e.target.value = ''; uploadFiles(uploadTarget.current, fs); }} />

      <ItemDrawer open={drawerOpen} item={drawerItem} token={token} getModel={getModel}
        onClose={() => setDrawerOpen(false)} onField={saveField}
        onUpload={(files) => uploadFiles(drawerId, files)} onPick={() => pickFiles(drawerId)}
        onOpenShot={(index) => setLightbox({ itemId: drawerId, index })} onDeleteShot={removeAttachment}
        onDelete={removeRow} uploading={uploading > 0} counts={cellCounts} sync={sync} />

      {lightbox && lbItem && (
        <Lightbox token={token} item={lbItem} index={lightbox.index} keysEnabled={!confirmState}
          setIndex={(fn) => setLightbox((lb) => ({ ...lb, index: typeof fn === 'function' ? fn(lb.index) : fn }))}
          onClose={() => setLightbox(null)} onDelete={removeAttachment} />
      )}
      {toast && (
        <Snackbar open anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }} onClose={() => setToast(null)}>
          <Alert severity={toast.kind === 'ok' ? 'success' : 'error'} variant="filled" role="status" onClose={() => setToast(null)} >{toast.msg}</Alert>
        </Snackbar>
      )}
      <ConfirmDialog open={!!confirmState} title={confirmState?.title} body={confirmState?.body} confirmLabel={confirmState?.confirmLabel}
        onCancel={() => setConfirmState(null)}
        onConfirm={() => { const run = confirmState.run; setConfirmState(null); run(); }} />
      {claim && (
        <Dialog open onClose={() => setClaim(null)} maxWidth="xs" fullWidth component="form">
          <DialogTitle sx={{ fontWeight: 700, fontSize: 18 }}>{claim.link ? 'Simpan link PO ini' : 'Jadi approver (PO)'}</DialogTitle>
          <DialogContent sx={{ fontSize: 14, color: T.muted }}>
            <Box sx={{ mb: 2 }}>{claim.link
              ? 'Hanya link ini yang bisa approve. Jangan dibagikan; untuk developer pakai tombol “Salin link”.'
              : 'Isi hanya jika Anda Product Owner. Link PO dibuat sekali untuk project ini.'}</Box>
            {claim.link
              ? <TextField fullWidth value={claim.link} slotProps={{ htmlInput: { readOnly: true, 'aria-label': 'Link PO' } }} onFocus={(e) => e.target.select()} />
              : <TextField fullWidth autoFocus label="Nama Anda" value={claim.name} onChange={(e) => setClaim({ name: e.target.value })} slotProps={{ htmlInput: { maxLength: 100 } }}
                  onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (claim.name.trim()) claimPo(); } }} />}
          </DialogContent>
          <DialogActions sx={{ px: 3, pb: 2.5 }}>
            <Button color="inherit" variant="outlined" onClick={() => setClaim(null)}>{claim.link ? 'Selesai' : 'Batal'}</Button>
            {claim.link
              ? <Button variant="contained" onClick={() => copyText(claim.link).then(() => say('Link PO tersalin', 'ok'))}>Salin link PO</Button>
              : <Button variant="contained" disabled={!claim.name.trim()} onClick={claimPo}>Buat link PO</Button>}
          </DialogActions>
        </Dialog>
      )}
      {deleteOpen && (
        <DeleteProjectDialog name={project.name} itemCount={items.length}
          shotCount={items.reduce((n, i) => n + i.attachments.length, 0)}
          onCancel={() => setDeleteOpen(false)}
          onConfirm={async () => {
            try { await api.deleteProject(token); forgetProject(token); goHome(); }
            catch (e) { setDeleteOpen(false); say(`Gagal menghapus project: ${e.message}`); }
          }} />
      )}
    </Box>
  );
}
