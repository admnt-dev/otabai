// ---------------------------------------------------------------------------
// The motorcycle. Pure, deterministic, no DOM and no Three.js, so it can be
// stepped headless by the tests. Always call step(input) at a fixed DT.
//
// Signs: positive = right (steer, lean, d, heading psi). Pitch is positive nose-up.
// Units: SI and radians inside, degrees and km/h only at the edges.
// ---------------------------------------------------------------------------
import { TUNING as T } from './tuning.js';
import * as R from './road.js';

export const DT = 1 / 120;
export const G = 9.81;
const DEG = Math.PI / 180;
const IDLE = 1300;
/** Crank turns per rear wheel turn: primary x final x gear. */
export const overall = (gear) => T.primary * T.finalDrive * T['gear' + gear] * T.gearing;

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (x, a, b) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const toward = (x, target, maxStep) => x + clamp(target - x, -maxStep, maxStep);

// Supercharged inline-4, as a share of peak torque: boost builds hard through the mid range, peaks at
// torqueRpm (12,500) and barely falls to the redline, so power is still climbing at 14,000.
const CURVE = [[0, 0.34], [2000, 0.44], [4000, 0.56], [6000, 0.68], [8000, 0.82], [9500, 0.91], [11000, 0.97], [12500, 1], [13300, 0.99], [14000, 0.97], [14600, 0.94], [17000, 0.5]];
export function torqueCurve(at) {
  const rpm = at * 12500 / T.torqueRpm;
  for (let i = 1; i < CURVE.length; i++) {
    if (rpm < CURVE[i][0]) {
      const [a, x] = CURVE[i - 1], [b, y] = CURVE[i];
      return lerp(x, y, (rpm - a) / (b - a));
    }
  }
  return 0.5;
}

export const emptyInput = () => ({ steer: 0, analog: false, throttle: 0, brake: 0, rear: 0, clutch: 0, wheelie: false, tuck: false, up: false, down: false });

export class Sim {
  constructor() {
    this.events = [];       // drained by main each frame: {type, ...}
    this.seed = 1;
    this.time = 0;
    this.s = 40; this.d = 0;
    this.reset(0);
  }

  /** Deterministic noise, so a recorded input stream always replays the same. */
  rand() {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }

  reset(kmh = T.respawnSpeed) {
    const v = kmh / 3.6;
    Object.assign(this, {
      d: 0, psi: 0, v,
      lean: 0, leanRate: 0, steer: 0, steerPrev: 0, bar: 0, kick: 0,
      throttle: 0, brake: 0, rear: 0, clutch: 0, tuck: 0,
      gear: 1, shiftT: 0, shiftGap: 0, shiftDir: 0, rpm: IDLE, fuelCut: false, cutT: 0,
      clutchForce: 0, committed: false, popT: 0, popHeld: false, popK: 0,
      pitch: 0, pitchRate: 0, peak: 0, fork: 0, forkV: 0,
      wobble: 0, wobbleOver: 0, phase: 0, osc: 0,
      strain: 0, wobbling: false, wobbleT: 0, cooldown: 0, lockSide: 0, lockT: -9, snapT: -9, snaps: 0, bumpT: -9, chopT: -9, liveT: -9, chopped: true,
      slip: 0, aLong: 0, aLat: 0, load: 1, unload: 0,
      onRumble: 0, grazeT: 0, shiver: 0, shiverK: 0, shiverT: 9, draft: 0, frontG: 0, lastD: 0,
      crashed: null, crashT: 0,
    });
    while (this.gear < 6 && this.wheelRpm() > 8500) this.gear++;
    this.rpm = Math.max(IDLE, this.wheelRpm());
  }

