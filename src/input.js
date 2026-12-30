// Keyboard + gamepad to one input struct. Pad wins on any axis it is touching.
import { emptyInput } from './sim.js';

export const typing = () => { const e = document.activeElement; return !!e && (e.tagName === 'TEXTAREA' || (e.tagName === 'INPUT' && e.type === 'number')); };

export class Input {
  constructor(actions) {
    this.k = new Set(); this.q = { up: 0, down: 0 }; this.mouseBack = false; this.pad = [];
    this.act = actions; this.bot = null;      // actions.take(code) may keep a key for the phone
    addEventListener('keydown', (e) => {
      if (typing()) { if (e.code === 'Escape') document.activeElement.blur(); return; }
      if (e.metaKey || e.altKey) return;
      const c = e.code;
      if (/^(Key[WASDEQCVMBRHXPF]|Arrow|Space|Shift|Tab|Backquote)/.test(c) && !e.ctrlKey) e.preventDefault();
      actions.any(); if (!e.ctrlKey && actions.take?.(c, e.repeat)) { e.preventDefault(); this.k.delete(c); return; }
      if (e.repeat) return;
      if (e.ctrlKey) return;                      // leave browser shortcuts alone
      this.k.add(c);
      if (c === 'KeyE') this.q.up++; if (c === 'KeyQ') this.q.down++;
      const f = { KeyV: 'cam', KeyM: 'mode', KeyR: 'reset', KeyH: 'legend', KeyP: 'phone', KeyF: 'beam', Tab: 'drawer', Backquote: 'drawer' }[c];
      if (f) actions[f]();
    });
    addEventListener('keyup', (e) => this.k.delete(e.code));
    addEventListener('blur', () => { this.k.clear(); this.mouseBack = false; });
    addEventListener('pointerdown', (e) => { actions.any(); if (e.button === 2) this.mouseBack = true; });
    addEventListener('pointerup', (e) => { if (e.button === 2) this.mouseBack = false; });
    addEventListener('contextmenu', (e) => e.preventDefault());
  }
  /** Lets go of the arrow keys, so none of them stays held down while the phone has them. */
  freeArrows() { for (const c of [...this.k]) if (c.startsWith('Arrow')) this.k.delete(c); }
  get lookBack() { return this.k.has('KeyB') || this.mouseBack || this.padBack; }

  read() {
    const k = this.k, h = (...c) => (c.some((x) => k.has(x)) ? 1 : 0), i = emptyInput();
    i.steer = h('KeyD', 'ArrowRight') - h('KeyA', 'ArrowLeft');
    i.throttle = h('KeyW', 'ArrowUp'); i.brake = h('KeyS', 'ArrowDown'); i.rear = h('KeyX');
    i.clutch = h('KeyC'); i.wheelie = !!h('Space'); i.tuck = !!h('ShiftLeft', 'ShiftRight');

    const p = [...(navigator.getGamepads?.() || [])].find((g) => g && g.connected && g.mapping === 'standard');
    this.padBack = false;
    if (p) {
      const b = (n) => p.buttons[n]?.value || 0, edge = (n) => { const on = p.buttons[n]?.pressed, was = this.pad[n]; this.pad[n] = on; return on && !was; };
      const x = p.axes[0], dz = 0.1, sx = Math.abs(x) < dz ? 0 : (x - Math.sign(x) * dz) / (1 - dz);
      if (sx || b(7) > 0.02 || b(6) > 0.02) this.usingPad = true; else if (k.size) this.usingPad = false;
      if (this.usingPad) { i.analog = true; if (sx) i.steer = sx; i.throttle = Math.max(i.throttle, b(7)); i.brake = Math.max(i.brake, b(6)); }
      i.rear = Math.max(i.rear, b(1)); i.wheelie = i.wheelie || b(0) > 0.5; i.clutch = Math.max(i.clutch, b(10)); i.tuck = i.tuck || b(2) > 0.5; this.padBack = b(11) > 0.5;
      if (edge(5)) this.q.up++; if (edge(4)) this.q.down++; if (edge(3)) this.act.cam(); if (edge(9)) this.act.reset(); if (edge(12)) this.act.beam();
    }
    return i;
  }
  /** One queued shift per physics step. */
  shifts(i) { i.up = this.q.up > 0; i.down = this.q.down > 0; if (i.up) this.q.up--; if (i.down) this.q.down--; }
}
