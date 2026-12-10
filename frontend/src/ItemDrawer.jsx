import React, { useState } from 'react';
import { Box, Button, ButtonBase, CircularProgress, Drawer, IconButton, Tooltip, Typography } from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutlined';
import FileUploadOutlinedIcon from '@mui/icons-material/FileUploadOutlined';
import { api } from './api.js';
import { formatSize } from './util.js';
import { T, MONO, RADIUS } from './theme.js';
import { STATUS, SEVERITY, RESULT, PillSelect, DrawerField, SaveStatus } from './ui.jsx';

function Card({ title, hint, children }) {
  return (
    <Box component="section" sx={{ flexShrink: 0, border: `1px solid ${T.line}`, borderRadius: RADIUS.card, bgcolor: T.surface }}>
      <Box sx={{ px: 2.5, py: 1.75, borderBottom: `1px solid ${T.line}` }}>
        <Typography component="h3" sx={{ fontWeight: 700, fontSize: 15 }}>{title}</Typography>
        <Typography sx={{ fontSize: 13, color: T.muted }}>{hint}</Typography>
      </Box>
      <Box sx={{ p: 2.5, display: 'flex', flexDirection: 'column', gap: 2 }}>{children}</Box>
    </Box>
  );
}

const fieldLabel = { display: 'block', mb: 0.75, fontSize: 13.5, fontWeight: 600, color: T.textDim };

