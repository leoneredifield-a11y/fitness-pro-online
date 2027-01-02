import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const manifest = JSON.parse(readFileSync(new URL('../public/manifest.webmanifest', import.meta.url), 'utf8'));
const sw = readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8');
const online = readFileSync(new URL('../public/online.js', import.meta.url), 'utf8');
const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');

test('manifest instalável: nome, standalone, ícones 192/512 e maskable', () => {
  assert.equal(manifest.name, 'Fitness Pro');
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.lang, 'pt-BR');
  const sizes = manifest.icons.map(icon => icon.sizes + ':' + icon.purpose);
  assert.ok(sizes.includes('192x192:any'));
  assert.ok(sizes.includes('512x512:any'));
  assert.ok(sizes.includes('512x512:maskable'));
});

test('atalhos do app apontam para abas existentes', () => {
  assert.ok(manifest.shortcuts.length >= 3);
  for (const shortcut of manifest.shortcuts) {
    const atalho = new URL(shortcut.url, 'https://fitness-pro.example').searchParams.get('atalho');
    assert.ok(html.includes('data-tab="' + atalho + '"'), 'aba do atalho existe: ' + atalho);
  }
});

test('service worker cacheia só o shell, nunca API nem health', () => {
  assert.match(sw, /startsWith\('\/api\/'\)/);
  assert.match(sw, /'\/health'/);
  assert.match(sw, /fitness-pro-v26/);
});

test('botão de instalar existe e trata Android, iPhone e app já instalado', () => {
  assert.ok(html.includes('id="install-app"'));
  assert.ok(html.includes('id="install-app-button"'));
  assert.match(online, /beforeinstallprompt/);
  assert.match(online, /appinstalled/);
  assert.match(online, /display-mode: standalone/);
  assert.match(online, /Adicionar à Tela de Início/);
});
