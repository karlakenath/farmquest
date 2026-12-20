import * as THREE from 'three';
import { CONFIG } from './config.js';

/* ============================================================================
 * SoundManager leve via Web Audio API (sem dependência de arquivos externos)
 * ============================================================================ */

export class SoundManager {
  constructor(initialMuted = false) {
    this.muted = initialMuted;
    this.ctx = null;
  }

  unlock() {
    try {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return null;
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  _ensureContext() {
    if (this.muted) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    if (!this.muted) {
      this.playClick();
    }
  }

  toggleMute() {
    this.setMuted(!this.muted);
    return this.muted;
  }

  playJump() {
    const ctx = this._ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(280, now);
    osc.frequency.exponentialRampToValueAtTime(520, now + 0.11);

    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.14);
  }

  playClick() {
    const ctx = this._ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(760, now + 0.06);

    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.08);
  }

  playPickup(pitchOffset = 0) {
    const ctx = this._ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    const base = 440 + Math.min(12, pitchOffset) * 28;
    osc.frequency.setValueAtTime(base, now);
    osc.frequency.exponentialRampToValueAtTime(base * 1.32, now + 0.075);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  playDrop() {
    const ctx = this._ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.exponentialRampToValueAtTime(290, now + 0.07);
    gain.gain.setValueAtTime(0.07, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.085);
  }

  playCash() {
    const ctx = this._ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Som agradável de caixa registradora ("cha-ching!")
    [
      { freq: 988, delay: 0, dur: 0.08, vol: 0.075 },
      { freq: 1318, delay: 0.055, dur: 0.16, vol: 0.09 },
      { freq: 1976, delay: 0.06, dur: 0.14, vol: 0.045 },
    ].forEach(({ freq, delay, dur, vol }) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + delay);
      gain.gain.setValueAtTime(vol, now + delay);
      gain.gain.exponentialRampToValueAtTime(0.001, now + delay + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + delay);
      osc.stop(now + delay + dur + 0.01);
    });
  }

  playTruckHorn() {
    const ctx = this._ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Buzina amigável de dois tons do Caminhão VIP
    [0, 0.16].forEach((offset) => {
      [293, 370].forEach((freq) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, now + offset);
        gain.gain.setValueAtTime(0.06, now + offset);
        gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.12);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + offset);
        osc.stop(now + offset + 0.13);
      });
    });
  }

  playHeart() {
    const ctx = this._ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [523, 659].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.06);
      gain.gain.setValueAtTime(0.065, now + idx * 0.06);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.06 + 0.14);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.06);
      osc.stop(now + idx * 0.06 + 0.15);
    });
  }

  playFoxAlert() {
    const ctx = this._ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [620, 460, 680].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + idx * 0.07);
      gain.gain.setValueAtTime(0.075, now + idx * 0.07);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.07 + 0.08);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.07);
      osc.stop(now + idx * 0.07 + 0.09);
    });
  }

  playTip() {
    const ctx = this._ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [587, 784, 1046].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + idx * 0.055);
      gain.gain.setValueAtTime(0.09, now + idx * 0.055);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.055 + 0.14);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.055);
      osc.stop(now + idx * 0.055 + 0.15);
    });
  }

  playDrainTick() {
    const ctx = this._ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(640, now + 0.04);
    gain.gain.setValueAtTime(0.045, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.05);
  }

  playIceBreak() {
    const ctx = this._ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [980, 1280, 740, 1520].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + idx * 0.025);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.55, now + idx * 0.025 + 0.12);
      gain.gain.setValueAtTime(0.09, now + idx * 0.025);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.025 + 0.14);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.025);
      osc.stop(now + idx * 0.025 + 0.15);
    });
  }

  playUpgrade() {
    const ctx = this._ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [523, 659, 784, 1046].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.05);
      gain.gain.setValueAtTime(0.085, now + idx * 0.05);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.05 + 0.14);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.05);
      osc.stop(now + idx * 0.05 + 0.15);
    });
  }

  playAngry() {
    const ctx = this._ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(140, now + 0.18);
    gain.gain.setValueAtTime(0.06, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.21);
  }
}

/* ============================================================================
 * HUD Minimalista no Topo
 * ============================================================================ */

export class HUDController {
  constructor(soundManager) {
    this.sound = soundManager;

    this.moneyEl = document.getElementById('hud-money-value');
    this.moneyPill = this.moneyEl?.closest('.hud-pill');
    this.levelEl = document.getElementById('hud-level-value');
    this.levelPill = this.levelEl?.closest('.hud-pill');
    this.muteBtn = document.getElementById('btn-mute');
    this.muteIcon = document.getElementById('btn-mute-icon');
    this.weatherIconEl = document.getElementById('hud-weather-icon');
    this.dayValueEl = document.getElementById('hud-day-value');
    this.seasonBonusEl = document.getElementById('hud-season-bonus');
    this.controlsHint = document.getElementById('controls-hint');
    this.topToastEl = document.getElementById('top-toast');
    this._toastTimer = null;
    this.loadingScreen = document.getElementById('loading-screen');

    this.money = CONFIG.GAME_DEFAULTS.money;
    this.level = CONFIG.GAME_DEFAULTS.farmLevel;
    this._lastMoneyText = null;
    this._lastLevelText = null;
    this._lastWeatherIcon = null;
    this._lastDayText = null;
    this._lastSeasonText = null;
    this._activeFloatingCount = 0;

    this.setMoney(this.money, false);
    this.setLevel(this.level, false);
    this._syncMuteUI();

    if (this.muteBtn) {
      this.muteBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.sound.toggleMute();
        this._syncMuteUI();
      });
    }
  }

  _formatNumber(value) {
    if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
    if (value >= 10_000) return `${(value / 1_000).toFixed(1)}K`;
    return Math.floor(value).toLocaleString('pt-BR');
  }

  _pop(el) {
    if (!el) return;
    el.classList.remove('pop');
    void el.offsetWidth;
    el.classList.add('pop');
    setTimeout(() => el.classList.remove('pop'), 180);
  }

  setMoney(amount, animate = true) {
    this.money = Math.max(0, amount);
    const formatted = this._formatNumber(this.money);
    if (formatted !== this._lastMoneyText) {
      this._lastMoneyText = formatted;
      if (this.moneyEl) {
        this.moneyEl.textContent = formatted;
      }
      if (animate) this._pop(this.moneyPill);
    }
  }

  addMoney(delta) {
    if (delta <= 0) return;
    this.setMoney(this.money + delta, true);
  }

  spendMoney(delta) {
    if (delta <= 0 || this.money <= 0) return 0;
    const actual = Math.min(this.money, delta);
    this.setMoney(this.money - actual, false);
    return actual;
  }

  showFloatingText(worldPos, camera, text, variant = '') {
    if (this._activeFloatingCount >= 12) return;
    const projected = worldPos.clone().project(camera);
    if (projected.z > 1) return;

    const x = (projected.x * 0.5 + 0.5) * window.innerWidth;
    const y = (-projected.y * 0.5 + 0.5) * window.innerHeight;

    this._activeFloatingCount += 1;
    const el = document.createElement('div');
    el.className = `floating-text${variant ? ` is-${variant}` : ''}`;
    el.textContent = text;
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    document.body.appendChild(el);

    setTimeout(() => {
      el.remove();
      this._activeFloatingCount = Math.max(0, this._activeFloatingCount - 1);
    }, 960);
  }

  setLevel(level, animate = true) {
    this.level = Math.max(1, Math.floor(level));
    const text = String(this.level);
    if (text !== this._lastLevelText) {
      this._lastLevelText = text;
      if (this.levelEl) {
        this.levelEl.textContent = text;
      }
      if (animate) this._pop(this.levelPill);
    }
  }

  setWorldCycle({ weatherIcon, day, seasonText }) {
    if (weatherIcon !== this._lastWeatherIcon) {
      this._lastWeatherIcon = weatherIcon;
      if (this.weatherIconEl) this.weatherIconEl.textContent = weatherIcon;
    }
    const dayStr = `Dia ${day}`;
    if (dayStr !== this._lastDayText) {
      this._lastDayText = dayStr;
      if (this.dayValueEl) this.dayValueEl.textContent = dayStr;
    }
    if (seasonText !== this._lastSeasonText) {
      this._lastSeasonText = seasonText;
      if (this.seasonBonusEl) this.seasonBonusEl.textContent = seasonText;
    }
  }

  _syncMuteUI() {
    const muted = this.sound.muted;
    if (this.muteIcon) {
      this.muteIcon.textContent = muted ? '🔇' : '🔊';
    }
    if (this.muteBtn) {
      this.muteBtn.classList.toggle('is-muted', muted);
      this.muteBtn.setAttribute('aria-pressed', String(muted));
    }
  }

  hideHint() {
    if (this.controlsHint && !this.controlsHint.classList.contains('is-hidden')) {
      this.controlsHint.classList.add('is-hidden');
    }
  }

  hideLoading() {
    if (this.loadingScreen) {
      this.loadingScreen.classList.add('is-hidden');
    }
  }

  showTopToast(message, durationMs = 2600) {
    if (!this.topToastEl) return;
    this.topToastEl.textContent = message;
    this.topToastEl.classList.add('is-visible');
    if (this._toastTimer) clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => {
      this.topToastEl.classList.remove('is-visible');
    }, durationMs);
  }
}