  get kmh() { return this.v * 3.6; }
  wheelRpm(gear = this.gear) { return this.v / (T.tyreDiameter / 2) * overall(gear) * 9.5493; }
  /** Highest lean the rider will ask for at this speed, radians. */
  maxLean() {
    const v = this.v;
    return (T.maxLean * (0.12 + 0.88 * smooth(v, 1, 17)) - T.highSpeedLeanLoss * smooth(v, 45, 90)) * DEG;
  }
  emit(type, data) { this.events.push({ type, ...data }); }

  crash(kind) {
    if (this.crashed) return;
    this.crashed = kind;
    this.crashT = 0;
    this.fuelCut = false;
    this.emit('crash', { kind, v: this.v });
  }

  shift(dir) {
    if (this.shiftT > 0) return;
    const g = clamp(this.gear + dir, 1, 6);
    if (g === this.gear) return;
    if (dir < 0 && this.wheelRpm(g) > T.redline * 1.04) return;   // refuse a money shift
    this.gear = g;
    this.shiftDir = dir;
    this.shiftT = T.shiftCut * (dir > 0 ? 1 : 1.4);
    this.shiftGap = 0.32;
    this.emit('shift', { dir, load: this.throttle, rpm: this.rpm });
  }

  step(inp) {
    this.time += DT;
    if (this.crashed) { this.crashT += DT; return; }
    this.controls(inp);
    const drive = this.drivetrain(inp);
    this.longitudinal(drive);
    this.clutchUp(inp);
    this.pitchDynamics(drive);
    if (this.crashed) return;
    this.wobbleDynamics();
    this.steering(inp);
    this.advance();
  }

  // --- rider inputs: keys become analog-ish levers -------------------------
  controls(inp) {
    const v = this.v;
    let target = clamp(inp.steer, -1, 1);
    if (inp.analog) {
      target = Math.sign(target) * Math.pow(Math.abs(target), 1.5);
      this.steer += (target - this.steer) * (1 - Math.exp(-14 * DT));
    } else {
      // Keys: ramp in, ramp out faster, and flicking to the other side is fastest.
      const opposing = target * this.steer < 0;
      const rate = (target === 0 ? T.steerRampOut : opposing ? T.steerRampIn + T.steerRampOut * 0.6 : T.steerRampIn) * T.steerSensitivity * lerp(1, T.tuckSteerMult, this.tuck);
      this.steer = toward(this.steer, target, rate * lerp(1, 0.72, smooth(v, 40, 85)) * DT);
    }
    this.throttle = inp.analog ? toward(this.throttle, inp.throttle, 14 * DT) : toward(this.throttle, inp.throttle, T.throttleRamp * (inp.throttle < this.throttle ? 1.5 : 1) * DT);
    // The lever: straight to the bite, then the last part comes in as the weight moves forward, slower still when leaned over.
    const hard = this.brake > 0.6 && inp.brake > this.brake ? 1 - Math.min(1, T.brakeBite) * (0.62 + 0.18 * smooth(Math.abs(this.lean), 0.3, 0.8)) : 1;
    this.brake = toward(this.brake, inp.brake, T.brakeRamp * (inp.brake < this.brake ? 2 : hard) * DT);
    this.rear = toward(this.rear, inp.rear, 9 * DT);
    this.clutch = toward(this.clutch, inp.clutch, (inp.clutch > this.clutch ? 14 : 22) * DT);
    this.tuck = toward(this.tuck, inp.tuck ? 1 : 0, DT / T.tuckTime);
  }

