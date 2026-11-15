// Keep runtime defaults shared by the server and the initial browser render.
export const BACKGROUND_DEFAULTS = {
  directory: 'photos', order: 'shuffle', interval: { unit: 'minute', every: 5 },
  seed: 'halo', transition: 'fade', fade_seconds: 2, fit: 'contain',
  ambient: 'palette', ambient_strength: 0.7, dim_opacity: 0.15, scan_seconds: 30,
} as const;