/* ============================================================================
 * Gerenciador de Upgrades + Modal em Português
 * ============================================================================ */

export class UpgradeManager {
  constructor(hud, sound, onChange) {
    this.hud = hud;
    this.sound = sound;
    this.onChange = onChange;

    this.levels = {};
    for (const item of CONFIG.UPGRADES.items) {
      this.levels[item.id] = 0;
    }

    this.stationLevels = {};
    for (const st of CONFIG.STATION_UPGRADES.stations) {
      this.stationLevels[st.id] = 1;
    }
    this.unlockedPhases = new Set(['phase1']);

    this.modalEl = document.getElementById('upgrade-modal');
    this.listEl = document.getElementById('upgrade-list');
    this.stationListEl = document.getElementById('station-upgrade-list');
    this.tabFarmBtn = document.getElementById('tab-upgrades-farm');
    this.tabStationsBtn = document.getElementById('tab-upgrades-stations');
    this.closeBtn = document.getElementById('btn-close-upgrades');
    this.isOpen = false;
    this.activeTab = 'farm';
    this.focusIndex = 0;
    this._focusedEl = null;
    this.rowRefs = new Map();
    this.stationRowRefs = new Map();

    this._buildRows();
    this._buildStationRows();
    this._bindEvents();
  }

  unlockPhase(phaseId) {
    this.unlockedPhases.add(phaseId);
    this.refreshUI();
  }

  _buildStationRows() {
    if (!this.stationListEl) return;
    this.stationListEl.innerHTML = '';

    for (const st of CONFIG.STATION_UPGRADES.stations) {
      const row = document.createElement('div');
      row.className = 'upgrade-row';
      row.innerHTML = `
        <div class="upgrade-info">
          <div class="upgrade-row-icon" aria-hidden="true">${st.icon}</div>
          <div class="upgrade-meta">
            <span class="upgrade-name">${st.name} <span class="upgrade-stars"></span></span>
            <span class="upgrade-sub"></span>
          </div>
        </div>
        <button type="button" class="upgrade-buy-btn"></button>
      `;

      const starsEl = row.querySelector('.upgrade-stars');
      const subEl = row.querySelector('.upgrade-sub');
      const btnEl = row.querySelector('.upgrade-buy-btn');
      btnEl.addEventListener('click', (e) => {
        e.stopPropagation();
        this.buyStationUpgrade(st.id);
      });

      this.stationListEl.appendChild(row);
      this.stationRowRefs.set(st.id, { st, row, starsEl, subEl, btnEl });
    }
  }

  _buildRows() {
    if (!this.listEl) return;
    this.listEl.innerHTML = '';

    for (const item of CONFIG.UPGRADES.items) {
      const row = document.createElement('div');
      row.className = 'upgrade-row';

      row.innerHTML = `
        <div class="upgrade-info">
          <div class="upgrade-row-icon" aria-hidden="true">${item.icon}</div>
          <div class="upgrade-meta">
            <span class="upgrade-name">${item.name}</span>
            <span class="upgrade-sub"></span>
          </div>
        </div>
        <button type="button" class="upgrade-buy-btn"></button>
      `;

      const subEl = row.querySelector('.upgrade-sub');
      const btnEl = row.querySelector('.upgrade-buy-btn');
      btnEl.addEventListener('click', (e) => {
        e.stopPropagation();
        this.buyUpgrade(item.id);
      });

      this.listEl.appendChild(row);
      this.rowRefs.set(item.id, { item, row, subEl, btnEl });
    }

    this.refreshUI();
  }