  // --- engine, clutch, gearbox. Returns drive force at the rear contact (N) -
  drivetrain(inp) {
    this.shiftT = Math.max(0, this.shiftT - DT);
    this.shiftGap = Math.max(0, this.shiftGap - DT);
    const wr = this.wheelRpm();

    if (T.autoShift) {
      if (this.shiftGap === 0 && inp.clutch < 0.5) {
        const upAt = lerp(6800, Math.min(T.shiftUpAt, T.redline - 250), smooth(this.throttle, 0.1, 0.8));
        const downAt = lerp(3600, 8800, Math.max(this.throttle, this.brake * 0.7));
        // On the back wheel the box holds its gear: a surprise shift would throw the balance away.
        if (this.committed && this.pitch > 0.08) { if (wr > T.redline - 200) this.shift(1); }
        else if (wr > upAt && this.gear < 6) this.shift(1);
        else if (this.gear > 1 && wr < downAt && this.wheelRpm(this.gear - 1) < upAt * 0.93) this.shift(-1);
      }
    }
    if (inp.up) this.shift(1);
    if (inp.down) this.shift(-1);

    const ratio = overall(this.gear);
    const engaged = 1 - this.clutch;

    // Rev limiter: a steady bounce. The first half of each cycle cuts the fuel, the second lets it back in.
    const period = 1 / T.limiterHz;
    this.cutT -= DT;
    if (this.cutT <= 0 && this.rpm >= T.redline - 40) { this.cutT = period; this.emit('limit', { at: period * 0.55 }); }
    this.fuelCut = this.cutT > period * 0.45;

    let thr = this.throttle;
    if (this.fuelCut || (engaged > 0.5 && wr > T.redline + 20) || (this.shiftT > 0 && this.shiftDir > 0)) thr = 0;
    const blip = this.shiftT > 0 && this.shiftDir < 0 ? 0.5 : 0;

    // Free-revving crank blended with the wheel through the clutch.
    // Clutch home, crank and wheel turn as one bar a little give, so the needle and the limiter agree with the road speed.
    const free = this.rpm + (Math.max(thr, blip) * torqueCurve(this.rpm) * 31000 - 9500 * (0.25 + this.rpm / 14000)) * (1 - 0.8 * engaged) * DT;
    const launch = IDLE + this.throttle * 6400;               // auto-slipping launch clutch
    const locked = Math.max(wr, Math.min(launch, IDLE + this.throttle * 6400) * (1 - smooth(this.v, 6, 19)));
    const flare = this.popT > 0 ? Math.max(0, Math.min(2400 * this.popK, T.redline - 500 - locked)) : 0;     // the clutch slips, the revs jump
    const before = this.rpm;
    this.rpm = clamp(lerp(free, locked + flare + (this.fuelCut && engaged > 0.5 ? -T.limiterDrop : 0), 1 - Math.pow(1 - engaged, 0.35) > 0.02 ? 1 - Math.exp(-(engaged * 38) * DT) : 0), IDLE * 0.9, T.redline + 260);

    // Dumping the clutch turns surplus crank speed into a shove at the wheel.
    const surplus = before - Math.max(wr, 1500);
    if (engaged > 0.05 && this.clutchWas > 0.5 && this.clutch < 0.9 && surplus > 900 && this.throttle > 0.3 && !this.popped) {
      const kick = clamp(surplus / 5500, 0, 1.25) * this.throttle * Math.pow(ratio / overall(1), 0.8) * T.clutchPop;
      this.clutchForce = kick;
      this.popped = true;
      if (kick > 0.18) this.committed = true;
      this.emit('pop', { kick });
    }
    if (this.clutch > 0.5) this.popped = false;
    this.clutchWas = this.clutch > 0.5 ? 1 : this.clutchWas * (1 - 6 * DT);
    this.clutchForce *= Math.exp(-7 * DT);

    const crank = thr * T.peakTorque * torqueCurve(this.rpm);
    const overrun = (1 - thr) * (this.v > 1 ? 1 : 0) * T.engineBrake * (5 + 11 * Math.max(0, this.rpm - 2000) / 12000) * (this.shiftT > 0 ? 0.3 : 1);
    return (crank - overrun) * ratio * 0.92 / (T.tyreDiameter / 2) * engaged + this.clutchForce * T.mass * 7;
  }

