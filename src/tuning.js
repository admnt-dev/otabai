// ---------------------------------------------------------------------------
// TUNING: the single flat config object. Every feel constant lives here.
//
// SCHEMA declares each value once: [key, group, label, default, min, max, step, flags]
//   flags: 'x' = extra (hidden behind the group's "more" toggle in the drawer)
// The drawer is generated from SCHEMA and writes straight into TUNING. The sim,
// cameras and audio read TUNING every step, so nothing ever needs a reload.
// ---------------------------------------------------------------------------

export const GROUPS = ['lean & steering', 'engine & aero', 'wheelie & stoppie', 'wobble', 'crash', 'camera', 'audio', 'visuals', 'traffic & close calls'];
const [L, E, W, O, C, V, A, G, F] = GROUPS;

export const SCHEMA = [
  // --- lean & steering -----------------------------------------------------
  ['maxLean', L, 'max lean angle °', 54, 25, 65, 0.5],
  ['tipIn', L, 'tip-in speed', 11.2, 2, 16, 0.1],
  ['counterKick', L, 'counter-steer kick', 1.9, 0, 3, 0.05],
  ['centerDamping', L, 'centering damping', 0.8, 0.3, 2, 0.05],
  ['gyro', L, 'gyro self-righting', 0.6, 0, 3, 0.05],
  ['steerSensitivity', L, 'steering sensitivity', 1.48, 0.3, 2.5, 0.01],
  ['lineAssist', L, 'hands-off line assist', 0.35, 0, 1, 0.05],
  // all three fade in and out with the tuck itself, so letting go of shift mid-corner is never a step
  ['tuckTipInMult', L, 'tucked: tip-in ×', 1.45, 0.5, 2.5, 0.01],
  ['tuckSteerMult', L, 'tucked: steering ×', 1.35, 0.5, 2.5, 0.01],
  ['tuckGripMult', L, 'tucked: grip ×', 1.25, 0.5, 2, 0.01],
  ['highSpeedHeaviness', L, 'high-speed heaviness', 0.16, 0, 0.85, 0.01, 'x'],
  ['highSpeedLeanLoss', L, 'lean lost at top speed °', 1, 0, 20, 0.5, 'x'],
  ['steerRampIn', L, 'key ramp in /s', 7.5, 1, 15, 0.1, 'x'],
  ['steerRampOut', L, 'key ramp out /s', 8, 1, 15, 0.1, 'x'],
  ['holdDamping', L, 'mid-corner hold damping', 0.6, 0, 2, 0.05, 'x'],
  ['understeer', L, 'throttle-on understeer', 0.13, 0, 0.5, 0.01, 'x'],
  ['trailBite', L, 'trail-brake turn-in bite', 0.2, 0, 0.6, 0.01, 'x'],
  ['grip', L, 'tyre grip', 1.6, 0.8, 2.2, 0.01, 'x'],
  ['slideRate', L, 'slide build rate', 2.6, 0.5, 8, 0.1, 'x'],
  ['lowSpeedTurn', L, 'low-speed turn blend m/s', 5, 2, 12, 0.5, 'x'],

  // --- engine & aero -------------------------------------------------------
  ['peakTorque', E, 'peak torque nm', 190, 50, 260, 1],
  ['drag', E, 'drag coefficient', 0.215, 0.1, 0.6, 0.001],
  ['tuckDrag', E, 'aero tuck multiplier', 0.64, 0.4, 1, 0.01],
  ['brake', E, 'brake strength g', 1.3, 0.4, 2, 0.01],
  ['brakeBite', E, 'brake bite', 1, 0, 1.5, 0.05],
  ['brakeDive', E, 'fork dive on the brakes', 1, 0, 2, 0.05],
  ['rearBrake', E, 'rear brake strength g', 0.34, 0.1, 0.8, 0.01, 'x'],
  ['engineBrake', E, 'engine braking', 1, 0, 3, 0.05, 'x'],
  ['mass', E, 'bike + rider kg', 293, 180, 400, 5, 'x'],
  ['gearing', E, 'overall gearing trim', 1, 0.8, 1.25, 0.005, 'x'],
  ['redline', E, 'redline rpm', 14600, 9000, 17000, 100, 'x'],
  ['torqueRpm', E, 'peak torque at rpm', 12500, 7000, 15000, 100, 'x'],
  ['driveGrip', E, 'launch grip g', 1.1, 0.5, 3, 0.01, 'x'],
  ['primary', E, 'primary ratio', 1.551, 1, 2.5, 0.001, 'x'],
  ['finalDrive', E, 'final drive ratio', 2.333, 1.5, 4, 0.001, 'x'],
  ['gear1', E, '1st gear ratio', 3.188, 0.8, 4.5, 0.001, 'x'],
  ['gear2', E, '2nd gear ratio', 2.526, 0.8, 4.5, 0.001, 'x'],
  ['gear3', E, '3rd gear ratio', 2.045, 0.8, 4.5, 0.001, 'x'],
  ['gear4', E, '4th gear ratio', 1.727, 0.8, 4.5, 0.001, 'x'],
  ['gear5', E, '5th gear ratio', 1.524, 0.8, 4.5, 0.001, 'x'],
  ['gear6', E, '6th gear ratio', 1.25, 0.8, 4.5, 0.001, 'x'],
  ['tyreDiameter', E, 'rear tyre diameter m', 0.679, 0.5, 0.8, 0.001, 'x'],
  ['shiftUpAt', E, 'auto upshift rpm', 13900, 8000, 16500, 100, 'x'],
  ['shiftCut', E, 'shift cut s', 0.085, 0.02, 0.4, 0.005, 'x'],
  ['limiterHz', E, 'limiter bounces /s', 11, 4, 25, 0.5, 'x'],
  ['limiterDrop', E, 'limiter rev drop', 350, 0, 1200, 10, 'x'],
  ['throttleRamp', E, 'key throttle ramp /s', 7, 1, 20, 0.5, 'x'],
  ['brakeRamp', E, 'key brake ramp /s', 13, 1, 20, 0.5, 'x'],
  ['tuckTime', E, 'tuck time s', 0.28, 0.05, 1, 0.01, 'x'],
  ['respawnSpeed', E, 'respawn speed km/h', 90, 0, 250, 5, 'x'],

  // --- wheelie & stoppie ---------------------------------------------------
  ['wheelieTorque', W, 'wheelie torque', 0.7, 0.1, 1.6, 0.01],
  ['clutchPop', W, 'clutch-up strength', 1.15, 0, 2.5, 0.05],
  ['wheelieBalanceAngle', W, 'balance angle °', 40, 20, 65, 1],
  ['wheelieLoopAngle', W, 'loop-out angle °', 70, 40, 90, 1],
  ['wheelieZone', W, 'sweet spot width °', 10, 0, 25, 1],
  ['wheelieSurf', W, 'sweet spot calm', 1, 0, 1.5, 0.05],
  ['wheelieBrakeDrop', W, 'rear brake nose drop', 1, 0, 3, 0.05],
  ['wheelieLiftDamping', W, 'lift damping', 3.7, 0.5, 9, 0.1],
  ['wheelieAssist', W, 'power-wheelie limiter', 26, 0, 80, 1, 'x'],
  ['frontLift', W, 'front lift threshold g', 0.72, 0.4, 1.8, 0.01, 'x'],
  ['powerLift', W, 'power-wheelie share', 0.6, 0, 1.5, 0.05, 'x'],
  ['clutchPopFade', W, 'clutch-up fades above km/h', 190, 80, 300, 5, 'x'],
  ['wheelieLook', W, 'view tilt in a wheelie', 0.12, 0, 1, 0.01, 'x'],
  ['forkDip', W, 'landing fork dip', 1, 0, 3, 0.05, 'x'],
  ['stoppieAngle', W, 'stoppie limiter', 30, 0, 80, 1, 'x'],

  // --- wobble --------------------------------------------------------------
  ['wobbleSpeedMin', O, 'minimum speed km/h', 300, 60, 300, 5],
  ['wobbleTriggerThreshold', O, 'trigger threshold', 0.65, 0.2, 3, 0.05],
  ['wobbleBuildupRate', O, 'buildup rate /s', 1.15, 0.1, 3, 0.05],
  ['wobbleDamping', O, 'steering damper', 2, 0, 2, 0.05],
  ['wobbleRecoveryRate', O, 'recovery rate /s', 1, 0.1, 3, 0.05],
  ['wobbleMaxAmplitude', O, 'max bar swing °', 14, 0, 30, 0.5],
  ['wobbleCrash', O, 'crash threshold', 1, 0.4, 1.5, 0.05],
  ['wobbleDelay', O, 'onset delay s', 0.35, 0, 1.5, 0.05, 'x'],
  ['wobbleCooldown', O, 'cooldown s', 2, 0, 8, 0.1, 'x'],
  ['landingSensitivity', O, 'crooked landing', 1, 0, 3, 0.05, 'x'],
  ['shoulderSensitivity', O, 'shoulder & barrier slam', 1, 0, 3, 0.05, 'x'],
  ['snapSensitivity', O, 'full-lock snaps', 1, 0, 3, 0.05, 'x'],
  ['chopSensitivity', O, 'bump + throttle chop', 1, 0, 3, 0.05, 'x'],
  ['wobbleFreq', O, 'base frequency hz', 3.2, 1, 8, 0.1, 'x'],
  ['wobbleFreqGain', O, 'frequency growth hz', 4, 0, 10, 0.1, 'x'],
  ['wobbleWander', O, 'line wander', 1, 0, 3, 0.05, 'x'],

  // --- crash ---------------------------------------------------------------
  ['barrierCrash', C, 'barrier crash speed m/s', 4.6, 1, 15, 0.1],
  ['scrapeAngle', C, 'scrapes up to angle °', 5, 0, 20, 0.5],
  ['sideCrash', C, 'side clip crash speed m/s', 7, 1, 20, 0.5],
  ['scrapeShake', C, 'scrape wobble', 1, 0, 2, 0.05],
  ['hitStop', C, 'hit-stop ms', 80, 0, 200, 1],
  ['slowMo', C, 'slow-mo speed', 0.22, 0.05, 1, 0.01],
  ['slowMoTime', C, 'slow-mo length s', 2.2, 0, 6, 0.1],
  ['tumble', C, 'tumble intensity', 1, 0, 2.5, 0.05],
  ['debrisCount', C, 'debris chunks', 26, 0, 40, 1],
  ['crashFov', C, 'ejected fov °', 122, 80, 145, 1],
  ['crashGrade', C, 'crash colour & red edge', 1, 0, 1.5, 0.05],
  ['earRing', C, 'ear ringing', 1, 0, 2, 0.05],
  ['bounce', C, 'ground bounce', 0.42, 0, 0.9, 0.01, 'x'],
  ['slideFriction', C, 'slide friction g', 0.62, 0.1, 2, 0.01, 'x'],

  // --- camera --------------------------------------------------------------
  ['defaultRig', V, 'default rig', 1, 0, 2, 1],
  ['fabric', G, 'sleeve flutter', 1, 0, 2, 0.01],
  ['speedAnchor', V, 'v3.1’s 226 km/h now felt at', 90, 60, 226, 1],
  ['fovBase', V, 'base fov °', 80, 50, 110, 1],
  ['fovKick', V, 'max speed fov kick °', 42, 0, 70, 1],
  ['horizonLock', V, 'horizon lock ratio', 0.3, 0, 1, 0.01],
  ['shake', V, 'shake intensity', 1.35, 0, 3, 0.05],
  ['accelFov', V, 'acceleration fov °', 11, 0, 30, 0.5],
  ['gShift', V, 'g-force head pull', 1.7, 0, 3, 0.05],
  ['torqueShake', V, 'full-torque shake', 1, 0, 3, 0.05],
  ['vignette', V, 'peripheral speed vignette', 0.65, 0, 1, 0.01],
  ['speedBlur', V, 'peripheral blur', 0.85, 0, 1.5, 0.01],
  ['edgeBlur', V, 'edge blur past 50 km/h', 1, 0, 2, 0.05],
  ['centreSharp', V, 'sharp road ahead', 0.92, 0, 1, 0.01],
  ['roadSmear', V, 'road motion smear', 1.3, 0, 3, 0.05],
  ['sideStreak', V, 'barrier & side streaks', 1, 0, 2, 0.05],
  ['speedCurve', V, 'speed sense curve', 0.62, 0.3, 2, 0.01],
  ['speedFull', V, 'speed sense reference km/h', 320, 150, 420, 5, 'x'],
  ['fovPunch', V, 'shift & tuck fov punch °', 4, 0, 15, 0.5, 'x'],
  ['shiftNod', V, 'shift nod °', 0.7, 0, 4, 0.05, 'x'],
  ['shiftFov', V, 'shift fov snap °', 1.4, 0, 8, 0.1, 'x'],
  ['landingShake', V, 'landing jolt', 1, 0, 3, 0.05, 'x'],
  ['leanTexture', V, 'deep-lean texture', 1, 0, 3, 0.05, 'x'],
  ['leanTextureFrom', V, 'texture from lean °', 30, 10, 50, 1, 'x'],
  ['fovChest', V, 'chest cam extra fov °', 9, -20, 30, 1, 'x'],
  ['fovLow', V, 'low cam extra fov °', 6, -20, 30, 1, 'x'],
  ['gSnap', V, 'head snap on upshifts', 1, 0, 3, 0.05, 'x'],
  ['leanShift', V, 'head shift into turn', 1, 0, 3, 0.05, 'x'],
  ['apexLook', V, 'apex look-ahead', 1, 0, 3, 0.05, 'x'],
  ['headPitch', V, 'visor look-down °', 9, -5, 30, 0.5, 'x'],
  ['rumbleShake', V, 'rumble strip rattle', 1, 0, 3, 0.05, 'x'],
  ['windShake', V, 'wind buffeting', 1, 0, 3, 0.05, 'x'],
  ['wobbleShake', V, 'wobble view swing', 1, 0, 3, 0.05, 'x'],
  ['shadowStrength', V, 'shadow band strength', 0.8, 0, 1, 0.01, 'x'],

  // --- audio ---------------------------------------------------------------
  ['masterVolume', A, 'master volume', 0.8, 0, 1, 0.01],
  ['engineVolume', A, 'engine volume', 1.8, 0, 2.5, 0.01],
  ['windVolume', A, 'wind volume', 0.38, 0, 1.5, 0.01],
  ['screamBoost', A, 'full-throttle scream', 2.2, 0, 3, 0.05],
  ['scWhine', A, 'supercharger whine', 0.5, 0, 1.5, 0.01],
  ['decelVolume', A, 'overrun one-shot', 0.35, 0, 1.5, 0.01, 'x'],
  ['decelFromRpm', A, 'overrun above rpm', 7800, 3000, 12000, 100, 'x'],
  ['decelFadeRpm', A, 'overrun full after rpm', 5000, 500, 10000, 100, 'x'],
  ['decelRefRpm', A, 'h2r overrun pitch rpm', 10000, 5000, 15000, 100, 'x'],
  ['decelRateMin', A, 'h2r overrun slowest', 0.48, 0.25, 1, 0.01, 'x'],
  ['decelRateMax', A, 'h2r overrun fastest', 1.15, 0.8, 2, 0.01, 'x'],
  ['shiftDip', A, 'upshift cut ms', 45, 0, 200, 1, 'x'],
  ['windTake', A, 'wind gain at speed', 0.4, 0, 1.5, 0.01],
  ['tuckWind', A, 'wind cut when tucked', 0.18, 0, 0.7, 0.01],
  ['windTakeFrom', A, 'wind takes over from km/h', 135, 60, 250, 5, 'x'],
  ['windTakeFull', A, 'wind fully over at km/h', 250, 150, 340, 5, 'x'],
  ['engineDuck', A, 'engine duck at speed', 0.04, 0, 0.8, 0.01, 'x'],
  ['helmetHz', A, 'engine tone at speed hz', 14500, 800, 20000, 100, 'x'],
  ['limiterBounce', A, 'redline sputter', 0.8, 0, 1.4, 0.05, 'x'],
  ['idleBlendRpm', A, 's1k idle to low blend rpm', 1800, 1400, 3500, 50, 'x'],
  ['highBlendRpm', A, 's1k low to high rpm', 4730, 3000, 9000, 10, 'x'],
  ['highBlendWidth', A, 's1k low to high width', 700, 100, 5000, 50, 'x'],
  ['clipRateMin', A, 's1k slowest clip speed', 0.55, 0.25, 1, 0.01, 'x'],
  ['clipRateMax', A, 's1k fastest clip speed', 2.2, 1, 5, 0.05, 'x'],
  ['h2rLowRpm', A, 'h2r idle to low rpm', 2330, 1500, 3300, 10, 'x'],
  ['h2rLowWidth', A, 'h2r idle to low width', 230, 50, 1500, 10, 'x'],
  ['h2rMidRpm', A, 'h2r low to mid rpm', 5000, 3600, 6600, 10, 'x'],
  ['h2rMidWidth', A, 'h2r low to mid width', 1100, 100, 3000, 50, 'x'],
  ['h2rHighRpm', A, 'h2r mid to high rpm', 8850, 7000, 11300, 10, 'x'],
  ['h2rHighWidth', A, 'h2r mid to high width', 1700, 100, 4000, 50, 'x'],
  ['h2rRateMin', A, 'h2r slowest clip speed', 0.65, 0.25, 1, 0.01, 'x'],
  ['h2rRateMax', A, 'h2r fastest clip speed', 1.75, 1, 4, 0.05, 'x'],
  ['clipCoastHz', A, 'coasting tone hz', 4500, 800, 16000, 100, 'x'],
  ['clipOpenHz', A, 'full-throttle tone hz', 16000, 2000, 20000, 100, 'x'],
  ['fallbackVolume', A, 'synth fallback level', 0.35, 0, 1, 0.01, 'x'],
  ['heartbeat', A, 'heartbeat intensity', 1, 0, 1, 0.01],
  ['roadVolume', A, 'tyre & road volume', 0.6, 0, 1.5, 0.01, 'x'],
  ['crashVolume', A, 'crash volume', 0.9, 0, 1.5, 0.01, 'x'],
  ['passVolume', A, 'overhead whoosh', 0.7, 0, 1.5, 0.01, 'x'],
  ['engineGrit', A, 'engine distortion', 1, 0, 3, 0.05, 'x'],
  ['enginePitch', A, 'engine pitch', 1, 0.5, 1.5, 0.01, 'x'],
  ['heartbeatFrom', A, 'heartbeat from km/h', 220, 0, 320, 5, 'x'],

  // --- visuals (looks only: nothing here reaches the physics or the sound) ----
  ['goproDistortion', G, 'gopro distortion', 1.5, 0, 1.5, 0.01],
  ['colorPunch', G, 'colour punch', 1, 0, 2, 0.01],
  ['autoExposure', G, 'auto exposure', 0.67, 0, 1, 0.01],
  ['bloomStrength', G, 'bloom', 0.43, 0, 2, 0.01],
  ['chromaticAberration', G, 'chromatic aberration', 1.96, 0, 2, 0.01],
  ['treeSway', G, 'wind in the trees', 1, 0, 3, 0.05],
  ['headlightPower', G, 'headlight', 0.5, 0, 2.5, 0.01],
  // where a loaded .glb sits around the rider. All neutral means: exactly where the loader put it.
  ['modelScale', G, 'model scale', 1, 0.5, 2, 0.005],
  ['modelOffsetX', G, 'model left / right (m)', 0, -0.5, 0.5, 0.005],
  ['modelOffsetY', G, 'model down / up (m)', 0, -0.5, 0.5, 0.005],
  ['modelOffsetZ', G, 'model ahead / back (m)', 0, -0.8, 0.8, 0.005],
  ['modelYaw', G, 'model turn (°)', 0, -180, 180, 0.5],
  // where the hands sit on the grips, and how the arms reach them
  ['armOffsetX', G, 'hands out along the grip (m)', 0, -0.06, 0.06, 0.001],
  ['armOffsetY', G, 'hands down / up (m)', 0, -0.06, 0.06, 0.001],
  ['armOffsetZ', G, 'hands ahead / back (m)', 0, -0.06, 0.06, 0.001],
  ['armPitch', G, 'wrists down / up (°)', 0, -30, 30, 0.5],
  ['armSpread', G, 'elbows in / out', 0, -1, 1, 0.01],
  // where the phone sits, from its place on the left clip-on
  ['phoneOffsetX', G, 'phone left / right (m)', 0, -0.15, 0.15, 0.001],
  ['phoneOffsetY', G, 'phone down / up (m)', 0, -0.15, 0.15, 0.001],
  ['phoneOffsetZ', G, 'phone ahead / back (m)', 0, -0.15, 0.15, 0.001],
  ['phonePitch', G, 'phone tilt (°)', 0, -60, 60, 0.5],
  ['phoneYaw', G, 'phone turn (°)', 0, -60, 60, 0.5],

  // --- traffic & close calls --------------------------------------------------
  ['trafficDensity', F, 'traffic density', 2, 0, 3, 1],
  ['trafficSpeed', F, 'traffic speed ×', 1, 0.4, 2, 0.01],
  ['laneChanges', F, 'lane changes', 1, 0, 3, 0.05],
  ['blinkTime', F, 'blinker warning s', 1.5, 0, 4, 0.1, 'x'],
  ['trafficBrake', F, 'traffic braking m/s²', 7, 2, 12, 0.1, 'x'],
  ['hitWidth', F, 'your width in traffic m', 0.66, 0.2, 1.2, 0.01, 'x'],
  ['copLimit', F, 'they chase you above km/h', 150, 60, 400, 5],
  ['copEvery', F, 'a patrol about every s', 75, 5, 240, 5],
  ['copUnits', F, 'most cruisers after you', 3, 1, 4, 1, 'x'],
  ['copTop', F, 'cruiser top speed km/h', 250, 120, 400, 5, 'x'],
  ['copSight', F, 'they see this far m', 200, 60, 400, 10, 'x'],
  ['escapeTime', F, 'out of sight to escape s', 8, 2, 30, 0.5, 'x'],
  ['copBonus', F, 'points while hunted ×', 1.5, 1, 4, 0.1, 'x'],
  ['boxTime', F, 'boxed in after s', 3, 1, 10, 0.5, 'x'],
  ['sirenVolume', F, 'siren', 0.7, 0, 2, 0.01],
  ['closeGap', F, 'close call within m', 1.1, 0.2, 2.5, 0.05],
  ['closeRel', F, 'close call past them by km/h', 80, 0, 250, 5, 'x'],
  ['closeSpeed', F, 'or riding above km/h', 120, 0, 300, 5, 'x'],
  ['comboTime', F, 'combo lasts s', 4, 1, 12, 0.1],
  ['comboCoast', F, 'combo fades faster off the gas ×', 2.5, 1, 6, 0.1, 'x'],
  ['slipstream', F, 'slipstream pull', 1, 0, 2, 0.05],
  ['yieldChance', F, 'moves over for a high beam', 0.6, 0, 1, 0.05],
  ['whooshVolume', F, 'pass whoosh', 0.9, 0, 2, 0.01],
  ['chimeVolume', F, 'combo chime', 0.35, 0, 1, 0.01],
];
/** Words for the stops of a slider. */
export const STOPS = { trafficDensity: ['off', 'light', 'rush', 'insane'] };
/** The three maps. slowSide: which side the slow lorries keep to, 1 right, -1 left. One number to flip a map around. */
export const MAPS = {
  shuto: { name: 'tokyo shuto', slowSide: -1 },
  open: { name: 'dallas interstate', slowSide: 1, runs: 'dallas' },
  bahn: { name: 'german autobahn', slowSide: 1, runs: 'autobahn' },
};
/** Everything but the city at night is an open highway under a sky. */
export const daylit = (map) => map !== 'shuto';