  _bindEvents() {
    if (this.closeBtn) {
      this.closeBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.close();
      });
    }

    if (this.modalEl) {
      this.modalEl.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
      });
      this.modalEl.addEventListener('click', (e) => {
        if (e.target === this.modalEl) {
          this.close();
        }
      });
    }

    if (this.tabFarmBtn && this.tabStationsBtn) {
      this.tabFarmBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.switchTab('farm', { focusFirstCard: true });
      });
      this.tabStationsBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.switchTab('stations', { focusFirstCard: true });
      });
    }

    window.addEventListener('keydown', (e) => {
      if (!this.isOpen) return;
      if (e.code === 'Escape') {
        e.preventDefault();
        this.close();
      } else if (e.code === 'ArrowUp' || e.code === 'KeyW') {
        e.preventDefault();
        this.navigate(-1);
      } else if (e.code === 'ArrowDown' || e.code === 'KeyS') {
        e.preventDefault();
        this.navigate(1);
      } else if (e.code === 'ArrowLeft' || e.code === 'KeyQ') {
        e.preventDefault();
        this.handleHorizontalNav(-1);
      } else if (e.code === 'ArrowRight' || e.code === 'KeyE') {
        e.preventDefault();
        this.handleHorizontalNav(1);
      } else if ((e.code === 'Enter' || e.code === 'Space') && !e.repeat) {
        e.preventDefault();
        this.confirmFocused();
      }
    });
  }

  switchTab(tab, { focusFirstCard = true, silent = false } = {}) {
    this.activeTab = tab;
    const isFarm = tab === 'farm';
    if (this.tabFarmBtn) {
      this.tabFarmBtn.classList.toggle('is-active', isFarm);
      this.tabFarmBtn.setAttribute('aria-selected', String(isFarm));
    }
    if (this.tabStationsBtn) {
      this.tabStationsBtn.classList.toggle('is-active', !isFarm);
      this.tabStationsBtn.setAttribute('aria-selected', String(!isFarm));
    }
    if (this.listEl) this.listEl.hidden = !isFarm;
    if (this.stationListEl) this.stationListEl.hidden = isFarm;
    if (!silent) this.sound.playClick();

    if (this.isOpen && focusFirstCard) {
      const entries = this.getFocusableEntries();
      const firstCardIdx = entries.length > 2 ? 2 : 0;
      this._applyFocus(firstCardIdx, { scroll: true });
    }
  }

  toggleTab(dir = 1) {
    const nextTab = this.activeTab === 'farm' ? 'stations' : 'farm';
    if (dir !== 0) {
      this.switchTab(nextTab, { focusFirstCard: true });
    }
  }

  handleHorizontalNav(dirX) {
    if (!this.isOpen || dirX === 0) return;
    this.toggleTab(dirX);
  }

  getFocusableEntries() {
    const entries = [];
    if (this.tabFarmBtn) {
      entries.push({
        type: 'tab',
        tab: 'farm',
        focusEl: this.tabFarmBtn,
        scrollEl: this.tabFarmBtn,
      });
    }
    if (this.tabStationsBtn) {
      entries.push({
        type: 'tab',
        tab: 'stations',
        focusEl: this.tabStationsBtn,
        scrollEl: this.tabStationsBtn,
      });
    }

    if (this.activeTab === 'farm') {
      for (const [id, { row, btnEl }] of this.rowRefs.entries()) {
        entries.push({
          type: 'farm',
          id,
          focusEl: row,
          scrollEl: row,
          btnEl,
        });
      }
    } else {
      for (const [id, { st, row, btnEl }] of this.stationRowRefs.entries()) {
        if (!this.unlockedPhases.has(st.phase)) continue;
        entries.push({
          type: 'station',
          id,
          focusEl: row,
          scrollEl: row,
          btnEl,
        });
      }
    }
    return entries;
  }

  _clearFocusVisual() {
    if (this._focusedEl) {
      this._focusedEl.classList.remove('is-gamepad-focused');
      this._focusedEl = null;
    }
  }

  _applyFocus(index, { scroll = true } = {}) {
    const entries = this.getFocusableEntries();
    if (entries.length === 0) return;
    const len = entries.length;
    this.focusIndex = ((index % len) + len) % len;
    const entry = entries[this.focusIndex];
    this._clearFocusVisual();
    this._focusedEl = entry.focusEl;
    if (this._focusedEl) {
      this._focusedEl.classList.add('is-gamepad-focused');
      if (scroll && entry.scrollEl) {
        try {
          entry.scrollEl.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        } catch {
          // Ignora em navegadores antigos
        }
      }
    }
  }

  navigate(dir) {
    if (!this.isOpen) return;
    const entries = this.getFocusableEntries();
    if (entries.length === 0) return;
    this.sound.unlock();
    this.sound.playClick();
    this._applyFocus(this.focusIndex + dir, { scroll: true });
  }

  confirmFocused() {
    if (!this.isOpen) return false;
    this.sound.unlock();
    const entries = this.getFocusableEntries();
    if (entries.length === 0) return false;
    const entry = entries[this.focusIndex] || entries[0];
    if (!entry) return false;

    if (entry.type === 'tab') {
      this.switchTab(entry.tab, { focusFirstCard: true });
      return true;
    }
    if (entry.type === 'farm') {
      const bought = this.buyUpgrade(entry.id);
      this._applyFocus(this.focusIndex, { scroll: false });
      if (!bought) this.sound.playClick();
      return bought;
    }
    if (entry.type === 'station') {
      const bought = this.buyStationUpgrade(entry.id);
      this._applyFocus(this.focusIndex, { scroll: false });
      if (!bought) this.sound.playClick();
      return bought;
    }
    return false;
  }

  getCost(item) {
    const lvl = this.levels[item.id] || 0;
    return Math.round(item.baseCost * Math.pow(item.costGrowth, lvl));
  }

  getStationCost(st) {
    const lvl = Math.max(1, this.stationLevels[st.id] || 1);
    return Math.round(st.baseCost * Math.pow(st.costGrowth, lvl - 1));
  }

  getStats() {
    const capLvl = this.levels.carryCapacity || 0;
    const spdLvl = this.levels.playerSpeed || 0;
    const magLvl = this.levels.magnetRadius || 0;
    const sellLvl = this.levels.sellValue || 0;
    const hlpLvl = this.levels.helperSpeed || 0;

    const findItem = (id) => CONFIG.UPGRADES.items.find((i) => i.id === id);

    return {
      carryCapacity: CONFIG.PHASE1.playerCarryCapacity + capLvl * findItem('carryCapacity').stepValue,
      playerSpeedMult: 1 + spdLvl * findItem('playerSpeed').stepPercent,
      magnetRadius: CONFIG.PHASE1.magnetRadius + magLvl * findItem('magnetRadius').stepValue,
      sellValueMult: 1 + sellLvl * findItem('sellValue').stepPercent,
      helperSpeedMult: 1 + hlpLvl * findItem('helperSpeed').stepPercent,
      stationLevels: { ...this.stationLevels },
    };
  }

  buyStationUpgrade(id) {
    const entry = this.stationRowRefs.get(id);
    if (!entry) return false;
    const { st } = entry;
    if (!this.unlockedPhases.has(st.phase)) return false;

    const lvl = Math.max(1, this.stationLevels[id] || 1);
    if (lvl >= CONFIG.STATION_UPGRADES.maxLevel) return false;

    const cost = this.getStationCost(st);
    if (this.hud.money < cost) return false;

    this.hud.spendMoney(cost);
    this.stationLevels[id] = lvl + 1;
    this.sound.playUpgrade();

    if (this.onChange) {
      this.onChange(this.getStats(), `station:${id}`, this.stationLevels[id]);
    }
    this.refreshUI();
    return true;
  }

  buyUpgrade(id) {
    const entry = this.rowRefs.get(id);
    if (!entry) return false;
    const { item } = entry;
    const lvl = this.levels[id] || 0;
    if (lvl >= item.maxLevel) return false;

    const cost = this.getCost(item);
    if (this.hud.money < cost) return false;

    this.hud.spendMoney(cost);
    this.levels[id] = lvl + 1;
    this.sound.playUpgrade();

    if (this.onChange) {
      this.onChange(this.getStats(), id, this.levels[id]);
    }
    this.refreshUI();
    return true;
  }

  refreshUI() {
    for (const [id, { item, subEl, btnEl }] of this.rowRefs.entries()) {
      const lvl = this.levels[id] || 0;
      const isMax = lvl >= item.maxLevel;
      const cost = this.getCost(item);

      subEl.textContent = `Nv. ${lvl}/${item.maxLevel} • ${item.description}`;
      if (isMax) {
        btnEl.textContent = 'MÁX';
        btnEl.disabled = true;
        btnEl.classList.add('is-maxed');
      } else {
        btnEl.textContent = `$${cost.toLocaleString('pt-BR')}`;
        btnEl.disabled = this.hud.money < cost;
        btnEl.classList.remove('is-maxed');
      }
    }

    for (const [id, { st, row, starsEl, subEl, btnEl }] of this.stationRowRefs.entries()) {
      const unlocked = this.unlockedPhases.has(st.phase);
      row.style.display = unlocked ? 'flex' : 'none';
      if (!unlocked) continue;

      const lvl = Math.max(1, this.stationLevels[id] || 1);
      const isMax = lvl >= CONFIG.STATION_UPGRADES.maxLevel;
      const cost = this.getStationCost(st);

      starsEl.textContent = '★'.repeat(lvl);
      subEl.textContent = `Nv. ${lvl}/${CONFIG.STATION_UPGRADES.maxLevel} • ${st.description}`;
      if (isMax) {
        btnEl.textContent = 'MÁX';
        btnEl.disabled = true;
        btnEl.classList.add('is-maxed');
      } else {
        btnEl.textContent = `$${cost.toLocaleString('pt-BR')}`;
        btnEl.disabled = this.hud.money < cost;
        btnEl.classList.remove('is-maxed');
      }
    }
  }

  buyFirstAffordableInActiveTab() {
    if (!this.isOpen) return false;
    if (this.activeTab === 'farm') {
      for (const [id] of this.rowRefs.entries()) {
        if (this.buyUpgrade(id)) return true;
      }
      return false;
    }
    for (const [id] of this.stationRowRefs.entries()) {
      if (this.buyStationUpgrade(id)) return true;
    }
    return false;
  }

  open() {
    if (this.isOpen || !this.modalEl) return;
    this.isOpen = true;
    this.refreshUI();
    this.modalEl.hidden = false;
    const entries = this.getFocusableEntries();
    const initialIdx = entries.length > 2 ? 2 : 0;
    this._applyFocus(initialIdx, { scroll: false });
    requestAnimationFrame(() => {
      if (this.isOpen) {
        this._applyFocus(this.focusIndex, { scroll: true });
      }
    });
    this.sound.playClick();
  }

  close() {
    if (!this.isOpen || !this.modalEl) return;
    this.isOpen = false;
    this._clearFocusVisual();
    this.modalEl.hidden = true;
  }
}