  // --- speed ---------------------------------------------------------------
  longitudinal(drive) {
    const v = this.v, g = R.grade(this.s);
    // Vertical road curvature loads or unloads the tyres.
    this.load = clamp(1 + v * v * R.vertCurvature(this.s) / G, 0.2, 1.8);
    this.unload = Math.max(0, 1 - this.load);

    const kDrag = T.drag * lerp(1, T.tuckDrag, this.tuck) * (1 - 0.3 * this.draft);      // draft: how deep in someone's slipstream
    const drag = kDrag * v * v + 60;
    // Rear-lift control eases the front brake as the nose dives.
    const grab = this.brake + T.brakeBite * 0.4 * this.brake * (1 - this.brake);      // pads that grab early: more at a light squeeze, the same at full
    const frontG = T.brake * 0.86 * grab * (1 - clamp(-this.pitch * T.stoppieAngle * 0.12, 0, 0.7)) * (this.pitch > 0.03 ? 0.15 : 1);
    const rearG = T.brake * 0.14 * grab + T.rearBrake * this.rear;
    this.decelG = v > 0.3 ? (frontG + rearG) * Math.min(1, this.load + 0.15) : 0;
    this.frontG = frontG;

    // The rear tyre and a floating front wheel can only pass on so much. The rest of the shove lifts the nose.
    const aDrive = Math.min(drive / T.mass, T.driveGrip * G * this.load);
    const a = aDrive - (v > 0.05 ? drag / T.mass : 0) - G * g - this.decelG * G;
    this.v = Math.max(0, v + a * DT);
    if (this.v < 0.05 && this.throttle < 0.05) this.v = 0;        // stay put when parked on a grade
    this.aLong += (a - this.aLong) * (1 - Math.exp(-18 * DT));
  }

  // --- clutch-up: press to snap the front up. A tap lifts it a little, holding for up to 0.3 s lifts it more.
  popStrength() { return T.clutchPop * (1 - 0.85 * smooth(this.kmh, T.clutchPopFade, T.clutchPopFade + 90)) * (0.3 + 0.7 * this.throttle); }
  clutchUp(inp) {
    const pressed = inp.wheelie && !this.popHeld;
    if (pressed && this.popT <= 0 && this.pitch < 0.25 && this.pitch >= 0 && this.v > 4 && this.brake < 0.3 && this.clutch < 0.5) {
      this.popT = 0.3; this.popAge = 0; this.committed = true;
      this.popK = this.popStrength();
      this.emit('pop', { kick: this.popK });
    }
    this.popHeld = inp.wheelie;
    if (this.popT > 0) {
      this.popT -= DT; this.popAge += DT;
      this.popK = this.popStrength();
      if (!inp.wheelie && this.popAge > 0.12) this.popT = 0;
    }
  }

