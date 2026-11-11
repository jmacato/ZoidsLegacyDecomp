import { applyBps } from './patcher.mjs?v=20261102-saga-4';
import { GAMES } from './games.js?v=20261102-saga-4';

self.onmessage = async ({ data }) => {
  try {
    const game = GAMES[data.game];
    if (!game) throw new Error('error.game');
    if (data.rom.size !== game.romSize) throw new Error(`error.romSize.${data.game}`);
    const source = new Uint8Array(await data.rom.arrayBuffer());
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-1', source));
    const sha1 = Array.from(hash, byte => byte.toString(16).padStart(2, '0')).join('');
    if (sha1 !== game.romSha1) throw new Error(`error.romHash.${data.game}`);
    if (data.action === 'validate') {
      self.postMessage({ validated: true });
      return;
    }
    const patchUrl = game.patches[data.language];
    if (!patchUrl) throw new Error('error.patchLanguage');
    const response = await fetch(patchUrl, { cache: 'no-store' });
    if (!response.ok) throw new Error('error.patchUnavailable');
    const patch = new Uint8Array(await response.arrayBuffer());
    const target = applyBps(source, patch);
    self.postMessage({ target: target.buffer }, [target.buffer]);
  } catch (error) {
    self.postMessage({ error: error.message?.startsWith('error.') ? error.message : 'error.patchFailed' });
  }
};