/* ============================================================================
 * Controles: Joystick Virtual Dinâmico (Touch/Mouse) + WASD / Setas
 * ============================================================================ */

export class InputController {
  constructor(
    targetElement,
    {
      onJump,
      onFirstMove,
      onActionA,
      onActionB,
      onActionY,
      onActionStart,
      onZoom,
      onGamepadStatus,
      onMenuNav,
      onMenuNavX,
      onMenuTab,
    } = {}
  ) {
    this.target = targetElement;
    this.onJump = onJump;
    this.onFirstMove = onFirstMove;
    this.onActionA = onActionA;
    this.onActionB = onActionB;
    this.onActionY = onActionY;
    this.onActionStart = onActionStart;
    this.onZoom = onZoom;
    this.onGamepadStatus = onGamepadStatus;
    this.onMenuNav = onMenuNav;
    this.onMenuNavX = onMenuNavX;
    this.onMenuTab = onMenuTab;
    this.hasMoved = false;

    this.baseEl = document.getElementById('joystick-base');
    this.knobEl = document.getElementById('joystick-knob');

    // Estado do joystick (só aparece ao clicar/tocar e arrastar)
    this.pointerId = null;
    this.isDragging = false;
    this.originX = 0;
    this.originY = 0;
    this.joyX = 0;
    this.joyZ = 0;

    // Estado do teclado
    this.keys = new Set();

    // Estado do Controle Físico (Web Gamepad API)
    this.gpX = 0;
    this.gpZ = 0;
    this.gpActive = false;
    this.confirmAccelerate = false;
    this.prevGpButtons = {};
    this.connectedGamepadIndex = null;

    // Estado do Menu / Pausa
    this.isMenuActive = false;
    this.menuNavCooldown = 0;
    this.menuNavXCooldown = 0;

    this._bindEvents();
  }

  setMenuActive(active) {
    this.isMenuActive = Boolean(active);
    this.menuNavCooldown = 0;
    this.menuNavXCooldown = 0;
    if (this.isMenuActive) {
      this.keys.clear();
      this.pointerId = null;
      this.isDragging = false;
      this.joyX = 0;
      this.joyZ = 0;
      this.gpX = 0;
      this.gpZ = 0;
      this.gpActive = false;
      this.confirmAccelerate = false;
      this._hideJoystick();
    }
  }

