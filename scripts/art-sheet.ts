/* Focused contact sheet — a handful of species at a large size for vision review.
   Usage: cd client && bun ../scripts/art-sheet.ts <outDir> <name> <size> slug[,slug...] */
import { writeFileSync, mkdirSync } from 'fs';
import { composePet } from '../client/src/pet/compose';

const outDir = process.argv[2] ?? '/home/workspace/kids-chore-chart-fleet/reports/screens-art';
const name = process.argv[3] ?? 'sheet';
const size = Number(process.argv[4] ?? 420);
const slugs = (process.argv[5] ?? 'capybara,axolotl,scorpion,narwhal,puffin,unicorn').split(',');
mkdirSync(outDir, { recursive: true });

const cells = slugs
  .map((slug) => {
    const svg = composePet({ speciesSlug: slug, stage: 'adult', uid: `sheet-${slug}`, showHouse: false }).svg;
    return `<figure><div class="art" style="width:${size}px;height:${size}px">${svg}</div><figcaption>${slug}</figcaption></figure>`;
  })
  .join('');

writeFileSync(
  `${outDir}/${name}.html`,
  `<!doctype html><html><head><meta charset="utf-8"><title>${name}</title><style>
body{margin:0;padding:16px;background:#FFF3E8;font-family:system-ui,sans-serif;color:#241533}
.grid{display:grid;grid-template-columns:repeat(3,${size}px);gap:12px}
figure{margin:0;background:#fff;border-radius:18px;padding:4px;box-shadow:0 4px 14px rgba(36,21,51,.10);text-align:center}
.art{width:${size}px;height:${size}px}.art svg{width:100%;height:100%;display:block}
figcaption{font-size:13px;padding:4px;color:#7a6b83}
</style></head><body><div class="grid">${cells}</div></body></html>`
);
console.log('wrote', `${outDir}/${name}.html`);
