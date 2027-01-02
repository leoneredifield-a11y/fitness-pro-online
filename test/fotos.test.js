import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
const sw=readFileSync(new URL('../public/sw.js',import.meta.url),'utf8');

test('fotos: botão Tirar foto agora abre a câmera (capture)',()=>{
 assert.ok(html.includes('📷 Tirar foto agora'));
 assert.match(html,/<input id="progress-photo-camera" type="file" accept="image\/\*" capture="environment"/);
 assert.ok(html.includes('for="progress-photo-camera"'));
});

test('fotos: escolher da galeria sem capture',()=>{
 assert.ok(html.includes('🖼️ Escolher da galeria'));
 assert.match(html,/<input id="progress-photo-file" type="file" accept="image\/\*" hidden>/);
});

test('fotos: prévia e salvar usam a foto escolhida (câmera ou galeria)',()=>{
 assert.ok(html.includes('id="progress-photo-preview"'));
 assert.ok(html.includes("$('progress-photo-camera').addEventListener('change',onPhotoPicked)"));
 assert.ok(html.includes("$('progress-photo-file').addEventListener('change',onPhotoPicked)"));
 assert.ok(html.includes('selectedPhotoFile||'));
 assert.ok(html.includes('Foto adicionada ✅'));
});

test('fotos: salvar sem foto orienta em vez de travar o botão',()=>{
 assert.ok(html.includes('Tire uma foto ou escolha da galeria primeiro'));
 assert.doesNotMatch(html,/progress-photo-save'\)\.disabled=true;setTimeout/);
});

test('fotos: comparar desabilitado com explicação sem fotos suficientes',()=>{
 assert.match(html,/<select id="compare-a" disabled><option>Sem fotos suficientes<\/option><\/select>/);
 assert.match(html,/<select id="compare-b" disabled><option>Sem fotos suficientes<\/option><\/select>/);
 assert.ok(html.includes('a.disabled=b.disabled=true'));
 assert.ok(html.includes('a.disabled=b.disabled=false'));
 assert.ok(html.includes('Comparar libera com 2 fotos salvas'));
 assert.ok(html.includes('Salve mais 1 foto para liberar'));
});

test('fotos: SW v18 para o celular pegar a versão nova',()=>{
 assert.ok(sw.includes('fitness-pro-v22'));
});
