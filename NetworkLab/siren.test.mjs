import {test} from 'node:test';
import assert from 'node:assert/strict';
import {makeRace,step,startRace,resumeRace,stroke,snapshot,pauseRace} from './simulation.mjs';
import {CHAPTERS,makeCourse} from './courses.mjs';
import {nextChapter} from './local-play.mjs';
test('merged course has continuous 4m samples and two intermediate checkpoints',()=>{
 const c=makeCourse('tutorial');
 assert.equal(c.finish,508);assert.equal(c.obstacles.length,12);
 assert.deepEqual(c.quizzes.map(q=>q.z),[324,396,468]);
 assert.ok(c.points.every((p,i)=>p.z===-32+i*4));
 assert.ok(!CHAPTERS.includes('chapter2'));
 assert.equal(nextChapter('tutorial'),'chapter1');assert.equal(nextChapter('chapter1'),undefined);
 const r=startRace(makeRace('coop',2,'tutorial'),false),b=r.boats[0];
 for(const z of [104,268]){
  b.z=z;step(r);assert.equal(b.checkpoint,z);assert.ok(r.running);
  b.x=14;step(r);assert.ok(b.dead);assert.ok(resumeRace(r));assert.equal(b.z,z);assert.equal(b.x,0);
 }
});
test('siren route has three obstacle types, five questions and no early finish',()=>{
 const r=startRace(makeRace('coop',2,'chapter1'),false),c=r.course;
 assert.equal(c.finish,2000);assert.equal(c.obstacles.length,13);
 assert.equal(c.features.filter(o=>o.type==='RotatingLog').length,5);
 assert.equal(c.features.filter(o=>o.type==='NarrowPass').length,5);
 assert.equal(new Set(c.features.map(o=>o.id)).size,10);
 assert.deepEqual(c.quizzes.map(q=>q.z),[364,764,1164,1564,1964]);
 assert.equal(c.songs.length,15);assert.ok(c.songs.every((o,i)=>o.side===i%2));
 assert.equal(c.quizzes.length,5);assert.ok(c.quizzes.every(q=>q.explanation&&q.options[q.answer]));
 assert.ok(snapshot(r,2,2).course.quizzes.every(q=>q.answer===undefined));
 const b=r.boats[0];b.quizIndex=3;b.z=c.finish;step(r);assert.equal(b.arriving,false);
});
for(const [level,lead,length,factor] of [['easy',2.5,2,5],['normal',1,4,5]]){
 test(level+' warning, side-specific thrust, pause and recovery',()=>{
  const r=startRace(makeRace('coop',2,'chapter1'),false,level),b=r.boats[0];
  for(const [i,z] of r.course.songs.map(o=>o.z).entries()){
   b.quizIndex=Math.floor(i/3);b.z=z;b.heading=b.turn=b.speed=b.rowPulse=0;
   step(r);assert.equal(b.song.side,i%2);assert.equal(b.leftPower,1);assert.equal(b.rightPower,1);
   assert.ok(Math.abs(b.song.start-r.elapsed-lead)<1e-6);
   assert.ok(Math.abs(b.song.until-b.song.start-length)<1e-6);
   pauseRace(r);const now=r.elapsed;step(r);assert.equal(r.elapsed,now);startRace(r,false);
   r.elapsed=b.song.start;step(r);
   assert.equal(b.leftPower,i%2?factor:1);assert.equal(b.rightPower,i%2?1:factor);
   assert.ok(stroke(r,0,i%2));assert.ok(Math.abs(b.speed+b.rowPulse-1.15)<1e-6);
   const base=b.speed+b.rowPulse,turn=b.turn;
   b.speed=b.rowPulse=b.turn=0;
   assert.ok(stroke(r,0,1-i%2));
   assert.ok(Math.abs(b.speed+b.rowPulse-5*base)<1e-6);
   assert.ok(Math.abs(b.turn+5*turn)<1e-6);
   r.elapsed=b.song.until;step(r);assert.equal(b.song,null);assert.equal(b.leftPower+b.rightPower,2);
  }
 });
 for(const [mode,n] of [['coop',2],['coop',4],['pvp',4]])test(level+' five quiz finish '+mode+n,()=>{
   const r=startRace(makeRace(mode,n,'chapter1'),true,level);
   for(let k=0;k<12000&&r.running;k++)step(r);
   for(const b of r.boats){
    assert.ok(b.finished);assert.equal(b.quizIndex,5);assert.equal(b.songIndex,15);
    assert.deepEqual(b.attempts.map(a=>a.choice),[0,1,0,1,1]);
   }
 });
}

