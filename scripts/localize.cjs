const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const site = 'https://winbittorrent.github.io/';
const languages = [
  { lang: 'ru', name: 'Русский', short: 'RU', directory: '', locale: 'ru_RU' },
  { lang: 'en', name: 'English', short: 'EN', directory: 'en/', locale: 'en_US' },
  { lang: 'es', name: 'Español', short: 'ES', directory: 'es/', locale: 'es_ES' },
  { lang: 'de', name: 'Deutsch', short: 'DE', directory: 'de/', locale: 'de_DE' },
  { lang: 'pt-BR', name: 'Português (Brasil)', short: 'PT-BR', directory: 'pt-br/', locale: 'pt_BR' },
];
const pages = [
  { file: 'index.html', slug: '', key: 'home' },
  { file: 'donate.html', slug: 'donate.html', key: 'donate' },
  { file: '404.html', slug: '404.html', key: 'error' },
];
const read = file => fs.readFileSync(path.join(root, file), 'utf8').replace(/\r\n/g, '\n');
const checkOnly = process.argv.includes('--check');
const xmlEscape = value => value.replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[char]);
const sandbox = { window: {} };
vm.runInNewContext(read('assets/js/i18n.js'), sandbox);
const dictionaries = sandbox.window.I18N;

function save(file, content) {
  const target = path.join(root, file);
  if (fs.existsSync(target) && read(file) === content) return;
  if (checkOnly) {
    console.error(`${file} is outdated. Run node scripts/localize.cjs`);
    process.exitCode = 1;
    return;
  }
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, content);
}

function fillBlock(html, name, lines) {
  const marker = new RegExp(`^( +)<!-- ${name}:start -->\n[\\s\\S]*?^ +<!-- ${name}:end -->`, 'm');
  if (!marker.test(html)) throw new Error(`Missing ${name} block`);
  return html.replace(marker, (_, indent) => [
    `<!-- ${name}:start -->`, ...lines, `<!-- ${name}:end -->`,
  ].map(line => indent + line).join('\n'));
}

function urlFor(language, page) {
  return site + language.directory + page.slug;
}

function metadata(language, page, translate) {
  const title = xmlEscape(translate(`meta.${page.key}.title`));
  if (page.key === 'error') return [`<title>${title}</title>`];

  const description = xmlEscape(translate(`meta.${page.key}.description`));
  const url = urlFor(language, page);
  return [
    `<title>${title}</title>`,
    `<meta name="description" content="${description}" />`,
    `<link rel="canonical" href="${url}" />`,
    ...languages.map(other => `<link rel="alternate" hreflang="${other.lang}" href="${urlFor(other, page)}" />`),
    `<link rel="alternate" hreflang="x-default" href="${urlFor(languages[0], page)}" />`,
    '<meta property="og:type" content="website" />',
    '<meta property="og:site_name" content="WinBitTorrent" />',
    `<meta property="og:locale" content="${language.locale}" />`,
    `<meta property="og:title" content="${title}" />`,
    `<meta property="og:description" content="${description}" />`,
    `<meta property="og:url" content="${url}" />`,
    `<meta property="og:image" content="${site}assets/img/screenshot-dark.png" />`,
    `<meta property="og:image:alt" content="${xmlEscape(translate('shots.alt.dark'))}" />`,
  ];
}

function languageMenu(language, page, translate) {
  const destination = page.key === 'error' ? pages[0] : page;
  return [
    '<details class="language-picker">',
    `  <summary aria-label="${xmlEscape(translate('nav.language'))} — ${xmlEscape(language.name)}">${language.short}</summary>`,
    '  <ul>',
    ...languages.map(other => {
      const prefix = other === language ? '' : (language.directory ? '../' : '') + other.directory;
      const href = prefix + destination.slug || './';
      const selected = other === language && page.key !== 'error' ? ' aria-current="page"' : '';
      return `    <li><a href="${href}" data-local-href="${prefix + destination.file}" lang="${other.lang}" hreflang="${other.lang}"${selected}>${xmlEscape(other.name)}</a></li>`;
    }),
    '  </ul>',
    '</details>',
  ];
}

function render(template, language, page) {
  const version = template.match(/data-fallback-version="([^"]+)"/)?.[1];
  const translate = key => {
    const value = dictionaries[language.lang]?.[key];
    if (!value) throw new Error(`Missing translation ${language.lang}.${key}`);
    return version ? value.replace('{version}', version) : value;
  };
  let html = template.replace(/(<html lang=")[^"]+/, `$1${language.lang}`);
  html = html.replace(/<([\w-]+)\b([^<>]*?\bdata-i18n="([^"]+)"[^<>]*)>([^<]*)<\/\1>/g,
    (_, tag, attrs, key) => `<${tag}${attrs}>${xmlEscape(translate(key))}</${tag}>`);
  html = html.replace(/(data-i18n-(aria|alt)="([^"]+)" )(aria-label|alt)="[^"]*"/g,
    (_, attributes, type, key, property) => `${attributes}${property}="${xmlEscape(translate(key))}"`);
  if (language.directory) html = html.replace(/\b(src|href)="assets\//g, '$1="../assets/');
  html = fillBlock(html, 'seo', metadata(language, page, translate));
  return fillBlock(html, 'languages', languageMenu(language, page, translate));
}

for (const page of pages) {
  const source = read(page.file);
  for (const language of page.key === 'error' ? [languages[0]] : languages) {
    const output = render(source, language, page);
    const notice = '<!-- Generated by node scripts/localize.cjs. Edit the root HTML and assets/js/i18n.js. -->\n';
    save(language.directory + page.file, language.directory ? notice + output : output);
  }
}

const urls = languages.flatMap(language => pages.filter(page => page.key !== 'error').map(page => urlFor(language, page)));
save('sitemap.xml', [
  '<?xml version="1.0" encoding="UTF-8"?>',
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
  ...urls.map(url => `  <url><loc>${xmlEscape(url)}</loc></url>`),
  '</urlset>',
  '',
].join('\n'));
save('robots.txt', `User-agent: *\nAllow: /\n\nSitemap: ${site}sitemap.xml\n`);
