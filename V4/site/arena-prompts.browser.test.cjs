'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{createRequire}=require('node:module');
const runtime=createRequire(path.join(process.env.USERPROFILE,'.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/__arena_prompts__.cjs'));
const dist=path.resolve(process.env.KALISTAR_DIST||path.join(__dirname,'../deploy/dist')),base='https://arena-prompts-qa.invalid/Kalistar';
const out=process.env.KALISTAR_VERIFICATION_DIR||path.join(__dirname,'../revisions/2026-10-11-razr-experience/qa/prompts');
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.webmanifest':'application/manifest+json','.png':'image/png','.webp':'image/webp','.svg':'image/svg+xml','.woff2':'font/woff2','.mp3':'audio/mpeg'};
async function ready(page){await page.locator('[data-startup-enter]:enabled').click();await page.waitForFunction(()=>window.KALISTAR_READY);await page.evaluate(()=>{window.qaHidden=true;document.dispatchEvent(new Event('visibilitychange'));});}
async function main(){
  fs.mkdirSync(out,{recursive:true});const browser=await runtime('playwright').chromium.launch({channel:'chrome',headless:true}),checks=[],errors=[];
  try{
    for(const [name,width,height,mobile]of [['desktop',1440,1000,false],['razr',412,1007,true],['compact',320,740,true],['landscape',1007,412,true]]){
      const context=await browser.newContext({viewport:{width,height},isMobile:mobile,hasTouch:mobile,serviceWorkers:'block'});
      await context.route(base+'/**',route=>{
        const relative=decodeURIComponent(new URL(route.request().url()).pathname).replace(/^\/Kalistar\//,''),file=path.resolve(dist,relative.endsWith('/')?relative+'index.html':relative);
        assert(file.startsWith(dist+path.sep));if(!fs.existsSync(file))return route.fulfill({status:404,body:'Missing QA asset '+relative});
        return route.fulfill({path:file,contentType:mime[path.extname(file)]||'application/octet-stream'});
      });
      await context.addInitScript(()=>{
        const open=IDBFactory.prototype.open;IDBFactory.prototype.open=function(n,v){return v===undefined?open.call(this,n+'-arena-prompts-qa'):open.call(this,n+'-arena-prompts-qa',v);};
        // Freeze only autonomous AI timers in this isolated UI fixture.
        Object.defineProperty(document,'hidden',{configurable:true,get:()=>!!window.qaHidden});
      });
      const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));page.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+r.url());});
      await page.goto(base+'/jeu/#arena');await ready(page);
      if(await page.locator('.li-skip').count())await page.locator('.li-skip').click();
      const states=await page.evaluate(()=>{
        const E=KalistarEngine.createEngine(KALISTAR_DATA),T=KalistarTeamComposition.create(E),team=T.fromPreset({name:'Prompt QA',cards:KALISTAR_DATA.decks.player});
        const s=E.newGame(team,team,{seed:'ARENA-PROMPTS',mode:'local',turnOrder:'ABBA'}),states={};E.rollInitiative(s,[6,1]);
        for(let i=0;i<4000;i++){
          E.assertState(s);states[s.phase+'-'+s.turn]??=E.clone(s);if(s.phase==='over')break;
          if(s.phase==='choose')E.lock(s,...E.aiChoice(s));else if(s.phase==='attack')E.rollAttack(s);else if(s.phase==='kalistel')E.acceptAttack(s);
          else if(s.phase==='defense')E.rollDefense(s);else if(s.phase==='result')E.next(s);else if(s.phase==='replace')E.autoDeploy(s,s.replacing);
          else{const k={clover:'Clover',potion:'Potion',physical:'Physical',heart:'Reraise',guard:'Guard'}[s.phase];E['grant'+k](s,E['ai'+k+'Choice'](s));}
        }return states;
      });
      const load=async state=>{
        await page.evaluate(async s=>{await KALISTAR_DB.idle();await KALISTAR_DB.saveGame(s);localStorage.setItem('kalistar.v4.game',JSON.stringify(s));localStorage.removeItem('kalistar.v4.openingMatch');},state);
        await page.reload();await ready(page);
        await page.waitForFunction(()=>[...document.querySelectorAll('.formation .slot-card>img')].every(i=>i.complete&&i.naturalWidth>0));
      };
      await load(states['choose-0']);
      assert.equal(await page.locator('[data-arena-prompt=attacker]').count(),5);assert.equal(await page.locator('[data-arena-prompt=target]').count(),5);
      const geometry=async()=>page.locator('.formation .slot-card').evaluateAll(nodes=>nodes.map(n=>{const r=n.getBoundingClientRect();return [r.x,r.y,r.width,r.height];}));
      const before=await geometry();await page.evaluate(()=>{[...document.styleSheets].find(s=>s.href?.includes('arena-prompts.css')).disabled=true;});
      assert.deepEqual(await geometry(),before,'decorative CSS does not move or resize cards');await page.evaluate(()=>{[...document.styleSheets].find(s=>s.href?.includes('arena-prompts.css')).disabled=false;});
      const first=page.locator('[data-arena-prompt=attacker]').first();assert.equal(await first.evaluate(n=>getComputedStyle(n,'::after').animationName),'arena-choice-breathe');
      assert.equal(await first.evaluate(n=>getComputedStyle(n,'::after').pointerEvents),'none');
      await page.screenshot({path:path.join(out,name+'-choose.png')});
      await first.click({position:{x:8,y:12}});assert.equal(await page.locator('[data-arena-prompt=attacker]').count(),0);assert.equal(await page.locator('[data-arena-prompt=target]').count(),5);
      await page.locator('[data-arena-prompt=target]').first().click({position:{x:8,y:12}});assert.equal(await page.locator('[data-arena-prompt]').count(),0);
      const button=page.locator('[data-action=lock]');assert(await button.isEnabled());
      assert.equal(await button.locator('.arena-action-cue').evaluate(n=>getComputedStyle(n,'::before').animationName),'arena-action-orbit');
      await page.screenshot({path:path.join(out,name+'-engage.png')});await button.click();
      await page.waitForFunction(()=>document.querySelector('.duel-console')?.dataset.phase==='attack');
      assert.equal(await page.locator('[data-arena-prompt]').count(),0);
      assert.equal(await page.locator('[data-action=roll] .arena-action-cue').evaluate(n=>getComputedStyle(n,'::before').animationName),'arena-action-orbit');
      assert.equal(await page.locator('.duel-console [data-bonus]').count(),0,'no calculation table in the decision area');
      const details=page.locator('.duel-glance [data-action=duel-details]');await details.click();
      assert(await page.locator('#mobile-dialog[open] [data-bonus=weapon]').isVisible(),'the full table is one click away');
      await page.keyboard.press('Escape');await page.locator('#mobile-dialog[open]').waitFor({state:'hidden'});
      await load(states['result-0']);assert.equal(await page.locator('[data-action=next] .arena-action-cue').evaluate(n=>getComputedStyle(n,'::before').animationName),'arena-action-orbit');
      await load({...states['choose-1'],mode:'ai'});assert.equal(await page.locator('[data-arena-prompt]').count(),0,'AI decisions are not clickable prompts');
      const choices=Object.values(states).filter(s=>['clover','guard','potion','physical','heart'].includes(s.phase));assert(choices.length>0);
      const physical=choices.find(s=>s.phase==='physical'&&s.turn===0)||choices[0];
      for(const state of [...new Set([physical,...choices.slice(0,3)])]){
        await load(state);const prompts=await page.locator('[data-arena-prompt=support]').evaluateAll(nodes=>nodes.map(n=>Number(n.dataset.side)));
        const allies=state.players[state.turn].board.filter(Boolean),key=await page.evaluate(()=>KalistarDuelDecisions.support[document.querySelector('.duel-console').dataset.phase].key);
        const fresh=allies.filter(unit=>!unit[key]);
        assert.equal(prompts.length,fresh.length||allies.length);
        assert.equal(await page.locator('[data-decision-target=held]>.slot-card:disabled').count(),fresh.length?allies.length-fresh.length:0);
        assert(prompts.every(side=>side===state.turn),'only real friendly support recipients are prompted');
        const field=page.locator('.battlefield[data-support-choice]'),source=field.locator('[data-decision-source]');
        assert.equal(await source.getAttribute('data-unit'),state.duel.attacker);
        const lit=field.locator('[data-decision-target]>.slot-card:enabled'),dark=field.locator('.slot:not([data-decision-source],[data-decision-target])');
        assert.equal(await lit.count(),prompts.length);
        assert.equal(await dark.locator('.slot-card:enabled').count(),0,'wrong clicks are actually inactive');
        assert((await lit.evaluateAll(ns=>ns.map(n=>getComputedStyle(n.closest('.slot')).filter))).every(filter=>filter==='none'),'eligibles are not darkened by duel focus');
        assert.match(await dark.first().evaluate(n=>getComputedStyle(n).filter),/brightness\(/);
        assert.equal(await source.locator('.decision-seal--source').evaluate(n=>getComputedStyle(n).pointerEvents),'none');
        if(state===physical){
          await page.screenshot({path:path.join(out,name+'-support.png')});
          const target=lit.first(),uid=await target.evaluate(n=>n.closest('.slot').dataset.unit);
          await page.emulateMedia({reducedMotion:'reduce'});
          const seal=target.locator('.decision-seal--target,.decision-seal--held');assert.equal(await seal.evaluate(n=>getComputedStyle(n).animationName),'none');assert(await seal.isVisible());
          if(mobile){
            const hit=await seal.evaluate(n=>{const r=n.getBoundingClientRect();return n.closest('button').contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));});
            assert(hit,'the illuminated seal does not share its touch target with the inspect control');
            await target.tap();
          }else{await target.focus();await page.keyboard.press('Enter');}
          await field.waitFor({state:'detached'});
          await page.waitForFunction(uid=>{const d=JSON.parse(localStorage.getItem('kalistar.v4.game')).duel;return [d.guardGranted,d.reraiseGranted,d.cloverGranted,d.manaGranted,d.physicalGranted].includes(uid);},uid);
          assert.equal(await page.locator('.formation .decision-seal').count(),0);
          if(!mobile)assert(await page.locator('.duel-actions [data-action=next]').evaluate(n=>document.activeElement===n),'keyboard continues from the completed choice');
          await page.emulateMedia({reducedMotion:'no-preference'});
        }
      }
      await load(states['choose-0']);await page.locator('[data-action=arena-menu]:visible').click();
      assert.equal(await first.evaluate(n=>getComputedStyle(n,'::after').visibility),'hidden','modal blocks decorative click cues');
      await page.locator('#mobile-dialog [data-action=close]').first().click();await page.emulateMedia({reducedMotion:'reduce'});
      assert.equal(await first.evaluate(n=>getComputedStyle(n,'::after').animationName),'none');
      await page.screenshot({path:path.join(out,name+'-reduced.png')});
      await load(Object.values(states).find(s=>s.phase==='over'));assert.equal(await page.locator('[data-arena-prompt]').count(),0);
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
      if(name==='desktop'||name==='razr'){
        const charged=structuredClone(choices.find(s=>s.players[s.turn].board.filter(Boolean).length>=2));
        const key=await page.evaluate(phase=>KalistarDuelDecisions.support[phase].key,charged.phase);
        const allies=charged.players[charged.turn].board.filter(Boolean),value=['mana','ward','physical'].includes(key)?60:true;
        allies[0][key]=value;
        await load(charged);
        assert(await page.locator('.slot-card:disabled .decision-seal--held').first().isVisible());
        assert.equal(await page.locator('.slot-card[data-arena-prompt] .decision-seal--held').count(),0);
        await page.screenshot({path:path.join(out,name+'-held.png')});
        for(const unit of allies)unit[key]=value;
        await load(charged);
        const covered=page.locator('[data-decision-target=held]>.slot-card:enabled');
        assert.equal(await covered.count(),allies.length,'a covered team can still finish the choice');
        await covered.first().click();await page.locator('.duel-actions [data-action=next]').waitFor({timeout:7000});
        const freeze=hidden=>page.evaluate(h=>{window.qaHidden=h;document.dispatchEvent(new Event('visibilitychange'));},hidden);
        const menu=page.locator('.arena-toolbar [data-action=arena-menu]:visible'),pace=page.locator('[data-action=duel-pace]');
        const close=async()=>{await page.keyboard.press('Escape');await page.locator('#mobile-dialog[open]').waitFor({state:'hidden'});};
        await load(states['choose-0']);
        await menu.click();assert.equal(await pace.getAttribute('aria-checked'),'false');
        await pace.click();assert.equal(await pace.getAttribute('aria-checked'),'true');
        await page.screenshot({path:path.join(out,name+'-pace.png')});
        await close();await freeze(false);
        await first.click({position:{x:8,y:12}});
        await page.locator('[data-arena-prompt=target]').first().click({position:{x:8,y:12}});
        await button.click();
        await page.locator('[data-action=accept-attack]:enabled').waitFor({timeout:8500});
        assert(await page.locator('.kalistel-control:enabled>.lucide').isVisible());
        await page.screenshot({path:path.join(out,name+'-choice.png')});
        await load(states['result-0']);
        await freeze(false);
        assert.equal(await page.locator('[data-paced]').count(),0,'restored results wait for the player');
        await menu.click();assert.equal(await pace.getAttribute('aria-checked'),'true','setting survives reload');
        await pace.click();await pace.click();
        await page.waitForTimeout(2400);
        assert.equal(await page.locator('.duel-console').getAttribute('data-phase'),'result','menu suspends auto-advance');
        await close();
        await page.waitForFunction(()=>document.querySelector('.duel-console')?.dataset.phase!=='result',null,{timeout:6000});
      }
      checks.push({name,selection:true,geometry:true,buttons:true,AI:true,support:true,reduced:true});await context.close();
    }
    assert.deepEqual(errors,[]);fs.writeFileSync(path.join(out,'results.json'),JSON.stringify({passed:true,checks,errors},null,2)+'\n');console.log(JSON.stringify({passed:true,checks}));
  }finally{await browser.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
