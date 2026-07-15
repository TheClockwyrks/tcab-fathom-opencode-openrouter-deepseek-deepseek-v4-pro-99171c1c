export const STAGE_W = 1280;
export const STAGE_H = 720;
export const TILE = 32;
export const COLS = 36;
export const ROWS = 18;
export const MAZE_X = 64;
export const MAZE_Y = 80;
export const MAZE_W = COLS * TILE;
export const MAZE_H = ROWS * TILE;

export const FPS = 120;
export const DT = 1 / FPS;

export const PLAYER_SPEED = 128;
export const PREDATOR_BASE_SPEED = 116;
export const DRIFTER_SPEED = 64;
export const LANTERNJAW_HUNT_SPEED = 116;
export const GLOAMFIN_CHASE_CAP = 134;
export const GLOAMFIN_CORNER_SPEED = 115;
export const GLOAMFIN_CHASE_RAMP = 2.0;
export const FLAREFISH_SPEED = 116;

export const PLANKTON_POINTS = 10;
export const DRIFTER_POINTS = 200;
export const TRENCH_CLEARED_POINTS = 500;

export const LIGHT_RADIUS_BASE = 96;
export const LIGHT_RADIUS_MAX = 160;
export const VISION_RADIUS_BASE = 192;
export const VISION_RADIUS_MAX = 320;

export const BRIGHTNESS_PER_PELLET = 0.34;
export const BRIGHTNESS_HOLD = 1.0;
export const BRIGHTNESS_HALFLIFE = 0.9;

export const LANTERNJAW_RANGE_BASE = 128;
export const LANTERNJAW_RANGE_FACTOR = 192;
export const LANTERNJAW_LINGER = 2.0;
export const FLAREFISH_RANGE_BASE = 128;
export const FLAREFISH_RANGE_FACTOR = 192;
export const FLAREFISH_LINGER = 2.0;
export const FLAREFISH_FLARE_INTERVAL = 7.0;
export const FLAREFISH_FLARE_RADIUS = 192;
export const FLAREFISH_CHARGE_TIME = 0.5;
export const FLAREFISH_BLOOM_TIME = 1.0;

export const GLOAMFIN_HEARING_RANGE = 2;
export const GLOAMFIN_PING_INTERVAL = 4.0;
export const GLOAMFIN_SEARCH_TIME = 5.0;
export const GLOAMFIN_LOST_PING_DELAY = 1.2;
export const GLOAMFIN_MIN_PING_GAP = 3.0;

export const SONAR_RANGE_BASE = 9;
export const SONAR_RANGE_MIN = 5;
export const SONAR_COOLDOWN = 1.5;
export const SONAR_MARK_DURATION = 1.5;
export const SONAR_WAVE_DURATION = 0.35;

export const INK_COOLDOWN = 8.0;
export const INK_RADIUS = 80;
export const INK_DURATION = 3.0;

export const DRIFTER_SPAWN_INTERVAL = 25.0;
export const DRIFTER_MAX = 2;

export const GLOAMFIN_RELEASE_DELAY = 5.0;
export const FLAREFISH_RELEASE_DELAY = 10.0;

export const DETECTION_ALERT_DURATION = 0.5;

export const DEPTH_SPEED_FACTOR = 0.08;
export const DEPTH_SPEED_CAP = 1.40;

export const COLORS = {
  fog: "#03060c",
  floor: "#0a1422",
  wall: "#16293d",
  wallEdge: "#24506b",
  player: "#46f0e0",
  plankton: "#b8f5c8",
  sonar: "#5ef2ff",
  lanternjaw: "#ffd166",
  drifter: "#ffd166",
  gloamfin: "#c46bff",
  flarefish: "#ff7a59",
  ink: "#0b0a1f",
  primary: "#e6edf3",
  secondary: "#8a94a6",
  orange: "#ff8c42",
};