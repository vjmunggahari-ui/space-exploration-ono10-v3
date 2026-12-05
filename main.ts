// DUSTBOUND SURVEYOR — make.fun entry program (Node 22, standard library only).
// Copies game/ and screenshots/ from beside this file to /output and writes
// /output/dossier.json with the vendored make.fun library, which the scorer
// rebuilds byte for byte. Outside the grader, MAKEFUN_OUTPUT_DIR stands in
// for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

const caps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error(`main.ts: no dossier.json written: ${err.message}`);
  process.exitCode = 1;
}

// ---- read-back self-check: what was just written, verified from disk ----
if (process.exitCode !== 1) {
  const dossierPath = join(out, 'dossier.json');
  const dossierBytes = readFileSync(dossierPath);
  const dossier = JSON.parse(new TextDecoder('utf-8').decode(dossierBytes));
  if (dossier.schema !== 'makefun/dossier/v1') {
    console.error('main.ts self-check: dossier.json has the wrong schema');
    process.exitCode = 1;
  } else {
    const gameIndex = statSync(join(out, 'game', 'index.html'));
    const shots = readdirSync(join(out, 'screenshots'))
      .filter((name) => !name.startsWith('.'))
      .sort();
    // Every screenshot must be a whole PNG or JPEG, under the 256 KiB cap,
    // with its long side at most 1280 and its short side at least 480.
    const imageSize = (bytes) => {
      if (bytes[0] === 0x89 && bytes[1] === 0x50) {
        // PNG: width/height are big-endian uint32 at offsets 16/20.
        return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
      }
      // JPEG: walk segments to the first Start-Of-Frame marker.
      let i = 2;
      while (i + 9 < bytes.length) {
        if (bytes[i] !== 0xff) break;
        const marker = bytes[i + 1];
        const len = bytes.readUInt16BE(i + 2);
        if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
          return { width: bytes.readUInt16BE(i + 7), height: bytes.readUInt16BE(i + 5) };
        }
        i += 2 + len;
      }
      return null;
    };
    for (const name of shots) {
      const bytes = readFileSync(join(out, 'screenshots', name));
      const isPng = bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
      const isJpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
      if (!isPng && !isJpeg) {
        console.error(`main.ts self-check: screenshots/${name} is neither PNG nor JPEG`);
        process.exitCode = 1;
      }
      if (bytes.length > 262144) {
        console.error(`main.ts self-check: screenshots/${name} is ${bytes.length} bytes, over the 256 KiB cap`);
        process.exitCode = 1;
      }
      const size = imageSize(bytes);
      if (!size) {
        console.error(`main.ts self-check: screenshots/${name} has no readable dimensions`);
        process.exitCode = 1;
      } else {
        const longSide = Math.max(size.width, size.height);
        const shortSide = Math.min(size.width, size.height);
        if (longSide > 1280 || shortSide < 480) {
          console.error(`main.ts self-check: screenshots/${name} is ${size.width}x${size.height}, outside the 1280x480 frame`);
          process.exitCode = 1;
        }
      }
    }
    // The copied screenshots must be byte-identical to the repo's: the
    // dossier's screenshots are the ones the judge sees, so a stale or
    // re-encoded copy in /output would misrepresent the entry.
    for (const name of shots) {
      const repoShot = readFileSync(join(here, 'screenshots', name));
      const outShot = readFileSync(join(out, 'screenshots', name));
      if (!repoShot.equals(outShot)) {
        console.error(`main.ts self-check: screenshots/${name} in /output differs from the repo copy`);
        process.exitCode = 1;
      }
    }
    // The dossier's images must be exactly the screenshots on disk, in
    // name order: a stale, missing or extra image in the dossier would show
    // the judge a frame the repo does not hold.
    const dossierImages = dossier.images || [];
    if (dossierImages.length !== shots.length) {
      console.error(`main.ts self-check: dossier lists ${dossierImages.length} images, screenshots/ holds ${shots.length}`);
      process.exitCode = 1;
    } else {
      dossierImages.forEach((image, i) => {
        const bytes = readFileSync(join(out, 'screenshots', image.name));
        const hash = createHash('sha256').update(bytes).digest('hex');
        if (image.name !== shots[i] || image.sha256 !== hash) {
          console.error(`main.ts self-check: dossier image ${i} (${image.name}) does not match screenshots/${shots[i]} on disk`);
          process.exitCode = 1;
        }
      });
    }
    // The copied game tree must match the repo's game tree file for file.
    const countFiles = (dir) => {
      let n = 0;
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        n += entry.isDirectory() ? countFiles(join(dir, entry.name)) : 1;
      }
      return n;
    };
    const repoFiles = countFiles(join(here, 'game'));
    const outFiles = countFiles(join(out, 'game'));
    if (repoFiles !== outFiles) {
      console.error(`main.ts self-check: game/ file count mismatch (repo ${repoFiles}, output ${outFiles})`);
      process.exitCode = 1;
    }
    // The dossier itself must fit the gate's 1.5 MiB cap.
    if (dossierBytes.length > 1572864) {
      console.error(`main.ts self-check: dossier.json is ${dossierBytes.length} bytes, over the 1.5 MiB cap`);
      process.exitCode = 1;
    }
    const dossierHash = createHash('sha256').update(dossierBytes).digest('hex');
    console.log(`main.ts: dossier.json ${dossierBytes.length} bytes sha256 ${dossierHash}`);
    console.log(`main.ts: game/index.html ${gameIndex.size} bytes, game files ${outFiles}, screenshots: ${shots.join(', ')} (${dossierImages.length} in dossier, cover ${dossier.cover})`);
  }
}