  // --- wheelies & stoppies: one inverted pendulum --------------------------
  // pitch (rad) and pitchRate (rad/s) are integrated separately at 120 Hz.
  pitchDynamics(drive) {
    const bal = T.wheelieBalanceAngle * DEG;
    // Drive needed to unstick the front. Tucking, air pressure and lean all hold it down.
    const thr = G * T.frontLift * this.load * (1 + 0.35 * Math.pow(this.v / 85, 2)) * (1 + 0.22 * this.tuck)
      * (this.committed ? 1 : 1 + 1.4 * smooth(Math.abs(this.lean), 0.15, 0.55));
    let aDrive = drive / T.mass;
    // Up on the back wheel the rider leans into it, so surplus power lifts the nose at a pace you can answer.
    // On power alone only part of the surplus gets there, because the tyre is already at its limit.
    if (aDrive > thr) aDrive = thr + (aDrive - thr) * (this.committed ? 0.2 : T.powerLift);
    // The sweet spot, from just under the balance angle to a few degrees past it: gravity nearly lets go, gas lifts slowly and
    // a closed throttle lowers slowly, so there is time to answer. Past it the bike tips back as hard as ever.
    const z0 = bal - 2 * DEG, wide = T.wheelieZone * DEG, calm = this.committed ? Math.min(1, T.wheelieSurf) : 0;
    const surf = calm * smooth(this.pitch, z0 - 5 * DEG, z0) * (1 - smooth(this.pitch, z0 + wide, z0 + wide + 5 * DEG)) * (wide > 0 ? 1 : 0);
    const felt = this.pitch - 0.8 * calm * clamp(this.pitch - z0, 0, wide);
    aDrive = aDrive * (1 - 0.6 * surf) - 1.6 * surf * (1 - this.throttle);
    aDrive -= 9 * T.wheelieBrakeDrop * this.rear;
    const lifting = this.popT > 0;
    let acc;
    if (this.pitch > 0 || (this.pitch === 0 && (aDrive > thr || lifting))) {
      // Gravity's hold on the nose fades to nothing at the balance point and flips past it.
      // Unless you clutched it up, the rider's weight keeps a power wheelie to a low float.
      const limiter = this.committed ? 0 : T.wheelieAssist * this.pitch;
      // The sweet spot: within a few degrees of balance everything slows down, so you can feather it.
      const sweet = Math.exp(-Math.pow((this.pitch - bal) / 0.2, 2));
      acc = T.wheelieTorque * (aDrive - thr * (1 - felt / bal) - limiter - this.decelG * 5)
        - T.wheelieLiftDamping * (1 + 1.6 * sweet + 1.4 * surf * Math.max(1, T.wheelieSurf)) * this.pitchRate;
      if (lifting) acc += 7.4 * this.popK;
      // The rider catches the last few degrees with their knees.
      if (this.pitchRate < 0 && this.pitch < 0.22) acc -= 4 * this.pitchRate;
    } else {
      const over = this.frontG * G * this.load - 8.3;             // stoppie threshold
      acc = this.pitch < 0 || over > 0
        ? -1.1 * (over + 11 * (-this.pitch) * -1.0) - 3.2 * this.pitchRate
        : 0;
    }
    this.pitchRate += acc * DT;
    const prev = this.pitch;
    this.pitch += this.pitchRate * DT;
    this.peak = Math.max(this.peak, this.pitch);
    if (prev > 0 && this.pitch <= 0) this.touchdown(-this.pitchRate);
    else if (prev < 0 && this.pitch >= 0) {
      if (this.pitchRate > 0.35) this.emit('land', { hit: 0.4 });
      this.pitch = 0; this.pitchRate = 0;
    } else if (this.pitch === 0) this.pitchRate = 0;
    if (this.pitch === 0 && this.clutchForce < 0.05 && this.popT <= 0) this.committed = false;
    if (this.pitch > T.wheelieLoopAngle * DEG) this.crash('loopout');
    if (this.pitch < -50 * DEG) this.crash('endo');

    // Fork: a stiff spring that a landing compresses.
    const dive = this.v > 1 ? 0.042 * T.brakeDive * this.frontG : 0;      // the front goes down with the lever, a touch past where it settles
    this.forkV += (-480 * (this.fork - dive) - 21 * this.forkV) * DT;
    this.fork += this.forkV * DT;
  }

  /** Front wheel back on the road at `rate` rad/s. Set down gently it settles; slammed it dips deep, and crooked it unsettles the bike. */
  touchdown(rate) {
    const hit = Math.min(1.6, rate / 1.4);
    this.forkV += (0.4 * hit + 2.2 * hit * hit) * T.forkDip;
    if (hit > 0.1) this.emit('land', { hit });
    const crooked = Math.abs(this.lean) * 1.7 + Math.abs(this.steer) * 0.7 + Math.abs(this.bar) + Math.abs(this.psi) * 2;
    // Only a proper wheelie counts. The front skimming down between gears never does.
    if (this.peak > 0.25 && hit > 0.3 && crooked > 0.3) this.unsettle((crooked - 0.1) * hit * (0.5 + 0.5 * hit) * 2.6 * T.landingSensitivity);
    this.pitch = 0; this.peak = 0; this.pitchRate = 0; this.committed = false; this.popT = 0;
  }