/** Light over the interstate. */
export const TIMES = { overcast: 'overcast', golden: 'golden hour', blue: 'blue hour' };

// On/off settings, alongside the numbers in SCHEMA.
export const DEFAULTS = { autoShift: true, engineFallback: true, riderHands: true, visorRim: true, wetSheen: true, afterRain: false, rainDrops: true, expansionThump: true, lensDirt: true, phone: true, cops: true, visualPreset: 'GoPro Night', map: 'bahn', timeOfDay: 'overcast' };
for (const s of SCHEMA) DEFAULTS[s[0]] = s[3];

export const VISUAL_TOGGLES = { afterRain: 'After Rain', rainDrops: 'rain drops', riderHands: 'rider arms', visorRim: 'visor rim', wetSheen: 'wet sheen', expansionThump: 'expansion thump', lensDirt: 'lens dirt', phone: 'phone' };
export const VISUAL_KEYS = ['visualPreset', ...Object.keys(VISUAL_TOGGLES), ...SCHEMA.filter((s) => s[1] === G).map((s) => s[0])];
/** Each look sets the sliders and switches it cares about. Headlight, hands and the thump are left as they are. */
export const VISUAL_PRESETS = {
  'GoPro Night': { goproDistortion: 1.5, colorPunch: 1, autoExposure: 0.67, bloomStrength: 0.43, chromaticAberration: 1.96, visorRim: true, wetSheen: true, lensDirt: true },
  'Raw Clean': { goproDistortion: 0, colorPunch: 0.35, autoExposure: 0.3, bloomStrength: 0.3, chromaticAberration: 0, visorRim: false, wetSheen: true, lensDirt: false },
  'Tokyo Dusk': { goproDistortion: 0.5, colorPunch: 1.1, autoExposure: 0.6, bloomStrength: 0.6, chromaticAberration: 0.4, visorRim: true, wetSheen: true, lensDirt: true },
};

