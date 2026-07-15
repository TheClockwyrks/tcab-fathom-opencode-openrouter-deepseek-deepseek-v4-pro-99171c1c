import {
  STAGE_W, STAGE_H, TILE, COLS, ROWS, MAZE_X, MAZE_Y, MAZE_W, MAZE_H,
  DT, PLAYER_SPEED, PREDATOR_BASE_SPEED, DRIFTER_SPEED,
  LANTERNJAW_HUNT_SPEED, GLOAMFIN_CHASE_CAP, GLOAMFIN_CORNER_SPEED,
  GLOAMFIN_CHASE_RAMP, FLAREFISH_SPEED,
  PLANKTON_POINTS, DRIFTER_POINTS, TRENCH_CLEARED_POINTS,
  LIGHT_RADIUS_BASE, LIGHT_RADIUS_MAX, VISION_RADIUS_BASE, VISION_RADIUS_MAX,
  BRIGHTNESS_PER_PELLET, BRIGHTNESS_HOLD, BRIGHTNESS_HALFLIFE,
  LANTERNJAW_RANGE_BASE, LANTERNJAW_RANGE_FACTOR, LANTERNJAW_LINGER,
  FLAREFISH_RANGE_BASE, FLAREFISH_RANGE_FACTOR, FLAREFISH_LINGER,
  FLAREFISH_FLARE_INTERVAL, FLAREFISH_FLARE_RADIUS, FLAREFISH_CHARGE_TIME,
  FLAREFISH_BLOOM_TIME,
  GLOAMFIN_HEARING_RANGE, GLOAMFIN_PING_INTERVAL, GLOAMFIN_SEARCH_TIME,
  GLOAMFIN_LOST_PING_DELAY, GLOAMFIN_MIN_PING_GAP,
  SONAR_RANGE_BASE, SONAR_RANGE_MIN, SONAR_COOLDOWN, SONAR_MARK_DURATION,
  SONAR_WAVE_DURATION,
  INK_COOLDOWN, INK_RADIUS, INK_DURATION,
  DRIFTER_SPAWN_INTERVAL, DRIFTER_MAX,
  GLOAMFIN_RELEASE_DELAY, FLAREFISH_RELEASE_DELAY,
  DETECTION_ALERT_DURATION,
  DEPTH_SPEED_FACTOR, DEPTH_SPEED_CAP,
  COLORS,
} from "./config";
import { createMaze, MazeCell, WALL, OPEN, DEN } from "./maze";
import { sheets, drifterFrames } from "./assets";
import * as audio from "./audio";

const DIRS = [
  { dr: -1, dc: 0 },
  { dr: 0, dc: 1 },
  { dr: 1, dc: 0 },
  { dr: 0, dc: -1 },
];

type DirIdx = 0 | 1 | 2 | 3;

interface Predator {
  tileR: number;
  tileC: number;
  dir: number;
  inTransition: boolean;
  remainder: number;
  active: boolean;
  seen: boolean;
  fixTile: { r: number; c: number } | null;
  fixLostTimer: number;
  lastSeenDist: number;
}

interface SonarPulse {
  originR: number;
  originC: number;
  maxRange: number;
  elapsed: number;
  wavefront: number;
  distances: Map<string, number>;
  owner: "player" | "gloamfin" | "gloamfin_lost";
}

interface InkCloud {
  x: number;
  y: number;
  elapsed: number;
}

interface Drifter {
  tileR: number;
  tileC: number;
  dir: number;
  inTransition: boolean;
  remainder: number;
  frame: number;
}

interface DetectionAlert {
  x: number;
  y: number;
  color: string;
  elapsed: number;
}

interface Plankton {
  r: number;
  c: number;
  eaten: boolean;
}

type GameState = "title" | "howToPlay" | "diveCountdown" | "inTrench" | "paused" | "trenchCleared" | "gameOver";

export class Game {
  canvas: HTMLCanvasElement;
  state: GameState;
  menuSel: number;
  maze!: MazeCell[][];
  plankton!: Plankton[];

  playerR!: number;
  playerC!: number;
  playerDir!: DirIdx;
  desiredDir!: DirIdx | null;
  inTransition!: boolean;
  remainder!: number;
  playerFrame!: number;

  lives!: number;
  score!: number;
  depth!: number;
  G!: number;
  lastEatTime!: number;
  totalTime!: number;
  animTime!: number;

  drifters!: Drifter[];
  drifterSpawnTimer!: number;

  lj!: Predator & { disguise: boolean };
  gf!: Predator & { pingTimer: number; searchTimer: number; lostPingDelay: number; lastPingTime: number; chaseSpeed: number; chaseSpeedStart: number };
  ff!: Predator & { flareTimer: number; flareActive: boolean; flarePhase: "idle" | "charge" | "bloom" | "fade"; flarePhaseTimer: number; flareAlertFired: boolean; acquired: boolean };

  sonarCooldown!: number;
  sonarPulses!: SonarPulse[];
  inkCooldown!: number;
  inkClouds!: InkCloud[];

  revealed!: boolean[][];
  predMarked!: Map<number, number>;

  detectionAlerts!: DetectionAlert[];

  predMap!: Map<string, { r: number; c: number }>;
  predMarkTimers!: Map<string, number>;

  diveTimer!: number;
  trenchClearedTimer!: number;