  _bindEvents() {
    this.target.addEventListener('pointerdown', (e) => {
      if (this.isMenuActive) return;
      if (e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse') return;
      if (this.pointerId !== null) return;

      this.pointerId = e.pointerId;
      this.isDragging = false;
      this.originX = e.clientX;
      this.originY = e.clientY;
      this.joyX = 0;
      this.joyZ = 0;

      if (this.target.setPointerCapture) {
        try {
          this.target.setPointerCapture(e.pointerId);
        } catch {
          // Ignora se o ponteiro não puder ser capturado
        }
      }
    });

    window.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.pointerId) return;

      const dx = e.clientX - this.originX;
      const dy = e.clientY - this.originY;
      const dist = Math.hypot(dx, dy);

      // Só exibe o joystick quando o usuário realmente começar a arrastar
      if (!this.isDragging) {
        if (dist < CONFIG.JOYSTICK.dragThresholdPx) return;
        this.isDragging = true;
        this._showJoystick(this.originX, this.originY);
      }

      const maxR = CONFIG.JOYSTICK.maxRadius;
      const clampedDist = Math.min(dist, maxR);
      const angle = Math.atan2(dy, dx);

      const knobX = Math.cos(angle) * clampedDist;
      const knobY = Math.sin(angle) * clampedDist;

      if (this.knobEl) {
        this.knobEl.style.transform = `translate3d(${knobX}px, ${knobY}px, 0)`;
      }

      const norm = clampedDist / maxR;
      if (norm < CONFIG.JOYSTICK.deadZone) {
        this.joyX = 0;
        this.joyZ = 0;
      } else {
        this.joyX = knobX / maxR;
        this.joyZ = knobY / maxR;
        this._markFirstMove();
      }
    });

    const releaseJoystick = (e) => {
      if (e.pointerId !== this.pointerId) return;
      this.pointerId = null;
      this.isDragging = false;
      this.joyX = 0;
      this.joyZ = 0;
      this._hideJoystick();
    };

    window.addEventListener('pointerup', releaseJoystick);
    window.addEventListener('pointercancel', releaseJoystick);

    window.addEventListener('keydown', (e) => {
      if (this.isMenuActive) return;
      const code = e.code;
      if (
        code === 'KeyW' ||
        code === 'KeyA' ||
        code === 'KeyS' ||
        code === 'KeyD' ||
        code === 'ArrowUp' ||
        code === 'ArrowDown' ||
        code === 'ArrowLeft' ||
        code === 'ArrowRight'
      ) {
        this.keys.add(code);
        this._markFirstMove();
      } else if (code === 'Space' && !e.repeat) {
        e.preventDefault();
        if (this.onJump) this.onJump();
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });

    window.addEventListener('blur', () => {
      this.keys.clear();
      this.pointerId = null;
      this.isDragging = false;
      this.joyX = 0;
      this.joyZ = 0;
      this.gpX = 0;
      this.gpZ = 0;
      this.gpActive = false;
      this.confirmAccelerate = false;
      this._hideJoystick();
    });

    window.addEventListener('gamepadconnected', (e) => {
      this.connectedGamepadIndex = e.gamepad.index;
      if (this.onGamepadStatus) this.onGamepadStatus(true, e.gamepad.id);
    });

    window.addEventListener('gamepaddisconnected', (e) => {
      if (this.connectedGamepadIndex === e.gamepad.index) {
        this.connectedGamepadIndex = null;
      }
      this.gpX = 0;
      this.gpZ = 0;
      this.gpActive = false;
      this.confirmAccelerate = false;
      this.prevGpButtons = {};
      if (this.onGamepadStatus) this.onGamepadStatus(false, e.gamepad.id);
    });
  }

  _getActiveGamepad() {
    if (!navigator.getGamepads) return null;
    const pads = navigator.getGamepads();
    if (!pads) return null;
    if (this.connectedGamepadIndex !== null && pads[this.connectedGamepadIndex]) {
      return pads[this.connectedGamepadIndex];
    }
    for (let i = 0; i < pads.length; i++) {
      if (pads[i] && pads[i].connected) {
        this.connectedGamepadIndex = i;
        return pads[i];
      }
    }
    return null;
  }

  /**
   * Lê o controle físico no loop de update (analógico esquerdo + D-pad + botões Xbox + zoom).
   */
  pollGamepad(dt) {
    this.menuNavCooldown = Math.max(0, this.menuNavCooldown - dt);
    this.menuNavXCooldown = Math.max(0, this.menuNavXCooldown - dt);
    const gp = this._getActiveGamepad();
    if (!gp) {
      this.gpX = 0;
      this.gpZ = 0;
      this.gpActive = false;
      this.confirmAccelerate = false;
      return;
    }

    const isPressed = (idx) => Boolean(gp.buttons[idx] && (gp.buttons[idx].pressed || gp.buttons[idx].value > 0.5));
    const justPressed = (idx) => {
      const now = isPressed(idx);
      const prev = Boolean(this.prevGpButtons[idx]);
      this.prevGpButtons[idx] = now;
      return now && !prev;
    };

    const ax = gp.axes[0] || 0;
    const ay = gp.axes[1] || 0;

    // Modo Menu / Modal Pausado: navega entre botões/cards com D-pad, Analógico esquerdo e LB/RB
    if (this.isMenuActive) {
      this.gpX = 0;
      this.gpZ = 0;
      this.gpActive = false;
      this.confirmAccelerate = false;

      let dir = 0;
      if (isPressed(12) || (ay < -0.45 && Math.abs(ay) >= Math.abs(ax) * 0.8)) dir = -1;
      else if (isPressed(13) || (ay > 0.45 && Math.abs(ay) >= Math.abs(ax) * 0.8)) dir = 1;

      if (dir !== 0) {
        if (this.menuNavCooldown <= 0 && this.onMenuNav) {
          this.onMenuNav(dir);
          this.menuNavCooldown = 0.2;
        }
      } else {
        this.menuNavCooldown = 0;
      }

      let dirX = 0;
      if (isPressed(14) || (ax < -0.55 && Math.abs(ax) > Math.abs(ay))) dirX = -1;
      else if (isPressed(15) || (ax > 0.55 && Math.abs(ax) > Math.abs(ay))) dirX = 1;

      if (dirX !== 0) {
        if (this.menuNavXCooldown <= 0 && this.onMenuNavX) {
          this.onMenuNavX(dirX);
          this.menuNavXCooldown = 0.24;
        }
      } else {
        this.menuNavXCooldown = 0;
      }

      if (justPressed(4) && this.onMenuTab) this.onMenuTab(-1);
      if (justPressed(5) && this.onMenuTab) this.onMenuTab(1);
      if (justPressed(0) && this.onActionA) this.onActionA();
      if (justPressed(1) && this.onActionB) this.onActionB();
      if (justPressed(3) && this.onActionY) this.onActionY();
      if (justPressed(9) && this.onActionStart) this.onActionStart();
      return;
    }

    // 1. Movimento: Analógico esquerdo (axes 0, 1) com deadzone 0.15 + D-pad (12, 13, 14, 15)
    const deadzone = 0.15;
    const stickMag = Math.hypot(ax, ay);

    let gx = 0;
    let gz = 0;
    if (stickMag > deadzone) {
      const scaled = Math.min(1, (stickMag - deadzone) / (1 - deadzone));
      gx = (ax / stickMag) * scaled;
      gz = (ay / stickMag) * scaled;
    }

    // D-pad como alternativa
    let dx = 0;
    let dz = 0;
    if (isPressed(14)) dx -= 1; // Esquerda
    if (isPressed(15)) dx += 1; // Direita
    if (isPressed(12)) dz -= 1; // Cima
    if (isPressed(13)) dz += 1; // Baixo
    if (dx !== 0 || dz !== 0) {
      const dLen = Math.hypot(dx, dz);
      gx = dx / dLen;
      gz = dz / dLen;
    }

    this.gpX = gx;
    this.gpZ = gz;
    this.gpActive = Math.hypot(gx, gz) > 0.05;

    if (this.gpActive) {
      this._markFirstMove();
      // Não exibe joystick virtual enquanto o controle físico estiver sendo usado
      if (this.isDragging || this.pointerId !== null) {
        this.pointerId = null;
        this.isDragging = false;
        this._hideJoystick();
      }
    }

    // 2. Analógico direito (eixo Y: axes[3]) -> ajuste sutil de zoom da câmera
    const ry = gp.axes[3] || 0;
    if (Math.abs(ry) > 0.18 && this.onZoom) {
      this.onZoom(ry * dt * 0.65);
    }

    // 3. Botões padrão Xbox (A=0, B=1, Y=3, Start=9) + sync de LB/RB para evitar disparo fantasma
    this.prevGpButtons[4] = isPressed(4);
    this.prevGpButtons[5] = isPressed(5);
    this.confirmAccelerate = isPressed(0);
    if (justPressed(0) && this.onActionA) this.onActionA();
    if (justPressed(1) && this.onActionB) this.onActionB();
    if (justPressed(3) && this.onActionY) this.onActionY();
    if (justPressed(9) && this.onActionStart) this.onActionStart();
  }

  rumble(duration = 160, strongMagnitude = 0.35, weakMagnitude = 0.22) {
    const gp = this._getActiveGamepad();
    if (!gp || !gp.vibrationActuator || typeof gp.vibrationActuator.playEffect !== 'function') {
      return;
    }
    try {
      gp.vibrationActuator
        .playEffect('dual-rumble', {
          startDelay: 0,
          duration,
          strongMagnitude,
          weakMagnitude,
        })
        .catch(() => {});
    } catch {
      // Ignora em navegadores sem suporte a dual-rumble
    }
  }

  _markFirstMove() {
    if (!this.hasMoved) {
      this.hasMoved = true;
      if (this.onFirstMove) this.onFirstMove();
    }
  }

  _showJoystick(x, y) {
    if (!this.baseEl || !this.knobEl) return;
    this.baseEl.style.left = `${x}px`;
    this.baseEl.style.top = `${y}px`;
    this.knobEl.style.transform = 'translate3d(0, 0, 0)';
    this.baseEl.classList.add('is-active');
  }

  _hideJoystick() {
    if (!this.baseEl || !this.knobEl) return;
    this.baseEl.classList.remove('is-active');
    this.knobEl.style.transform = 'translate3d(0, 0, 0)';
  }

  getMovement() {
    let x = 0;
    let z = 0;

    if (this.gpActive) {
      x = this.gpX;
      z = this.gpZ;
    } else if (this.pointerId !== null && this.isDragging) {
      x = this.joyX;
      z = this.joyZ;
    } else {
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) x -= 1;
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) x += 1;
      if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) z -= 1;
      if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) z += 1;

      const len = Math.hypot(x, z);
      if (len > 1) {
        x /= len;
        z /= len;
      }
    }

    const magnitude = Math.min(1, Math.hypot(x, z));
    return {
      x,
      z,
      magnitude,
      isMoving: magnitude > 0.05,
    };
  }
}

