/**
 * Saurabh's Sprint - Storage Manager
 * Handles persistent game state, high scores, coins, unlocked characters & upgrades via LocalStorage
 */

const Storage = {
  _mem: {},
  _getItem(k) {
    if (this._mem[k] !== undefined) return this._mem[k];
    try {
      if (typeof localStorage !== 'undefined') {
        const val = localStorage.getItem('motionleague.sprint.v1.' + k);
        if (val !== null) {
          this._mem[k] = val;
          return val;
        }
      }
    } catch (e) {}
    this._mem[k] = null;
    return null;
  },
  _setItem(k, v) {
    const s = String(v);
    this._mem[k] = s;
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem('motionleague.sprint.v1.' + k, s);
      }
    } catch (e) {}
  },
  KEYS: {
    HIGH_SCORE: 'ss_highscore',
    TOTAL_COINS: 'ss_total_coins',
    TOTAL_DISTANCE: 'ss_total_distance',
    TOTAL_RUNS: 'ss_total_runs',
    SOUND_ENABLED: 'ss_sound_enabled',
    SELECTED_SKIN: 'ss_selected_skin',
    UNLOCKED_SKINS: 'ss_unlocked_skins',
    MISSIONS_DATA: 'ss_missions_data',
    STATS_DATA: 'ss_lifetime_stats'
  },

  getHighScore() {
    return parseInt(this._getItem(this.KEYS.HIGH_SCORE) || '0', 10);
  },

  setHighScore(val) {
    if (val > this.getHighScore()) {
      this._setItem(this.KEYS.HIGH_SCORE, Math.floor(val).toString());
      return true; // New record
    }
    return false;
  },

  getTotalCoins() {
    return parseInt(this._getItem(this.KEYS.TOTAL_COINS) || '0', 10);
  },

  addCoins(amount) {
    const current = this.getTotalCoins();
    const updated = current + Math.max(0, Math.floor(amount));
    this._setItem(this.KEYS.TOTAL_COINS, updated.toString());
    this.incrementStat('totalCoinsCollected', amount);
    return updated;
  },

  spendCoins(amount) {
    const current = this.getTotalCoins();
    if (current >= amount) {
      const updated = current - amount;
      this._setItem(this.KEYS.TOTAL_COINS, updated.toString());
      return true;
    }
    return false;
  },

  isSoundEnabled() {
    const val = this._getItem(this.KEYS.SOUND_ENABLED);
    return val === null ? true : val === 'true';
  },

  setSoundEnabled(enabled) {
    this._setItem(this.KEYS.SOUND_ENABLED, enabled.toString());
  },

  isBgmEnabled() {
    const val = this._getItem('ss_bgm_enabled');
    return val === null ? true : val === 'true';
  },

  setBgmEnabled(enabled) {
    this._setItem('ss_bgm_enabled', enabled.toString());
  },

  isSfxEnabled() {
    const val = this._getItem('ss_sfx_enabled');
    return val === null ? true : val === 'true';
  },

  setSfxEnabled(enabled) {
    this._setItem('ss_sfx_enabled', enabled.toString());
  },

  // Everyone runs with the same power-up time, so scores stay comparable.
  // Keys, boxes, reward streaks and upgrade levels saved by earlier versions stay in localStorage, unread.
  getPowerUpDuration(type) {
    return { magnet: 6, multiplier: 8, hoverboard: 10, jetpack: 6, sneakers: 8 }[type] || 6;
  },

  getSelectedSkin() {
    let skin = this._getItem(this.KEYS.SELECTED_SKIN) || 'cyber_dash';
    if (skin === 'default' || skin === 'saurabh' || skin === 'muskaan') skin = 'cyber_dash';
    return skin;
  },

  setSelectedSkin(skinId) {
    if (!skinId || skinId === 'default' || skinId === 'saurabh' || skinId === 'muskaan') {
      skinId = 'cyber_dash';
    }
    this._setItem(this.KEYS.SELECTED_SKIN, skinId);
  },

  getUnlockedSkins() {
    try {
      const raw = this._getItem(this.KEYS.UNLOCKED_SKINS);
      let list = raw ? JSON.parse(raw) : ['cyber_dash'];
      if (!Array.isArray(list)) list = ['cyber_dash'];
      if (!list.includes('cyber_dash')) list.push('cyber_dash');
      return list;
    } catch (e) {
      return ['cyber_dash'];
    }
  },

  unlockSkin(skinId) {
    const list = this.getUnlockedSkins();
    if (!list.includes(skinId)) {
      list.push(skinId);
      this._setItem(this.KEYS.UNLOCKED_SKINS, JSON.stringify(list));
    }
  },

  // --- SKATEBOARDS / HOVERBOARDS SYSTEM (25+ UNIQUE BOARDS) ---
  getSelectedBoard() {
    return this._getItem('ss_selected_board') || 'freestyle';
  },

  setSelectedBoard(boardId) {
    if (!boardId) boardId = 'freestyle';
    this._setItem('ss_selected_board', boardId);
  },

  getUnlockedBoards() {
    try {
      const raw = this._getItem('ss_unlocked_boards');
      let list = raw ? JSON.parse(raw) : ['freestyle'];
      if (!Array.isArray(list)) list = ['freestyle'];
      if (!list.includes('freestyle')) list.push('freestyle');
      return list;
    } catch (e) {
      return ['freestyle'];
    }
  },

  unlockBoard(boardId) {
    const list = this.getUnlockedBoards();
    if (!list.includes(boardId)) {
      list.push(boardId);
      this._setItem('ss_unlocked_boards', JSON.stringify(list));
    }
  },

  getMissionsData() {
    try {
      const raw = this._getItem(this.KEYS.MISSIONS_DATA);
      return raw ? JSON.parse(raw) : {};
    } catch (e) {
      return {};
    }
  },

  saveMissionsData(data) {
    try {
      this._setItem(this.KEYS.MISSIONS_DATA, JSON.stringify(data || {}));
    } catch (e) {}
  },

  // Lifetime Statistics
  getStats() {
    try {
      const raw = this._getItem(this.KEYS.STATS_DATA);
      const defaults = {
        totalCoinsCollected: 0,
        totalDistance: 0,
        totalRuns: 0,
        totalJumps: 0,
        totalSlides: 0,
        totalPowerUpsCollected: 0,
        totalHoverboardsUsed: 0
      };
      return raw ? { ...defaults, ...JSON.parse(raw) } : defaults;
    } catch (e) {
      return {
        totalCoinsCollected: 0,
        totalDistance: 0,
        totalRuns: 0,
        totalJumps: 0,
        totalSlides: 0,
        totalPowerUpsCollected: 0,
        totalHoverboardsUsed: 0
      };
    }
  },

  incrementStat(key, amount = 1) {
    const stats = this.getStats();
    stats[key] = (stats[key] || 0) + amount;
    this._setItem(this.KEYS.STATS_DATA, JSON.stringify(stats));

    if (typeof Missions !== 'undefined' && typeof Missions.checkMissions === 'function') {
      Missions.checkMissions(stats);
    } else if (typeof window !== 'undefined' && window.Missions && typeof window.Missions.checkMissions === 'function') {
      window.Missions.checkMissions(stats);
    }
  },

  // Word Hunt System
  getWordHuntData() {
    try {
      const raw = this._getItem('ss_word_hunt');
      const defaults = {
        wordIndex: 0,
        word: 'SPRINT',
        collected: []
      };
      return raw ? { ...defaults, ...JSON.parse(raw) } : defaults;
    } catch (e) {
      return { wordIndex: 0, word: 'SPRINT', collected: [] };
    }
  },

  saveWordHuntData(data) {
    try {
      this._setItem('ss_word_hunt', JSON.stringify(data || {}));
    } catch (e) {}
  },

  // --- ACHIEVEMENTS TROPHY ROOM SYSTEM ---
  getAchievementsData() {
    try {
      const raw = this._getItem('ss_achievements');
      return raw ? JSON.parse(raw) : { claimed: [] };
    } catch (e) {
      return { claimed: [] };
    }
  },

  claimAchievement(achId, rewardType, rewardAmount) {
    const data = this.getAchievementsData();
    if (!data.claimed) data.claimed = [];
    if (data.claimed.includes(achId)) return false;

    data.claimed.push(achId);
    this._setItem('ss_achievements', JSON.stringify(data));

    if (rewardType === 'coins') this.addCoins(rewardAmount);
    return true;
  }
};

if (typeof window !== 'undefined') {
  window.Storage = Storage;
}
if (typeof global !== 'undefined') {
  global.Storage = Storage;
}
