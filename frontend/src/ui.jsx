import React, { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import {
  Alert, Box, Button, ButtonBase, CircularProgress, Dialog, DialogActions, DialogContent, DialogContentText, DialogTitle,
  IconButton, InputBase, MenuItem, Select, TextField, Typography,
} from '@mui/material';
import CheckCircleOutlineIcon from '@mui/icons-material/CheckCircleOutlined';
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import CloseIcon from '@mui/icons-material/Close';
import ErrorOutlineIcon from '@mui/icons-material/ErrorOutlined';
import KeyboardArrowDownIcon from '@mui/icons-material/KeyboardArrowDown';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutlined';
import { api } from './api.js';
import { formatSize } from './util.js';
import { T, MONO, RADIUS } from './theme.js';

export const STATUS = [['open', 'Open'], ['in_progress', 'In Progress'], ['done', 'Done']];
export const SEVERITY = [['low', 'Low'], ['medium', 'Medium'], ['high', 'High']];

const TONES = {
  accent: [T.accentSoft, '#a3a1ff'],
  amber: [T.amberSoft, T.amber],
  green: [T.greenSoft, T.green],
  danger: [T.dangerSoft, T.danger],
  neutral: [T.surfaceHi, T.muted],
};
export const RESULT = [['untested', 'Untested'], ['pass', 'Pass'], ['fail', 'Fail']];
const TONE_OF = { open: 'accent', in_progress: 'amber', done: 'green', low: 'neutral', medium: 'amber', high: 'danger', untested: 'neutral', pass: 'green', fail: 'danger' };
const LABEL = Object.fromEntries([...STATUS, ...SEVERITY, ...RESULT]);

/** Ringkasan hasil test + approval PO. */
export function Approval({ project, items, onApprove, onClaim }) {
  const passed = items.filter((i) => i.status === 'pass').length;
  const allPass = items.length > 0 && passed === items.length;
  const when = project.approved_at && new Date(`${project.approved_at.replace(' ', 'T')}Z`).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' });
  const big = { height: 32, px: 1.5, fontSize: 12.5 };
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 1 }}>
      <Badge tone={allPass ? 'green' : 'amber'} sx={big}>{passed}/{items.length} Pass</Badge>
      {project.approved_at
        ? <Badge tone="green" sx={{ ...big, border: `1px solid ${T.green}` }}>✓ Approved oleh {project.po_name} · {when}</Badge>
        : project.is_po
          ? <Button variant="contained" color="success" disabled={!allPass} onClick={onApprove}>Approve hasil test</Button>
          : project.po_name
            ? <Badge sx={big}>Menunggu approval {project.po_name}</Badge>
            : <Button color="inherit" variant="outlined" onClick={onClaim}>Jadi approver (PO)</Button>}
    </Box>
  );
}

export function Badge({ tone = 'neutral', children, sx }) {
  const [bg, fg] = TONES[tone];
  return (
    <Box component="span" sx={{
      display: 'inline-flex', alignItems: 'center', height: 22, px: 0.9, borderRadius: RADIUS.badge, bgcolor: bg, color: fg,
      fontFamily: MONO, fontSize: 11.5, fontWeight: 600, whiteSpace: 'nowrap', ...sx,
    }}>{children}</Box>
  );
}

/** Logo "P" + nama aplikasi, gaya header Proteus. */
export function Logo({ goHome }) {
  const content = (
    <>
      <Box aria-hidden sx={{ width: 30, height: 30, borderRadius: RADIUS.control, bgcolor: T.accent, color: '#fff', display: 'grid', placeItems: 'center', fontWeight: 700, fontSize: 17 }}>P</Box>
      <Box component="span" sx={{ fontWeight: 700, fontSize: 18, letterSpacing: -0.2 }}>pandora</Box>
    </>
  );
  const sx = { display: 'inline-flex', alignItems: 'center', gap: 1.25, color: T.text, textDecoration: 'none' };
  return goHome
    ? <Box component="a" href="/" onClick={(e) => { e.preventDefault(); goHome(); }} sx={sx}>{content}</Box>
    : <Box component="h1" sx={{ ...sx, m: 0 }}>{content}</Box>;
}

export function AppHeader({ goHome, children }) {
  return (
    <Box component="header" sx={{ flexShrink: 0, minHeight: 56, px: { xs: 2, md: 3 }, py: 1, display: 'flex', alignItems: 'center', gap: 2, borderBottom: `1px solid ${T.line}`, bgcolor: T.bg }}>
      <Logo goHome={goHome} />
      <Box sx={{ flex: 1 }} />
      {children}
    </Box>
  );
}

