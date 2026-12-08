import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

const projectRoot = join(__dirname, '..', '..');
type Data = Record<string, unknown>;

function bootstrapScript(variable: string, value: Data) {
  const data = JSON.stringify(value).replace(/</g, '\\u003c');
  return '<script>window.' + variable + ' = ' + data + ';</script>';
}

export async function renderStudio(bootstrap: Data) {
  const page = await readFile(join(projectRoot, 'index.html'), 'utf8');
  return page.replace('<script src="student-settings.js"></script>',
    () => bootstrapScript('posterLocal', bootstrap));
}

export async function renderAdmin(bootstrap: Data) {
  const [page, bridge] = await Promise.all([
    readFile(join(projectRoot, 'پنل مدیریت پوسترساز.html'), 'utf8'),
    readFile(join(__dirname, '..', 'admin-bridge.js'), 'utf8'),
  ]);
  return page.replace(/<script>\r?\n\/\* ---------- helpers ---------- \*\//, marker =>
    bootstrapScript('posterAdmin', bootstrap) + '<script>' + bridge + '</script>\n' + marker);
}