for(const [mode,players] of [['coop',2],['coop',4],['pvp',4]]){
 test('siren boosts only opposite oar from normal strength '+mode+players,()=>{
  for(const side of [0,1]){
   const race=startRace(makeRace(mode,players,'chapter1'),false,'normal');
   const boat=race.boats[0];
   boat.z=14;
   step(race);
   race.elapsed=boat.song.start;
   step(race);
   const perSeat=mode==='coop'?2/players:1;
   assert.ok(stroke(race,0,side,side));
   const force=perSeat*(side===0?1:5);
   assert.ok(Math.abs(boat.speed+boat.rowPulse-1.15*force)<1e-6);
   assert.equal(boat.turn,(side===0?32:-32)*force);
   if(mode==='pvp')assert.equal(race.boats[1].rightPower,1);
  }
 });
}
for(const [mode,n] of [['coop',2],['coop',4],['pvp',4]]){
 test('siren wave launches one hull only, decays and never stacks '+mode+n,()=>{
  for(const id of [0,1,2]){
   const r=startRace(makeRace(mode,n,'chapter1'),false,'normal'), b=r.boats[0];
   b.songIndex=id;b.z=r.course.songs[id].z;b.quizIndex=Math.floor(id/3);
   step(r);
   const side=1-b.song.side;
   assert.ok(stroke(r,0,side,side));assert.equal(b.surge,0);
   r.elapsed=b.song.start;step(r);
   assert.ok(stroke(r,0,1-side,1-side));assert.equal(b.surge,0);
   assert.ok(stroke(r,0,side,side));assert.equal(b.surge,24);
   assert.equal(stroke(r,0,side,side),false);
   if(mode==='coop'&&n===4)assert.ok(stroke(r,0,side,side+2));
   assert.equal(snapshot(r,n,n).boats[0].surge,24);
   if(mode==='pvp')assert.equal(r.boats[1].surge,0);
   const control=structuredClone(r);control.boats[0].surge=0;
   for(let i=0;i<9;i++){step(r);step(control);}
   assert.ok(Math.abs(b.z-control.boats[0].z-4.8*(1-Math.exp(-1.5)))<1e-6);
   assert.ok(b.surge<5.4);
   b.x=11;step(r);assert.ok(b.dead);assert.equal(b.surge,0);
   resumeRace(r);assert.equal(b.surge,0);
  }
 });
}
test('surge ends on contact with a quiz pillar',()=>{
 const r=startRace(makeRace('coop',2,'chapter1'),false),b=r.boats[0];
 b.z=r.course.quizzes[0].z-4;b.surge=24;
 for(let i=0;i<5&&!b.impacts;i++)step(r);
 assert.ok(b.impacts);assert.equal(b.surge,0);assert.equal(b.quizIndex,0);
});

test('last reach restores the fourth checkpoint and the final three songs',()=>{
 const r=startRace(makeRace('coop',2,'chapter1'),true),b=r.boats[0];
 for(let i=0;i<10000&&r.running&&b.quizIndex<4;i++)step(r);
 assert.equal(b.checkpoint,1572);
 r.auto=false;b.x=12;step(r);assert.ok(b.dead);
 assert.ok(resumeRace(r));
 assert.equal(b.z,1572);assert.equal(b.songIndex,12);assert.equal(b.quizIndex,4);
 assert.equal(r.course.songs[b.songIndex].z,1614);
 r.auto=true;
 for(let i=0;i<3000&&r.running;i++)step(r);
 assert.ok(b.finished);assert.equal(b.z,2000.1);
 assert.equal(b.quizIndex,5);assert.equal(b.songIndex,15);
});
