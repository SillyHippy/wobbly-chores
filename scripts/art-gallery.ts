/* Art gallery — renders every species (and selected stages) to a contact sheet.
   Usage: cd client && bun ../scripts/art-gallery.ts [outDir] [--stages]
   Writes gallery.html next to outDir; screenshot with scripts/art-shot.cjs. */
import { writeFileSync, mkdirSync } from 'fs';
import { composePet } from '../client/src/pet/compose';
import { ALL_SPECIES } from '../client/src/pet/creatures';

const outDir = process.argv[2] ?? '/home/workspace/kids-chore-chart-fleet/reports/screens-art';
const withStages = process.argv.includes('--stages');
mkdirSync(outDir, { recursive: true });

const groups: { title: string; slugs: string[] }[] = [
  { title: 'Starters', slugs: ALL_SPECIES.filter((s) => s.family === 'starter').map((s) => s.slug) },
  { title: 'Wave 2', slugs: ['duck', 'goat', 'puffin', 'toucan', 'fennec', 'scorpion', 'narwhal', 'unicorn'] },
];

const cell = (slug: string, stage: 'baby' | 'teen' | 'adult' | 'elite', size = 300): string => {
  const svg = composePet({ speciesSlug: slug, stage, uid: `${slug}-${stage}`, mood: 'idle', showHouse: false }).svg;
  return `<figure><div class="art" style="width:${size}px;height:${size}px">${svg}</div><figcaption>${slug} · ${stage}</figcaption></figure>`;
};

const sections = groups
  .filter((g) => g.slugs.length)
  .map((g) => {
    const cells = g.slugs.flatMap((s) => (withStages ? (['baby', 'adult'] as const).map((st) => cell(s, st)) : [cell(s, 'adult')]));
    return `<h2>${g.title}</h2><div class="grid">${cells.join('')}</div>`;
  })
  .join('');

writeFileSync(
  `${outDir}/gallery.html`,
  `<!doctype html><html><head><meta charset="utf-8"><title>Pet art gallery</title><style>
body{margin:0;padding:20px;background:#FFF7F0;font-family:system-ui,sans-serif;color:#241533}
h2{font-size:16px;margin:18px 4px 8px;opacity:.7;text-transform:uppercase;letter-spacing:.08em}
.grid{display:grid;grid-template-columns:repeat(5,300px);gap:14px}
figure{margin:0;background:#fff;border-radius:20px;padding:6px;box-shadow:0 4px 14px rgba(36,21,51,.10);text-align:center}
.art{width:300px;height:300px}.art svg{width:100%;height:100%;display:block}
figcaption{font-size:12px;padding:4px;color:#7a6b83}
</style></head><body>${sections}</body></html>`
);
console.log('wrote', `${outDir}/gallery.html`);
