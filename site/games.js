export const GAMES = {
  legacy: {
    romSize: 8 * 1024 * 1024,
    romSha1: '460fa2158606097f6e6f63ce966d2d6ecdd58d70',
    patches: { en: './patch.bps', es: './patch-es.bps' },
    filenames: { en: 'download.legacy.en', es: 'download.legacy.es' },
    extractor: true
  },
  saga: {
    romSize: 8 * 1024 * 1024,
    romSha1: '75d8c15ac281ea93c8ac7cc7641c490799557081',
    patches: {},
    filenames: {},
    extractor: false
  }
};

export const DEFAULT_GAME = 'legacy';
