import { create } from 'zustand';
import { load, save } from './persistence';

export const DEFAULT_SETTINGS = {
  masterVolume: 0.8,
  musicVolume: 0.55,
  sfxVolume: 0.75,
  quality: 'high',
  sensitivity: 1,
  showControls: true,
  shipPaint: null, // null = factory orange, otherwise '#rrggbb'
  motionBlur: true,
};

const DEFAULT_RECORDS = { highScore: 0, bestWave: 0, totalKills: 0, runs: 0, bestCombo: 0 };

const EMPTY_HUD = {
  hull: 100, maxHull: 100, shield: 100, maxShield: 100, boost: 100, boosting: false,
  speed: 0, waveProg: 0, score: 0, combo: 0, multiplier: 1, comboTime: 0, comboWindow: 4.6, wave: 1,
  novaReady: 1, novaSeconds: 0, fireRate: 8, damage: 10, guns: 1, crit: 0,
  rapid: 0, multi: 0, status: 'NOMINAL', boss: null, locked: false,
};

// Runs are no longer kept across reloads: drop one an older version left in storage.
try { localStorage.removeItem('void.save'); } catch { /* storage unavailable */ }

export const useGameStore = create((set, get) => ({
  // screen: menu | hangar | settings | game
  screen: 'menu',
  // phase while screen === 'game': playing | paused | upgrade | dying | gameover
  phase: 'playing',
  pauseView: 'main', // main | settings | controls
  runId: 0,
  continueRun: false,
  intro: false, // true while the ship launches in from the menu (HUD hidden)

  settings: load('settings', DEFAULT_SETTINGS),
  records: load('records', DEFAULT_RECORDS),
  // The run you left from the pause menu, kept for this session only: after a reload or a
  // game over there's nothing to continue, and the menu leaves CONTINUE out.
  savedRun: null,

  hud: EMPTY_HUD,
  shipPortrait: null, // image of the player's ship for the HUD card
  banner: null, // { id, title, subtitle, kind }
  upgradeOffers: [],
  takenUpgrades: [],
  result: null,

  goto: (screen) => set({ screen }),

  startGame: (useSave = false) => {
    set((s) => ({
      screen: 'game', phase: 'playing', pauseView: 'main', intro: s.screen === 'menu',
      runId: s.runId + 1, continueRun: useSave && !!s.savedRun,
      hud: EMPTY_HUD, banner: null, upgradeOffers: [], result: null,
      takenUpgrades: useSave && s.savedRun ? s.savedRun.taken || [] : [],
    }));
  },

  quitToMenu: () => set({ screen: 'menu', phase: 'playing', banner: null, upgradeOffers: [], intro: false }),
  endIntro: () => set({ intro: false }),

  setPhase: (phase) => set({ phase, pauseView: 'main' }),
  togglePause: () => {
    const { screen, phase } = get();
    if (screen !== 'game') return;
    if (phase === 'playing') set({ phase: 'paused', pauseView: 'main' });
    else if (phase === 'paused') set({ phase: 'playing' });
  },
  setPauseView: (pauseView) => set({ pauseView }),

  setHud: (patch) => set((s) => ({ hud: { ...s.hud, ...patch } })),
  showBanner: (title, subtitle = '', kind = 'wave') =>
    set((s) => ({ banner: { id: (s.banner?.id || 0) + 1, title, subtitle, kind } })),
  clearBanner: () => set({ banner: null }),

  offerUpgrades: (offers) => set({ upgradeOffers: offers, phase: 'upgrade' }),
  takeUpgrade: (u) => set((s) => ({ takenUpgrades: [...s.takenUpgrades, u], upgradeOffers: [], phase: 'playing' })),

  updateSettings: (patch) => {
    const settings = { ...get().settings, ...patch };
    save('settings', settings);
    set({ settings });
  },

  writeSave: (data) => set({ savedRun: data }),
  clearSave: () => set({ savedRun: null }),

  finishRun: (result) => {
    const r = get().records;
    const records = {
      highScore: Math.max(r.highScore, result.score),
      bestWave: Math.max(r.bestWave, result.wavesSurvived),
      totalKills: r.totalKills + result.enemies + result.asteroids,
      runs: r.runs + 1,
      bestCombo: Math.max(r.bestCombo, result.maxCombo),
    };
    save('records', records);
    set({ records, savedRun: null, result: { ...result, newBest: result.score > r.highScore }, phase: 'gameover' });
  },
}));