/** Panel edit satu item, meniru drawer "Edit rule" Proteus. Semua perubahan tersimpan otomatis. */
export default function ItemDrawer({ open, item, token, getModel, onClose, onField, onUpload, onPick, onOpenShot, onDeleteShot, onDelete, uploading, counts, sync }) {
  const [dropping, setDropping] = useState(false);
  const field = (name, label, minRows, maxLength) => (
    <DrawerField key={`${item.id}:${name}`} id={`d-${name}`} label={label} minRows={minRows} maxLength={maxLength} model={getModel(item, name)} value={item[name]} />
  );
  return (
    <Drawer anchor="right" open={open && !!item} onClose={onClose}
      slotProps={{
        paper: {
          role: 'dialog', 'aria-label': 'Edit item',
          sx: { width: 'min(680px, 100vw)', bgcolor: T.bg, borderLeft: `2px solid ${dropping ? T.accentHi : T.lineHi}` },
          onDragOver: (e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setDropping(true); } },
          onDragLeave: (e) => { if (!e.currentTarget.contains(e.relatedTarget)) setDropping(false); },
          onDrop: (e) => { e.preventDefault(); setDropping(false); onUpload([...e.dataTransfer.files]); },
        },
      }}>
      {item && (
        <>
          <Box sx={{ flexShrink: 0, display: 'flex', alignItems: 'center', gap: 2, px: 3, py: 2, bgcolor: T.surface, borderBottom: `1px solid ${T.line}` }}>
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Typography component="h2" sx={{ fontWeight: 700, fontSize: 18, lineHeight: 1.35 }}>Edit item</Typography>
              <Typography noWrap sx={{ fontFamily: MONO, fontSize: 12.5, color: T.muted }}>#{item.no} · {item.title || '(tanpa judul)'}</Typography>
            </Box>
            <IconButton aria-label="Tutup panel" onClick={onClose}><CloseIcon /></IconButton>
          </Box>

          <Box sx={{ flex: 1, minHeight: 0, overflowY: 'auto', p: 2.5, display: 'flex', flexDirection: 'column', gap: 2 }}>
            <Card title={item.type === 'test' ? 'Test case' : 'Temuan'} hint="Judul dan klasifikasinya.">
              {field('project_name', item.type === 'test' ? 'Modul' : 'Project', 1, 200)}
              {field('title', item.type === 'test' ? 'Skenario' : 'Judul', 1)}
              <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 2 }}>
                <Box>
                  <Box component="span" sx={fieldLabel}>{item.type === 'test' ? 'Hasil' : 'Status'}</Box>
                  <PillSelect boxed label="Status" value={item.status} options={item.type === 'test' ? RESULT : STATUS} onChange={(v) => onField(item, 'status', v)} />
                </Box>
                {item.type !== 'test' && (
                  <Box>
                    <Box component="span" sx={fieldLabel}>Severity</Box>
                    <PillSelect boxed label="Severity" value={item.severity} options={SEVERITY} onChange={(v) => onField(item, 'severity', v)} />
                  </Box>
                )}
              </Box>
            </Card>

            <Card title="Screenshot" hint={<>Tempel dengan <kbd>Ctrl</kbd>/<kbd>⌘</kbd>+<kbd>V</kbd>, seret ke panel ini, atau upload.</>}>
              {item.attachments.map((a, idx) => (
                <Box key={a.id} sx={{ border: `1px solid ${T.lineHi}`, borderRadius: RADIUS.control, overflow: 'hidden', bgcolor: T.bg }}>
                  <ButtonBase aria-label={`Perbesar ${a.filename}`} onClick={() => onOpenShot(idx)}
                    sx={{ display: 'flex', justifyContent: 'center', width: '100%', minHeight: 80, p: 1, '&.Mui-focusVisible': { outline: `2px solid ${T.accentHi}`, outlineOffset: -2 } }}>
                    <img src={api.fileUrl(token, a.id)} alt={a.filename} loading="lazy" decoding="async"
                      style={{ display: 'block', maxWidth: '100%', maxHeight: 360, borderRadius: 5 }} />
                  </ButtonBase>
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, pl: 1.5, pr: 0.5, py: 0.25, borderTop: `1px solid ${T.line}` }}>
                    <Typography noWrap sx={{ flex: 1, minWidth: 0, fontFamily: MONO, fontSize: 12, color: T.muted }}>{a.filename} · {formatSize(a.size)}</Typography>
                    <Tooltip title="Hapus screenshot">
                      <IconButton size="small" aria-label={`Hapus ${a.filename}`} onClick={() => onDeleteShot(a)} sx={{ '&:hover': { color: T.danger } }}><DeleteOutlineIcon fontSize="small" /></IconButton>
                    </Tooltip>
                  </Box>
                </Box>
              ))}
              <ButtonBase onClick={onPick}
                sx={{
                  display: 'flex', gap: 1, justifyContent: 'center', py: item.attachments.length ? 1.5 : 4, fontFamily: 'inherit', fontSize: 13.5, fontWeight: 600,
                  borderRadius: RADIUS.control, border: `1px dashed ${dropping ? T.accentHi : T.lineHi}`, bgcolor: dropping ? T.accentSoft : 'transparent', color: T.muted,
                  '&:hover': { color: T.text, borderColor: T.accent }, '&.Mui-focusVisible': { outline: `2px solid ${T.accentHi}` },
                }}>
                {uploading ? <CircularProgress size={16} color="inherit" /> : <FileUploadOutlinedIcon fontSize="small" />}
                {uploading ? 'Mengunggah…' : 'Upload screenshot'}
              </ButtonBase>
            </Card>

            <Card title="Reproduksi" hint="Langkahnya, yang diharapkan, dan yang terjadi.">
              {field('description', 'Langkah', 3)}
              {field('expected', 'Expected', 2)}
              {field('actual', 'Actual', 2)}
            </Card>
          </Box>

          <Box sx={{ flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 2, px: 3, py: 1.75, bgcolor: T.surface, borderTop: `1px solid ${T.line}` }}>
            <Button color="error" variant="outlined" startIcon={<DeleteOutlineIcon />} onClick={() => onDelete(item)} sx={{ flexShrink: 0 }}>Hapus item</Button>
            <SaveStatus counts={counts} sync={sync} />
          </Box>
        </>
      )}
    </Drawer>
  );
}