export const TUNING = { ...DEFAULTS };

const RANGE = new Map(SCHEMA.map((s) => [s[0], s]));

// Names used by v1 exports. The old wobble numbers meant something else, so they are left behind.
const RENAMED = { wheelieBalance: 'wheelieBalanceAngle', wheelieCrash: 'wheelieLoopAngle', wheelieDamping: 'wheelieLiftDamping' };
// v1 saved every value, touched or not. These are v1's defaults for settings whose default has since moved.
const V1_DEFAULTS = { wheelieBalance: 48, wheelieCrash: 74, wheelieDamping: 4, wheelieAssist: 34, frontLift: 0.96, wobbleCrash: 1 };
/** Bring v1 settings forward: keep what was changed by hand, let untouched ones follow the new defaults. */
export function migrateV1(obj) {
  return Object.fromEntries(Object.entries(obj || {}).filter(([k, v]) => V1_DEFAULTS[k] !== v));
}

// Settings whose default moved in v2.6. Saved settings hold every value, touched or not, so one still at the old default follows the new one.
const V25_DEFAULTS = { hitStop: 52, debrisCount: 9, gShift: 1 };
export function migrateV25(obj) {
  if ('slowMo' in obj || !Object.keys(V25_DEFAULTS).every((k) => k in obj)) return obj;
  return Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, V25_DEFAULTS[k] === v ? DEFAULTS[k] : v]));
}

