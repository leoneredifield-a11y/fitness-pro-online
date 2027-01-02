import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
const sw=readFileSync(new URL('../public/sw.js',import.meta.url),'utf8');
await import('../public/fitness-core.js');
const core=globalThis.FitnessCore;

test('marca d\u2019água: textos Fitness Pro, treino concluído, data/hora pt-BR e arquivo',()=>{
 const stamp=core.watermarkStamp(new Date(2027,0,2,11,47),'Treino A · Peito',6);
 assert.equal(stamp.brand,'FITNESS PRO 💀');
 assert.equal(stamp.headline,'TREINO CONCLUÍDO');
 assert.equal(stamp.detail,'Treino A · Peito · 6 exercícios');
 assert.equal(stamp.dateLine,'02/01/2027 · 11:47');
 assert.equal(stamp.fileName,'fitness-pro-treino-concluido-20270102-1147.jpg');
});

test('foto: câmera e galeria no card de treino concluído',()=>{
 assert.ok(html.includes('id="workout-photo-card"'));
 assert.ok(html.includes('📸 Foto do treino concluído 💀'));
 assert.match(html,/<input id="workout-photo-camera" type="file" accept="image\/\*" capture="environment" hidden>/);
 assert.match(html,/<input id="workout-photo-gallery" type="file" accept="image\/\*" hidden>/);
 assert.ok(html.includes('for="workout-photo-camera"'));
 assert.ok(html.includes('for="workout-photo-gallery"'));
});

test('foto: card aparece ao concluir todos ou registrar o treino',()=>{
 assert.ok(html.includes('const allDone=plan.items.length>0&&data.done.length>=plan.items.length'));
 assert.ok(html.includes('workoutPhotoInfo={title:data.plans[data.activeRoutine].title,count:data.done.length,at:new Date()}'));
 assert.ok(html.includes('updateWorkoutPhotoCard();'));
});

test('foto: marca desenhada no aparelho, prévia, compartilhar e baixar',()=>{
 assert.ok(html.includes("canvas.toBlob(r,'image/jpeg',0.92)"));
 assert.ok(html.includes("ctx.fillText(stamp.headline"));
 assert.ok(html.includes("ctx.fillText('💀'"));
 assert.ok(html.includes('id="workout-photo-preview"'));
 assert.ok(html.includes('navigator.canShare({files:[file]})'));
 assert.ok(html.includes('a.download=workoutPhotoName'));
 assert.ok(html.includes('nada é enviado para servidor sem você compartilhar ou baixar'));
 assert.doesNotMatch(html,/workout-photo[\s\S]{0,400}fetch\(/);
});

test('foto: SW v24 para o celular pegar a versão nova',()=>{
 assert.ok(sw.includes('fitness-pro-v26'));
 assert.ok(html.includes('Salvar imagem 💀'));
 assert.ok(html.includes('>Compartilhar</button>'));
 assert.ok(html.includes('ctx.roundRect'));
});
