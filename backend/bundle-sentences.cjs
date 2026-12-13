// Keep the HTML entry points usable on existing local servers and as static pages.
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');

for (const [file, scripts] of [
 ['index.html', ['sentence-engine.js']],
 ['پنل مدیریت پوسترساز.html', ['sentence-engine.js', 'sentence-editor.js']],
]) {
 const target = path.join(root, file);
 const original = fs.readFileSync(target, 'utf8');
 let html = original;
 for (const script of scripts) {
  const marker = '<script data-postersaz-bundle="' + script + '">';
  const link = '<script src="' + script + '"></script>';
  const body = fs.readFileSync(path.join(root, script), 'utf8').trimEnd().replace(/<\/script/gi, '<\\/script');
  const inline = marker + '\n' + body + '\n</script>';
  if (html.includes(link)) html = html.replace(link, () => inline);
  else {
   const first = html.indexOf(marker);
   const last = first < 0 ? -1 : html.indexOf('</script>', first);
   if (last < 0) throw new Error('Missing bundle marker for ' + script + ' in ' + file);
   html = html.slice(0, first) + inline + html.slice(last + '</script>'.length);
  }
 }
 if (html !== original) fs.writeFileSync(target, html);
}