// Asked for by name in v2.7, so they replace whatever an older version saved. Everything else that was saved stays.
const V27 = ['peakTorque', 'drag', 'tuckDrag', 'tipIn', 'steerSensitivity', 'steerRampIn', 'highSpeedHeaviness', 'counterKick', 'engineDuck', 'helmetHz', 'engineVolume', 'screamBoost', 'windVolume'];
/** Full settings from v1.3 to v2.6 hold the wheel size but not the whine. A few values pasted by hand are left as they are. */
export function migrateV26(obj) {
  if ('scWhine' in obj || !('tyreDiameter' in obj && 'tipIn' in obj)) return obj;
  return { ...obj, ...Object.fromEntries(V27.map((k) => [k, DEFAULTS[k]])) };
}

// The taller sixth gear of v3.0 replaces the one in any full set of settings saved or copied before it.
export function migrateV27(obj) { return 'tuckTipInMult' in obj || !('gear6' in obj && 'tipIn' in obj) ? obj : { ...obj, gear6: DEFAULTS.gear6 }; }

// v3.1: sharper brakes for any full set of settings from before, and the chase camera is gone, so a bike parked there wakes up behind the visor.
export function migrateV30(obj) {
  if (obj.defaultRig > 2) obj = { ...obj, defaultRig: 0 };
  return 'brakeBite' in obj || !('brakeRamp' in obj && 'tipIn' in obj) ? obj : { ...obj, brakeRamp: DEFAULTS.brakeRamp };
}