/* ============================================================================
 * Indicadores / Setas na Borda da Tela para Eventos Ativos Fora da Câmera
 * ============================================================================ */

export class EdgeIndicatorManager {
  constructor() {
    this.elements = new Map();
    this._projVec = new THREE.Vector3();
  }

  _getOrCreateEl(id) {
    let entry = this.elements.get(id);
    if (!entry) {
      const el = document.createElement('div');
      el.className = 'edge-indicator';
      el.style.display = 'none';

      const arrow = document.createElement('span');
      arrow.className = 'edge-indicator-arrow';
      arrow.textContent = '➤';

      const text = document.createElement('span');
      el.appendChild(arrow);
      el.appendChild(text);
      document.body.appendChild(el);

      entry = { el, arrow, text, lastText: '', lastColor: '' };
      this.elements.set(id, entry);
    }
    return entry;
  }

  update(indicators, camera) {
    const activeIds = new Set();
    const w = window.innerWidth;
    const h = window.innerHeight;
    const padX = 56;
    const padY = 66;

    for (let i = 0; i < indicators.length; i++) {
      const ind = indicators[i];
      if (!ind) continue;
      activeIds.add(ind.id);

      const entry = this._getOrCreateEl(ind.id);
      this._projVec.copy(ind.worldPos);
      this._projVec.y += 1.0;
      this._projVec.project(camera);

      // Se o evento está atrás da câmera, inverte coordenadas projetadas
      const behind = this._projVec.z > 1;
      let sx = (this._projVec.x * 0.5 + 0.5) * w;
      let sy = (-this._projVec.y * 0.5 + 0.5) * h;
      if (behind) {
        sx = w - sx;
        sy = h - sy;
      }

      const inView = !behind && sx >= 28 && sx <= w - 28 && sy >= 58 && sy <= h - 28;
      if (inView) {
        entry.el.style.display = 'none';
        continue;
      }

      const cx = w * 0.5;
      const cy = h * 0.5;
      const dx = sx - cx;
      const dy = sy - cy;
      const angle = Math.atan2(dy, dx);

      const maxDx = cx - padX;
      const maxDy = cy - padY;
      const scale = Math.min(
        maxDx / Math.max(0.001, Math.abs(dx)),
        maxDy / Math.max(0.001, Math.abs(dy))
      );

      const edgeX = cx + dx * scale;
      const edgeY = cy + dy * scale;

      entry.el.style.display = 'flex';
      entry.el.style.transform = `translate3d(${edgeX}px, ${edgeY}px, 0) translate(-50%, -50%)`;
      entry.arrow.style.transform = `rotate(${angle}rad)`;

      const labelText = `${ind.icon} ${ind.label || ''}`.trim();
      if (labelText !== entry.lastText) {
        entry.lastText = labelText;
        entry.text.textContent = labelText;
      }
      if (ind.color && ind.color !== entry.lastColor) {
        entry.lastColor = ind.color;
        entry.el.style.borderColor = ind.color;
      }
    }

    // Esconde indicadores que não estão mais ativos
    for (const [id, entry] of this.elements.entries()) {
      if (!activeIds.has(id)) {
        entry.el.style.display = 'none';
      }
    }
  }
}

/* ============================================================================
 * Modal Discreto de Configurações (Exportar / Importar Save JSON / Resetar)
 * ============================================================================ */

