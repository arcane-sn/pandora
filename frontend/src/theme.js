import { createTheme, alpha } from '@mui/material/styles';

// Tema gelap bergaya Proteus. Warna disalin dari piksel screenshot Proteus (kode sumbernya tidak tersedia).
export const T = {
  bg: '#0b0d12',
  surface: '#151823',
  surfaceHi: '#1b1f2d',
  line: '#1e2230',
  lineHi: '#2b3042',
  accent: '#6c6af5',
  accentHi: '#8583f8',
  accentSoft: '#1f2040',
  text: '#f3f4f8',
  textDim: '#c6c9d4',
  muted: '#8b90a0',
  danger: '#f2687a',
  dangerSoft: '#2a161d',
  amber: '#f2b457',
  amberSoft: '#2a2216',
  green: '#3ecf8e',
  greenSoft: '#12291f',
};

export const SANS = '"Space Grotesk Variable","Space Grotesk",system-ui,-apple-system,"Segoe UI",sans-serif';
export const MONO = '"JetBrains Mono Variable","JetBrains Mono",ui-monospace,SFMono-Regular,Menlo,monospace';

export const RADIUS = { badge: '5px', control: '8px', card: '10px' };

export const theme = createTheme({
  palette: {
    mode: 'dark',
    primary: { main: T.accent, light: T.accentHi, dark: '#5a58e0', contrastText: '#fff' },
    error: { main: T.danger },
    success: { main: T.green },
    warning: { main: T.amber },
    text: { primary: T.text, secondary: T.muted },
    divider: T.line,
    background: { default: T.bg, paper: T.surface },
  },
  shape: { borderRadius: 8 },
  typography: {
    fontFamily: SANS,
    fontSize: 14,
    button: { textTransform: 'none', fontWeight: 600, letterSpacing: 0 },
  },
  components: {
    MuiButtonBase: { defaultProps: { disableRipple: true } },
    MuiButton: {
      defaultProps: { disableElevation: true },
      variants: [
        { props: { variant: 'outlined', color: 'inherit' }, style: { borderColor: T.lineHi, backgroundColor: T.surface, '&:hover': { backgroundColor: T.surfaceHi, borderColor: '#3a4058' } } },
        { props: { variant: 'outlined', color: 'error' }, style: { borderColor: T.lineHi, '&:hover': { backgroundColor: T.dangerSoft, borderColor: T.danger } } },
      ],
      styleOverrides: {
        root: { borderRadius: RADIUS.control, paddingInline: 14, minHeight: 38, '&.Mui-focusVisible': { outline: `2px solid ${T.accentHi}`, outlineOffset: 2 } },
        sizeSmall: { minHeight: 30, paddingInline: 10 },
      },
    },
    MuiIconButton: {
      styleOverrides: {
        root: { borderRadius: RADIUS.control, color: T.muted, '&:hover': { color: T.text, backgroundColor: alpha('#fff', 0.07) }, '&.Mui-focusVisible': { outline: `2px solid ${T.accentHi}` } },
      },
    },
    MuiTextField: { defaultProps: { size: 'small' } },
    MuiOutlinedInput: {
      styleOverrides: {
        root: {
          borderRadius: RADIUS.control, backgroundColor: T.surface,
          '& .MuiOutlinedInput-notchedOutline': { borderColor: T.line },
          '&:hover .MuiOutlinedInput-notchedOutline': { borderColor: T.lineHi },
          '&.Mui-focused .MuiOutlinedInput-notchedOutline': { borderColor: T.accent, borderWidth: 1 },
          '&.Mui-error .MuiOutlinedInput-notchedOutline': { borderColor: T.danger },
        },
      },
    },
    MuiPaper: { styleOverrides: { root: { backgroundImage: 'none' } } },
    MuiDialog: { styleOverrides: { paper: { borderRadius: RADIUS.card, border: `1px solid ${T.lineHi}`, backgroundColor: T.surface } } },
    MuiBackdrop: { styleOverrides: { root: { '&:not(.MuiBackdrop-invisible)': { backgroundColor: 'rgba(3,4,7,.66)', backdropFilter: 'blur(3px)' } } } },
    MuiTooltip: { styleOverrides: { tooltip: { backgroundColor: T.surfaceHi, border: `1px solid ${T.lineHi}`, color: T.text, fontSize: 12, borderRadius: 6 } } },
    MuiMenu: { styleOverrides: { paper: { borderRadius: RADIUS.control, border: `1px solid ${T.lineHi}`, backgroundColor: T.surfaceHi, boxShadow: '0 12px 32px rgba(0,0,0,.55)' }, list: { padding: 4 } } },
    MuiMenuItem: { styleOverrides: { root: { borderRadius: 6, fontSize: 13.5, '&.Mui-selected, &.Mui-selected:hover': { backgroundColor: alpha(T.accent, 0.18) } } } },
    MuiAlert: {
      variants: [
        { props: { variant: 'standard', severity: 'error' }, style: { backgroundColor: T.dangerSoft, borderColor: alpha(T.danger, 0.4), color: '#ffd5da' } },
        { props: { variant: 'standard', severity: 'warning' }, style: { backgroundColor: T.amberSoft, borderColor: alpha(T.amber, 0.4), color: '#ffe5bd' } },
      ],
      styleOverrides: { root: { borderRadius: RADIUS.control, border: '1px solid transparent', alignItems: 'center' } },
    },
  },
});
