// Every tuning number, colour and team fact in one place. The playfield is a fixed
// 1280x720 logical area; the renderer scales it to the window, so no rule below
// depends on the screen size. Garuda Striker is a 5-a-side arcade soccer match:
// Garuda Merah (red, the player) attacks right, Samudra Biru (blue, the AI)
// attacks left. One match lasts MATCH_SECONDS of play.

export const FIELD = { width: 1280, height: 720 };

/** The pitch: white lines, two goals on the short sides, crowd strips around it. */
export const PITCH = { x: 56, y: 104, width: 1168, height: 544 };
export const GOAL = { mouthTop: 306, mouthBottom: 446, depth: 26, postRadius: 5 };
export const GOAL_LINE_LEFT = PITCH.x;
export const GOAL_LINE_RIGHT = PITCH.x + PITCH.width;

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** Real seconds of play in one match; the clock counts up to this, then full time. */
export const MATCH_SECONDS = 120;
/** Seconds the goal celebration lasts before the conceding team kicks off again. */
export const CELEBRATION_SECONDS = 3;

export const BALL = {
  radius: 9,
  /** Rolling drag: velocity keeps this fraction each second while the ball is free. */
  drag: 0.45,
  /** Fastest a free ball may travel, px/s. */
  maxSpeed: 980,
  /** A pass leaves the foot at this speed; a shot adds charge on top of it. */
  passSpeed: 560,
  shotSpeed: 660,
  shotChargeBonus: 220,
  /** How high (px of fake height) a full-power shot rises; the shadow stays on the grass. */
  maxRise: 46,
  /** A ball slower than this may be trapped by a nearby player. */
  trapSpeed: 500,
  /** The passer cannot take the ball back for this long, so a pass really travels. */
  passLockout: 0.18,
};

export const PLAYER = {
  radius: 13,
  walkSpeed: 252,
  sprintSpeed: 338,
  /** Acceleration toward the wanted velocity, per second. */
  accel: 2400,
  /** A tackle lunges this fast and may only be tried once a second. */
  tackleSpeed: 560,
  tackleCooldown: 1.4,
  tackleReach: 34,
  /** Stamina: 100 at kick-off, sprint drains, standing still refills fastest. */
  staminaMax: 100,
  staminaDrain: 32,
  staminaRegen: 13,
  staminaRegenIdle: 26,
  /** Below this stamina a player runs at tiredSpeed of full pace. */
  tiredBelow: 25,
  tiredSpeed: 0.72,
};

/** Roles, in attack order: goalkeeper, two defenders, midfielder, forward. */
export const ROLES = ['GK', 'DF', 'DF', 'MF', 'FW'];

/**
 * Formation home spots, as fractions of the pitch from the team's own goal (0) to
 * the opponent's goal (1), and across the pitch (0 top, 1 bottom). The team that
 * attacks right uses them as-is; the other team mirrors them.
 */
export const FORMATION = [
  { x: 0.05, y: 0.5 }, // GK
  { x: 0.28, y: 0.26 }, // DF
  { x: 0.28, y: 0.74 }, // DF
  { x: 0.52, y: 0.5 }, // MF
  { x: 0.74, y: 0.5 }, // FW
];

export const TEAMS = [
  {
    key: 'GAR',
    name: 'Garuda Merah',
    short: 'GAR',
    main: '#e5484d',
    dark: '#a92c31',
    trim: '#ffffff',
    number: '#ffffff',
    attacksRight: true,
  },
  {
    key: 'SAM',
    name: 'Samudra Biru',
    short: 'SAM',
    main: '#3b82f6',
    dark: '#1d4fa8',
    trim: '#ffffff',
    number: '#ffffff',
    attacksRight: false,
  },
];

export const PALETTE = {
  surround: '#0d2b16',
  standTop: '#12351d',
  standBottom: '#0f2f19',
  stripeA: '#2f9e4f',
  stripeB: '#2a8f47',
  line: 'rgba(255,255,255,0.92)',
  lineSoft: 'rgba(255,255,255,0.55)',
  net: 'rgba(255,255,255,0.75)',
  post: '#f5f5f5',
  panel: 'rgba(10, 18, 12, 0.88)',
  panelEdge: 'rgba(255,255,255,0.25)',
  text: '#f4f7f4',
  muted: '#b9c8bc',
  gold: '#f2c94c',
  ball: '#ffffff',
  ballMark: '#16181d',
  shadow: 'rgba(0,0,0,0.35)',
  youRing: '#ffffff',
  banner: '#f2c94c',
  bannerText: '#14210f',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best result (biggest winning margin) is kept between visits (this browser only). */
export const BEST_KEY = 'garuda-striker.best';
