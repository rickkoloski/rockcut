import type { Components, Theme } from '@mui/material'

// D72 Stop 6a gap 4 (decision 37, §4.1): on the tablet layout every touch
// target is 48 px or more: buttons, icon buttons, fields (small ones too),
// menu items, checkboxes and radios, in the turn screen and the dialogs and
// menus it opens (portals keep the theme). The turn screen wraps itself in
// this on the tablet only; the desktop and the phone keep their sizes.

const TOUCH = 48

/** `outer` with the tablet's touch sizes laid over its components (its own overrides kept). */
export function touchTheme(outer: Theme): Theme {
  const c = outer.components ?? {}
  const root = <K extends keyof Components<Theme>>(key: K, extra: Record<string, unknown>) => {
    const own = (c[key] as { styleOverrides?: { root?: unknown } } | undefined)?.styleOverrides?.root
    return {
      ...(c[key] as object),
      styleOverrides: {
        ...((c[key] as { styleOverrides?: object } | undefined)?.styleOverrides ?? {}),
        root: (props: { theme: Theme }) => ({ ...(typeof own === 'function' ? own(props) : (own as object | undefined)), ...extra }),
      },
    }
  }
  return {
    ...outer,
    components: {
      ...c,
      MuiButton: root('MuiButton', { minHeight: TOUCH, minWidth: TOUCH }),
      MuiIconButton: root('MuiIconButton', { minHeight: TOUCH, minWidth: TOUCH }),
      MuiToggleButton: root('MuiToggleButton', { minHeight: TOUCH, minWidth: TOUCH }),
      // MUI drops a menu item's minimum height from 600 px up (in a media query, so it outranks a plain one).
      MuiMenuItem: root('MuiMenuItem', { minHeight: TOUCH, [outer.breakpoints.up('sm')]: { minHeight: TOUCH } }),
      // QA fix 1 (GAP 2): a small field's own input is the 48 px target too (8.5 px padding made it 40).
      MuiInputBase: root('MuiInputBase', { minHeight: TOUCH, '& .MuiInputBase-inputSizeSmall:not(textarea)': { paddingTop: 12.5, paddingBottom: 12.5 } }),
      // A small outlined field's label sits in the middle of the taller box until it shrinks.
      MuiInputLabel: root('MuiInputLabel', { '&.MuiInputLabel-sizeSmall:not(.MuiInputLabel-shrink)': { transform: 'translate(14px, 13px) scale(1)' } }),
      MuiCheckbox: root('MuiCheckbox', { minHeight: TOUCH, minWidth: TOUCH }),
      MuiRadio: root('MuiRadio', { minHeight: TOUCH, minWidth: TOUCH }),
      // A link that is a button ("Change", a line's lot): its own 48 px row.
      MuiLink: root('MuiLink', { '&.MuiLink-button': { minHeight: TOUCH, minWidth: TOUCH, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' } }),
      MuiTab: root('MuiTab', { minHeight: TOUCH }),
    } as Theme['components'],
  }
}
