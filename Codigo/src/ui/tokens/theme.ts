export const theme = {
  bg: 'var(--bg)',
  card: 'var(--card)',
  cardHi: 'var(--card-hi)',
  border: 'var(--border)',
  text: 'var(--text)',
  muted: 'var(--muted)',
  faint: 'var(--faint)',
  state: {
    fire: 'var(--fire)',
    solid: 'var(--solid)',
    tired: 'var(--tired)',
    rest: 'var(--rest)',
  },
  radius: { sm: 10, md: 16, lg: 24, pill: 999 },
  dur: { fast: 150, base: 220, slow: 320 },
  blur: '12px',
} as const;

export const STATE_COLOR = theme.state;