  keysDown: Set<string>;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.keysDown = new Set();
    this.state = "title";
    this.menuSel = 0;
    this.score = 0;
    this.depth = 1;
    this.lives = 3;
    this.totalTime = 0;
    this.animTime = 0;
    this.sonarPulses = [];
    this.inkClouds = [];
    this.drifters = [];
    this.detectionAlerts = [];
    this.predMap = new Map();
    this.predMarkTimers = new Map();
    this.init();
  }

  init(): void {
    this.maze = createMaze();
    this.placePlankton();
    this.resetPlayer();
    this.G = 0;
    this.lastEatTime = -999;
    this.revealed = Array.from({ length: ROWS }, () => Array(COLS).fill(false));
    this.drifters = [];
    this.drifterSpawnTimer = 0;
    this.sonarPulses = [];
    this.inkClouds = [];
    this.sonarCooldown = 0;
    this.inkCooldown = 0;
    this.detectionAlerts = [];
    this.predMap.clear();
    this.predMarkTimers.clear();
    this.animTime = 0;

    this.lj = this.createPredator();
    this.lj.active = true;
    this.lj.disguise = true;

    this.gf = this.createPredator();
    this.gf.active = false;
    (this.gf as any).pingTimer = GLOAMFIN_PING_INTERVAL;
    (this.gf as any).searchTimer = 0;
    (this.gf as any).lostPingDelay = 0;
    (this.gf as any).lastPingTime = -999;
    (this.gf as any).chaseSpeed = GLOAMFIN_CHASE_CAP;
    (this.gf as any).chaseSpeedStart = 0;

    this.ff = this.createPredator();
    this.ff.active = false;
    (this.ff as any).flareTimer = FLAREFISH_FLARE_INTERVAL;
    (this.ff as any).flareActive = false;
    (this.ff as any).flarePhase = "idle";
    (this.ff as any).flarePhaseTimer = 0;
    (this.ff as any).flareAlertFired = false;
    (this.ff as any).acquired = false;
  }

  createPredator(): any {
    const denR = 8, denC = 17 + Math.floor(Math.random() * 2);
    return {
      tileR: denR,
      tileC: denC,
      dir: 0,
      inTransition: false,
      remainder: 0,
      active: false,
      seen: false,
      fixTile: null,
      fixLostTimer: 0,
      lastSeenDist: Infinity,
    };
  }

  resetPlayer(): void {
    const openTiles: { r: number; c: number }[] = [];
    for (let r = ROWS - 1; r >= ROWS - 6; r--) {
      for (let c = 0; c < COLS; c++) {
        if (this.maze[r][c] === OPEN) openTiles.push({ r, c });
      }
    }
    if (openTiles.length === 0) {
      this.playerR = ROWS - 3;
      this.playerC = Math.floor(COLS / 2);
    } else {
      openTiles.sort((a, b) => Math.abs(a.c - COLS / 2) - Math.abs(b.c - COLS / 2));
      this.playerR = openTiles[0].r;
      this.playerC = openTiles[0].c;
    }
    this.playerDir = 2;
    this.desiredDir = null;
    this.inTransition = false;
    this.remainder = 0;
    this.playerFrame = 0;
  }

  placePlankton(): void {
    this.plankton = [];
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        if (this.maze[r][c] === OPEN) {
          const dist = Math.abs(r - 12) + Math.abs(c - 17);
          if (dist <= 12) continue;
          this.plankton.push({ r, c, eaten: false });
        }
      }
    }
    this.shuffleArray(this.plankton);
    const eaten = this.plankton.splice(0, Math.floor(this.plankton.length * 0.6));
    this.plankton = this.plankton.slice(0, 60 + Math.floor(Math.random() * 10));
    for (const p of eaten) {
      p.eaten = true;
    }
    this.plankton = this.plankton.filter(p => !p.eaten);
    if (this.plankton.length < 40) {
      const allOpen: { r: number; c: number }[] = [];
      for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
          if (this.maze[r][c] === OPEN && Math.abs(r - 12) + Math.abs(c - 17) > 4) {
            allOpen.push({ r, c });
          }
        }
      }
      for (const p of this.plankton) p.eaten = true;
      this.plankton.length = 0;
      this.shuffleArray(allOpen);
      const count = Math.min(55, allOpen.length);
      for (let i = 0; i < count; i++) {
        this.plankton.push({ r: allOpen[i].r, c: allOpen[i].c, eaten: false });
      }
    }
  }

  shuffleArray<T>(arr: T[]): void {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
  }

  handleKeyDown(key: string): void {
    this.keysDown.add(key);
    if (key === "Escape") {
      if (this.state === "inTrench") { this.state = "paused"; this.menuSel = 0; }
      else if (this.state === "paused") { this.state = "inTrench"; }
      else if (this.state === "howToPlay") { this.state = "title"; this.menuSel = 1; }
      else if (this.state === "trenchCleared" || this.state === "gameOver") { }
      return;
    }
    if (this.state === "howToPlay") { this.state = "title"; this.menuSel = 1; return; }
    if (this.state === "title") {
      if (key === "ArrowUp" || key === "w" || key === "W") { this.menuSel = (this.menuSel + 1) % 2; }
      else if (key === "ArrowDown" || key === "s" || key === "S") { this.menuSel = (this.menuSel + 1) % 2; }
      else if (key === "Enter" || key === " ") {
        if (this.menuSel === 0) this.startDive();
        else if (this.menuSel === 1) { this.state = "howToPlay"; }
      }
      return;
    }
    if (this.state === "gameOver") {
      if (key === "ArrowUp" || key === "w" || key === "W") { this.menuSel = (this.menuSel + 1) % 2; }
      else if (key === "ArrowDown" || key === "s" || key === "S") { this.menuSel = (this.menuSel + 1) % 2; }
      else if (key === "Enter" || key === " ") {
        if (this.menuSel === 0) { this.score = 0; this.depth = 1; this.lives = 3; this.init(); this.startDive(); }
        else if (this.menuSel === 1) { this.state = "title"; this.menuSel = 0; this.score = 0; this.depth = 1; this.lives = 3; this.init(); }
      }
      return;
    }
    if (this.state === "paused") {
      if (key === "ArrowUp" || key === "w" || key === "W") { this.menuSel = (this.menuSel + 2) % 3; }
      else if (key === "ArrowDown" || key === "s" || key === "S") { this.menuSel = (this.menuSel + 1) % 3; }
      else if (key === "Enter" || key === " ") {
        if (this.menuSel === 0) this.state = "inTrench";
        else if (this.menuSel === 1) { this.state = "inTrench"; this.score = 0; this.depth = 1; this.lives = 3; this.init(); this.startDive(); }
        else if (this.menuSel === 2) { this.state = "title"; this.menuSel = 0; this.score = 0; this.depth = 1; this.lives = 3; this.init(); }
      }
      if (key === "p" || key === "P") this.state = "inTrench";
      return;
    }
    if (key === "p" || key === "P") {
      this.state = "paused";
      this.menuSel = 0;
      return;
    }
    if (key === " " && this.state === "inTrench") this.fireSonar();
    if (key === "Shift" && this.state === "inTrench") this.fireInk();
    if (this.state === "inTrench") {
      if (key === "ArrowUp" || key === "w" || key === "W") this.desiredDir = 0;
      else if (key === "ArrowRight" || key === "d" || key === "D") this.desiredDir = 1;
      else if (key === "ArrowDown" || key === "s" || key === "S") this.desiredDir = 2;
      else if (key === "ArrowLeft" || key === "a" || key === "A") this.desiredDir = 3;
    }
  }

  handleKeyUp(key: string): void {
    this.keysDown.delete(key);
    if (this.state !== "inTrench") return;
    const d = this.keyToDir(key);
    if (d === null) return;
    if (this.desiredDir === d) {
      for (const k of this.keysDown) {
        const kd = this.keyToDir(k);
        if (kd !== null) { this.desiredDir = kd; return; }
      }
      this.desiredDir = null;
    }
  }

  keyToDir(key: string): DirIdx | null {
    if (key === "ArrowUp" || key === "w" || key === "W") return 0;
    if (key === "ArrowRight" || key === "d" || key === "D") return 1;
    if (key === "ArrowDown" || key === "s" || key === "S") return 2;
    if (key === "ArrowLeft" || key === "a" || key === "A") return 3;
    return null;
  }

  startDive(): void {
    this.init();
    this.state = "diveCountdown";
    this.diveTimer = 2.0;
  }

  fireSonar(): void {
    if (this.sonarCooldown > 0) return;
    this.sonarCooldown = SONAR_COOLDOWN;
    const range = Math.max(SONAR_RANGE_MIN, SONAR_RANGE_BASE - (this.depth - 1));
    const pulse: SonarPulse = {
      originR: this.playerR,
      originC: this.playerC,
      maxRange: range,
      elapsed: 0,
      wavefront: 0,
      distances: new Map(),
      owner: "player",
    };
this.runSonarBFS(pulse);
    this.sonarPulses.push(pulse);
    audio.playPredatorPing();
  }

  runSonarBFS(pulse: SonarPulse): void {
    const startKey = `${pulse.originR},${pulse.originC}`;
    pulse.distances.set(startKey, 0);
    const q: { r: number; c: number; d: number }[] = [{ r: pulse.originR, c: pulse.originC, d: 0 }];
    const visited = new Set<string>();
    visited.add(startKey);
    while (q.length) {
      const { r, c, d } = q.shift()!;
      if (d >= pulse.maxRange) continue;
      for (const dir of DIRS) {
        let nr = r + dir.dr, nc = c + dir.dc;
        if (r === 12) {
          if (nc < 0) nc = COLS - 1;
          else if (nc >= COLS) nc = 0;
        }
        const key = `${nr},${nc}`;
        if (visited.has(key)) continue;
        if (nr < 0 || nr >= ROWS || nc < 0 || nc >= COLS) continue;
        if (this.maze[nr][nc] === WALL) continue;
        visited.add(key);
        pulse.distances.set(key, d + 1);
        q.push({ r: nr, c: nc, d: d + 1 });
      }
    }
  }

  fireInk(): void {
    if (this.inkCooldown > 0) return;
    this.inkCooldown = INK_COOLDOWN;
    this.inkClouds.push({
      x: this.playerPixelX(),
      y: this.playerPixelY(),
      elapsed: 0,
    });
    audio.playInk();
  }

  playerPixelX(): number {
    return MAZE_X + this.playerC * TILE + TILE / 2;
  }

  playerPixelY(): number {
    return MAZE_Y + this.playerR * TILE + TILE / 2;
  }

  get speedMul(): number {
    return Math.min(DEPTH_SPEED_CAP, 1 + DEPTH_SPEED_FACTOR * (this.depth - 1));
  }

  get lightRadius(): number {
    return LIGHT_RADIUS_BASE + (LIGHT_RADIUS_MAX - LIGHT_RADIUS_BASE) * this.G;
  }

  get visionRadius(): number {
    return VISION_RADIUS_BASE + (VISION_RADIUS_MAX - VISION_RADIUS_BASE) * this.G;
  }

  update(dtScale: number = 1): void {
    if (this.state === "diveCountdown") {
      this.diveTimer -= DT * dtScale;
      if (this.diveTimer <= 0) this.state = "inTrench";
      return;
    }
    if (this.state === "trenchCleared") {
      this.trenchClearedTimer -= DT * dtScale;
      if (this.trenchClearedTimer <= 0) {
        this.depth++;
        this.init();
        this.state = "diveCountdown";
        this.diveTimer = 2.0;
      }
      return;
    }
    if (this.state !== "inTrench") return;

    this.totalTime += DT;
    this.animTime += DT;

    this.updatePlayer();
    this.updateBrightness();
    this.updatePredator(this.lj, "lanternjaw");
    this.updatePredator(this.gf, "gloamfin");
    this.updatePredator(this.ff, "flarefish");
    this.updateDrifters();
    this.updateSonarPulses();
    this.updateInkClouds();
    this.updateCooldowns();
    this.updateDetectionAlerts();
    this.updatePredMarkTimers();
    this.checkCollisions();
    this.updateRevealed();
  }

  updatePlayer(): void {
    const speed = PLAYER_SPEED * this.speedMul;
    const px = this.playerPixelX();
    const py = this.playerPixelY();

    const desired = this.desiredDir;
    const current = this.playerDir;

    let dir = current;
    if (!this.inTransition) {
      if (desired !== null) {
        const d = DIRS[desired];
        const nr = this.playerR + d.dr;
        const nc = this.playerC + d.dc;
        if (this.isOpen(nr, nc)) {
          dir = desired;
          this.inTransition = true;
        } else {
          const cd = DIRS[current];
          const cr = this.playerR + cd.dr;
          const cc = this.playerC + cd.dc;
          if (this.isOpen(cr, cc)) {
            dir = current;
            this.inTransition = true;
          }
        }
      } else {
        const cd = DIRS[current];
        const cr = this.playerR + cd.dr;
        const cc = this.playerC + cd.dc;
        if (this.isOpen(cr, cc)) {
          dir = current;
          this.inTransition = true;
        }
      }
      if (!this.inTransition) return;
    }

    this.playerDir = dir;

    const speedPerFrame = speed * DT;
    let dist = speedPerFrame + this.remainder;

    while (dist > 0) {
      const d = DIRS[dir];
      let nr = this.playerR + d.dr;
      let nc = this.playerC + d.dc;
      const [wnr, wnc] = this.wrapCoords(nr, nc);
      if (!this.isOpen(nr, nc)) {
        this.inTransition = false;
        this.remainder = 0;
        return;
      }
      const targetX = MAZE_X + wnc * TILE + TILE / 2;
      const targetY = MAZE_Y + wnr * TILE + TILE / 2;
      const curX = this.playerPixelX();
      const curY = this.playerPixelY();
      const dx = targetX - curX;
      const dy = targetY - curY;
      const distToTarget = Math.sqrt(dx * dx + dy * dy);

      if (dist >= distToTarget) {
        this.playerR = wnr;
        this.playerC = wnc;
        this.playerFrame = (this.playerFrame + 1) % 2;
        dist -= distToTarget;
        const rd = this.desiredDir;
        if (rd !== null) {
          const rdVec = DIRS[rd];
          if (rdVec.dr === -d.dr && rdVec.dc === -d.dc) {
            dir = rd;
            this.inTransition = true;
          } else {
            const reverseDir = (rd + 2) % 4;
            if (rd !== dir) {
              const nrr = this.playerR + rdVec.dr;
              const ncc = this.playerC + rdVec.dc;
              if (this.isOpen(nrr, ncc)) {
                dir = rd;
                this.inTransition = true;
              } else {
                const cd = DIRS[current];
                const cr = this.playerR + cd.dr;
                const cc = this.playerC + cd.dc;
                if (this.isOpen(cr, cc)) {
                  dir = current;
                  this.inTransition = true;
                } else {
                  this.inTransition = false;
                  this.remainder = 0;
                  return;
                }
              }
            }
          }
        } else {
          const cd = DIRS[current];
          const cr = this.playerR + cd.dr;
          const cc = this.playerC + cd.dc;
          if (!this.isOpen(cr, cc)) {
            this.inTransition = false;
            this.remainder = 0;
            return;
          }
        }
        this.playerDir = dir;
      } else {
        this.remainder = 0;
        break;
      }
    }
  }

  updateBrightness(): void {
    if (this.totalTime - this.lastEatTime > BRIGHTNESS_HOLD) {
      const decayTime = this.totalTime - this.lastEatTime - BRIGHTNESS_HOLD;
      this.G *= Math.pow(0.5, DT / BRIGHTNESS_HALFLIFE);
      if (this.G < 0.001) this.G = 0;
    }
  }

  updatePredator(pred: any, type: string): void {
    if (!pred.active) {
      if (type === "gloamfin" && this.totalTime >= GLOAMFIN_RELEASE_DELAY) pred.active = true;
      if (type === "flarefish" && this.totalTime >= FLAREFISH_RELEASE_DELAY) pred.active = true;
      if (!pred.active) return;
    }

    const hasFix = pred.fixTile !== null;
    const speedMul = this.speedMul;

    const px = this.playerPixelX();
    const py = this.playerPixelY();
    const predPx = MAZE_X + pred.tileC * TILE + TILE / 2;
    const predPy = MAZE_Y + pred.tileR * TILE + TILE / 2;
    const dist = Math.sqrt((px - predPx) ** 2 + (py - predPy) ** 2);

    const inInk = this.isInInkCloud(predPx, predPy);
    const lineThroughInk = this.isLineThroughInk(predPx, predPy, px, py);
    const blindable = type === "lanternjaw" || type === "flarefish" || type === "drifter";

    const blinded = blindable && (inInk || lineThroughInk);

    if (type === "lanternjaw") {
      this.updateLanternjaw(pred, dist, blinded);
    } else if (type === "gloamfin") {
      this.updateGloamfin(pred, dist);
    } else if (type === "flarefish") {
      this.updateFlarefish(pred, dist, blinded);
    }

    this.movePredator(pred, type, hasFix);
  }

  updateLanternjaw(pred: any, dist: number, blinded: boolean): void {
    const range = LANTERNJAW_RANGE_BASE + LANTERNJAW_RANGE_FACTOR * this.G;
    const inRange = dist <= range;
    const hasLoS = this.hasLineOfSight(pred.tileR, pred.tileC, this.playerR, this.playerC);
    const canSee = inRange && hasLoS && !blinded;

    if (canSee) {
      pred.fixTile = { r: this.playerR, c: this.playerC };
      pred.fixLostTimer = 0;
      pred.lastSeenDist = dist;
      pred.disguise = false;
      pred.seen = true;
    } else if (pred.fixTile) {
      pred.fixLostTimer += DT;
      if (pred.fixLostTimer >= LANTERNJAW_LINGER) {
        pred.fixTile = null;
        pred.fixLostTimer = 0;
        pred.disguise = true;
      }
    }

    if (!pred.fixTile && !canSee) pred.disguise = true;
  }

  updateGloamfin(pred: any, dist: number): void {
    if (pred.fixTile) {
      pred.searchTimer += DT;
      if (pred.searchTimer >= GLOAMFIN_SEARCH_TIME) {
        pred.fixTile = null;
        pred.searchTimer = 0;
        pred.lastPingTime = -999;
        return;
      }
      if (pred.searchTimer >= pred.lostPingDelay && this.totalTime - pred.lastPingTime >= GLOAMFIN_MIN_PING_GAP) {
        pred.lostPingDelay = 999;
        this.fireGloamfinLostPing(pred);
      }
      const tr = pred.tileR, tc = pred.tileC;
      const fr = pred.fixTile.r, fc = pred.fixTile.c;
      if (tr === fr && tc === fc) {
        if (pred.searchTimer === 0) {
          pred.searchTimer = DT;
          pred.lostPingDelay = GLOAMFIN_LOST_PING_DELAY;
          pred.chaseSpeedStart = this.totalTime;
          pred.chaseSpeed = GLOAMFIN_CORNER_SPEED;
        }
        pred.lostPingDelay = Math.min(pred.lostPingDelay, GLOAMFIN_LOST_PING_DELAY);
        if (pred.searchTimer >= GLOAMFIN_LOST_PING_DELAY && this.totalTime - pred.lastPingTime >= GLOAMFIN_MIN_PING_GAP) {
          this.fireGloamfinLostPing(pred);
          pred.lostPingDelay = 999;
        }
      }
      return;
    }

    const tileDist = Math.abs(pred.tileR - this.playerR) + Math.abs(pred.tileC - this.playerC);

    if (tileDist <= GLOAMFIN_HEARING_RANGE) {
      pred.fixTile = { r: this.playerR, c: this.playerC };
      pred.searchTimer = 0;
      pred.lostPingDelay = GLOAMFIN_LOST_PING_DELAY;
      pred.chaseSpeedStart = this.totalTime;
      pred.chaseSpeed = GLOAMFIN_CHASE_CAP;
      this.addDetectionAlert(MAZE_X + this.playerR * TILE + TILE / 2, MAZE_Y + this.playerC * TILE + TILE / 2, COLORS.gloamfin);
      return;
    }

    const playerSonarHit = this.checkSonarHitOnPredator(pred, "player");
    if (playerSonarHit) {
      pred.fixTile = { r: this.playerR, c: this.playerC };
      pred.searchTimer = 0;
      pred.lostPingDelay = GLOAMFIN_LOST_PING_DELAY;
      pred.chaseSpeedStart = this.totalTime;
      pred.chaseSpeed = GLOAMFIN_CHASE_CAP;
      this.addDetectionAlert(MAZE_X + pred.tileC * TILE + TILE / 2, MAZE_Y + pred.tileR * TILE + TILE / 2, COLORS.gloamfin);
      return;
    }

    if (!pred.fixTile && this.totalTime - pred.lastPingTime >= GLOAMFIN_PING_INTERVAL) {
      const silent = tileDist <= GLOAMFIN_HEARING_RANGE;
      if (this.totalTime - pred.lastPingTime >= GLOAMFIN_MIN_PING_GAP && !silent) {
        this.fireGloamfinPing(pred);
      }
    }

    const gfSonarHit = this.checkSonarHitOnPredator(pred, "gloamfin");
    if (gfSonarHit) {
      pred.fixTile = { r: this.playerR, c: this.playerC };
      pred.searchTimer = 0;
      pred.lostPingDelay = GLOAMFIN_LOST_PING_DELAY;
      pred.chaseSpeedStart = this.totalTime;
      pred.chaseSpeed = GLOAMFIN_CHASE_CAP;
      this.addDetectionAlert(MAZE_X + pred.tileC * TILE + TILE / 2, MAZE_Y + pred.tileR * TILE + TILE / 2, COLORS.gloamfin);
    }
  }

  fireGloamfinPing(pred: any): void {
    pred.lastPingTime = this.totalTime;
    const range = Math.max(SONAR_RANGE_MIN, SONAR_RANGE_BASE - (this.depth - 1));
    const pulse: SonarPulse = {
      originR: pred.tileR,
      originC: pred.tileC,
      maxRange: range,
      elapsed: 0,
      wavefront: 0,
      distances: new Map(),
      owner: "gloamfin",
    };
    this.runSonarBFS(pulse);
    this.sonarPulses.push(pulse);
    audio.playPredatorPing();
  }

  fireGloamfinLostPing(pred: any): void {
    pred.lastPingTime = this.totalTime;
    const pulse: SonarPulse = {
      originR: pred.tileR,
      originC: pred.tileC,
      maxRange: 8,
      elapsed: 0,
      wavefront: 0,
      distances: new Map(),
      owner: "gloamfin_lost",
    };
    this.runSonarBFS(pulse);
    this.sonarPulses.push(pulse);
    audio.playPredatorPing();
  }

  checkSonarHitOnPredator(pred: any, owner: string): boolean {
    for (const pulse of this.sonarPulses) {
      if (pulse.owner !== owner) continue;
      const key = `${pred.tileR},${pred.tileC}`;
      if (pulse.distances.has(key)) return true;
    }
    return false;
  }

  updateFlarefish(pred: any, dist: number, blinded: boolean): void {
    const range = FLAREFISH_RANGE_BASE + FLAREFISH_RANGE_FACTOR * this.G;
    const hasLoS = this.hasLineOfSight(pred.tileR, pred.tileC, this.playerR, this.playerC);
    const canSee = dist <= range && hasLoS && !blinded;

    if (!pred.flareActive && !blinded) {
      pred.flareTimer += DT;
      if (pred.flareTimer >= FLAREFISH_FLARE_INTERVAL) {
        pred.flareTimer = 0;
        pred.flareActive = true;
        pred.flarePhase = "charge";
        pred.flarePhaseTimer = 0;
        pred.flareAlertFired = false;
      }
    }

    if (pred.flareActive) {
      pred.flarePhaseTimer += DT;
      if (pred.flarePhase === "charge" && pred.flarePhaseTimer >= FLAREFISH_CHARGE_TIME) {
        pred.flarePhase = "bloom";
        pred.flarePhaseTimer = 0;
        audio.playFlare();
        const flareDist = Math.sqrt(
          (MAZE_X + this.playerR * TILE + TILE / 2 - (MAZE_X + pred.tileC * TILE + TILE / 2)) ** 2 +
          (MAZE_Y + this.playerR * TILE + TILE / 2 - (MAZE_Y + pred.tileR * TILE + TILE / 2)) ** 2
        );
        if (flareDist <= FLAREFISH_FLARE_RADIUS) {
          pred.fixTile = { r: this.playerR, c: this.playerC };
          pred.fixLostTimer = 0;
          pred.seen = true;
          pred.acquired = true;
          if (!pred.flareAlertFired) {
            this.addDetectionAlert(
              MAZE_X + this.playerC * TILE + TILE / 2,
              MAZE_Y + this.playerR * TILE + TILE / 2,
              COLORS.flarefish
            );
            pred.flareAlertFired = true;
          }
        }
      } else if (pred.flarePhase === "bloom" && pred.flarePhaseTimer >= FLAREFISH_BLOOM_TIME) {
        pred.flarePhase = "fade";
        pred.flarePhaseTimer = 0;
      } else if (pred.flarePhase === "fade" && pred.flarePhaseTimer >= 0.3) {
        pred.flareActive = false;
        pred.flarePhase = "idle";
        pred.flareTimer = 0;
        pred.acquired = false;
        if (pred.fixTile) {
          pred.fixLostTimer = Math.max(pred.fixLostTimer, FLAREFISH_LINGER - 0.01);
        }
      }
    }

    if (canSee && !pred.flareActive) {
      pred.fixTile = { r: this.playerR, c: this.playerC };
      pred.fixLostTimer = 0;
      pred.lastSeenDist = dist;
      pred.seen = true;
      pred.acquired = true;
      this.addDetectionAlert(
        MAZE_X + this.playerC * TILE + TILE / 2,
        MAZE_Y + this.playerR * TILE + TILE / 2,
        COLORS.flarefish
      );
    }

    if (pred.fixTile && !canSee && !pred.acquired) {
      pred.fixLostTimer += DT;
      if (pred.fixLostTimer >= FLAREFISH_LINGER) {
        pred.fixTile = null;
        pred.fixLostTimer = 0;
        pred.flareTimer = 0;
        pred.acquired = false;
      }
    }
  }

  movePredator(pred: any, type: string, hadFix: boolean): void {
    let baseSpeed = type === "lanternjaw" ? DRIFTER_SPEED : PREDATOR_BASE_SPEED;
    if (type === "lanternjaw" && pred.fixTile) baseSpeed = LANTERNJAW_HUNT_SPEED;
    if (type === "flarefish") baseSpeed = FLAREFISH_SPEED;
    if (type === "gloamfin") {
      if (pred.fixTile) {
        const elapsed = this.totalTime - pred.chaseSpeedStart;
        pred.chaseSpeed = Math.min(GLOAMFIN_CHASE_CAP, GLOAMFIN_CORNER_SPEED + (GLOAMFIN_CHASE_CAP - GLOAMFIN_CORNER_SPEED) * (elapsed / GLOAMFIN_CHASE_RAMP));
        baseSpeed = pred.chaseSpeed;
      } else {
        baseSpeed = PREDATOR_BASE_SPEED;
      }
    }
    const speed = baseSpeed * this.speedMul;

    // If predator is inside the den, path toward the gate (6, 17)
    const inDen = this.maze[pred.tileR]?.[pred.tileC] === DEN;
    if (inDen && !pred.fixTile) {
      // Path toward the gate at (6, 17) or (6, 18)
      const pathA = this.bfsPath(pred.tileR, pred.tileC, 6, 17);
      const pathB = this.bfsPath(pred.tileR, pred.tileC, 6, 18);
      const path = (!pathA && !pathB) ? null :
        (!pathA) ? pathB : (!pathB) ? pathA :
        pathA.length <= pathB.length ? pathA : pathB;
      if (path && path.length > 1) {
        const next = path[1];
        pred.dir = this.dirTo(next.r - pred.tileR, next.c - pred.tileC);
        this.tickMovement(pred, speed);
        return;
      }
      // Can't find path - try random wander
    }

    if (pred.fixTile) {
      const path = this.bfsPath(pred.tileR, pred.tileC, pred.fixTile.r, pred.fixTile.c);
      if (path && path.length > 1) {
        const next = path[1];
        pred.dir = this.dirTo(next.r - pred.tileR, next.c - pred.tileC);
      }
    } else {
      this.wander(pred, type === "lanternjaw");
    }

    this.tickMovement(pred, speed);

    if (pred.fixTile && pred.tileR === pred.fixTile.r && pred.tileC === pred.fixTile.c) {
      if (!hadFix) {
        pred.searchTimer = 0;
        pred.lostPingDelay = GLOAMFIN_LOST_PING_DELAY;
        pred.chaseSpeedStart = this.totalTime;
        pred.chaseSpeed = GLOAMFIN_CORNER_SPEED;
      }
    }
  }

  tickMovement(ent: any, speed: number): void {
    let dist = speed * DT + ent.remainder;
    while (dist > 0) {
      const d = DIRS[ent.dir];
      let nr = ent.tileR + d.dr;
      let nc = ent.tileC + d.dc;
      const [wnr, wnc] = this.wrapCoords(nr, nc);
      if (!this.isOpen(nr, nc)) {
        ent.inTransition = false;
        ent.remainder = 0;
        return;
      }
      const tx = MAZE_X + wnc * TILE + TILE / 2;
      const ty = MAZE_Y + wnr * TILE + TILE / 2;
      const cx = MAZE_X + ent.tileC * TILE + TILE / 2;
      const cy = MAZE_Y + ent.tileR * TILE + TILE / 2;
      const distToTarget = Math.sqrt((tx - cx) ** 2 + (ty - cy) ** 2);
      if (dist >= distToTarget) {
        ent.tileR = wnr;
        ent.tileC = wnc;
        dist -= distToTarget;
        ent.inTransition = false;
      } else {
        ent.remainder = dist;
        break;
      }
    }
  }

  wander(pred: any, isDrifterSpeed: boolean): void {
    if (pred.inTransition) return;
    const choices: number[] = [];
    const reverse = (pred.dir + 2) % 4;
    for (let d = 0; d < 4; d++) {
      if (d === reverse) continue;
      const nr = pred.tileR + DIRS[d].dr;
      const nc = pred.tileC + DIRS[d].dc;
      if (this.isOpen(nr, nc)) choices.push(d);
    }
    if (choices.length > 0) {
      pred.dir = choices[Math.floor(Math.random() * choices.length)];
    } else {
      pred.dir = reverse;
    }
    pred.inTransition = true;
  }

  updateDrifters(): void {
    this.drifterSpawnTimer += DT;
    if (this.drifterSpawnTimer >= DRIFTER_SPAWN_INTERVAL && this.drifters.length < DRIFTER_MAX) {
      this.drifterSpawnTimer = 0;
      const r = 6, c = 17 + Math.floor(Math.random() * 2);
      this.drifters.push({
        tileR: r,
        tileC: c,
        dir: Math.floor(Math.random() * 4),
        inTransition: false,
        remainder: 0,
        frame: 0,
      });
    }

    for (const dr of this.drifters) {
      if (dr.inTransition === false) {
        const choices: number[] = [];
        const rev = (dr.dir + 2) % 4;
        for (let d = 0; d < 4; d++) {
          if (d === rev) continue;
          const nr = dr.tileR + DIRS[d].dr;
          const nc = dr.tileC + DIRS[d].dc;
          if (this.isOpen(nr, nc)) choices.push(d);
        }
        if (choices.length > 0) {
          dr.dir = choices[Math.floor(Math.random() * choices.length)];
        } else {
          dr.dir = rev;
        }
        dr.inTransition = true;
      }
      dr.frame = (dr.frame + 1) % drifterFrames.length;
      this.tickMovement(dr, DRIFTER_SPEED * this.speedMul);
    }
  }

  updateSonarPulses(): void {
    for (let i = this.sonarPulses.length - 1; i >= 0; i--) {
      const p = this.sonarPulses[i];
      p.elapsed += DT;
      p.wavefront = Math.min(p.maxRange, (p.elapsed / SONAR_WAVE_DURATION) * p.maxRange);
      if (p.elapsed >= SONAR_WAVE_DURATION + 0.1) {
        if (p.owner === "player") {
          for (const [key] of p.distances) {
            const [rr, cc] = key.split(",").map(Number);
            if (this.maze[rr] && this.maze[rr][cc] !== WALL) {
              this.revealed[rr][cc] = true;
            }
          }
        }
        this.sonarPulses.splice(i, 1);
      }
    }
  }

  updateInkClouds(): void {
    for (let i = this.inkClouds.length - 1; i >= 0; i--) {
      this.inkClouds[i].elapsed += DT;
      if (this.inkClouds[i].elapsed >= INK_DURATION) {
        this.inkClouds.splice(i, 1);
      }
    }
  }

  updateCooldowns(): void {
    if (this.sonarCooldown > 0) this.sonarCooldown -= DT;
    if (this.inkCooldown > 0) this.inkCooldown -= DT;
  }

  updateDetectionAlerts(): void {
    for (let i = this.detectionAlerts.length - 1; i >= 0; i--) {
      this.detectionAlerts[i].elapsed += DT;
      if (this.detectionAlerts[i].elapsed >= DETECTION_ALERT_DURATION) {
        this.detectionAlerts.splice(i, 1);
      }
    }
  }

  updatePredMarkTimers(): void {
    for (const [key, timer] of this.predMarkTimers) {
      if (timer <= 0) { this.predMarkTimers.delete(key); continue; }
      this.predMarkTimers.set(key, timer - DT);
    }
    for (const [key] of this.predMap) {
      if (!this.predMarkTimers.has(key)) this.predMap.delete(key);
    }
  }

  checkCollisions(): void {
    const allPreds: ({ tileR: number; tileC: number; active: boolean; fixTile?: { r: number; c: number } | null; disguise?: boolean; seen?: boolean })[] = [
      this.lj, this.gf, this.ff,
    ];
    for (const pred of allPreds) {
      if (!pred.active) continue;
      if (pred.tileR === this.playerR && pred.tileC === this.playerC) {
        this.loseLife();
        return;
      }
    }
    for (const p of this.plankton) {
      if (p.eaten) continue;
      if (p.r === this.playerR && p.c === this.playerC) {
        p.eaten = true;
        this.score += PLANKTON_POINTS;
        this.G = Math.min(1, this.G + BRIGHTNESS_PER_PELLET);
        this.lastEatTime = this.totalTime;
        audio.playEat();
      }
    }
    for (let i = this.drifters.length - 1; i >= 0; i--) {
      if (this.drifters[i].tileR === this.playerR && this.drifters[i].tileC === this.playerC) {
        this.drifters.splice(i, 1);
        this.score += DRIFTER_POINTS;
        this.G = Math.min(1, this.G + 0.5);
        this.lastEatTime = this.totalTime;
        audio.playEat();
      }
    }
    const remaining = this.plankton.filter(p => !p.eaten).length;
    if (remaining === 0) {
      this.score += TRENCH_CLEARED_POINTS;
      this.state = "trenchCleared";
      this.trenchClearedTimer = 2.0;
      audio.playDescend();
    }
  }

  loseLife(): void {
    this.lives--;
    audio.playCaught();
    if (this.lives <= 0) {
      this.state = "gameOver";
      this.menuSel = 0;
      return;
    }
    this.resetPlayer();
    this.lj.disguise = true;
    this.lj.fixTile = null;
    this.gf.fixTile = null;
    this.ff.fixTile = null;
    this.ff.flareActive = false;
    this.ff.flarePhase = "idle";
    this.detectionAlerts = [];
    this.state = "diveCountdown";
    this.diveTimer = 2.0;
  }

  addDetectionAlert(x: number, y: number, color: string): void {
    this.detectionAlerts.push({ x, y, color, elapsed: 0 });
    audio.playDetection();
  }

  debugTeleport(r: number, c: number): void {
    if (r >= 0 && r < ROWS && c >= 0 && c < COLS && this.isOpen(r, c)) {
      this.playerR = r;
      this.playerC = c;
      this.inTransition = false;
      this.remainder = 0;
    }
  }

  isOpen(r: number, c: number): boolean {
    if (r === 12 && c < 0) return this.maze[12][COLS - 1] !== WALL;
    if (r === 12 && c >= COLS) return this.maze[12][0] !== WALL;
    if (r < 0 || r >= ROWS || c < 0 || c >= COLS) return false;
    return this.maze[r][c] !== WALL;
  }

  wrapCoords(r: number, c: number): [number, number] {
    if (r === 12 && c < 0) return [12, COLS - 1];
    if (r === 12 && c >= COLS) return [12, 0];
    return [r, c];
  }

  isInInkCloud(x: number, y: number): boolean {
    for (const ink of this.inkClouds) {
      const dx = x - ink.x;
      const dy = y - ink.y;
      if (dx * dx + dy * dy <= INK_RADIUS * INK_RADIUS) return true;
    }
    return false;
  }

  isLineThroughInk(x1: number, y1: number, x2: number, y2: number): boolean {
    for (const ink of this.inkClouds) {
      const dx = x2 - x1, dy = y2 - y1;
      const fx = x1 - ink.x, fy = y1 - ink.y;
      const a = dx * dx + dy * dy;
      const b = 2 * (fx * dx + fy * dy);
      const c = fx * fx + fy * fy - INK_RADIUS * INK_RADIUS;
      let tMin = 0, tMax = 0;
      const disc = b * b - 4 * a * c;
      if (disc >= 0) {
        const sqrtD = Math.sqrt(disc);
        tMin = (-b - sqrtD) / (2 * a);
        tMax = (-b + sqrtD) / (2 * a);
        if (tMin <= 1 && tMax >= 0) return true;
      }
    }
    return false;
  }

  hasLineOfSight(r1: number, c1: number, r2: number, c2: number): boolean {
    let x0 = c1, y0 = r1, x1 = c2, y1 = r2;
    const dx = Math.abs(x1 - x0);
    const dy = -Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1;
    const sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    let cx = x0, cy = y0;
    while (true) {
      if (cx === x1 && cy === y1) return true;
      if (cx !== c1 || cy !== r1) {
        let cc = cx, rr = cy;
        if (rr === 12) {
          if (cc < 0) cc = COLS - 1;
          else if (cc >= COLS) cc = 0;
        }
        if (cc >= 0 && cc < COLS && rr >= 0 && rr < ROWS && this.maze[rr][cc] === WALL) return false;
      }
      const e2 = 2 * err;
      if (e2 >= dy) { err += dy; cx += sx; }
      if (e2 <= dx) { err += dx; cy += sy; }
    }
  }

  bfsPath(sr: number, sc: number, er: number, ec: number): { r: number; c: number }[] | null {
    const key = (r: number, c: number) => `${r},${c}`;
    const q: { r: number; c: number }[] = [{ r: sr, c: sc }];
    const parent = new Map<string, { r: number; c: number } | null>();
    parent.set(key(sr, sc), null);
    while (q.length) {
      const { r, c } = q.shift()!;
      if (r === er && c === ec) {
        const path: { r: number; c: number }[] = [];
        let cr = er, cc = ec;
        while (cr !== sr || cc !== sc) {
          path.push({ r: cr, c: cc });
          const p = parent.get(key(cr, cc));
          if (!p) break;
          cr = p.r;
          cc = p.c;
        }
        path.push({ r: sr, c: sc });
        path.reverse();
        return path;
      }
      for (const d of DIRS) {
        let nr = r + d.dr, nc = c + d.dc;
        if (r === 12) {
          if (nc < 0) nc = COLS - 1;
          else if (nc >= COLS) nc = 0;
        }
        const nk = key(nr, nc);
        if (parent.has(nk)) continue;
        if (nr < 0 || nr >= ROWS || nc < 0 || nc >= COLS) continue;
        if (this.maze[nr][nc] === WALL) continue;
        parent.set(nk, { r, c });
        q.push({ r: nr, c: nc });
      }
    }
    return null;
  }

  dirTo(dr: number, dc: number): number {
    if (dr === -1 && dc === 0) return 0;
    if (dr === 0 && dc === 1) return 1;
    if (dr === 1 && dc === 0) return 2;
    return 3;
  }

  updateRevealed(): void {
    const px = this.playerPixelX();
    const py = this.playerPixelY();
    const vRad = this.visionRadius;
    const lRad = this.lightRadius;
    const pr = this.playerR;
    const pc = this.playerC;

    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const tx = MAZE_X + c * TILE + TILE / 2;
        const ty = MAZE_Y + r * TILE + TILE / 2;
        const dist = Math.sqrt((tx - px) ** 2 + (ty - py) ** 2);
        if (dist > vRad) continue;
        const los = this.hasLineOfSight(pr, pc, r, c);
        const lit = dist <= lRad && los;
        if (lit || los) {
          this.revealed[r][c] = true;
        }
      }
    }
  }

  isPlayerLit(r: number, c: number): boolean {
    const px = this.playerPixelX();
    const py = this.playerPixelY();
    const tx = MAZE_X + c * TILE + TILE / 2;
    const ty = MAZE_Y + r * TILE + TILE / 2;
    const dist = Math.sqrt((tx - px) ** 2 + (ty - py) ** 2);
    const lRad = this.lightRadius;
    const vRad = this.visionRadius;
    if (dist > vRad) return false;
    if (dist <= lRad && this.hasLineOfSight(this.playerR, this.playerC, r, c)) return true;
    return false;
  }

  canSeeTile(r: number, c: number): boolean {
    const px = this.playerPixelX();
    const py = this.playerPixelY();
    const tx = MAZE_X + c * TILE + TILE / 2;
    const ty = MAZE_Y + r * TILE + TILE / 2;
    const dist = Math.sqrt((tx - px) ** 2 + (ty - py) ** 2);
    return dist <= this.visionRadius && this.hasLineOfSight(this.playerR, this.playerC, r, c);
  }

  isTileInVision(r: number, c: number): boolean {
    const px = this.playerPixelX();
    const py = this.playerPixelY();
    const tx = MAZE_X + c * TILE + TILE / 2;
    const ty = MAZE_Y + r * TILE + TILE / 2;
    return Math.sqrt((tx - px) ** 2 + (ty - py) ** 2) <= this.visionRadius;
  }

  render(ctx: CanvasRenderingContext2D, scale: number, offsetX: number, offsetY: number): void {
    ctx.save();
    ctx.scale(scale, scale);
    ctx.translate(offsetX, offsetY);
    ctx.fillStyle = COLORS.fog;
    ctx.fillRect(0, 0, STAGE_W, STAGE_H);

    if (this.state === "title") this.renderTitle(ctx);
    else if (this.state === "howToPlay") this.renderHowToPlay(ctx);
    else if (this.state === "gameOver") this.renderGameOver(ctx);
    else {
      this.renderMaze(ctx);
      this.renderPlankton(ctx);
      this.renderInkClouds(ctx);
      this.renderDrifters(ctx);
      this.renderPredators(ctx);
      this.renderPlayer(ctx);
      this.renderSonarPulses(ctx);
      this.renderDetectionAlerts(ctx);
      this.renderHUD(ctx);
      if (this.state === "paused") this.renderPauseMenu(ctx);
      if (this.state === "diveCountdown") this.renderDiveCountdown(ctx);
      if (this.state === "trenchCleared") this.renderTrenchCleared(ctx);
    }
    ctx.restore();
  }

  renderMaze(ctx: CanvasRenderingContext2D): void {
    const px = this.playerPixelX();
    const py = this.playerPixelY();
    const vRad = this.visionRadius;

    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const tx = MAZE_X + c * TILE;
        const ty = MAZE_Y + r * TILE;
        const centerX = tx + TILE / 2;
        const centerY = ty + TILE / 2;
        const dist = Math.sqrt((centerX - px) ** 2 + (centerY - py) ** 2);

        const cell = this.maze[r][c];
        const playerLit = this.isPlayerLit(r, c);

        if (cell === WALL) {
          let lc = c, lr = r;
          if (lr === 12) {
            if (lc < 0) lc = COLS - 1;
            else if (lc >= COLS) lc = 0;
          }
          if (!this.revealed[lr] || !this.revealed[lr][lc]) {
            if (dist > vRad * 0.6) continue;
          }
          ctx.fillStyle = playerLit ? COLORS.wall : COLORS.wallEdge;
          if (!playerLit && this.revealed[lr] && this.revealed[lr][lc]) {
            ctx.fillStyle = "#0c1a2a";
          }
          ctx.fillRect(tx + 1, ty + 1, TILE - 2, TILE - 2);
          if (playerLit) {
            ctx.strokeStyle = COLORS.wallEdge;
            ctx.lineWidth = 0.5;
            ctx.strokeRect(tx + 1, ty + 1, TILE - 2, TILE - 2);
          }
        } else {
          if (!this.revealed[r][c] && dist > vRad * 0.4) continue;
          if (!playerLit && !this.revealed[r][c]) continue;
          ctx.fillStyle = playerLit ? COLORS.floor : "#060d18";
          ctx.fillRect(tx, ty, TILE, TILE);
        }
      }
    }
  }

  renderPlayer(ctx: CanvasRenderingContext2D): void {
    const px = this.playerPixelX();
    const py = this.playerPixelY();
    const frameIdx = (this.playerDir % 4) * 2 + this.playerFrame;
    const img = sheets.glimmerfin[frameIdx];
    if (img) {
      ctx.save();
      const rad = (this.playerDir % 4) * (Math.PI / 2);
      ctx.translate(px, py);
      ctx.rotate(rad);
      ctx.drawImage(img, -TILE / 2, -TILE / 2, TILE, TILE);
      ctx.restore();
      return;
    }
    ctx.fillStyle = COLORS.player;
    ctx.beginPath();
    ctx.arc(px, py, TILE / 2, 0, Math.PI * 2);
    ctx.fill();
  }

  renderPlankton(ctx: CanvasRenderingContext2D): void {
    for (const p of this.plankton) {
      if (p.eaten) continue;
      const tx = MAZE_X + p.c * TILE + TILE / 2;
      const ty = MAZE_Y + p.r * TILE + TILE / 2;
      const lit = this.isPlayerLit(p.r, p.c);
      const revealed = this.revealed[p.r][p.c];
      if (!lit && !revealed) continue;
      const alpha = lit ? 1 : 0.25;
      const pulse = 0.5 + 0.5 * Math.sin(this.totalTime * 4 + p.r * 3 + p.c * 7);
      const size = 3 + pulse * 2;
      ctx.globalAlpha = alpha;
      ctx.fillStyle = COLORS.plankton;
      ctx.beginPath();
      ctx.arc(tx, ty, size, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
  }

  renderSonarPulses(ctx: CanvasRenderingContext2D): void {
    for (const pulse of this.sonarPulses) {
      const originX = MAZE_X + pulse.originC * TILE + TILE / 2;
      const originY = MAZE_Y + pulse.originR * TILE + TILE / 2;

      if (pulse.owner === "gloamfin") {
        ctx.globalAlpha = 0.6;
        ctx.strokeStyle = COLORS.gloamfin;
      } else if (pulse.owner === "gloamfin_lost") {
        ctx.globalAlpha = 0.5;
        ctx.strokeStyle = COLORS.orange;
      } else {
        ctx.globalAlpha = 0.8;
        ctx.strokeStyle = COLORS.sonar;
      }
      ctx.lineWidth = 2;

      for (const [key, d] of pulse.distances) {
        if (d > pulse.wavefront) continue;
        const [rr, cc] = key.split(",").map(Number);
        const tx = MAZE_X + cc * TILE + TILE / 2;
        const ty = MAZE_Y + rr * TILE + TILE / 2;
        const progress = pulse.wavefront > 0 ? d / pulse.wavefront : 0;
        const alpha = progress > 0.9 ? 1 - (progress - 0.9) * 10 : pulse.owner === "gloamfin_lost" ? 0.4 : 0.7;
        ctx.globalAlpha = alpha * (pulse.owner === "gloamfin" || pulse.owner === "gloamfin_lost" ? 0.6 : 0.8);
        ctx.fillStyle = pulse.owner === "gloamfin_lost" ? COLORS.orange :
          pulse.owner === "gloamfin" ? COLORS.gloamfin : COLORS.sonar;
        ctx.fillRect(tx - 1, ty - 1, 2, 2);
      }
      ctx.globalAlpha = 1;
      ctx.lineWidth = 1;
    }
  }

  renderInkClouds(ctx: CanvasRenderingContext2D): void {
    for (const ink of this.inkClouds) {
      const progress = Math.min(1, ink.elapsed / INK_DURATION);
      const alpha = progress < 0.2 ? progress / 0.2 : progress > 0.7 ? (1 - progress) / 0.3 : 1;
      ctx.globalAlpha = alpha * 0.5;
      const r = INK_RADIUS * (0.8 + 0.2 * Math.sin(ink.elapsed * 3));
      const grad = ctx.createRadialGradient(ink.x, ink.y, 0, ink.x, ink.y, r);
      grad.addColorStop(0, COLORS.ink);
      grad.addColorStop(1, "transparent");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(ink.x, ink.y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
  }

  renderPredators(ctx: CanvasRenderingContext2D): void {
    this.renderSinglePredator(ctx, this.lj, "lanternjaw");
    this.renderSinglePredator(ctx, this.gf, "gloamfin");
    this.renderSinglePredator(ctx, this.ff, "flarefish");
  }

  renderSinglePredator(ctx: CanvasRenderingContext2D, pred: any, type: string): void {
    if (!pred.active) return;
    const px = MAZE_X + pred.tileC * TILE + TILE / 2;
    const py = MAZE_Y + pred.tileR * TILE + TILE / 2;

    const predMarked = this.predMarkTimers.has(`${pred.tileR},${pred.tileC}`);
    const playerLit = this.isPlayerLit(pred.tileR, pred.tileC);
    const canSee = playerLit || predMarked;

    const inVision = this.isTileInVision(pred.tileR, pred.tileC);

    if (type === "lanternjaw") {
      if (inVision && !canSee) {
        ctx.globalAlpha = 0.6;
        ctx.fillStyle = COLORS.drifter;
        ctx.beginPath();
        ctx.arc(px, py, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
        return;
      }
      if (!canSee) return;
      const frameStart = pred.disguise ? 8 : 0;
      const frameIdx = frameStart + (this.animTime * 4 % 8 | 0);
      const img = sheets.lanternjaw[frameIdx];
      if (img) {
        ctx.save();
        const angle = pred.dir * (Math.PI / 2);
        ctx.translate(px, py);
        ctx.rotate(angle);
        ctx.drawImage(img, -TILE / 2, -TILE / 2, TILE, TILE);
        ctx.restore();
      } else {
        ctx.fillStyle = pred.disguise ? COLORS.drifter : COLORS.lanternjaw;
        ctx.beginPath();
        ctx.arc(px, py, TILE / 2, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (type === "gloamfin") {
      if (!canSee) return;
      const frameIdx = this.animTime * 4 % 8 | 0;
      const img = sheets.gloamfin[frameIdx];
      if (img) {
        ctx.save();
        const angle = pred.dir * (Math.PI / 2);
        ctx.translate(px, py);
        ctx.rotate(angle);
        ctx.drawImage(img, -TILE / 2, -TILE / 2, TILE, TILE);
        ctx.restore();
      } else {
        ctx.fillStyle = COLORS.gloamfin;
        ctx.beginPath();
        ctx.arc(px, py, TILE / 2, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (type === "flarefish") {
      if (pred.flareActive && pred.flarePhase === "bloom") {
        const flareProgress = pred.flarePhaseTimer / FLAREFISH_BLOOM_TIME;
        ctx.globalAlpha = 0.3 * (1 - flareProgress);
        ctx.fillStyle = COLORS.flarefish;
        ctx.beginPath();
        ctx.arc(px, py, FLAREFISH_FLARE_RADIUS, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
      if (pred.flareActive && pred.flarePhase === "charge") {
        ctx.globalAlpha = 0.2 + 0.3 * Math.sin(this.totalTime * 10);
        ctx.fillStyle = COLORS.orange;
        ctx.beginPath();
        ctx.arc(px, py, TILE, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
      if (!canSee) return;
      const frameIdx = this.animTime * 4 % 8 | 0;
      const img = sheets.flarefish[frameIdx];
      if (img) {
        ctx.save();
        const angle = pred.dir * (Math.PI / 2);
        ctx.translate(px, py);
        ctx.rotate(angle);
        ctx.drawImage(img, -TILE / 2, -TILE / 2, TILE, TILE);
        ctx.restore();
      } else {
        ctx.fillStyle = COLORS.flarefish;
        ctx.beginPath();
        ctx.arc(px, py, TILE / 2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  renderDrifters(ctx: CanvasRenderingContext2D): void {
    for (const dr of this.drifters) {
      const px = MAZE_X + dr.tileC * TILE + TILE / 2;
      const py = MAZE_Y + dr.tileR * TILE + TILE / 2;
      const inVision = this.isTileInVision(dr.tileR, dr.tileC);
      if (!inVision) continue;

      const playerLit = this.isPlayerLit(dr.tileR, dr.tileC);
      ctx.globalAlpha = 0.7;
      ctx.fillStyle = COLORS.drifter;
      ctx.beginPath();
      ctx.arc(px, py, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;

      if (playerLit) {
        const frameImg = drifterFrames[dr.frame % drifterFrames.length];
        if (frameImg) {
          ctx.save();
          const angle = dr.dir * (Math.PI / 2);
          ctx.translate(px, py);
          ctx.rotate(angle);
          ctx.drawImage(frameImg, -TILE / 2, -TILE / 2, TILE, TILE);
          ctx.restore();
        }
      }
    }
  }

  renderDetectionAlerts(ctx: CanvasRenderingContext2D): void {
    for (const alert of this.detectionAlerts) {
      const progress = alert.elapsed / DETECTION_ALERT_DURATION;
      const alpha = progress < 0.3 ? progress / 0.3 : 1 - (progress - 0.3) / 0.7;
      ctx.globalAlpha = alpha * 0.8;
      ctx.fillStyle = alert.color;
      ctx.beginPath();
      ctx.arc(alert.x, alert.y, TILE * 0.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
  }

  renderHUD(ctx: CanvasRenderingContext2D): void {
    ctx.fillStyle = COLORS.primary;
    ctx.font = "18px monospace";
    ctx.textAlign = "left";
    ctx.fillText(`SCORE: ${this.score}`, 20, 36);

    ctx.textAlign = "right";
    ctx.fillText("KINDLE", STAGE_W - 20, 36);

    for (let i = 0; i < this.lives; i++) {
      const x = 20 + i * 28;
      const y = STAGE_H - 20;
      ctx.fillStyle = COLORS.player;
      ctx.beginPath();
      ctx.arc(x, y, 8, 0, Math.PI * 2);
      ctx.fill();
    }

    const gaugeX = STAGE_W / 2 - 80;
    const gaugeY = STAGE_H - 24;
    const sw = 50;
    ctx.fillStyle = COLORS.secondary;
    ctx.fillRect(gaugeX, gaugeY, sw, 8);
    const sonarPct = Math.max(0, 1 - this.sonarCooldown / SONAR_COOLDOWN);
    ctx.fillStyle = COLORS.sonar;
    ctx.fillRect(gaugeX, gaugeY, sw * sonarPct, 8);
    ctx.strokeStyle = COLORS.secondary;
    ctx.strokeRect(gaugeX, gaugeY, sw, 8);

    const inkGX = gaugeX + sw + 12;
    ctx.fillStyle = COLORS.secondary;
    ctx.fillRect(inkGX, gaugeY, sw, 8);
    const inkPct = Math.max(0, 1 - this.inkCooldown / INK_COOLDOWN);
    ctx.fillStyle = COLORS.ink;
    ctx.fillRect(inkGX, gaugeY, sw * inkPct, 8);
    ctx.strokeStyle = COLORS.secondary;
    ctx.strokeRect(inkGX, gaugeY, sw, 8);

    ctx.textAlign = "right";
    ctx.fillStyle = COLORS.primary;
    ctx.font = "16px monospace";
    const depthLabel = `DEPTH ${this.depth}`;
    ctx.fillText(depthLabel, STAGE_W - 160, STAGE_H - 12);
  }

  renderDiveCountdown(ctx: CanvasRenderingContext2D): void {
    ctx.fillStyle = "rgba(0,0,0,0.5)";
    ctx.fillRect(0, 0, STAGE_W, STAGE_H);
    ctx.fillStyle = COLORS.primary;
    ctx.font = "bold 64px monospace";
    ctx.textAlign = "center";
    ctx.fillText("DIVE", STAGE_W / 2, STAGE_H / 2);
    ctx.font = "18px monospace";
    ctx.fillText(`Trench Depth ${this.depth}`, STAGE_W / 2, STAGE_H / 2 + 40);
  }

  renderTrenchCleared(ctx: CanvasRenderingContext2D): void {
    ctx.fillStyle = "rgba(0,0,0,0.5)";
    ctx.fillRect(0, 0, STAGE_W, STAGE_H);
    ctx.fillStyle = COLORS.plankton;
    ctx.font = "bold 48px monospace";
    ctx.textAlign = "center";
    ctx.fillText("TRENCH CLEARED", STAGE_W / 2, STAGE_H / 2 - 10);
    ctx.font = "20px monospace";
    ctx.fillStyle = COLORS.primary;
    ctx.fillText(`Descent to depth ${this.depth + 1}...`, STAGE_W / 2, STAGE_H / 2 + 40);
  }

  renderTitle(ctx: CanvasRenderingContext2D): void {
    ctx.fillStyle = COLORS.fog;
    ctx.fillRect(0, 0, STAGE_W, STAGE_H);

    ctx.fillStyle = COLORS.player;
    ctx.font = "bold 72px monospace";
    ctx.textAlign = "center";
    ctx.fillText("F A T H O M", STAGE_W / 2, 200);

    ctx.font = "20px monospace";
    const items = ["DIVE", "HOW TO PLAY"];
    for (let i = 0; i < items.length; i++) {
      const y = 340 + i * 50;
      if (this.menuSel === i) {
        ctx.fillStyle = COLORS.sonar;
        ctx.fillText("> " + items[i], STAGE_W / 2, y);
      } else {
        ctx.fillStyle = COLORS.secondary;
        ctx.fillText(items[i], STAGE_W / 2, y);
      }
    }
  }

  renderHowToPlay(ctx: CanvasRenderingContext2D): void {
    ctx.fillStyle = COLORS.fog;
    ctx.fillRect(0, 0, STAGE_W, STAGE_H);

    ctx.fillStyle = COLORS.primary;
    ctx.font = "bold 28px monospace";
    ctx.textAlign = "center";
    ctx.fillText("HOW TO PLAY", STAGE_W / 2, 80);

    ctx.font = "16px monospace";
    const lines = [
      "",
      "ARROW KEYS / WASD  -  Move the forager",
      "SPACE  -  Sonar pulse (reveals corridors)",
      "SHIFT  -  Ink cloud (blinds predators)",
      "ESC / P  -  Pause",
      "",
      "Eat plankton to brighten your light.",
      "Find all plankton to clear the trench.",
      "",
      "Beware the predators of the deep:",
      "  " + COLORS.lanternjaw + " LANTERNJAW  " + COLORS.primary + "- hunts by light",
      "  " + COLORS.gloamfin + " GLOAMFIN    " + COLORS.primary + "- hunts by sonar",
      "  " + COLORS.flarefish + " FLAREFISH   " + COLORS.primary + "- flashes to find you",
      "",
      "Press any key to return...",
    ];

    ctx.fillStyle = COLORS.secondary;
    let ly = 120;
    for (const line of lines) {
      if (line.startsWith("  ")) {
        const parts = line.split("  ");
        let lx = STAGE_W / 2 - 200;
        let i = 0;
        for (const part of parts) {
          if (!part) { i++; continue; }
          ctx.textAlign = "left";
          if (i === 1) ctx.fillStyle = parts[1] || COLORS.secondary;
          else ctx.fillStyle = COLORS.secondary;
          ctx.fillText(part, lx, ly);
          lx += ctx.measureText(part).width;
          i++;
        }
        ly += 24;
      } else {
        ctx.textAlign = "center";
        ctx.fillText(line, STAGE_W / 2, ly);
        ly += 24;
      }
    }
  }

  renderPauseMenu(ctx: CanvasRenderingContext2D): void {
    ctx.fillStyle = "rgba(0,0,0,0.6)";
    ctx.fillRect(0, 0, STAGE_W, STAGE_H);

    ctx.fillStyle = COLORS.primary;
    ctx.font = "bold 36px monospace";
    ctx.textAlign = "center";
    ctx.fillText("PAUSED", STAGE_W / 2, 260);

    ctx.font = "20px monospace";
    const items = ["Resume", "Restart", "Quit to Menu"];
    for (let i = 0; i < items.length; i++) {
      const y = 340 + i * 40;
      if (this.menuSel === i) {
        ctx.fillStyle = COLORS.sonar;
        ctx.fillText("> " + items[i], STAGE_W / 2, y);
      } else {
        ctx.fillStyle = COLORS.secondary;
        ctx.fillText(items[i], STAGE_W / 2, y);
      }
    }
  }

  renderGameOver(ctx: CanvasRenderingContext2D): void {
    ctx.fillStyle = COLORS.fog;
    ctx.fillRect(0, 0, STAGE_W, STAGE_H);

    ctx.fillStyle = "#ff4444";
    ctx.font = "bold 56px monospace";
    ctx.textAlign = "center";
    ctx.fillText("GAME OVER", STAGE_W / 2, 200);

    ctx.font = "20px monospace";
    ctx.fillStyle = COLORS.primary;
    ctx.fillText(`Final Score: ${this.score}`, STAGE_W / 2, 280);
    ctx.fillText(`Depth Reached: ${this.depth}`, STAGE_W / 2, 310);

    const items = ["Play Again", "Menu"];
    for (let i = 0; i < items.length; i++) {
      const y = 400 + i * 50;
      if (this.menuSel === i) {
        ctx.fillStyle = COLORS.sonar;
        ctx.fillText("> " + items[i], STAGE_W / 2, y);
      } else {
        ctx.fillStyle = COLORS.secondary;
        ctx.fillText(items[i], STAGE_W / 2, y);
      }
    }
  }
}