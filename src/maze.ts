import { COLS, ROWS } from "./config";

export const WALL = 0;
export const OPEN = 1;
export const DEN = 2;

export type MazeCell = typeof WALL | typeof OPEN | typeof DEN;

const HALF = COLS / 2;

function generateFull(): MazeCell[][] {
  // Build the full symmetric maze grid from scratch
  const grid: MazeCell[][] = Array.from({ length: ROWS }, () =>
    Array(COLS).fill(WALL));

  const isDen = (r: number, c: number) =>
    r >= 7 && r <= 9 && c >= 15 && c <= 20;

  // Junction rows and columns (odd indices)
  const jRows = [1, 3, 5, 7, 9, 11, 13, 15];
  const jColsLeft = [1, 3, 5, 7, 9, 11, 13, 15, 17];
  const jCols = [1, 3, 5, 7, 9, 11, 13, 15];

  // Step 1: Open all junctions (odd, odd) on left half
  for (const r of jRows) {
    for (const c of jColsLeft) {
      if (isDen(r, c)) continue;
      grid[r][c] = OPEN;
    }
  }

  // Step 2: Open horizontal corridors between junctions
  for (const r of jRows) {
    for (const c of jCols) {
      const nxt = c + 2;
      // Skip if this segment goes through den
      const mid = c + 1;
      if (isDen(r, mid)) continue;
      grid[r][mid] = OPEN;
    }
  }

  // Step 3: Open vertical corridors between junctions
  for (const c of jColsLeft) {
    for (let i = 0; i < jRows.length - 1; i++) {
      const r1 = jRows[i], r2 = jRows[i + 1];
      const mid = r1 + 1;
      if (isDen(mid, c)) continue;
      grid[mid][c] = OPEN;
    }
  }

  // Step 4: Add bottom row 16 as a horizontal corridor
  for (let c = 1; c < HALF; c++) {
    if (!isDen(16, c)) grid[16][c] = OPEN;
  }
  // And vertical connectors from 15 to 16
  grid[15][16] = OPEN;
  grid[15][17] = OPEN;

  // Step 5: Mirror to right half
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < HALF; c++) {
      grid[r][COLS - 1 - c] = grid[r][c];
    }
  }

  // Step 5: Set up den
  for (let r = 7; r <= 9; r++) {
    for (let c = 15; c <= 20; c++) {
      grid[r][c] = DEN;
    }
  }
  // Den gate
  grid[6][17] = OPEN;
  grid[6][18] = OPEN;
  grid[5][17] = OPEN;
  grid[5][18] = OPEN;

  // Step 6: Wrap tunnel at row 12
  grid[12][0] = OPEN;
  grid[12][35] = OPEN;

  // Step 7: Block some segments to create a winding maze
  // Use deterministic pseudo-random based on row/col parity
  const blockSeed = 137;

  function shouldBlock(row: number, colStart: number, isVertical: boolean): boolean {
    // Pseudo-random but deterministic based on position
    const h = isVertical ? row * 31 + colStart * 17 : row * 23 + colStart * 13;
    return (h + blockSeed) % 7 < 2; // ~28% chance to block
  }

  // Block some horizontal segments (between junctions)
  for (const r of jRows) {
    for (const c of jCols) {
      const mid = c + 1;
      if (grid[r][mid] !== OPEN) continue;
      if (isDen(r, mid)) continue;
      // Don't block if it would create dead ends at junctions
      // Check: blocking this creates dead ends?
      if (shouldBlock(r, c, false)) {
        grid[r][mid] = OPEN; // Keep open, we'll selectively block later
      }
    }
  }

  // Block some vertical segments
  for (const c of jColsLeft) {
    for (let i = 0; i < jRows.length - 1; i++) {
      const r1 = jRows[i], r2 = jRows[i + 1];
      const mid = r1 + 1;
      if (grid[mid][c] !== OPEN) continue;
      if (isDen(mid, c)) continue;
      if (shouldBlock(mid, c, true)) {
        grid[mid][c] = WALL;
      }
    }
  }

  // Re-mirror after modifications
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < HALF; c++) {
      grid[r][COLS - 1 - c] = grid[r][c];
    }
  }

  // Restore den
  for (let r = 7; r <= 9; r++) {
    for (let c = 15; c <= 20; c++) {
      grid[r][c] = DEN;
    }
  }
  grid[6][17] = OPEN;
  grid[6][18] = OPEN;
  grid[5][17] = OPEN;
  grid[5][18] = OPEN;

  // Ensure wrap
  grid[12][0] = OPEN;
  grid[12][35] = OPEN;

  // Final: remove any dead ends by opening up walls
  fixDeadEnds(grid);

  return grid;
}

