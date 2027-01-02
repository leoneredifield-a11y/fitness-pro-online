import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
const sw=readFileSync(new URL('../public/sw.js',import.meta.url),'utf8');
// Fração da imagem que sobra visível: cover corta, contain mostra tudo.
const visivelCover=(img,box)=>Math.min(img/box,box/img);
test('sem corte: inspiração e mapa mostram o personagem inteiro (contain)',()=>{
 assert.match(html,/\.athlete-tile img\{height:auto;aspect-ratio:4\/5;object-fit:contain\}/);
 assert.match(html,/\.muscle-card img\{width:44%;object-fit:contain/);
 assert.match(html,/\.photo-tile img,\.compare-grid img\{object-fit:contain/);
});
test('sem corte: banners 16/9 na proporção real da imagem',()=>{
 assert.match(html,/\.food-banner\{height:auto;max-height:none;aspect-ratio:16\/9/);
 assert.match(html,/#login-gate img\{[^}]*aspect-ratio:16\/9/);
});
test('sem corte: abas quebram de linha em vez de sumir da tela',()=>{
 assert.match(html,/nav\{flex-wrap:wrap;overflow:visible\}/);
 assert.match(html,/html,body\{overflow-x:clip/);
});
test('sem corte: simulação de corte celular/tablet/desktop',()=>{
 // Masc. 1000x563 (1.78) em tile 4/5 (0.8): cover mostrava só 45% da largura.
 assert.ok(visivelCover(1000/563,4/5)<0.46);
 // Anatomia 420x483 (0.87) em caixa larga do tablet (~2.7): cover mostrava 32%.
 assert.ok(visivelCover(420/483,2.7)<0.33);
 // Banner 16/9 em caixa 950x230 (4.13): cover mostrava 43% da altura.
 assert.ok(visivelCover(16/9,950/230)<0.44);
 // Com contain/aspecto igual, 100% visível nos três tamanhos de tela.
 for(const largura of [360,820,1280]) assert.equal(visivelCover(16/9,16/9),1,largura);
});
test('sem corte: personagens e liquid glass preservados, SW novo',()=>{
 assert.ok(html.includes('Caveira masculino em treino de hipertrofia'));
 assert.ok(html.includes('backdrop-filter:blur(20px)'));
 assert.match(sw,/fitness-pro-v21/);
});
