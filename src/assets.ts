const assetModules = import.meta.glob<{ default: string }>(
  "../assets/**/*.png",
  { eager: true, query: "?url" }
);

type SheetName =
  | "glimmerfin"
  | "lanternjaw"
  | "gloamfin"
  | "flarefish"
  | "flare-bloom"
  | "trench-walls";

export const sheets: Record<SheetName, HTMLImageElement[]> = {
  glimmerfin: [],
  lanternjaw: [],
  gloamfin: [],
  flarefish: [],
  "flare-bloom": [],
  "trench-walls": [],
};

// Also handle drifter - uses lanternjaw frames 8-15
export const drifterFrames: HTMLImageElement[] = [];

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

function getSheetName(path: string): SheetName | null {
  for (const name of Object.keys(sheets) as SheetName[]) {
    if (path.includes(`/assets/${name}/`)) return name;
  }
  return null;
}

function getFrameIndex(path: string): number {
  const match = path.match(/\/(\d+)\.png$/);
  return match ? parseInt(match[1]) : -1;
}

export async function loadAssets(): Promise<void> {
  const promises: Promise<void>[] = [];

  for (const [path, module] of Object.entries(assetModules)) {
    const sheetName = getSheetName(path);
    const frameIdx = getFrameIndex(path);

    if (sheetName && frameIdx >= 0) {
      promises.push(
        loadImage(module.default).then((img) => {
          const arr = sheets[sheetName];
          arr[frameIdx] = img;
        })
      );
    }
  }

  await Promise.all(promises);

  // Set up drifter frames from lanternjaw disguise frames (8-15)
  for (let i = 0; i < 8; i++) {
    drifterFrames[i] = sheets.lanternjaw[8 + i];
  }
}