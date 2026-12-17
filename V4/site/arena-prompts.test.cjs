'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const app=fs.readFileSync(path.join(__dirname,'app.js'),'utf8'),css=fs.readFileSync(path.join(__dirname,'arena-prompts.css'),'utf8');
const code=app.slice(app.indexOf('function arenaCardPrompt('),app.indexOf('function board('));
function fixture(){const c=vm.createContext({game:{phase:'choose',turn:0,mode:'local'},ui:{attacker:null,target:null},rolling:false,presentationOpening:false,E:{equipmentChoice:()=>null},KalistarDuelDecisions:require('./duel-decisions.js'),KalistarUltimateUI:require('./ultimate-ui.js'),KalistarWeaponCards:{effectIcon:()=> 'sparkles'},asset:(group,id)=>group+'/'+id});vm.runInContext(code,c);return c;}
test('both teams invite selection, then only the missing choice breathes',()=>{
  for(const turn of [0,1]){const c=fixture();c.game.turn=turn;const before=JSON.stringify(c.game);
    assert.equal(c.arenaCardPrompt(turn,{}),'attacker');assert.equal(c.arenaCardPrompt(1-turn,{}),'target');
    c.ui.attacker=0;assert.equal(c.arenaCardPrompt(turn,{}),'');assert.equal(c.arenaCardPrompt(1-turn,{}),'target');
    c.ui.target=0;assert.equal(c.arenaCardPrompt(1-turn,{}),'');assert.equal(c.arenaCardPrompt(turn,null),'');
    assert.equal(JSON.stringify(c.game),before);
  }
});
test('AI choices, busy states and passive cards never invite a gameplay click',()=>{
  const c=fixture();c.game.mode='ai';c.game.turn=1;
  for(const side of [0,1])assert.equal(c.arenaCardPrompt(side,{}),'');
  c.game.mode='local';for(const key of ['rolling','presentationOpening']){c[key]=true;assert.equal(c.arenaCardPrompt(0,{}, {beneficiary:true,compatible:true}),'');c[key]=false;}
  for(const phase of ['initiative','attack','defense','result','over']){c.game.phase=phase;assert.equal(c.arenaCardPrompt(0,{}),'');}
});
test('only existing eligible support recipients and placements invite selection',()=>{
  const c=fixture();c.game.phase='guard';assert.equal(c.arenaCardPrompt(0,{}, {beneficiary:true}),'support');assert.equal(c.arenaCardPrompt(1,{}),'');
  c.game.phase='replace';assert.equal(c.arenaCardPrompt(0,null,{compatible:true}),'placement');assert.equal(c.arenaCardPrompt(0,null),'');
});

test('a pending ultimate suppresses normal selection and deployment prompts',()=>{
  const c=fixture();c.E.equipmentChoice=()=>({type:'ultimate',sourceUid:'0-0'});
  for(const phase of ['choose','attack','replace','result']){
    c.game.phase=phase;
    assert.equal(c.arenaCardPrompt(0,{}, {compatible:true}),'');
    assert.equal(c.arenaCardPrompt(1,{}, {beneficiary:true}),'support');
  }
});
test('support presentation follows the real source and eligibility without altering skills or saved state',()=>{
  const c=fixture(),s={phase:'physical',mode:'local',turn:1,duel:{side:1,attacker:'1-3'},players:[{board:[{uid:'0-0'}]},{board:[null,{uid:'1-3'},{uid:'1-4',physical:60}]}]};
  const before=JSON.stringify(s),offer=c.supportDecision(s,null);
  assert.equal(offer.source,'1-3');assert.equal(Array.from(offer.targets).join(','),'1-3,1-4','already charged is still legal');
  assert(offer.art.includes('effets/buff_atk'));assert.equal(JSON.stringify(s),before);
  assert.equal(offer.allHeld,false);
  const full=structuredClone(s);full.players[1].board[1].physical=60;
  assert.equal(c.supportDecision(full,null).allHeld,true);
  assert.equal(c.supportDecision({...s,mode:'ai'},null),null,'no prompts for the AI');
  const gift={type:'ultimate',mode:'target',sourceUid:'1-3',targets:['0-0'],weapon:{}};
  assert.equal(c.supportDecision(s,gift).targets.join(','),'0-0','hostile effects use their own engine targets');
  assert.equal(c.supportDecision(s,{...gift,mode:'parity'}),null,'an option is not a card choice');
});
test('fast duels never spend crystals, choose a target, skip defense or dismiss the finale',()=>{
  const {pace}=require('./duel-decisions.js');
  const s={mode:'ai',turn:0,phase:'attack',duel:{attackRolls:[]}};
  assert.equal(pace(s,false),850);
  assert.equal(pace({...s,turn:1},false),0);
  assert.equal(pace({...s,duel:{attackRolls:[1]}},false),0);
  assert.equal(pace({...s,phase:'result'},false),2200);
  assert.equal(pace({...s,phase:'result'},true),0);
  for(const phase of ['choose','initiative','kalistel','defense','clover','potion','physical','heart','guard','replace','over']){
    assert.equal(pace({...s,phase},false),0,phase);
  }
});
test('cues use existing geometry, composited motion, modal/busy guards and Reduced Motion',()=>{
  assert(app.includes('data-arena-prompt="${prompt}"'));assert(app.includes('class="arena-action-cue" aria-hidden="true"'));
  assert(css.includes('pointer-events:none'));assert(css.includes(':not(:disabled):not(.is-casting)'));assert(css.includes(':not(.lineup-opening):not(:has(dialog[open]))'));
  assert(css.includes('#app:not(.rolling)'));assert(css.includes('@media(prefers-reduced-motion:reduce)'));
  const keyframes=css.slice(css.indexOf('@keyframes'),css.indexOf('@media'));assert(!/\b(?:box-shadow|filter|width|height|top|left):/.test(keyframes));
  assert(fs.readFileSync(path.join(__dirname,'index.html'),'utf8').includes('href="arena-prompts.css"'));
});