// v3.2: a new speed feel and the grey Dallas sky, asked for by name, over whatever a full set of settings from before had saved.
const V32 = ['fovBase', 'fovKick', 'shake', 'vignette', 'speedBlur', 'edgeBlur', 'roadSmear', 'speedCurve', 'speedFull', 'windShake', 'timeOfDay'];
export function migrateV31(obj) { return 'speedAnchor' in obj || !('speedFull' in obj && 'tipIn' in obj) ? obj : { ...obj, ...Object.fromEntries(V32.map((k) => [k, DEFAULTS[k]])) }; }

// v3.3: the Autobahn is the map to start on, once, for any full set of settings from before. It is told by the fabric sound, which is gone.
export function migrateV32(obj) { return 'centreSharp' in obj || !('speedFull' in obj && 'tipIn' in obj) ? obj : { ...obj, map: DEFAULTS.map }; }

/** Merge a plain object into TUNING. Unknown keys and bad values are ignored. Returns how many keys applied. */
export function applyTuning(obj) {
  let n = 0;
  if (!obj || typeof obj !== 'object') return n;
  if ('wheelieBalance' in obj || 'wobbleBuild' in obj) obj = migrateV1(obj);
  obj = migrateV32(migrateV31(migrateV30(migrateV27(migrateV26(migrateV25(obj))))));
  if ('modelScale' in obj && !('handOffsetX' in obj) && !('armOffsetX' in obj)) { obj = { ...obj }; delete obj.riderHands; }      // saved by v2.1 or v2.2, where hands were off unless asked for
  for (const [key, v] of Object.entries(obj)) {
    const k = RENAMED[key] || key;
    if (k === 'visualPreset') { if (Object.hasOwn(VISUAL_PRESETS, v)) { TUNING[k] = v; n++; } continue; }
    if (k === 'map') { if (Object.hasOwn(MAPS, v)) { TUNING[k] = v; n++; } continue; }
    if (k === 'timeOfDay') { if (Object.hasOwn(TIMES, v)) { TUNING[k] = v; n++; } continue; }
    if (typeof DEFAULTS[k] === 'boolean') {
      if (typeof v === 'boolean') { TUNING[k] = v; n++; }
      continue;
    }
    const r = RANGE.get(k);
    if (!r || typeof v !== 'number' || !Number.isFinite(v)) continue;
    TUNING[k] = Math.min(r[5], Math.max(r[4], v));
    n++;
  }
  return n;
}