  // --- speed wobble --------------------------------------------------------
  // Two stages. Specific mistakes add `strain`; ordinary riding adds none, at any speed.
  // Strain leaks away by itself. Only if it crosses the trigger threshold does `wobble`
  // start to build, after a short delay, and it stops when you ease off and centre the bars.
  unsettle(e) {
    const kmh = this.kmh;
    if (e <= 0 || kmh < T.wobbleSpeedMin || this.cooldown > 0 || this.wobbling) return;
    this.strain = Math.min(3, this.strain + e * (0.6 + 0.4 * smooth(kmh, T.wobbleSpeedMin, T.wobbleSpeedMin + 80)));
  }
  /** Remember a hard bump: harmless by itself, not if the throttle is chopped right on it. */
  bump() { this.bumpT = this.time; }

  watchForMistakes() {
    // Rapid, repeated full-lock snaps. One or two flicks are just riding.
    if (Math.abs(this.steer) > 0.85) {
      const side = Math.sign(this.steer);
      if (this.lockSide && side !== this.lockSide) {
        const quick = this.time - this.lockT < 0.6 && this.time - this.snapT < 0.9;
        this.snaps = quick ? this.snaps + 1 : 1;
        this.snapT = this.time;
        if (this.snaps >= 2) this.unsettle((this.snaps === 2 ? 0.35 : 0.6) * T.snapSensitivity);
      }
      this.lockSide = side; this.lockT = this.time;
    }
    // Hard bump and an abrupt chop from big throttle, within a third of a second of each other.
    if (this.throttle > 0.7) { this.liveT = this.time; this.chopped = false; }
    if (!this.chopped && this.throttle < 0.15) {
      if (this.time - this.liveT < 0.22) this.chopT = this.time;
      this.chopped = true;
    }
    if (this.bumpT > 0 && this.chopT > 0 && Math.abs(this.bumpT - this.chopT) < 0.33) {
      if (this.strain < 0.2) this.unsettle(1.15 * T.chopSensitivity);
      this.bumpT = this.chopT = -9;
    }
  }

  wobbleDynamics() {
    this.watchForMistakes();
    this.cooldown = Math.max(0, this.cooldown - DT);
    if (!this.wobbling) {
      if (this.strain >= T.wobbleTriggerThreshold) { this.wobbling = true; this.wobbleT = 0; this.phase = 0; this.wobble = 0.04; }
      else { this.strain = Math.max(0, this.strain - 0.45 * DT); this.wobble = Math.max(0, this.wobble - DT); }
    }
    if (this.wobbling) {
      this.wobbleT += DT;
      const fast = smooth(this.kmh, T.wobbleSpeedMin - 45, T.wobbleSpeedMin);
      const centered = 1 - smooth(Math.abs(this.steer), 0.1, 0.7);
      const calm = Math.min(1.4, (1 - this.throttle) * centered + 0.4 * this.rear);
      const fight = Math.max(this.throttle, 1 - centered, 0.6 * this.brake);
      const onset = T.wobbleDelay > 0 ? smooth(this.wobbleT, 0, T.wobbleDelay * 2) : 1;       // ramps in, never snaps
      const build = T.wobbleBuildupRate * fight * (1 - Math.min(1, calm)) * fast * onset;
      const settle = T.wobbleRecoveryRate * calm + T.wobbleDamping * this.wobble + (1 - fast) * 0.8;
      this.wobble = clamp(this.wobble + (build - settle * (0.25 + 0.75 * onset)) * DT, 0, 1.6);
      if (this.wobble <= 0.02 && this.wobbleT > Math.max(0.2, T.wobbleDelay)) {
        this.wobbling = false; this.wobble = 0; this.strain = 0; this.cooldown = T.wobbleCooldown;
      }
    }

    this.phase += (T.wobbleFreq + T.wobbleFreqGain * Math.min(1.2, this.wobble)) * 2 * Math.PI * DT;
    if (this.phase > 2 * Math.PI) this.phase -= 2 * Math.PI;
    // osc is 1 at full energy and stock amplitude; bars, line and camera all follow it.
    this.osc = Math.sin(this.phase) * Math.pow(Math.min(1.2, this.wobble), 1.35) * T.wobbleMaxAmplitude / 11;

    // Pegged for a quarter second means it has won.
    this.wobbleOver = this.wobble >= T.wobbleCrash ? this.wobbleOver + DT : Math.max(0, this.wobbleOver - 2 * DT);
    if (this.wobbleOver > 0.25) this.crash('highside');
  }

