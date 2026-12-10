import React, { useState, useEffect } from 'react';
import { Alert, Box, Button, Container, IconButton, List, ListItem, ListItemButton, ListItemText, Paper, TextField, Tooltip, Typography } from '@mui/material';
import CheckIcon from '@mui/icons-material/Check';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import CloseIcon from '@mui/icons-material/Close';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import { api, getRecent, rememberProject, forgetProject } from './api.js';
import { copyText } from './util.js';
import { AppHeader } from './ui.jsx';
import { T, MONO, RADIUS } from './theme.js';

const card = { borderRadius: RADIUS.card, borderColor: T.line };

export default function Home({ open }) {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [created, setCreated] = useState(null);
  const [recent, setRecent] = useState(getRecent);
  const [copied, setCopied] = useState(false);

  // Buang entri 'Project terakhir' yang sudah dihapus (404); segarkan namanya bila berubah.
  useEffect(() => {
    document.title = 'PANDORA';
    let alive = true;
    (async () => {
      for (const p of getRecent()) {
        try {
          const d = await api.getProject(p.token);
          if (d.project.name !== p.name) rememberProject(p.token, d.project.name);
        } catch (e) { if (e.status === 404) forgetProject(p.token); }
      }
      if (alive) setRecent(getRecent());
    })();
    return () => { alive = false; };
  }, []);

  const linkOf = (t) => `${location.origin}/p/${t}`;

  async function create(e) {
    e.preventDefault();
    setErr('');
    if (!name.trim()) { setErr('Isi nama project dulu'); return; }
    setBusy(true);
    try {
      const p = await api.createProject(name.trim());
      rememberProject(p.token, p.name);
      setRecent(getRecent());
      setCreated(p);
      setName('');
    } catch (e2) { setErr(e2.message); } finally { setBusy(false); }
  }

  async function copy(t) {
    await copyText(linkOf(t));
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  return (
    <Box sx={{ minHeight: '100%' }}>
      <AppHeader />
      <Container maxWidth="sm" sx={{ py: { xs: 4, sm: 7 } }}>
        <Typography component="h2" sx={{ fontSize: 28, fontWeight: 700, letterSpacing: -0.4 }}>Projects</Typography>
        <Typography color="text.secondary" sx={{ mb: 3 }}>
          QA list per project dengan screenshot yang langsung terlihat. Siapa pun yang punya link bisa melihat dan mengedit.
        </Typography>

        <Paper variant="outlined" component="form" onSubmit={create} sx={{ ...card, p: 2.5 }}>
          <Typography component="label" htmlFor="pname" sx={{ display: 'block', fontWeight: 600, fontSize: 13.5, color: T.textDim, mb: 1 }}>Nama project</Typography>
          <Box sx={{ display: 'flex', gap: 1.5 }}>
            <TextField id="pname" fullWidth autoFocus value={name} placeholder="mis. Web Toko A" onChange={(e) => setName(e.target.value)}
              error={!!err} slotProps={{ htmlInput: { maxLength: 200 }, input: { sx: { bgcolor: T.bg } } }} />
            <Button type="submit" variant="contained" disabled={busy} sx={{ whiteSpace: 'nowrap' }}>{busy ? 'Membuat…' : 'Buat project'}</Button>
          </Box>
          {err && <Alert severity="error" role="alert" sx={{ mt: 2 }}>{err}</Alert>}
        </Paper>

        {created && (
          <Paper variant="outlined" data-testid="created" sx={{ ...card, p: 2.5, mt: 1.5, borderColor: '#1f5c43', bgcolor: T.greenSoft }}>
            <Typography sx={{ fontWeight: 600 }}>Project “{created.name}” dibuat.</Typography>
            <Typography variant="body2" color="text.secondary" sx={{ my: 1 }}>
              Bagikan link ini. Siapa pun yang memegangnya bisa mengedit, jadi simpan baik-baik.
            </Typography>
            <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
              <TextField fullWidth value={linkOf(created.token)} onFocus={(e) => e.target.select()}
                slotProps={{ htmlInput: { readOnly: true, 'aria-label': 'Link project' }, input: { sx: { bgcolor: T.bg, fontFamily: MONO, fontSize: 12.5 } } }} />
              <Button color="inherit" variant="outlined" startIcon={copied ? <CheckIcon /> : <ContentCopyIcon />} onClick={() => copy(created.token)}>{copied ? 'Tersalin' : 'Salin link'}</Button>
              <Button variant="contained" startIcon={<OpenInNewIcon />} onClick={() => open(created.token)}>Buka sheet</Button>
            </Box>
          </Paper>
        )}

        {recent.length > 0 && (
          <Box sx={{ mt: 3.5 }}>
            <Typography component="h3" sx={{ fontWeight: 600, fontSize: 13.5, color: T.muted, mb: 1 }}>Project terakhir (di browser ini)</Typography>
            <List disablePadding sx={{ display: 'flex', flexDirection: 'column', gap: 0.75 }}>
              {recent.map((p) => (
                <ListItem key={p.token} disablePadding
                  sx={{ border: `1px solid ${T.line}`, borderRadius: RADIUS.card, bgcolor: T.surface, '&:hover': { borderColor: T.lineHi } }}
                  secondaryAction={
                    <Tooltip title="Lupakan dari daftar ini (data project tidak dihapus)">
                      <IconButton edge="end" size="small" aria-label={`Lupakan ${p.name}`} onClick={() => { forgetProject(p.token); setRecent(getRecent()); }}><CloseIcon fontSize="small" /></IconButton>
                    </Tooltip>}>
                  <ListItemButton component="a" href={`/p/${p.token}`} onClick={(e) => { e.preventDefault(); open(p.token); }} sx={{ px: 2, py: 1.25, borderRadius: RADIUS.card, gap: 1.5 }}>
                    <Box aria-hidden sx={{ width: 32, height: 32, flexShrink: 0, borderRadius: RADIUS.control, bgcolor: T.accentSoft, color: '#a3a1ff', display: 'grid', placeItems: 'center', fontFamily: MONO, fontWeight: 700 }}>
                      {(p.name || '?').trim().charAt(0).toUpperCase()}
                    </Box>
                    <ListItemText primary={p.name} slotProps={{ primary: { noWrap: true, sx: { fontWeight: 600 } } }} />
                  </ListItemButton>
                </ListItem>
              ))}
            </List>
          </Box>
        )}
      </Container>
    </Box>
  );
}
