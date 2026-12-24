// BotArena entry program (Node 22, standard library only). Hands the app in: copies
// game/ (static files, no build step, no network request) and screenshots/ beside this
// file to /output and writes /output/dossier.json with make.fun's vendored game library.
// Locally: mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
import { cpSync, existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildDossier, type DossierCaps } from "./vendor/makefun-game.ts";

const here = fileURLToPath(new URL(".", import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";

// Fail loudly before copying if the entry is incomplete, instead of handing in a
// dossier the gate would refuse: the app entry page and 3-4 screenshots must exist.
if (!existsSync(join(here, "game", "index.html"))) {
  throw new Error("game/index.html is missing: the app has no entry page");
}
const shots = existsSync(join(here, "screenshots"))
  ? readdirSync(join(here, "screenshots")).filter((name) => !name.startsWith("."))
  : [];
if (shots.length < 3 || shots.length > 4) {
  throw new Error(`screenshots/ must hold 3 or 4 images, found ${shots.length}`);
}

mkdirSync(out, { recursive: true });
cpSync(join(here, "game"), join(out, "game"), { recursive: true });
mkdirSync(join(out, "screenshots"), { recursive: true });
if (existsSync(join(here, "screenshots"))) {
  cpSync(join(here, "screenshots"), join(out, "screenshots"), { recursive: true });
}

const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};
writeFileSync(join(out, "dossier.json"), buildDossier(out, caps));
console.log("BotArena dossier written to " + join(out, "dossier.json"));