export class SettingsModalController {
  constructor(sound, { onExport, onImport, onReset, onToggleMute, onMainMenu }) {
    this.sound = sound;
    this.onExport = onExport;
    this.onImport = onImport;
    this.onReset = onReset;
    this.onToggleMute = onToggleMute;
    this.onMainMenu = onMainMenu;

    this.openBtn = document.getElementById('btn-settings');
    this.modalEl = document.getElementById('settings-modal');
    this.closeBtn = document.getElementById('btn-close-settings');
    this.muteBtn = document.getElementById('btn-settings-mute');
    this.exportBtn = document.getElementById('btn-export-save');
    this.importBtn = document.getElementById('btn-import-save');
    this.importInput = document.getElementById('input-import-save');
    this.mainMenuBtn = document.getElementById('btn-settings-mainmenu');
    this.resetBtn = document.getElementById('btn-reset-save');
    this.confirmBox = document.getElementById('reset-confirm-box');
    this.confirmResetBtn = document.getElementById('btn-confirm-reset');
    this.cancelResetBtn = document.getElementById('btn-cancel-reset');
    this.statusEl = document.getElementById('settings-status');

    this.focusIndex = 0;
    this._focusedEl = null;

    this.syncMuteUI();
    this._bindEvents();
  }

  _clearFocusVisual() {
    if (this._focusedEl) {
      this._focusedEl.classList.remove('is-gamepad-focused');
      this._focusedEl = null;
    }
  }

  getVisibleButtons() {
    if (this.confirmBox && !this.confirmBox.hidden) {
      return [this.confirmResetBtn, this.cancelResetBtn].filter(Boolean);
    }
    return [this.muteBtn, this.exportBtn, this.importBtn, this.mainMenuBtn, this.resetBtn].filter(
      (btn) => btn && !btn.hidden
    );
  }

  _applyFocus(index, { scroll = true } = {}) {
    const buttons = this.getVisibleButtons();
    if (buttons.length === 0) return;
    const len = buttons.length;
    this.focusIndex = ((index % len) + len) % len;
    this._clearFocusVisual();
    this._focusedEl = buttons[this.focusIndex];
    this._focusedEl.classList.add('is-gamepad-focused');
    if (scroll) {
      try {
        this._focusedEl.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      } catch {
        // Ignora em navegadores antigos
      }
    }
  }

  navigate(dir) {
    if (!this.isOpen) return;
    const buttons = this.getVisibleButtons();
    if (buttons.length === 0) return;
    this.sound.unlock();
    this.sound.playClick();
    this._applyFocus(this.focusIndex + dir, { scroll: true });
  }

  confirmFocused() {
    if (!this.isOpen) return false;
    this.sound.unlock();
    const buttons = this.getVisibleButtons();
    if (buttons.length === 0) return false;
    const btn = buttons[this.focusIndex] || buttons[0];
    if (btn) {
      btn.click();
      return true;
    }
    return false;
  }

  cancelSubstate() {
    if (this.confirmBox && !this.confirmBox.hidden) {
      this.confirmBox.hidden = true;
      const buttons = this.getVisibleButtons();
      const resetIdx = Math.max(0, buttons.indexOf(this.resetBtn));
      this._applyFocus(resetIdx, { scroll: true });
      return true;
    }
    return false;
  }

  syncMuteUI() {
    if (!this.muteBtn) return;
    this.muteBtn.textContent = this.sound.muted ? '🔇 Som: Mudo' : '🔊 Som: Ligado';
  }

  setInGame(inGame) {
    if (this.mainMenuBtn) {
      this.mainMenuBtn.hidden = !inGame;
    }
  }

  triggerImportPicker() {
    if (!this.importInput) return;
    this.sound.unlock();
    this.importInput.value = '';
    this.importInput.click();
  }

  _setStatus(msg, isError = false) {
    if (!this.statusEl) return;
    this.statusEl.textContent = msg;
    this.statusEl.style.color = isError ? '#dc2626' : '#219d55';
  }

  get isOpen() {
    return Boolean(this.modalEl && !this.modalEl.hidden);
  }

  open() {
    if (!this.modalEl) return;
    this.sound.unlock();
    this.syncMuteUI();
    this.modalEl.hidden = false;
    if (this.confirmBox) this.confirmBox.hidden = true;
    this._setStatus('');
    this._applyFocus(0, { scroll: false });
    requestAnimationFrame(() => {
      if (this.isOpen) this._applyFocus(this.focusIndex, { scroll: true });
    });
    this.sound.playClick();
  }

  close() {
    if (!this.modalEl) return;
    this._clearFocusVisual();
    this.modalEl.hidden = true;
    if (this.confirmBox) this.confirmBox.hidden = true;
  }

  _bindEvents() {
    if (this.openBtn) {
      this.openBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.open();
      });
    }

    if (this.closeBtn) {
      this.closeBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.close();
      });
    }

    if (this.modalEl) {
      this.modalEl.addEventListener('pointerdown', (e) => e.stopPropagation());
      this.modalEl.addEventListener('click', (e) => {
        if (e.target === this.modalEl) this.close();
      });
    }

    if (this.muteBtn) {
      this.muteBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.sound.unlock();
        if (this.onToggleMute) this.onToggleMute();
        this.syncMuteUI();
      });
    }

    if (this.mainMenuBtn) {
      this.mainMenuBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.sound.unlock();
        this.sound.playClick();
        this.close();
        if (this.onMainMenu) this.onMainMenu();
      });
    }

    if (this.exportBtn) {
      this.exportBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.sound.playClick();
        if (this.onExport) {
          this.onExport();
          this._setStatus('Save exportado como JSON!');
        }
      });
    }

    if (this.importBtn && this.importInput) {
      this.importBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.sound.playClick();
        this.importInput.value = '';
        this.importInput.click();
      });

      this.importInput.addEventListener('change', async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        try {
          const text = await file.text();
          if (this.onImport) {
            const ok = this.onImport(text);
            if (!ok) {
              this._setStatus('Arquivo de save inválido.', true);
            }
          }
        } catch {
          this._setStatus('Erro ao ler o arquivo JSON.', true);
        }
      });
    }

    if (this.resetBtn && this.confirmBox) {
      this.resetBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.sound.playClick();
        this.confirmBox.hidden = false;
        this._applyFocus(0, { scroll: true });
      });
    }

    if (this.cancelResetBtn && this.confirmBox) {
      this.cancelResetBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.sound.playClick();
        this.cancelSubstate();
      });
    }

    if (this.confirmResetBtn) {
      this.confirmResetBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (this.onReset) this.onReset();
      });
    }

    window.addEventListener('keydown', (e) => {
      if (!this.isOpen) return;
      if (e.code === 'Escape') {
        e.preventDefault();
        if (!this.cancelSubstate()) this.close();
      } else if (e.code === 'ArrowUp' || e.code === 'KeyW') {
        e.preventDefault();
        this.navigate(-1);
      } else if (e.code === 'ArrowDown' || e.code === 'KeyS') {
        e.preventDefault();
        this.navigate(1);
      } else if ((e.code === 'Enter' || e.code === 'Space') && !e.repeat) {
        e.preventDefault();
        this.confirmFocused();
      }
    });
  }
}

