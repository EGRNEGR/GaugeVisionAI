/** Build the offline site and Tilda Vibe snippets from the same public journal. No dependencies or network. */
import { createHash } from 'node:crypto';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..', '..');
const source = join(root, 'site', 'v6');
const out = join(here, 'dist');
const cap = 33 * 1024;
const sha = data => createHash('sha256').update(data).digest('hex');
const read = file => readFile(join(source, file), 'utf8');
const put = async (file, content) => {
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, content);
};

const args = process.argv.slice(2);
let base;
if (args.length) {
  if (args.length !== 2 || args[0] !== '--assets-base') throw new Error('Usage: node build.mjs [--assets-base https://example.com/gaugevision/assets/]');
  base = new URL(args[1]);
  if (base.protocol !== 'https:' || base.username || base.password || base.search || base.hash || !base.pathname.endsWith('/')) {
    throw new Error('--assets-base must be an HTTPS directory ending in /');
  }
}

const proofPaths = {
  panel: 'assets/img/hmi-panel-30.webp',
  ignition: 'assets/img/ignition-30.webp'
};
const known = {
  fonts: 'https://cdn.jsdelivr.net/gh/EGRNEGR/GaugeVisionAI@c12b2a9/site/v5/assets/fonts/',
  panel: 'https://static.tildacdn.com/tila3439-3865-4237-b266-663538666332/hmi-panel.jpg',
  ignition: 'https://static.tildacdn.com/tila6337-6638-4332-b730-313734613533/scada-perspective.jpg',
  icon: 'https://static.tildacdn.com/tila6163-3130-4138-a363-623436323738/favicon.svg'
};
const cdn = 'https://static.tildacdn.com/';
const mediaCdn = 'https://cdn.jsdelivr.net/gh/EGRNEGR/GaugeVisionAI@c12b2a9/site/v5/assets/video/';
const publicScenes = {
  'shift-before.jpg': cdn + 'tila3262-6464-4261-b833-306634363339/shift-before.jpg',
  'shift-after.jpg': cdn + 'tila6461-3464-4163-b633-396133623335/shift-after.jpg',
  'shift.scrub.mp4': mediaCdn + 'shift.scrub.mp4',
  'shift.scrub-m.mp4': mediaCdn + 'shift.scrub-m.mp4',
  'mg-01.jpg': cdn + 'tila6663-3337-4230-b661-363936343266/mg-01.jpg',
  'mg-02.jpg': cdn + 'tila6663-6664-4738-a538-353764343331/mg-02.jpg',
  'mg-04.jpg': cdn + 'tila6139-6432-4964-a566-386563626239/mg-04.jpg',
  'mg-08.jpg': cdn + 'tila6134-3236-4634-b861-363936343266/mg-08.jpg',
  'mg-16.jpg': cdn + 'tila6336-3461-4666-b538-346437623738/mg-16.jpg',
  'hmi-dispatch.jpg': cdn + 'tila3533-6532-4865-b964-376231613964/hmi-dispatch.jpg',
  'hmi-spec.jpg': cdn + 'tila6332-3238-4639-a661-336430396537/hmi-spec.jpg',
  'v1-dashboard.jpg': cdn + 'tila6638-3335-4238-b561-663036346535/v1-dashboard.jpg',
  'v2-monitor.jpg': cdn + 'tila3739-6435-4335-a432-653735383230/v2-monitor.jpg',
  'v3-monitor.jpg': cdn + 'tila3133-3165-4463-a133-336235323462/v3-monitor.jpg'
};
const sceneDir = 'assets/showcase-30/';
const sceneFiles = Object.keys(publicScenes).map(name => sceneDir + name);
const [html, rawFonts, stylesheet, notebookStyles, scenesStyles, model, optimizer, runtime, scenes, card] = await Promise.all([
  read('index.html'), read('css/fonts.css'), read('css/landing-30.css'), read('css/landing-30-notebook.css'),
  read('css/landing-30-scenes.css'), read('js/landing-30-data.js'), read('js/optimizer-core.js'),
  read('js/landing-30.js'), read('js/landing-30-scenes.js'), read('pilot-30.md')
]);
const fonts = rawFonts.replace(/@font-face\s*\{[^}]+\}/g, rule =>
  /font-style:\s*italic|greek\.woff2/.test(rule) ? '' : rule
).replace(/\/\*[\s\S]*?\*\//g, '').trim();
const fontFiles = [...fonts.matchAll(/assets\/fonts\/([\w-]+\.woff2)/g)].map(([, file]) => 'assets/fonts/' + file);
const offlineFonts = (await Promise.all(fontFiles.map(async file => [
  '../' + file, 'data:font/woff2;base64,' + (await readFile(join(source, file))).toString('base64')
]))).reduce((css, [file, data]) => css.replaceAll(file, data), fonts);
const iconPath = 'assets/img/favicon.svg';
const assets = [...fontFiles, ...Object.values(proofPaths), ...sceneFiles, iconPath];
const web = join(out, 'web');
const tilda = join(out, 'tilda');
const webPage = html.replace(' data-legacy-showcase="executive-31.html"', '');
const localPage = embedDownload(webPage
  .replace(/  <link rel="preload"[^\n]*\n/, '')
  .replace('href="css/fonts.css"', 'href="css/fonts-offline.css"'));

async function copy(relativeName, to) {
  const dest = join(to, relativeName);
  await mkdir(dirname(dest), { recursive: true });
  await copyFile(join(source, relativeName), dest);
}

await Promise.all([
  ...[...assets, 'css/landing-30.css', 'css/landing-30-notebook.css', 'js/landing-30-data.js',
    'css/landing-30-scenes.css', 'js/optimizer-core.js', 'js/landing-30.js',
    'js/landing-30-scenes.js', 'pilot-30.md'].map(name => copy(name, web)),
  ...assets.map(name => copy(name, tilda)),
  put(join(web, 'index.html'), webPage),
  put(join(web, 'offline.html'), localPage),
  put(join(web, 'css', 'fonts.css'), fonts + '\n'),
  put(join(web, 'css', 'fonts-offline.css'), offlineFonts + '\n')
]);

const fontLicenses = ['Bad-Script', 'Martian-Mono', 'Sofia-Sans-Extra-Condensed', 'Sofia-Sans'];
await Promise.all([web, tilda].flatMap(dir => fontLicenses.map(name => {
  const filename = name + '-OFL.txt';
  return readFile(join(root, 'docs', 'licenses', filename)).then(data => put(join(dir, 'licenses', filename), data));
})));

function compactBody(page) {
  const body = page.match(/<body[^>]*>\s*([\s\S]*?)\s*<\/body>/i);
  if (!body) throw new Error('Public markup is missing a body');
  return body[1].split(/\r?\n/).map(line => line.trim())
    .filter(line => !line.startsWith('<script defer src="js/')).join('\n');
}

function head(assetUrl, fontUrl) {
  const declarations = fonts.replaceAll('../assets/fonts/', fontUrl);
  return [
    '<meta name="theme-color" content="#ebede5">',
    '<link rel="icon" href="' + assetUrl + '" type="image/svg+xml">',
    '<link rel="preload" href="' + fontUrl + 'sofia-xcond-cyrillic.woff2" as="font" type="font/woff2" crossorigin>',
    '<style>\n' + declarations + '\n</style>'
  ].join('\n') + '\n';
}

function embedDownload(markup) {
  return markup.replace('href="pilot-30.md" data-pilot-brief download',
    'href="data:text/markdown;charset=utf-8;base64,' + Buffer.from(card).toString('base64') + '" data-pilot-brief download="gaugevision-pilot-30.md"');
}

function body(assetUrls) {
  let markup = compactBody(html);
  for (const [key, file] of Object.entries(proofPaths)) markup = markup.replaceAll(file, assetUrls[key]);
  for (const [name, url] of Object.entries(assetUrls.scenes || {})) markup = markup.replaceAll(sceneDir + name, url);
  return embedDownload(markup);
}

function inlineScript(text) {
  if (/<\/script/i.test(text)) throw new Error('Script contains a closing HTML script tag');
  return '<script>\n' + text.trim() + '\n</script>';
}

function blocks(assetUrls) {
  const inserts = new Map();
  const page = body(assetUrls).replace(
    /<!-- gv-insert:(\w+) -->\s*([\s\S]*?)\s*<!-- \/gv-insert:\1 -->/g,
    (_, name, markup) => {
      inserts.set(name, '<template data-gv-insert="' + name + '">\n' + markup + '\n</template>');
      return '';
    }
  );
  const groups = [['cover', 'notebook', 'dial'], ['rail', 'film', 'shield', 'archive', 'queue', 'integration']];
  const names = groups.flat();
  if (inserts.size !== names.length || names.some(name => !inserts.has(name))) throw new Error('Missing journal or scene inserts');
  const templates = i => groups[i].map(name => inserts.get(name)).join('\n');
  return [
    ['01-style.html', '<style>\n' + stylesheet.trim() + '\n</style>'],
    ['02-model.html', inlineScript(model + '\n' + optimizer)],
    ['03-appendices.html', '<style>\n' + notebookStyles.trim() + '\n</style>\n' + templates(0)],
    ['03-scenes.html', '<style>\n' + scenesStyles.trim() + '\n</style>\n' + templates(1)],
    ['03-journal.html', page],
    ['04-runtime.html', inlineScript(runtime)],
    ['05-scenes-runtime.html', inlineScript(scenes)]
  ];
}

const deployed = base ? {
  fonts: new URL('fonts/', base).href,
  icon: new URL('img/favicon.svg', base).href,
  panel: new URL('img/hmi-panel-30.webp', base).href,
  ignition: new URL('img/ignition-30.webp', base).href,
  scenes: Object.fromEntries(Object.keys(publicScenes).map(name => [name, new URL('showcase-30/' + name, base).href]))
} : { ...known, scenes: publicScenes };
const publishedBlocks = blocks(deployed);
const deployedHead = head(deployed.icon, deployed.fonts);
const manifest = {
  source: 'site/v6/index.html',
  recordType: 1370,
  maxBytesPerField: cap,
  settings: { animationoff: 'y', margintop: '0px', margintop_res_480: '0px', marginbottom: '0px', marginbottom_res_480: '0px' },
  page: {
    title: 'GaugeVision AI 3.0 — Прибор пишет журнал сам',
    description: 'Показания стрелочных приборов на пульте до плановой замены. Посмотрите журнал и подготовьте пилот.'
  },
  assets: deployed,
  files: [['head.html', deployedHead], ...publishedBlocks.map(([file, value]) => ['blocks/' + file, value])]
    .map(([file, value]) => {
      const bytes = Buffer.byteLength(value);
      if (bytes > cap) throw new Error(file + ' is ' + bytes + ' bytes, over ' + cap);
      if (/\b(?:localhost|127\.0\.0\.1)\b/i.test(value)) throw new Error('Loopback dependency in ' + file);
      return { file, bytes, sha256: sha(value) };
    })
};

await Promise.all([
  put(join(tilda, 'head.html'), deployedHead),
  ...publishedBlocks.map(([name, value]) => put(join(tilda, 'blocks', name), value)),
  put(join(tilda, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n'),
  put(join(tilda, 'pilot-30.md'), card)
]);

const fixtureStyles = `
html,body{margin:0}
.t-records{font-family:Arial,sans-serif}
.t-records a{color:#d15325;text-decoration:none}
.t-rec{margin:0;padding:0}
.t1370 .t-container{width:100%;margin-inline:auto}
#outside-vibe{color:#eb1700;font:14px Arial,sans-serif}
`;
const localAssets = { panel: proofPaths.panel, ignition: proofPaths.ignition };
const localHead = '<meta name="theme-color" content="#ebede5"><link rel="icon" href="' + iconPath + '"><style>\n' + offlineFonts + '\n</style>';
const emulation = (title, snippets, header) => `<!doctype html>
<html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title><style>${fixtureStyles}</style>${header}</head>
<body><div id="allrecords" class="t-records">${snippets.map(([name, value], i) =>
  `<div id="record-${i + 1}" class="t-rec" data-record-type="1370" data-filename="${name}"><div class="t1370"><div class="t-container">${value}</div></div></div>`
).join('\n')}</div><div id="outside-vibe" hidden>CSS isolation sentinel</div></body></html>\n`;
await Promise.all([
  put(join(tilda, 'emulation.html'), emulation('GaugeVision · эмуляция Tilda', blocks(localAssets), localHead)),
  put(join(tilda, 'emulation-cdn.html'), emulation('GaugeVision · эмуляция Tilda с CDN', publishedBlocks, deployedHead))
]);

console.log('Public bundle:', relative(root, web).split(sep).join('/'));
console.log('Tilda package:', relative(root, tilda).split(sep).join('/'));
for (const item of manifest.files) console.log(item.file, item.bytes, 'bytes');
