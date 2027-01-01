import { useEffect } from 'react';
import * as THREE from 'three';
import { audio } from '../../systems/AudioSystem';
import { useFrame } from '@react-three/fiber';
import { world } from '../../systems/world';
import { floaters, screenFx } from '../../systems/effects';
import { hudEls } from '../../systems/hudBridge';
import { input } from '../../systems/input';
import { FEEL } from '../../config/gameConfig';
import { useGameStore } from '../../store/gameStore';

// Border glows: low-hull alarm beat clock, and the low-shield breathing glow.
const alarm = { phase: 0, pulse: 0, level: 0 };
const glow = { t: 0, level: 0 };

const v = new THREE.Vector3();
const RADAR_RANGE = 420;
let radarTimer = 0;

function project(x, y, z, camera, size) {
  v.set(x, y, z).project(camera);
  return { x: (v.x * 0.5 + 0.5) * size.width, y: (-v.y * 0.5 + 0.5) * size.height, behind: v.z > 1 };
}

// Canvas is 2x the CSS size for crisp dots. Contacts sit inside the outer ring (r = 56/72 of
// the half-width, matching the SVG overlay); the sweep is a fading cyan wedge.
function drawRadar(ctx, w) {
  const P = world.player.pos;
  const c = w / 2;
  const R = c * (56 / 72);
  const px2 = w / 176; // canvas pixels per CSS pixel
  ctx.clearRect(0, 0, w, w);

  const t = performance.now() / 1000;
  const ang = (t * 1.6) % (Math.PI * 2);
  const wedge = 1.1;
  // sweep: a fading trail behind the beam (conic where supported)
  if (ctx.createConicGradient) {
    const g = ctx.createConicGradient(ang - wedge, c, c);
    g.addColorStop(0, 'rgba(96,165,250,0)');
    g.addColorStop(wedge / (Math.PI * 2), 'rgba(96,165,250,0.28)');
    g.addColorStop(wedge / (Math.PI * 2) + 0.0001, 'rgba(96,165,250,0)');
    ctx.fillStyle = g;
  } else {
    const grad = ctx.createRadialGradient(c, c, 0, c, c, R);
    grad.addColorStop(0, 'rgba(96,165,250,0.05)');
    grad.addColorStop(1, 'rgba(96,165,250,0.24)');
    ctx.fillStyle = grad;
  }
  ctx.beginPath();
  ctx.moveTo(c, c);
  ctx.arc(c, c, R, ang - wedge, ang);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(96,165,250,0.7)';
  ctx.lineWidth = 1.25 * px2;
  ctx.beginPath();
  ctx.moveTo(c, c);
  ctx.lineTo(c + Math.cos(ang) * R, c + Math.sin(ang) * R);
  ctx.stroke();

  const scale = R / RADAR_RANGE;
  // Blips flare when the sweep passes over them and fade to an afterglow; hostiles also
  // throw out a ping ring.
  // shape: 0 dot, 1 diamond (hostile), 2 cross (pickup), 3 big diamond (elite)
  const dot = (x, rz, r, color, ping, shape = 0) => {
    const px = c + (x - P.x) * scale * 2.2;
    const py = c + rz * scale;
    const dx = px - c, dy = py - c;
    if (dx * dx + dy * dy > (R - 2) * (R - 2)) {
      // hostiles beyond range: a small arrow on the rim pointing at them
      if (shape === 1 || shape === 3) {
        const a = Math.atan2(dy, dx);
        const ex = c + Math.cos(a) * (R + 1), ey = c + Math.sin(a) * (R + 1);
        ctx.globalAlpha = 0.6 + 0.4 * Math.sin(t * 6);
        ctx.fillStyle = color;
        ctx.shadowColor = color; ctx.shadowBlur = 5 * px2;
        ctx.beginPath();
        ctx.moveTo(ex + Math.cos(a) * 5 * px2, ey + Math.sin(a) * 5 * px2);
        ctx.lineTo(ex + Math.cos(a + 2.4) * 4 * px2, ey + Math.sin(a + 2.4) * 4 * px2);
        ctx.lineTo(ex + Math.cos(a - 2.4) * 4 * px2, ey + Math.sin(a - 2.4) * 4 * px2);
        ctx.closePath();
        ctx.fill();
      }
      return;
    }
    const since = (((ang - Math.atan2(dy, dx)) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
    const glow = Math.exp(-since * 1.4);
    ctx.globalAlpha = 0.45 + 0.55 * glow;
    ctx.fillStyle = color;
    ctx.shadowColor = color;
    ctx.shadowBlur = (2 + glow * 8) * px2;
    const s = r * px2 * (1 + glow * 0.35);
    ctx.beginPath();
    if (shape === 1 || shape === 3) { ctx.moveTo(px, py - s * 1.25); ctx.lineTo(px + s, py); ctx.lineTo(px, py + s * 1.25); ctx.lineTo(px - s, py); ctx.closePath(); }
    else if (shape === 2) { const k = s * 0.42; ctx.rect(px - s, py - k, s * 2, k * 2); ctx.rect(px - k, py - s, k * 2, s * 2); }
    else ctx.arc(px, py, s, 0, Math.PI * 2);
    ctx.fill();
    if (ping && since < 1.2) {
      const k = since / 1.2;
      ctx.shadowBlur = 0;
      ctx.globalAlpha = (1 - k) * 0.8;
      ctx.strokeStyle = color;
      ctx.lineWidth = 1 * px2;
      ctx.beginPath();
      ctx.arc(px, py, (r + 2 + k * 9) * px2, 0, Math.PI * 2);
      ctx.stroke();
    }
  };
  for (const a of world.asteroids) dot(a.x, a.z - P.z, a.size === 'large' ? 2.8 : 1.9, '#94A3B8', false);
  for (const u of world.powerups) dot(u.x, u.rz, 3.2, '#4ADE80', true, 2);
  for (const e of world.enemies) dot(e.x, e.rz, 3.6, e === world.lockTarget ? '#FACC15' : '#EF4444', true, 1);
  if (world.boss) dot(world.boss.x, world.boss.rz, 6.5, '#F97316', true, 3);
  ctx.globalAlpha = 1;
  ctx.shadowBlur = 0;
}

// Restart a one-shot CSS animation class on an element.
function kick(el, cls) {
  if (!el) return;
  el.classList.remove(cls);
  void el.offsetWidth; // eslint-disable-line no-void
  el.classList.add(cls);
}
const last = { hull: -1, shield: -1, boost: -1 };

// Positions DOM HUD elements from 3D positions every frame.
export default function HudBridge() {
  useEffect(() => () => audio.setAlarm(false), []); // silence the siren when leaving the game
  useFrame(({ camera, size }, dt) => {
    if (!world.player) return;
    const P = world.player.pos;

    const r = hudEls.reticle;
    if (r) {
      r.style.transform = `translate3d(${input.mouse.px}px, ${input.mouse.py}px, 0)`;
      const firing = input.fire && world.player.alive;
      r.classList.toggle('firing', firing);
      r.classList.toggle('locked', !!world.lockTarget);
    }

    // event-driven HUD reactions
    const pl = world.player;
    if (last.hull >= 0 && pl.hull < last.hull - 0.01) { kick(hudEls.hullRow, 'hit'); kick(hudEls.vitals, 'shake'); }
    if (last.shield >= 0 && pl.shield < last.shield - 0.01) kick(hudEls.shieldRow, 'hit');
    if (last.shield >= 0 && pl.shield > last.shield + 1) kick(hudEls.shieldRow, 'charge');
    if (last.hull >= 0 && pl.hull > last.hull + 1) kick(hudEls.hullRow, 'charge');
    if (last.boost >= 0 && pl.boost > last.boost + 0.5) kick(hudEls.energy, 'gain');
    last.hull = pl.hull;
    last.shield = pl.shield;
    last.boost = pl.boost;
    if (hudEls.weapon) {
      const m = Math.max(world.muzzle[0] || 0, world.muzzle[1] || 0, world.muzzle[2] || 0);
      hudEls.weapon.style.setProperty('--fire', m.toFixed(2));
    }
    const hm = hudEls.hitmarker;
    if (hm) {
      hm.style.opacity = screenFx.hitmarker;
      hm.classList.toggle('crit', screenFx.crit);
    }

    const setBracket = (el, tgt) => {
      if (!el) return;
      if (!tgt) { el.style.opacity = 0; return; }
      const s = project(tgt.x, tgt.y, P.z + tgt.rz, camera, size);
      if (s.behind) { el.style.opacity = 0; return; }
      const dist = Math.hypot(tgt.x - P.x, tgt.y - P.y, tgt.rz);
      const scale = Math.max(0.6, Math.min(2.4, 60 / dist * (tgt.maxHp > 500 ? 3 : 1)));
      el.style.opacity = 1;
      el.style.transform = `translate3d(${s.x}px, ${s.y}px, 0) scale(${scale.toFixed(2)})`;
      const label = el.querySelector('.bracket-label');
      if (label) label.textContent = `${Math.round(dist)}m · ${Math.max(0, Math.round((tgt.hp / tgt.maxHp) * 100))}%`;
    };
    setBracket(hudEls.lock, world.lockTarget);
    setBracket(hudEls.assist, world.lockTarget ? null : world.assistTarget);

    // Floating score text
    for (let i = 0; i < hudEls.floaters.length; i++) {
      const el = hudEls.floaters[i];
      const f = floaters[floaters.length - 1 - i];
      if (!el) continue;
      if (!f) { if (el.style.opacity !== '0') el.style.opacity = 0; continue; }
      const s = project(f.x, f.y, P.z + f.rz, camera, size);
      if (s.behind) { el.style.opacity = 0; continue; }
      const k = f.t / f.life;
      if (el.textContent !== f.text) el.textContent = f.text;
      el.style.color = f.color;
      el.style.opacity = k < 0.15 ? k / 0.15 : 1 - Math.max(0, (k - 0.6) / 0.4);
      el.style.transform = `translate3d(${s.x}px, ${s.y - k * 46}px, 0) translate(-50%,-50%) scale(${(f.big ? 1.25 : 1) * (1 + (1 - Math.min(1, k * 6)) * 0.5)})`;
    }

    const playing = useGameStore.getState().phase === 'playing';
    if (hudEls.lowHull) {
      // Low hull: steady fast red pulse around the whole border, plus the siren.
      const frac = pl.hull / world.stats.maxHull;
      const on = pl.alive && frac < FEEL.lowHull.threshold;
      if (on && playing) {
        alarm.phase += dt / FEEL.lowHull.beat;
        if (alarm.phase >= 1 || alarm.level === 0) { alarm.phase %= 1; alarm.pulse = 1; }
        alarm.level = Math.min(1, alarm.level + dt * 4);
      } else if (!on) {
        alarm.level = Math.max(0, alarm.level - dt * 2);
        alarm.phase = 0;
      }
      alarm.pulse *= Math.exp(-dt * 7);
      const danger = on ? 1 - frac / FEEL.lowHull.threshold : 0;
      // the siren, fast and getting faster the closer the hull is to zero
      audio.setAlarm(on && playing, FEEL.lowHull.alarmRate[0] + (FEEL.lowHull.alarmRate[1] - FEEL.lowHull.alarmRate[0]) * danger);
      hudEls.lowHull.style.opacity = (alarm.level * (0.2 + 0.15 * danger + alarm.pulse * 0.65)).toFixed(3);
    }
    if (hudEls.lowShield) {
      // Low shield: soft mustard breathing; stops the moment the shield goes offline.
      const frac = pl.shield / world.stats.maxShield;
      const on = pl.alive && frac > 0.005 && frac < FEEL.lowShield.threshold;
      glow.level = on ? Math.min(1, glow.level + dt * 1.5) : Math.max(0, glow.level - dt * (frac <= 0.005 ? 3 : 1.2));
      if (playing) glow.t += dt;
      const breathe = 0.5 - 0.5 * Math.cos((glow.t / FEEL.lowShield.breath) * Math.PI * 2);
      hudEls.lowShield.style.opacity = (glow.level * (0.35 + 0.5 * breathe)).toFixed(3);
    }
    if (hudEls.damage) hudEls.damage.style.opacity = Math.min(1, screenFx.damage * 0.9);
    if (hudEls.shield) hudEls.shield.style.opacity = Math.min(1, screenFx.shield * 0.7);
    if (hudEls.nova) hudEls.nova.style.opacity = screenFx.nova * 0.6;

    // Off-screen enemy indicators along the screen edge
    const enemies = world.boss ? [world.boss, ...world.enemies] : world.enemies;
    for (let i = 0; i < hudEls.offscreen.length; i++) {
      const el = hudEls.offscreen[i];
      const e = enemies[i];
      if (!el) continue;
      if (!e || !world.player.alive) { el.style.opacity = 0; continue; }
      v.set(e.x, e.y, P.z + e.rz).project(camera);
      const on = v.z < 1 && Math.abs(v.x) < 0.95 && Math.abs(v.y) < 0.92;
      if (on) { el.style.opacity = 0; continue; }
      let x = v.x, y = v.y;
      if (v.z > 1) { x = -x; y = -y; }
      const m = Math.max(Math.abs(x), Math.abs(y)) || 1;
      x = (x / m) * 0.9; y = (y / m) * 0.86;
      const px = (x * 0.5 + 0.5) * size.width, py = (-y * 0.5 + 0.5) * size.height;
      el.style.opacity = 0.9;
      el.style.transform = `translate3d(${px}px, ${py}px, 0) rotate(${Math.atan2(-y, x)}rad)`;
    }

    radarTimer -= dt;
    if (hudEls.radar && radarTimer <= 0) {
      radarTimer = 1 / 30;
      const ctx = hudEls.radar.getContext('2d');
      drawRadar(ctx, hudEls.radar.width);
    }
  });
  return null;
}