/* ============================================================================
 * Tela de Menu Principal (Mouse, Touch, Teclado e Navegação por Controle)
 * ============================================================================ */

export class MainMenuController {
  constructor(sound, { onContinue, onNewGameConfirmed, onLoadSave, onOpenSettings }) {
    this.sound = sound;
    this.onContinue = onContinue;
    this.onNewGameConfirmed = onNewGameConfirmed;
    this.onLoadSave = onLoadSave;
    this.onOpenSettings = onOpenSettings;

    this.menuEl = document.getElementById('main-menu');
    this.continueBtn = document.getElementById('btn-menu-continue');
    this.continueSummaryEl = document.getElementById('menu-continue-summary');
    this.newBtn = document.getElementById('btn-menu-new');
    this.newConfirmBox = document.getElementById('menu-new-confirm');
    this.confirmNewBtn = document.getElementById('btn-menu-confirm-new');
    this.cancelNewBtn = document.getElementById('btn-menu-cancel-new');
    this.loadBtn = document.getElementById('btn-menu-load');
    this.settingsBtn = document.getElementById('btn-menu-settings');
    this.statusEl = document.getElementById('main-menu-status');

    this.isOpen = false;
    this.hasSave = false;
    this.focusIndex = 0;
    this._focusedEl = null;

    this._bindEvents();
  }

  _bindEvents() {
    if (this.continueBtn) {
      this.continueBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.sound.unlock();
        this.sound.playClick();
        if (this.onContinue) this.onContinue();
      });
    }

    if (this.newBtn) {
      this.newBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.sound.unlock();
        this.sound.playClick();
        if (this.hasSave && this.newConfirmBox) {
          this.newConfirmBox.hidden = false;
          this.showStatus('');
          this._applyFocus(0);
        } else if (this.onNewGameConfirmed) {
          this.onNewGameConfirmed();
        }
      });
    }

    if (this.confirmNewBtn) {
      this.confirmNewBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.sound.unlock();
        this.sound.playClick();
        if (this.onNewGameConfirmed) this.onNewGameConfirmed();
      });
    }

    if (this.cancelNewBtn) {
      this.cancelNewBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.sound.unlock();
        this.sound.playClick();
        this.cancelSubstate();
      });
    }

    if (this.loadBtn) {
      this.loadBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.sound.unlock();
        this.sound.playClick();
        this.showStatus('');
        if (this.onLoadSave) this.onLoadSave();
      });
    }

    if (this.settingsBtn) {
      this.settingsBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.sound.unlock();
        this.sound.playClick();
        if (this.onOpenSettings) this.onOpenSettings();
      });
    }

    // Navegação por teclado quando no Menu Principal (e modal de Configurações fechado)
    window.addEventListener('keydown', (e) => {
      if (!this.isOpen) return;
      const settingsEl = document.getElementById('settings-modal');
      if (settingsEl && !settingsEl.hidden) return;

      if (e.code === 'ArrowUp' || e.code === 'KeyW') {
        e.preventDefault();
        this.navigate(-1);
      } else if (e.code === 'ArrowDown' || e.code === 'KeyS') {
        e.preventDefault();
        this.navigate(1);
      } else if ((e.code === 'Enter' || e.code === 'Space') && !e.repeat) {
        e.preventDefault();
        this.confirmFocused();
      } else if (e.code === 'Escape') {
        if (this.cancelSubstate()) {
          e.preventDefault();
        }
      }
    });
  }

  _clearFocusVisual() {
    if (this._focusedEl) {
      this._focusedEl.classList.remove('is-gamepad-focused');
      this._focusedEl = null;
    }
  }

  getVisibleButtons() {
    if (this.newConfirmBox && !this.newConfirmBox.hidden) {
      return [this.confirmNewBtn, this.cancelNewBtn].filter(Boolean);
    }
    return [this.continueBtn, this.newBtn, this.loadBtn, this.settingsBtn].filter(
      (btn) => btn && !btn.hidden
    );
  }

  _applyFocus(index) {
    const buttons = this.getVisibleButtons();
    if (buttons.length === 0) return;
    const len = buttons.length;
    this.focusIndex = ((index % len) + len) % len;
    this._clearFocusVisual();
    this._focusedEl = buttons[this.focusIndex];
    this._focusedEl.classList.add('is-gamepad-focused');
    try {
      this._focusedEl.scrollIntoView({ block: 'nearest' });
    } catch {
      // Ignora em navegadores antigos
    }
  }

  navigate(dir) {
    const buttons = this.getVisibleButtons();
    if (buttons.length === 0) return;
    this.sound.unlock();
    this.sound.playClick();
    this._applyFocus(this.focusIndex + dir);
  }

  confirmFocused() {
    this.sound.unlock();
    const buttons = this.getVisibleButtons();
    if (buttons.length === 0) return;
    const btn = buttons[this.focusIndex] || buttons[0];
    if (btn) btn.click();
  }

  cancelSubstate() {
    if (this.newConfirmBox && !this.newConfirmBox.hidden) {
      this.newConfirmBox.hidden = true;
      const buttons = this.getVisibleButtons();
      const newIdx = Math.max(0, buttons.indexOf(this.newBtn));
      this._applyFocus(newIdx);
      return true;
    }
    return false;
  }

  showStatus(msg, isError = false) {
    if (!this.statusEl) return;
    this.statusEl.textContent = msg;
    this.statusEl.style.color = isError ? '#dc2626' : '#219d55';
  }

  show(saveData) {
    if (!this.menuEl) return;
    this.isOpen = true;
    document.body.classList.add('in-menu');
    this.menuEl.classList.remove('is-hidden');
    if (this.newConfirmBox) this.newConfirmBox.hidden = true;
    this.showStatus('');

    this.hasSave = Boolean(saveData);
    if (this.continueBtn) {
      this.continueBtn.hidden = !this.hasSave;
    }
    if (this.hasSave && this.continueSummaryEl) {
      const seasons = CONFIG.WORLD_CYCLE.seasons;
      const day = saveData.worldCycle?.day || 1;
      const seasonIdx = (saveData.worldCycle?.seasonIndex || 0) % seasons.length;
      const season = seasons[seasonIdx];
      const level = saveData.farmLevel || 1;
      const money = Math.floor(saveData.money || 0).toLocaleString('pt-BR');
      this.continueSummaryEl.textContent = `Dia ${day} • ${season.icon} ${season.name} • Nv. ${level} • $${money}`;
    }

    this._applyFocus(0);
  }

  hide() {
    if (!this.menuEl) return;
    this.isOpen = false;
    this._clearFocusVisual();
    document.body.classList.remove('in-menu');
    this.menuEl.classList.add('is-hidden');
    if (this.newConfirmBox) this.newConfirmBox.hidden = true;
    this.showStatus('');
  }
}