/** Indikator status simpan (autosave). */
export function SaveStatus({ counts, sync }) {
  let tone = 'green', icon = <CheckCircleOutlineIcon sx={{ fontSize: 15 }} />, text = 'Tersimpan otomatis';
  if (counts.failed > 0) {
    tone = 'danger'; icon = <ErrorOutlineIcon sx={{ fontSize: 15 }} />;
    text = `${counts.failed} perubahan gagal tersimpan, dicoba lagi otomatis (teks Anda tetap aman di halaman ini)`;
  } else if (counts.pending > 0) {
    tone = 'neutral'; icon = <CircularProgress size={11} color="inherit" />; text = 'Menyimpan…';
  } else if (sync === 'offline') {
    tone = 'danger'; icon = <ErrorOutlineIcon sx={{ fontSize: 15 }} />; text = 'Tidak terhubung ke server, mencoba lagi…';
  }
  return (
    <Badge tone={tone} sx={{ height: 'auto', minHeight: 26, py: 0.25, gap: 0.75, whiteSpace: 'normal', minWidth: 0 }}>
      {icon}<span role="status">{text}</span>
    </Badge>
  );
}

/** Dropdown status/severity dengan badge kecil. `boxed` = bergaya field (dipakai di drawer). */
export function PillSelect({ value, options, label, onChange, onOpen, boxed }) {
  return (
    <Select
      variant={boxed ? 'outlined' : 'standard'} {...(boxed ? { size: 'small' } : { disableUnderline: true })}
      value={value} onOpen={onOpen}
      onChange={(e) => onChange(e.target.value)}
      inputProps={{ 'aria-label': label }}
      IconComponent={KeyboardArrowDownIcon}
      renderValue={(v) => <Badge tone={TONE_OF[v]}>{LABEL[v] || v}</Badge>}
      MenuProps={{ slotProps: { paper: { sx: { mt: 0.5, minWidth: 150 } } } }}
      sx={{
        width: '100%',
        '& .MuiSelect-select': { display: 'flex', alignItems: 'center', minHeight: '0 !important', ...(boxed ? { py: 1, pl: 1.25 } : { py: '8px !important', pl: '10px', pr: '26px !important', '&:focus': { bgcolor: 'transparent' } }) },
        '& .MuiSelect-icon': { right: 6, color: T.muted, fontSize: 18 },
        ...(boxed ? {} : { '&:focus-within': { boxShadow: `inset 0 0 0 1px ${T.accent}`, borderRadius: RADIUS.badge } }),
      }}
    >
      {options.map(([v, l]) => (
        <MenuItem key={v} value={v} sx={{ py: 0.9 }}><Badge tone={TONE_OF[v]}>{l}</Badge></MenuItem>
      ))}
    </Select>
  );
}

/** Filter status bergaya tab Proteus, dengan jumlah per status. */
export function StatusTabs({ value, onChange, items, statuses = STATUS }) {
  const tabs = [['all', 'Semua'], ...statuses];
  return (
    <Box role="group" aria-label="Filter status" sx={{ display: 'flex', alignSelf: 'stretch', flexWrap: 'wrap' }}>
      {tabs.map(([v, l]) => {
        const on = value === v;
        const n = v === 'all' ? items.length : items.filter((i) => i.status === v).length;
        return (
          <ButtonBase key={v} aria-pressed={on} onClick={() => onChange(v)}
            sx={{
              px: 1.5, py: 1.25, gap: 1, fontFamily: 'inherit', fontSize: 14, fontWeight: 600, color: on ? T.text : T.muted,
              boxShadow: on ? `inset 0 -2px ${T.accent}` : 'none', '&:hover': { color: T.text },
              '&.Mui-focusVisible': { outline: `2px solid ${T.accentHi}`, outlineOffset: -2 },
            }}>
            {l}
            <Badge tone={on ? 'accent' : 'neutral'} sx={{ height: 19, px: 0.7, fontSize: 11 }}>{n}</Badge>
          </ButtonBase>
        );
      })}
    </Box>
  );
}

/** Hubungkan sebuah komponen ke CellModel (model dimiliki Sheet, dipakai bersama grid dan drawer). */
function useCell(model, value) {
  const snap = useSyncExternalStore(model.subscribe, model.getSnapshot);
  useEffect(() => { model.setRemote(value); }, [value, model]);
  useEffect(() => () => { model.flush(); }, [model]); // dilepas (filter/drawer ditutup): simpan sisa perubahan
  return snap;
}