/** One-click feels. Each one is a diff on top of DEFAULTS. The bike itself (torque, mass, gearing, aero) is the same in all of them. */
export const PRESETS = {
  'twitchy no-hesi': {},
  'balanced autobahn': {
    maxLean: 51, tipIn: 5.6, counterKick: 1, centerDamping: 0.95, gyro: 1, steerSensitivity: 1, highSpeedHeaviness: 0.5, highSpeedLeanLoss: 4,
    steerRampIn: 3.6, steerRampOut: 5.5, grip: 1.42, brake: 1.12, wheelieTorque: 0.62, clutchPop: 1, wheelieLiftDamping: 4, wobbleSpeedMin: 130,
    wobbleTriggerThreshold: 1, wobbleBuildupRate: 0.85, wobbleDamping: 0.35, wobbleRecoveryRate: 0.8, wobbleMaxAmplitude: 11, fovBase: 74, fovKick: 36, horizonLock: 0.45,
    shake: 1, vignette: 0.55, speedBlur: 0.6, roadSmear: 1, windVolume: 0.5, heartbeat: 0.35,
  },
  'heavy realistic': {
    maxLean: 47, tipIn: 4.2, counterKick: 1.3, centerDamping: 1.15, gyro: 1.5, steerSensitivity: 0.9, highSpeedHeaviness: 0.62, highSpeedLeanLoss: 5,
    steerRampIn: 2.8, steerRampOut: 5.5, grip: 1.3, brake: 1, wheelieTorque: 0.52, clutchPop: 1, wheelieLiftDamping: 4.8, wobbleSpeedMin: 150,
    wobbleTriggerThreshold: 0.9, wobbleBuildupRate: 0.65, wobbleRecoveryRate: 0.6, wobbleMaxAmplitude: 12, fovBase: 70, fovKick: 30, horizonLock: 0.6,
    shake: 0.8, vignette: 0.45, speedBlur: 0.45, roadSmear: 1, windVolume: 0.42, heartbeat: 0.35, lineAssist: 0.2, understeer: 0.18, shiftCut: 0.12,
    wobbleDamping: 0.25, wheelieBrakeDrop: 0.85,
  },
};