  // --- lean, bars, yaw -----------------------------------------------------
  steering(inp) {
    const v = this.v, heavy = smooth(v, 25, 80);
    const max = this.maxLean() * (1 - 0.55 * clamp(this.pitch / 0.6, 0, 1));
    const k = R.curvature(this.s);

    // Hands off the bars, the rider's body still loosely follows the road.
    const holding = Math.min(1, Math.abs(this.steer) * 3);
    const wantYaw = v * k - this.psi * 0.9;
    const hands = clamp(Math.atan(wantYaw * v / G), -max, max) * T.lineAssist * smooth(v, 4, 14);
    const target = this.steer * max + hands * (1 - holding);

    // Second-order lean: stiffness is how fast it falls in, and it drops with speed.
    const err = target - this.lean;
    let wn = T.tipIn * lerp(1, T.tuckTipInMult, this.tuck) * lerp(1.12, 1 - T.highSpeedHeaviness, heavy) * (1 + T.trailBite * this.brake);
    if (inp.steer === 0 && Math.abs(target) < Math.abs(this.lean)) wn *= 0.85 + 0.3 * T.gyro * heavy;    // gyro stands it up
    const near = 1 - smooth(Math.abs(err), 0, 0.2);
    const zeta = T.centerDamping + T.holdDamping * near * holding * 0.6;
    let acc = wn * wn * err - 2 * zeta * wn * this.leanRate;
    acc -= T.gyro * heavy * 0.13 * wn * wn * Math.sin(this.lean) * holding;
    acc += this.osc * 5.5 * T.wobbleWander;
    this.leanRate += acc * DT;
    this.lean += this.leanRate * DT;

    // Counter-steer: the bars twitch the wrong way in proportion to how fast lean is being asked for.
    const ask = (this.steer - this.steerPrev) / DT;
    this.kick += (ask * T.counterKick - this.kick) * (1 - Math.exp(-(Math.abs(ask) > Math.abs(this.kick) ? 30 : 9) * DT));
    this.steerPrev = this.steer;

    // Yaw from lean, like a real bike: omega = g tan(lean) / v, blended at walking pace.
    const v0 = T.lowSpeedTurn;
    let omega = G * Math.tan(clamp(this.lean, -1.25, 1.25)) * v / (v * v + v0 * v0);
    omega *= 1 - T.understeer * this.throttle * smooth(Math.abs(this.lean), 0.15, 0.7);
    omega *= 1 + 0.35 * T.trailBite * this.brake;
    omega *= 1 - 0.6 * clamp(this.pitch / 0.5, 0, 1);
    this.aLat = omega * v;
    const kickYaw = -this.kick * 0.0085 * smooth(v, 5, 20);
    const wobbleYaw = this.osc * 0.085 * T.wobbleWander;
    this.omega = omega + kickYaw + wobbleYaw;

    // What you see the bars do.
    const steerAngle = Math.atan(1.42 * omega / Math.max(v, 3)) * 2.2;
    this.bar = clamp(steerAngle - this.kick * 0.016 + this.osc * 11 * DEG, -0.6, 0.6);

    // Traction circle. Over the limit the tyres slip; keep it there and you lowside.
    const lat = Math.abs(Math.tan(clamp(this.lean, -1.4, 1.4)));
    const long = Math.max(Math.abs(this.aLong) / G * 0.75, this.decelG * 0.9);
    const mu = T.grip * lerp(1, T.tuckGripMult, this.tuck) * (this.onRumble ? 0.88 : 1) * lerp(1, this.load, 0.35);
    const use = Math.hypot(lat, long) / mu;
    this.gripUse = use;
    this.slip = clamp(this.slip + (use > 1 ? (use - 1) * T.slideRate * 3 + 0.25 : -1.8) * DT, 0, 1.2);
    if (this.slip >= 1 && v > 6) this.crash('lowside');
  }