const errTitle = (snap) => (snap.status === 'error' ? `Gagal menyimpan: ${snap.error}. Akan dicoba lagi otomatis.` : undefined);
const isDirty = (snap) => snap.status === 'dirty' || snap.status === 'saving';

/** Sel teks di grid: ringkas (maks. 3 baris), simpan otomatis lewat CellModel. */
export function TextCell({ model, value, label, strong, maxLength = 20000 }) {
  const snap = useCell(model, value);
  const ref = useRef(null);
  const [clipped, setClipped] = useState(false);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const check = () => setClipped(el.scrollHeight > el.clientHeight + 4);
    check();
    const ro = new ResizeObserver(check);
    ro.observe(el);
    return () => ro.disconnect();
  }, [snap.text]);

  const err = snap.status === 'error';
  return (
    <InputBase
      multiline fullWidth maxRows={3} placeholder="—" inputRef={ref}
      value={snap.text}
      title={errTitle(snap)}
      inputProps={{ 'aria-label': label, maxLength }}
      onChange={(e) => model.input(e.target.value)}
      onBlur={(e) => { e.target.scrollTop = 0; model.flush(); }}
      onKeyDown={(e) => { if (e.key === 'Escape') { model.revert(); e.target.blur(); } }}
      sx={{
        display: 'flex', alignItems: 'flex-start', height: '100%', px: 1.25, py: 1.1, fontSize: 13.5, lineHeight: '20px',
        fontWeight: strong ? 600 : 400, color: strong ? T.text : T.textDim, borderRadius: RADIUS.badge,
        bgcolor: err ? T.dangerSoft : isDirty(snap) ? T.amberSoft : 'transparent',
        boxShadow: err ? `inset 0 0 0 1px ${T.danger}` : 'none',
        '&.Mui-focused': { bgcolor: T.bg, boxShadow: `inset 0 0 0 1px ${T.accent}`, color: T.text },
        '& textarea': { p: 0, lineHeight: '20px' },
        '& textarea:not(:focus)': { overflow: 'hidden !important', ...(clipped ? { maskImage: 'linear-gradient(to bottom, #000 62%, rgba(0,0,0,.15))' } : {}) },
      }}
    />
  );
}

/** Field teks besar di drawer. Memakai model yang sama dengan sel grid, jadi aturannya identik. */
export function DrawerField({ model, value, label, id, minRows = 3, maxRows = 14, maxLength = 20000 }) {
  const snap = useCell(model, value);
  const err = snap.status === 'error';
  return (
    <Box>
      <Box component="label" htmlFor={id} sx={{ display: 'block', mb: 0.75, fontSize: 13.5, fontWeight: 600, color: T.textDim }}>{label}</Box>
      <InputBase
        id={id} multiline fullWidth minRows={minRows} maxRows={maxRows}
        value={snap.text}
        title={errTitle(snap)}
        inputProps={{ maxLength }}
        onChange={(e) => model.input(e.target.value)}
        onBlur={() => model.flush()}
        sx={{
          display: 'flex', alignItems: 'flex-start', px: 1.5, py: 1.1, fontSize: 14, lineHeight: 1.5, borderRadius: RADIUS.control,
          border: `1px solid ${err ? T.danger : isDirty(snap) ? '#6b5530' : T.lineHi}`,
          bgcolor: err ? T.dangerSoft : T.surface,
          '&.Mui-focused': { borderColor: err ? T.danger : T.accent },
          '& textarea': { p: 0 },
        }}
      />
      {err && <Box sx={{ mt: 0.5, fontSize: 12, color: T.danger }}>{errTitle(snap)}</Box>}
    </Box>
  );
}

const dialogTitleSx = { fontWeight: 700, fontSize: 18 };

export function ConfirmDialog({ open, title, body, confirmLabel = 'Hapus', onCancel, onConfirm }) {
  return (
    <Dialog open={open} onClose={onCancel} maxWidth="xs" fullWidth>
      <DialogTitle sx={dialogTitleSx}>{title}</DialogTitle>
      <DialogContent><DialogContentText sx={{ fontSize: 14 }}>{body}</DialogContentText></DialogContent>
      <DialogActions sx={{ px: 3, pb: 2.5 }}>
        <Button color="inherit" variant="outlined" onClick={onCancel}>Batal</Button>
        <Button color="error" variant="contained" onClick={onConfirm} autoFocus sx={{ color: '#1a0509' }}>{confirmLabel}</Button>
      </DialogActions>
    </Dialog>
  );
}

