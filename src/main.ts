import { STAGE_W, STAGE_H } from "./config";
import { Game } from "./game";
import { loadAssets } from "./assets";
import { ensureAudioContext, toggleMute } from "./audio";

const canvas = document.getElementById("game") as HTMLCanvasElement;
let game: Game;

function resize(): void {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const scale = Math.min(w / STAGE_W, h / STAGE_H);
  canvas.width = w * devicePixelRatio;
  canvas.height = h * devicePixelRatio;
  canvas.style.width = w + "px";
  canvas.style.height = h + "px";
}

window.addEventListener("resize", resize);

function handleKey(e: KeyboardEvent, down: boolean): void {
  if (e.key === "m" || e.key === "M") {
    if (down) toggleMute();
    return;
  }
  if (down) {
    game?.handleKeyDown(e.key);
  } else {
    game?.handleKeyUp(e.key);
  }
  if (e.key === " " || e.key.startsWith("Arrow")) {
    e.preventDefault();
  }
}

window.addEventListener("keydown", (e) => {
  ensureAudioContext();
  handleKey(e, true);
});
window.addEventListener("keyup", (e) => handleKey(e, false));

async function start(): Promise<void> {
  await loadAssets();
  resize();
  game = new Game(canvas);
  (window as any).__game = game;
  gameLoop();
}

let lastTime = 0;
const FIXED_DT = 1 / 120;
let accumulator = 0;

function gameLoop(time: number = 0): void {
  requestAnimationFrame(gameLoop);

  const frameDt = Math.min((time - lastTime) / 1000, 0.05);
  lastTime = time;
  accumulator += frameDt;

  while (accumulator >= FIXED_DT) {
    game?.update();
    accumulator -= FIXED_DT;
  }

  resize();
  const scale = Math.min(window.innerWidth / STAGE_W, window.innerHeight / STAGE_H);
  const offsetX = (window.innerWidth / scale - STAGE_W) / 2;
  const offsetY = (window.innerHeight / scale - STAGE_H) / 2;
  canvas.width = window.innerWidth * devicePixelRatio;
  canvas.height = window.innerHeight * devicePixelRatio;

  const ctx = canvas.getContext("2d")!;
  ctx.imageSmoothingEnabled = false;
  ctx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
  ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
  ctx.fillStyle = "#03060c";
  ctx.fillRect(0, 0, window.innerWidth, window.innerHeight);
  game?.render(ctx, scale, offsetX, offsetY);
}

start().catch(console.error);