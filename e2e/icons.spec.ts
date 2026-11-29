import { expect, test } from '@playwright/test';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

async function getAppSourceFiles(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  const nestedFiles = await Promise.all(entries.map(async entry => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return getAppSourceFiles(path);
    return /\.(html|ts)$/.test(entry.name) ? [path] : [];
  }));

  return nestedFiles.flat();
}

test('la interfaz usa iconos SVG locales en lugar de emojis', async () => {
  const sourceFiles = await getAppSourceFiles(join(process.cwd(), 'src', 'app'));
  const sources = await Promise.all(sourceFiles.map(async path => ({
    path,
    content: await readFile(path, 'utf8')
  })));
  const emojiPattern = /\p{Extended_Pictographic}/u;
  const remainingEmojis = sources
    .filter(source => emojiPattern.test(source.content))
    .map(source => source.path);

  expect(remainingEmojis).toEqual([]);

  const iconReferences = new Set(sources.flatMap(source =>
    [...source.content.matchAll(/nido-sereno-icons\.svg#(icon-[\w-]+)/g)].map(match => match[1])
  ));
  const mappedIcons = new Set(sources.flatMap(source =>
    [...source.content.matchAll(/return '(icon-[\w-]+)'/g)].map(match => match[1])
  ));
  const sprite = await readFile(join(process.cwd(), 'public', 'nido-sereno-icons.svg'), 'utf8');
  const declaredIcons = new Set([...sprite.matchAll(/<symbol id="([\w-]+)"/g)].map(match => match[1]));

  expect(iconReferences.size).toBeGreaterThan(0);
  const referencedIcons = new Set([...iconReferences, ...mappedIcons]);
  expect([...referencedIcons].filter(icon => !declaredIcons.has(icon))).toEqual([]);
});

test('carga el sprite SVG de iconos en la pantalla de tutorial', async ({ page }) => {
  await page.goto('/#/tutorial');

  const icon = page.locator('svg use[href="nido-sereno-icons.svg#icon-house"]').first();
  await expect(icon).toBeVisible();
  const spriteUrl = new URL('/nido-sereno-icons.svg', page.url()).toString();
  expect((await page.request.get(spriteUrl)).ok()).toBe(true);
});