// The bike as it was up to v1.2, as real ratios on the old wheel. Only used to bring back settings saved by those versions.
export const V12_BIKE = { gear1: 2.99, gear2: 2.382, gear3: 1.968, gear4: 1.713, gear5: 1.548, gear6: 1.423, tyreDiameter: 0.64, powerLift: 1, torqueRpm: 11000, driveGrip: 3, decelFromRpm: 6000 };

/** Motion smear and edge blur only: sharp up to 12 km/h, all of it from 23. Above that, speedSense alone decides. */
export const smearGate = (kmh) => { const x = Math.min(1, Math.max(0, (kmh - 12.5) / 10)); return x * x * (3 - 2 * x); };

/**
 * How fast it should feel: 0 at a standstill, 1 at half of speedFull. 60 km/h feels like 120 did in v2.6. Past about 190 it
 * keeps climbing ever more gently toward 1.35, so the middle of the road stays readable at 380.
 */
const FELT = 226, TOP = 254;
/**
 * The speed v3.1 would have needed to feel the way kmh feels now. At speedAnchor that is 226 km/h; from there it keeps climbing, slower and
 * slower, to about 480 at the bike's 410, so there is always something left. Looks and shake only: the ride never sees it.
 */
export const felt = (kmh) => { const A = TUNING.speedAnchor, k = FELT / A, x = Math.max(0, kmh); return x <= A ? x * k : FELT + (k - 1) / 1.51 * TOP * (1 - Math.exp(-(x - A) / 101)) / 0.958 + (1 - (k - 1) / 1.51) * (x - A); };
const curve = (kmh) => { const x = Math.pow(Math.max(0, kmh * 2 / TUNING.speedFull), TUNING.speedCurve); return x < 1.1 ? x : 1.1 + 0.25 * (1 - Math.exp(-(x - 1.1) / 0.25)); };
/** How fast it feels, 0 at rest. v3.1's own curve up to its 226 km/h; past that a straight climb where v3.1 had flattened out. */
export const speedSense = (kmh) => { const f = felt(kmh); return f <= FELT ? curve(f) : curve(FELT) + (f - FELT) * 0.00195; };