function fixDeadEnds(grid: MazeCell[][]): void {
  let changed = true;
  while (changed) {
    changed = false;
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        if (grid[r][c] === WALL || grid[r][c] === DEN) continue;
        if (getNeighborCount(grid, r, c) >= 2) continue;

        // Try to open a wall to connect this cell
        for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
          let nr = r + dr, nc = c + dc;
          if (r === 12 && nc < 0) nc = COLS - 1;
          else if (r === 12 && nc >= COLS) nc = 0;
          if (nr < 0 || nr >= ROWS || nc < 0 || nc >= COLS) continue;
          if (grid[nr][nc] === WALL) {
            // Open this wall cell, creating a path
            grid[nr][nc] = OPEN;
            changed = true;
            break;
          }
        }
      }
    }
  }
}

function getNeighborCount(grid: MazeCell[][], r: number, c: number): number {
  let count = 0;
  for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
    let nr = r + dr, nc = c + dc;
    if (r === 12 && nc < 0) nc = COLS - 1;
    else if (r === 12 && nc >= COLS) nc = 0;
    if (nr >= 0 && nr < ROWS && nc >= 0 && nc < COLS && grid[nr][nc] !== WALL) {
      count++;
    }
  }
  return count;
}

export function createMaze(): MazeCell[][] {
  const grid = generateFull();

  // Ensure solid border
  for (let c = 0; c < COLS; c++) {
    grid[0][c] = WALL;
    grid[ROWS - 1][c] = WALL;
  }
  for (let r = 0; r < ROWS; r++) {
    grid[r][0] = WALL;
    grid[r][COLS - 1] = WALL;
  }
  grid[12][0] = OPEN;
  grid[12][35] = OPEN;

  if (!isFullyConnected(grid)) {
    throw new Error("Maze not fully connected");
  }

  const deadEnds = findDeadEnds(grid);
  if (deadEnds.length > 0) {
    throw new Error(`Dead ends: ${deadEnds.map(([r,c]) => `(${r},${c})`).join(", ")}`);
  }

  return grid;
}

function findDeadEnds(grid: MazeCell[][]): [number, number][] {
  const deadEnds: [number, number][] = [];
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      if (grid[r][c] === WALL || grid[r][c] === DEN) continue;
      if (getNeighborCount(grid, r, c) < 2) {
        deadEnds.push([r, c]);
      }
    }
  }
  return deadEnds;
}

function isFullyConnected(grid: MazeCell[][]): boolean {
  const visited = Array.from({ length: ROWS }, () => Array(COLS).fill(false));
  let startR = -1, startC = -1;
  for (let r = 0; r < ROWS && startR < 0; r++)
    for (let c = 0; c < COLS && startR < 0; c++)
      if (grid[r][c] !== WALL) { startR = r; startC = c; }

  if (startR < 0) return false;

  const q: [number, number][] = [[startR, startC]];
  visited[startR][startC] = true;
  while (q.length) {
    const [cr, cc] = q.shift()!;
    for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
      let nr = cr + dr, nc = cc + dc;
      if (cr === 12 && nc < 0) nc = COLS - 1;
      else if (cr === 12 && nc >= COLS) nc = 0;
      if (nr >= 0 && nr < ROWS && nc >= 0 && nc < COLS && grid[nr][nc] !== WALL && !visited[nr][nc]) {
        visited[nr][nc] = true;
        q.push([nr, nc]);
      }
    }
  }

  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++)
      if (grid[r][c] !== WALL && !visited[r][c]) return false;

  return true;
}

export interface MazeMetrics {
  openness: number;
  corridorLength: number;
}

export function computeMetrics(grid: MazeCell[][]): MazeMetrics {
  let totalNeighbors = 0;
  let tileCount = 0;

  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      if (grid[r][c] === WALL || grid[r][c] === DEN) continue;
      totalNeighbors += getNeighborCount(grid, r, c);
      tileCount++;
    }
  }

  const visited = Array.from({ length: ROWS }, () => Array(COLS).fill(false));
  const runLengths: number[] = [];

  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      if (grid[r][c] === WALL || grid[r][c] === DEN || visited[r][c]) continue;
      if (getNeighborCount(grid, r, c) !== 2) continue;

      let len = 0;
      const q: [number, number][] = [[r, c]];
      visited[r][c] = true;
      while (q.length) {
        const [cr, cc] = q.shift()!;
        len++;
        for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
          let nr = cr + dr, nc = cc + dc;
          if (cr === 12 && nc < 0) nc = COLS - 1;
          else if (cr === 12 && nc >= COLS) nc = 0;
          if (nr < 0 || nr >= ROWS || nc < 0 || nc >= COLS) continue;
          if (grid[nr][nc] === WALL || grid[nr][nc] === DEN || visited[nr][nc]) continue;
          if (getNeighborCount(grid, nr, nc) === 2) {
            visited[nr][nc] = true;
            q.push([nr, nc]);
          }
        }
      }
      runLengths.push(len);
    }
  }

  return {
    openness: tileCount > 0 ? totalNeighbors / tileCount : 0,
    corridorLength:
      runLengths.length > 0
        ? runLengths.reduce((a, b) => a + b, 0) / runLengths.length
        : 0,
  };
}