export function DeleteProjectDialog({ name, itemCount, shotCount, onCancel, onConfirm }) {
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <Dialog open onClose={onCancel} maxWidth="xs" fullWidth aria-label="Hapus project">
      <DialogTitle sx={dialogTitleSx}>Hapus project “{name}”?</DialogTitle>
      <DialogContent>
        <Alert severity="warning" icon={<DeleteOutlineIcon fontSize="inherit" />} sx={{ mb: 2 }}>
          <strong>Semua {itemCount} item dan {shotCount} screenshot ikut terhapus permanen.</strong> Link project ini berhenti berfungsi untuk semua orang. Tidak bisa dibatalkan.
        </Alert>
        <Typography variant="body2" component="label" htmlFor="del-confirm" sx={{ display: 'block', mb: 1, fontWeight: 600 }}>
          Ketik nama project untuk memastikan:
        </Typography>
        <TextField id="del-confirm" fullWidth autoFocus placeholder={name} value={typed} onChange={(e) => setTyped(e.target.value)}
          slotProps={{ input: { sx: { bgcolor: T.bg } } }} />
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2.5 }}>
        <Button color="inherit" variant="outlined" onClick={onCancel}>Batal</Button>
        <Button color="error" variant="contained" disabled={typed.trim() !== name.trim() || busy} sx={{ color: '#1a0509' }}
          onClick={async () => { setBusy(true); await onConfirm(); setBusy(false); }}>Hapus permanen</Button>
      </DialogActions>
    </Dialog>
  );
}

export function Lightbox({ token, item, index, onClose, onDelete, setIndex, keysEnabled }) {
  const atts = item.attachments;
  const a = atts[index];
  useEffect(() => {
    if (!keysEnabled) return undefined;
    const on = (e) => {
      if (e.key === 'ArrowRight') setIndex((i) => Math.min(i + 1, atts.length - 1));
      else if (e.key === 'ArrowLeft') setIndex((i) => Math.max(i - 1, 0));
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [atts.length, setIndex, keysEnabled]);
  if (!a) return null;
  const navSx = {
    position: 'absolute', top: '50%', transform: 'translateY(-50%)', color: T.text, bgcolor: T.surface, border: `1px solid ${T.lineHi}`,
    '&:hover': { bgcolor: T.surfaceHi },
  };
  return (
    <Dialog open fullScreen onClose={onClose} aria-label="Screenshot"
      slotProps={{ paper: { sx: { bgcolor: 'rgba(6,7,11,.95)', borderRadius: 0, border: 0 }, onClick: onClose } }}>
      <Box onClick={(e) => e.stopPropagation()}
        sx={{ position: 'absolute', top: 0, left: 0, right: 0, display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 1, px: 2, py: 1, bgcolor: T.surface, borderBottom: `1px solid ${T.line}` }}>
        <Box sx={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 1.25 }}>
          <Badge tone="accent">#{item.no}</Badge>
          <Typography variant="body2" noWrap sx={{ fontWeight: 600 }}>{item.title || '(tanpa judul)'}</Typography>
          <Typography noWrap sx={{ fontFamily: MONO, fontSize: 12, color: T.muted, minWidth: 0 }}>{index + 1}/{atts.length} · {a.filename} · {formatSize(a.size)}</Typography>
        </Box>
        <Button size="small" color="inherit" variant="outlined" startIcon={<OpenInNewIcon />} href={api.fileUrl(token, a.id)} target="_blank" rel="noreferrer">Buka asli</Button>
        <Button size="small" color="error" variant="outlined" startIcon={<DeleteOutlineIcon />}
          aria-label="Hapus screenshot ini" onClick={() => onDelete(a)}>Hapus screenshot</Button>
        <IconButton aria-label="Tutup" onClick={onClose}><CloseIcon /></IconButton>
      </Box>
      {index > 0 && <IconButton aria-label="Sebelumnya" sx={{ ...navSx, left: 16 }} onClick={(e) => { e.stopPropagation(); setIndex(index - 1); }}><ChevronLeftIcon fontSize="large" /></IconButton>}
      <Box sx={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', p: 8 }}>
        <img src={api.fileUrl(token, a.id)} alt={a.filename} onClick={(e) => e.stopPropagation()}
          style={{ maxWidth: '92vw', maxHeight: '82vh', background: '#fff', borderRadius: 8, border: `1px solid ${T.lineHi}`, boxShadow: '0 12px 48px rgba(0,0,0,.6)' }} />
      </Box>
      {index < atts.length - 1 && <IconButton aria-label="Berikutnya" sx={{ ...navSx, right: 16 }} onClick={(e) => { e.stopPropagation(); setIndex(index + 1); }}><ChevronRightIcon fontSize="large" /></IconButton>}
    </Dialog>
  );
}
