import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
test('inspiração: proporção 4/5 sem altura fixa que corta rosto',()=>{
 assert.match(html,/\.athlete-tile img\{[^}]*aspect-ratio:4\/5/);
 assert.doesNotMatch(html,/\.athlete-tile img\{[^}]*height:(185|210)px/);
});
test('inspiração: foco no rosto por personagem',()=>{
 for(const c of ['pos-masc','pos-fem','pos-fem2','pos-masc2'])assert.ok(html.includes('athlete-tile '+c),c);
 assert.match(html,/\.athlete-tile\.pos-masc img\{object-position:42% 8%\}/);
 assert.match(html,/\.athlete-tile\.pos-fem img\{object-position:56% 6%\}/);
});
test('inspiração: personagens Caveira mantidos',()=>{
 assert.ok(html.includes('Caveira masculino em treino de hipertrofia'));
 assert.ok(html.includes('Caveira feminina em treino de definição'));
});