  // --- move along the road, strips, barriers, landmarks --------------------
  advance() {
    const v = this.v, k = R.curvature(this.s), s0 = this.s, d0 = this.d;
    const ds = v * Math.cos(this.psi) / Math.max(0.2, 1 - k * this.d) * DT;
    this.s += ds;
    this.d += v * Math.sin(this.psi) * DT;
    this.psi += this.omega * DT - k * ds;
    this.psi = clamp(this.psi, -1.2, 1.2);

    const on = (this.d > R.RUMBLE_L[0] && this.d < R.RUMBLE_L[1]) || (this.d > R.RUMBLE_R[0] && this.d < R.RUMBLE_R[1]);
    this.onRumble = on && this.pitch < 0.5 ? 1 : 0;
    // Going off onto the shoulder strip: rolling over it is fine, slamming across it at an angle is not.
    if (on && !this.wasOn) {
      const across = Math.abs(v * Math.sin(this.psi));
      if (across > 5) this.unsettle((across - 3) * 0.42 * T.shoulderSensitivity);
      else if (across > 2.2) this.bump();
    }
    this.wasOn = on;

    // Cat's eyes: a tick through the bars when you cross a lane line right on one.
    for (const line of R.laneLines()) {
      if ((d0 - line) * (this.d - line) < 0 && v > 8) this.emit('eye', { side: Math.sign(line) });
    }
    // Overheads
    const m0 = R.mod(s0, R.LOOP);
    for (const o of R.OVERHEAD) if (o.s > m0 && o.s <= m0 + ds) this.emit('pass', { kind: o.kind, len: o.len });

    // Barriers
    this.grazeT = Math.max(0, this.grazeT - DT);
    this.shiverT += DT; this.shiver = this.shiverK && this.shiverT < 1.6 ? this.shiverK * Math.exp(-this.shiverT / 0.3) * Math.sin(this.shiverT * 52) : 0;
    const lo = R.BARRIER_L + 0.42, hi = R.BARRIER_R - 0.42;
    if (this.d < lo || this.d > hi) {
      const side = this.d > hi ? 1 : -1;
      const into = Math.max(0, side * v * Math.sin(this.psi));
      this.d = side > 0 ? hi : lo;
      if (into > T.barrierCrash && (Math.abs(this.psi) > T.scrapeAngle * DEG || into > T.barrierCrash * 2)) { this.hitSide = side; this.crash('barrier'); return; }
      if (into > 0) this.scrape(side, into, 'barrier');
    }
  }

  /**
   * A light touch along a wall or a door: shoved off it, a little slower, and a shake through the bars that dies out by itself.
   * It never feeds the wobble, so a scrape alone can't end in a crash.
   */
  scrape(side, into, what) {
    const v = this.v;
    this.psi = -side * Math.min(0.035, Math.abs(this.psi) * 0.35 + 1.1 / Math.max(v, 10));
    this.v *= 1 - clamp(0.012 + into * 0.012, 0, 0.12);
    this.lean *= 0.45;
    this.leanRate = -side * (0.5 + Math.min(into, 9) * 0.22);
    if (this.grazeT > 0) return;
    this.shiverK = Math.min(1.1, 0.5 + into * 0.09) * T.scrapeShake * smooth(v, 3, 20); this.shiverT = 0;
    this.emit('graze', { side, into, v, what });
    this.grazeT = 0.12;
  }
}
