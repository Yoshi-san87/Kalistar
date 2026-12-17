(async () => {
  'use strict';
  const data=window.KALISTAR_DATA,baseEngine=KalistarEngine.createEngine(data),cards=data.cards,Catalogue=window.KalistarCatalogue;
  let journeyCommands=null,journeyView=null;
  const E={...baseEngine,...Object.fromEntries(Object.keys(baseEngine).filter(key=>typeof baseEngine[key]==='function').map(method=>[method,(state,...args)=>{
    const engine=state?.schema===6?KalistarJourneyCombat.engineFor(data,state)||baseEngine:baseEngine;
    const result=engine[method](state,...args);if(journeyCommands&&state?.journey&&!state.journey.preview&&KalistarJourneyCombat.methods.includes(method))journeyCommands.push({method,args});return result;
  }]))};
  let db=null,dbError='',lastStored='',reportGame=null,reportArchive=null,accountsUI=null,cloudRegistryUI=null;
  const connectedAccess=window.KALISTAR_CLOUD_ACCESS||null;
  let cloudPlayer=null,cloudSync=null,cloudSyncUI=null,cloudBooting=true;
  window.addEventListener('pagehide',event=>{if(!event.persisted)cloudSync?.destroy();});
  const catalogueUpdates=KalistarCatalogueUpdates.create({loaded:data,readLatest:async signal=>{
    const response=await fetch(window.KalistarSite?.catalogue||'/api/game/catalogue',{cache:'no-store',signal});
    if(!response.ok)throw Error('Catalogue indisponible.');
    return response.json();
  },onChange:updateCatalogueNotice});
  const $=s=>document.querySelector(s),esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icon=n=>`<i data-lucide="${n}"></i>`,ib=(action,n,title,extra='')=>`<button class="icon-button" data-action="${action}" title="${esc(title)}" aria-label="${esc(title)}" ${extra}>${icon(n)}</button>`;
  const menuItem=(attributes,label,visual,detail='')=>`<button class="kalistar-menu-item" ${attributes}><span class="kalistar-menu-symbol" aria-hidden="true">${visual}</span><span class="kalistar-menu-label">${esc(label)}${detail?`<small>${esc(detail)}</small>`:''}</span>${icon('chevron-right')}</button>`;
  const navigationItem=(view,label)=>menuItem(`data-view="${view}" aria-current="${ui.view===view?'page':'false'}"`,label,`<img class="kalistar-nav-icon" src="assets/navigation/${view==='journeys'?'kalistel-rainbow-v2':view+'-v1'}.webp" alt="" width="128" height="128">`);
  const menuAction=(action,symbol,label,extra='',detail='')=>menuItem(`data-action="${action}" ${extra}`,label,icon(symbol),detail);
  const menuGroup=(label,content)=>`<section class="kalistar-menu-group" aria-label="${esc(label)}"><h3>${esc(label)}</h3>${content}</section>`;
  const asset=window.KalistarCollaborations.asset;
  const cardImage=c=>KalistarCardMedia.image(c),artImage=c=>KalistarCardMedia.image(c,'art');
  const duelImage=cardImage;
  const noCrystal={id:'NONE',label:'SANS CRISTAL',color:'93AAA5',hue:160};
  const elementInfo=(c,source=data)=>source.elements[c?.element]||noCrystal;
  const hasCrystal=(c,source=data)=>!!c?.element&&c.element!=='NONE'&&!!source.elements[c.element];
  const elements={...data.elements,NONE:data.elements.NONE||noCrystal};
  const dieLabel=(value,attack)=>value==='retry'&&attack?'Trèfle':format(value);
  const names={guard:'Garde · Bouclier',retry:'Relance',mana:'Potion',revive:'Cœur · Reraise',death:'Mort',dodge:'Esquive',buff_atk:'Buff physique',shield_magic:'Bouclier magique',shield_physical:'Bouclier physique'};
  const traitInfo={ward:{asset:'guard',name:'Garde physique'},reraise:{asset:'revive',name:'Reraise'},luck:{asset:'retry',name:'Trèfle'},mana:{asset:'mana',name:'Potion magique'},physical:{asset:'buff_atk',name:'Puissance physique'}};
  const arenas=(data.arenas?.length?data.arenas:[{id:'ruins',name:'Ruines',subtitle:'Terrain neutre',image:'assets/arena.webp',element:'NONE',elementBonus:0,homeCharacters:[],homeAttack:0,homeDefense:0}]).map(a=>({...a,image:window.KalistarSite?.url(a.image)||a.image}));
  const arenaById=id=>arenas.find(a=>a.id===id)||arenas[0];
  let statsSort='kills',statsSide='all',statsTab='lineup',statsPage=0,statsGroup='core',statsAward=0,statsSpotlight='rating',statsBattle=null;
  const format=v=>typeof v==='number'?String(v):names[v]||v;
  let storageAvailable=true,toastTimer,aiTimer,epoch=0,rolling=false,game=null,combatController=null,aiPlan=null,aiThinking=null;
  // Read-only combat views select their state explicitly; E remains the catalogue
  // engine/command recorder for composition and new matches.
  function matchEngine(state=game){return KalistarJourneyCombat.engineFor(data,state)||baseEngine;}
  function matchData(state=game){return matchEngine(state).data;}
  function matchArena(state=game){
    const arena=matchData(state).arenas?.find(a=>a.id===state?.arenaId);
    return arena?{...arena,image:window.KalistarSite?.url(arena.image)||arena.image}:arenaById(state?.arenaId);
  }
  function detailState(context){return context?.matchState||((context?.source==='arena'||context?.uid&&ui.view==='arena')?game:null);}
  if(connectedAccess){cloudPlayer=await KalistarCloudPlayer.connect({data,access:connectedAccess});db=cloudPlayer.db;}
  else try{db=await KalistarLocalDB.open(data);}catch(error){dbError=error.message;}
  window.KALISTAR_DB=db;
  let accountId=connectedAccess?.localProfile||KalistarOwnership.PARIS;
  if(!connectedAccess)try{const saved=localStorage.getItem('kalistar.v4.activeUser');if(db?.registry?.user(saved))accountId=saved;}catch{storageAvailable=false;}
  window.KALISTAR_ACTIVE_USER=accountId;
  const preferencePrefix=cloudPlayer?.prefix||(accountId===KalistarOwnership.PARIS?'kalistar.v4.':'kalistar.v4.'+accountId+'.');
  const storedPreferences=new Map();
  let fastDuels=load('fastDuels',false)===true,arenaFrame=null,pacePending=false;
  function load(key,fallback){try{const fullKey=preferencePrefix+key,raw=localStorage.getItem(fullKey);if(raw===null)return fallback;const value=JSON.parse(raw);storedPreferences.set(fullKey,raw);return value;}catch{return fallback;}}
  function save(key,value){let raw;try{const fullKey=preferencePrefix+key;raw=JSON.stringify(value);if(storedPreferences.get(fullKey)!==raw){localStorage.setItem(fullKey,raw);storedPreferences.set(fullKey,raw);if(!cloudPlayer?.applying)cloudSync?.changed();}}catch{storageAvailable=false;}return raw;}
  if(cloudPlayer){
    const key='kalistar.cloud.device.'+cloudPlayer.userId;let deviceId=sessionStorage.getItem(key);
    if(!deviceId){deviceId=crypto.randomUUID();sessionStorage.setItem(key,deviceId);}
    cloudSync=KalistarCloudSync.create({client:cloudPlayer.client,userId:cloudPlayer.userId,storage:cloudPlayer.syncStorage,deviceId,
      capture:cloudPlayer.capture,apply:cloudPlayer.apply,backup:cloudPlayer.backup,requestTimeoutMs:60000,
      onApplied:()=>{if(!cloudBooting)location.reload();},onChange:()=>{if(!cloudBooting)syncActivity();}});
    cloudPlayer.onChanged(()=>cloudSync.changed());window.KALISTAR_SYNC=cloudSync;
    await cloudSync.start();
  }
  // Do not construct views, subscribe UI, restore a match into the DOM or start
  // its commands behind the film. The synchronized state is read after this gate.
  const startup=window.KALISTAR_STARTUP;
  const preparedHomeCards=location.hash==='#home'?KalistarHome.selection(cards):null;
  if(startup){
    const view=location.hash.slice(1),savedGame=load('game',null);
    const warmIds=view==='arena'&&Array.isArray(savedGame?.players)
      ?savedGame.players.flatMap(player=>(Array.isArray(player.board)?player.board:[]).filter(Boolean).map(unit=>unit.cardId))
      :load('deck',data.decks.player);
    const warmCards=preparedHomeCards?.length
      ?[preparedHomeCards[0],preparedHomeCards[1],preparedHomeCards.at(-1)].filter(Boolean).map(card=>card.pngUrl)
      :(Array.isArray(warmIds)?warmIds:[]).slice(0,6).map(id=>baseEngine.byId[id]?.pngUrl).filter(Boolean);
    const backdrop=view==='home'?'assets/home/sanctum'+(matchMedia('(max-width:699px)').matches?'-phone':'')+'-v1.webp'
      :view==='arena'?arenaById(savedGame?.arenaId).image:window.KalistarSite?.atlas;
    startup.preloadImages([typeof backdrop==='string'?backdrop:null,...warmCards].filter(Boolean).map(url=>window.KalistarSite?.url(url)||url));
    if(!await startup.ready()){cloudSync?.destroy();return;}
  }
  const themeMusic=KalistarThemeMusic.create();window.KALISTAR_MUSIC=themeMusic;
  const arenaAudio=KalistarArenaAudio.create();window.KALISTAR_ARENA_AUDIO=arenaAudio;
  window.addEventListener('storage',event=>{if(event.storageArea===localStorage){if(event.key===null)storedPreferences.clear();else storedPreferences.delete(event.key);}});
  const owned=(id)=>db?.registry?.owned(accountId,id)||[];
  const ownershipErrors=ids=>db?.registry?db.registry.deckErrors(accountId,ids):['Registre local indisponible.'];
  const deckErrors=value=>[...(Array.isArray(value)?E.validatePlayableDeck(value):E.validateComposition(value)),...ownershipErrors((Array.isArray(value)?value:value.cards).filter(Boolean))];
  function collectionDB(){return db?.registry?{...db,career:(id,instance)=>db.registry.career(accountId,id,instance),instances:id=>owned(id),matches:()=>db.registry.matches(accountId),ownedCount:()=>owned().length}:db;}
  function ownershipBanner(id){const items=owned(id);return `<div class="ownership-banner">${icon(items.length?'fingerprint':'lock-keyhole')}<span><b>${items.length?items.length+' exemplaire'+(items.length>1?'s':'')+' dans ta collection':'Non possedee'}</b><small>${esc(db?.registry?.user(accountId)?.email||'Registre indisponible')}</small></span><button data-action="owned-cards" data-id="${id}">${icon(items.length?'arrow-right-left':'key-round')}${items.length?'Exemplaires / transfert':'Activer'}</button></div>`;}
  const defaultDeck=data.decks.player;
  const deckPresets=[{id:'player',name:'Deck initial joueur',cards:defaultDeck},{id:'enemy',name:'Deck initial adverse',cards:data.decks.enemy},...(Array.isArray(data.decks.presets)?data.decks.presets:[])].filter((p,i,list)=>p&&typeof p.id==='string'&&typeof p.name==='string'&&list.findIndex(other=>other?.id===p.id)===i);
  const presetById=id=>deckPresets.find(p=>p.id===id);
  const savedPreset=(key,fallback)=>{const p=presetById(load(key,fallback));return p&&!E.validatePlayableDeck(p.cards).length?p.id:fallback;};
  let deckPresetId=savedPreset('deckPreset','player'),enemyPresetId=savedPreset('enemyDeckPreset','enemy');
  function validatedPreset(id){
    const preset=presetById(id);if(!preset)throw new Error('Deck prédéfini inconnu.');
    const errors=E.validatePlayableDeck(preset.cards);if(errors.length)throw new Error('Deck prédéfini invalide : '+errors.join(' '));
    return preset;
  }
  function presetOptions(selected){return deckPresets.map(p=>{const errors=E.validatePlayableDeck(p.cards);return `<option value="${esc(p.id)}" ${p.id===selected?'selected':''} ${errors.length?'disabled':''}>${esc(p.name)}${errors.length?' · indisponible':''}</option>`;}).join('');}
  const initialDeck=accountId===KalistarOwnership.PARIS?defaultDeck.slice():[];
  let deck=load('deck',initialDeck);if(!Array.isArray(deck)||deck.some(id=>!E.byId[id])||deck.length>10)deck=initialDeck;
  {const counts={};deck=deck.filter(id=>(counts[id]=(counts[id]||0)+1)<=owned(id).length);}
  let deckName=String(load('deckName','Les premiers Sentry')).slice(0,50);
  const Team=KalistarTeamComposition.create(E,()=>db?.equipment.profile(accountId).slots||KalistarEquipment.emptyLoadout());
  const Matchmaking=KalistarMatchmaking.create(E,Team,cards);
  const matchLobby={random:null,launching:false};
  const preMatch=KalistarPreMatch.create($('#new-game-dialog'),busy=>{
    const form=$('#new-game-form');if(!form)return;
    form.setAttribute('aria-busy',String(busy));
    form.querySelectorAll('select,input,[data-action^="match-random"],[type="submit"]').forEach(el=>el.disabled=busy||matchLobby.launching);
    if(!busy&&!matchLobby.launching)refreshMatchLobby();
  });
  let teamDraft;
  try{teamDraft=Team.normalize(load('teamDraft',null)||{name:deckName,cards:deck});}
  catch{teamDraft=Team.normalize({name:deckName,cards:deck});}
  if(db?.registry?.restrictTeam)teamDraft=db.registry.restrictTeam(accountId,teamDraft);
  const savedFavorites=load('favorites',[]);
  let favorites=new Set((Array.isArray(savedFavorites)?savedFavorites:[]).filter(id=>E.byId[id]));
  const restored=load('game',null);let restoreError='';
  if(restored){try{game=E.restoreGame(KalistarLocalDB.validateGame(restored));db.registry.validateGame(game,accountId);}catch(error){game=null;restoreError=error.message;}}
  if(cloudPlayer&&game&&db.match(game.matchId))lastStored=JSON.stringify(game);
  let boardScale=Math.max(85,Math.min(140,Number(load('boardScale',100))||100));
  const views=window.KalistarSite?.online?['home','collection','arena','decks','weapons','statistics','story','map','guide','library','journeys','account']:['home','collection','arena','decks','weapons','statistics','story','map','guide','library','journeys','account','atelier'];
  const mapView=KalistarMap.create();
  const guideView=KalistarGuide.create({data,image:cardImage,effectImage:id=>asset('effets',id),onNavigate:view=>setView(view)});
  const libraryView=KalistarLibrary.create();
  const phoneQuery='(max-width:699px), (pointer:coarse) and (max-width:1100px) and (max-height:500px)';
  const hashView=()=>location.hash==='#account'||location.hash.startsWith('#account/')?'account':views.includes(location.hash.slice(1))?location.hash.slice(1):!location.hash&&matchMedia(phoneQuery).matches?'home':'collection';
  const accountSection=()=>location.hash.split('/')[1]||'profile';
  const ui={view:hashView(),attacker:null,target:null,reserve:null,replacementSlot:null,detail:null,art:false};
  let pendingLineup=null,lineupIntro=null,presentationOpening=false;
  const finale=KalistarFinale.create();
  function cancelLineup(){lineupIntro?.destroy();lineupIntro=null;presentationOpening=false;}
  function presentLineup(){
    if(window.KALISTAR_INTRO_PENDING||presentationOpening)return;
    if(cloudBlocked())return;
    if(ui.view!=='arena'||!pendingLineup&&game?.phase!=='initiative')return;
    const captainsOnly=!pendingLineup&&load('openingMatch',null)!==game?.matchId,opening=pendingLineup||game;pendingLineup=null;
    if(opening!==game||!['choose','initiative'].includes(game.phase)||!game.composition)return;
    const combatData=matchData(game);
    const formations=KalistarLineupIntro.describe(game,combatData.cards,{elements:combatData.elements,asset,url:KalistarSite.url});
    formations.forEach((team,side)=>team.forEach((entry,slot)=>{if(entry)entry.node=$(`.formation[data-player="${side}"] .slot[data-position="${slot+1}"] .slot-card`);}));
    const rollOpening=async()=>{
      if(opening.journey&&!opening.journey.preview){Object.assign(opening,await journeyStep(opening,'rollInitiative'));}
      else E.rollInitiative(opening);
      E.assertState(opening);if(opening.initiative.first!==null)save('openingMatch',null);persist();
      return {dice:opening.initiative.rolls.at(-1),first:opening.initiative.first,attempt:opening.initiative.rolls.length};
    };
    const complete=async()=>{
      lineupIntro=null;presentationOpening=false;
      if(game!==opening)return;
      rolling=true;
      try{while(game.phase==='initiative')await rollOpening();E.assertState(game);}
      catch(error){rolling=false;toast(error.message);setView('collection');return;}
      finally{rolling=false;}
      save('openingMatch',null);
      render();
    };
    presentationOpening=true;clearTimeout(aiTimer);
    try{lineupIntro=KalistarLineupIntro.play({shell:$('.game-shell'),formations,cardBack:KalistarSite.url('assets/back-obsidian-v1.webp'),captainsOnly,
      initiative:game.phase==='initiative'?{roll:rollOpening,labels:['Joueur 1',KalistarAI.name(game)]}:null,
      onComplete:complete,onSkip:complete,onExit:()=>{lineupIntro=null;presentationOpening=false;setView('collection');}});}
    catch(error){
      console.warn('Lineup presentation:',error);presentationOpening=false;
      // Only an explicit player action may bypass a failed presentation.
      modal('mobile-dialog',head('Pr\u00e9sentation')+'<div class="dialog-body"><p>La pr\u00e9sentation n\u2019a pas pu s\u2019ouvrir.</p><button data-action="retry-lineup">'+icon('rotate-ccw')+'Reprendre</button><button data-action="skip-lineup">'+icon('skip-forward')+'Commencer le combat</button></div>');
      pendingLineup=opening;
    }
  }
  let deckBuilder=null,collectionBinder=null,statisticsSheet=null;
  let catalogueAccessAll=false,catalogueKnown=new Set(),catalogueAccessRead=null,catalogueAccessAt=0;
  const canViewCatalogue=id=>catalogueAccessAll||catalogueKnown.has(id)||owned(id).length>0;
  function refreshCatalogueAccess(force=false){
    if(catalogueAccessRead)return force?catalogueAccessRead.then(()=>refreshCatalogueAccess(true)):catalogueAccessRead;
    if(!force&&Date.now()-catalogueAccessAt<60000)return Promise.resolve();
    catalogueAccessRead=Promise.resolve().then(async()=>{
      try{
        let info;
        if(cloudPlayer){
          const client=cloudPlayer.client,[me,transfers]=await Promise.all([client.rpc('kalistar_me'),client.rpc('kalistar_my_transfers')]);
          const identity=await client.auth.getSession();
          if(me.error||transfers.error||identity.error||identity.data?.session?.user?.id!==cloudPlayer.userId||typeof me.data?.isAdmin!=='boolean'||!Array.isArray(transfers.data))throw Error('Catalogue indisponible.');
          info=KalistarCloudRegistry.catalogueAccess({owned:owned(),transfers:transfers.data,isAdmin:me.data.isAdmin});
        }else{
          const registry=db?.registry;
          info=KalistarCloudRegistry.catalogueAccess({owned:owned(),isAdmin:registry?.user(accountId)?.role==='admin',transfers:(registry?.transfers(accountId)||[]).map(t=>({...t,card:registry.get(t.collectibleId)}))});
        }
        catalogueAccessAll=info.all;catalogueKnown=new Set(info.ids);
      }catch{catalogueAccessAll=false;}
      finally{catalogueAccessAt=Date.now();}
    }).finally(()=>{catalogueAccessRead=null;collectionBinder?.refresh();});
    return catalogueAccessRead;
  }
  const weaponsUI=KalistarWeaponsUI.create({data,db,userId:accountId,toast,onCard:id=>showDetail(id)});
  const journeys=KalistarJourneyClient.create({data,player:cloudPlayer,sync:cloudSync,localAdmin:!connectedAccess&&db?.registry?.user(accountId)?.role==='admin',onUpdate:()=>journeyView?.refresh()});
  journeyView=KalistarJourneyView.create({data,image:cardImage,art:artImage,getState:journeys.snapshot,onStart:startJourney,onResume:resumeJourney,onClaim:claimJourney,onScene:(id,options)=>playGamingBook(id,options),onAcknowledge:id=>journeys.acknowledge(id),onClaimEquipment:claimJourneyEquipment,onAcknowledgeEquipment:(id,stage)=>journeys.acknowledgeEquipment(id,stage),onPreview:previewJourney,onDetail:id=>showDetail(id),onRefresh:()=>journeys.refresh(),toast});
  const storyReader=KalistarStoryReader.create({storageKey:preferencePrefix+'story-progress',onChange:()=>cloudSync?.changed()});
  const homeScreen=KalistarHome.create({data,image:cardImage,asset,initialCards:preparedHomeCards,equipment:KalistarWeapons.weapons,medallion:KalistarEquipmentFX.markup,
    getState:()=>({deckName:teamDraft.name,deckCount:teamDraft.cards.filter(Boolean).length,resume:!!game&&game.phase!=='over'}),
    onDetail:id=>showDetail(id),onNavigate:category=>{
    if(['collection','arena','decks','story','journeys','map','guide'].includes(category)){setView(category);return;}
    weaponsUI.selectCategory(category);setView('weapons');
  }});
  const overlayOpen=()=>!!document.querySelector('dialog[open]')||!!window.KalistarReservePreview?.isOpen();
  function icons(root=document){window.KalistarUI?.icons(root)??window.lucide?.createIcons({root});}
  function toast(message){clearTimeout(toastTimer);$('#toast').textContent=message;$('#toast').classList.add('visible');toastTimer=setTimeout(()=>$('#toast').classList.remove('visible'),3500);}
  function persist(){
    if(db?.registry?.restrictTeam)teamDraft=db.registry.restrictTeam(accountId,teamDraft);
    save('deckPreset',deckPresetId);save('enemyDeckPreset',enemyPresetId);
    const storedGame=game?.journey?.preview?null:game;
    save('deck',deck);save('deckName',deckName);save('teamDraft',teamDraft);save('favorites',[...favorites]);const fingerprint=save('game',storedGame);$('#deck-count').textContent=deck.length;
    if(db&&storedGame){
      if(!fingerprint)return;
      if(fingerprint!==lastStored){
        lastStored=fingerprint;
        db.saveGame(game).then(()=>{
          document.querySelectorAll('[data-career-card]').forEach(node=>{node.innerHTML=Catalogue.brief(collectionDB().career(node.dataset.careerCard));});
          if($('#detail-dialog').open&&ui.detail&&$('#detail-dialog .career-panel'))$('#detail-dialog .career-panel').outerHTML=Catalogue.career(ui.detail,ui.detailContext?.profile?db:collectionDB(),ui.careerInstance);
          if($('#database-dialog').open)showDatabase();
          if(ui.view==='collection')collectionBinder?.refresh();
          if(ui.view==='statistics')statisticsSheet?.refresh();
          icons();
        }).catch(error=>{lastStored='';dbError=error.message;if(error.name==='OwnershipError'&&game?.matchId===JSON.parse(fingerprint).matchId)suspendGame();toast('Base locale : '+error.message);});
      }
    }
    if(!cloudPlayer?.applying)cloudSync?.changed();
  }
  function showDatabase(){
    modal('database-dialog',head('Archives personnelles')+Catalogue.database(collectionDB(),dbError));
    if(accountId!==KalistarOwnership.PARIS){$('#database-dialog .database-actions')?.remove();$('#database-dialog .database-inspector')?.remove();}
    if(cloudPlayer)$('#database-dialog .database-actions')?.remove();
    const notice=$('#database-dialog .database-notice');if(notice)notice.textContent=cloudPlayer?'Progression du compte '+connectedAccess.label+' : sauvegarde locale et synchronisation Supabase. Les anciens fichiers de demonstration restent conserves sur cet appareil.':'Profil local : '+(db?.registry?.user(accountId)?.email||'indisponible')+'. Stockage de ce navigateur uniquement. La sauvegarde complete du registre est disponible depuis Paris, profil administrateur local.';
  }
  function openAccounts(tab='profile',id=null){if(connectedAccess)return cloudRegistryUI?.open({section:tab==='activation'?'activate':tab==='collection'?'transfers':tab,id});if(!accountsUI)return toast('Registre local indisponible : '+dbError);accountsUI.open(tab==='profile'?'transfers':tab,id).catch(e=>toast(e.message));}
  async function ownershipChanged(){
    await refreshCatalogueAccess(true);
    if(game){try{db.registry.validateGame(game,accountId);}catch{suspendGame();}}
    const counts={},slots=Team.slots(teamDraft).map(id=>id&&(counts[id]=(counts[id]||0)+1)<=owned(id).length?id:null);
    teamDraft=Team.edit(teamDraft,slots);deck=teamDraft.cards.filter(Boolean);persist();
    if(ui.view!=='account')render();
  }
  function suspendGame(){clearTimeout(aiTimer);epoch++;game=null;lastStored='';save('game',null);ui.view='collection';KalistarDialogHistory.replace('#collection');render();}
  function cloudBlocked(){return !!cloudSync&&!cloudSync.snapshot().canWrite;}
  let cloudWasBlocked=false;
  function syncActivity(){
    const blocked=cloudBlocked();$('.game-shell')?.setAttribute('data-cloud-readonly',String(blocked));
    if(blocked&&!cloudWasBlocked){clearTimeout(aiTimer);epoch++;combatController?.abort();if(lineupIntro){pendingLineup=game;cancelLineup();}}
    cloudWasBlocked=blocked;if(!blocked)scheduleAI();
  }
  function checkGame(value=game){if(cloudBlocked())throw Error('Reprends la sauvegarde sur cet appareil avant de jouer.');try{db.registry.validateGame(value,accountId);}catch(error){suspendGame();throw error;}}
  function modal(id,html){const d=$('#'+id);if(id==='detail-dialog')window.KalistarEquipmentFX.clearDetail();if(id==='mobile-dialog'){d.classList.remove('navigation-sheet');d.removeAttribute('aria-labelledby');document.querySelectorAll('.nav-more,[data-action=arena-menu]').forEach(button=>button.setAttribute('aria-expanded','false'));}d.innerHTML=html;if(id==='mobile-dialog')d.setAttribute('aria-label',d.querySelector('.dialog-head h2')?.textContent||'Kalistar');KalistarDialogHistory.open(d);icons();}
  function head(title){return `<div class="dialog-head"><h2>${esc(title)}</h2>${ib('close','x','Fermer')}</div>`;}
  function enterFullscreen(reportFailure=true){
    const root=document.documentElement;
    if(document.fullscreenElement||typeof root.requestFullscreen!=='function')return null;
    let operation;
    try{operation=root.requestFullscreen({navigationUI:'hide'});}
    catch{try{operation=root.requestFullscreen();}catch{return null;}}
    operation?.catch(()=>{if(reportFailure)toast('Le navigateur n’a pas autorisé le plein écran. Essaie dans Chrome ou Edge, ou utilise son bouton Plein écran.');});
    return operation;
  }
  function exitFullscreen(){if(document.fullscreenElement)document.exitFullscreen().catch(()=>{});}
  async function setView(view,section=null){
    preMatch.cancel();
    if(view==='atelier'&&window.KalistarSite?.online)return;
    if(rolling)return toast('Le duel se termine…');
    if(view!=='arena'){pendingLineup=null;cancelLineup();}
    if(view!=='arena')exitFullscreen();
    clearTimeout(aiTimer);
    if(ui.view!==view)epoch++;
    if(view==='arena'&&!game){try{await createGame('ai','KALI-'+Math.floor(Math.random()*999999));}catch(e){toast(e.message);showDeck();return;}}
    if(view==='arena'&&ui.view!=='arena'&&game?.journey&&!game.journey.preview){try{game=await journeys.resume(game.journey.attemptId);}catch(error){toast(error.message);return;}}
    const changed=ui.view!==view;
    ui.view=view;KalistarDialogHistory.replace('#'+view+(view==='account'?'/'+(section||accountSection()):''));render();
    themeMusic.refresh();arenaAudio.refresh();
    if(changed)window.KalistarPageTransitions?.enter(view);
    if(view==='journeys')void journeys.refresh().catch(error=>toast(error.message));
  }
  function render(){
    clearTimeout(gamingTimer);gamingBook.destroy();
    cancelLineup();
    finale.destroy();
    if(ui.view!=='arena')pendingLineup=null;
    combatController?.abort();
    window.KalistarCombat?.cancelKillCelebration();
    window.KalistarFormationDrag?.cancel();
    window.KalistarFocus?.capture();
    window.KalistarEquipmentFX.capture({reset:ui.view!=='arena'});
    window.KalistarAmbience?.destroy();
    const scroll=$('.battlefield-viewport')?.scrollLeft||0;
    document.body.classList.toggle('arena-view',ui.view==='arena');
    document.querySelectorAll('[data-view]').forEach(b=>{const on=b.dataset.view===ui.view;b.classList.toggle('active',on);b.setAttribute('aria-current',on?'page':'false');});
    deckBuilder?.destroy();collectionBinder?.destroy();statisticsSheet?.destroy();storyReader.destroy();weaponsUI.destroy();homeScreen.destroy();mapView.destroy();guideView.destroy();libraryView.destroy();journeyView?.destroy();cloudRegistryUI?.unmount();
    document.body.classList.toggle('account-view',ui.view==='account');
    document.body.classList.toggle('map-view',ui.view==='map');
    document.body.classList.toggle('home-view',ui.view==='home');
    document.body.classList.toggle('statistics-view',ui.view==='statistics');
    document.body.classList.toggle('decks-view',ui.view==='decks');
    document.body.classList.toggle('collection-view',ui.view==='collection');
    document.body.classList.toggle('atelier-view',ui.view==='atelier');
    document.body.classList.toggle('story-view',ui.view==='story');
    document.body.classList.toggle('weapons-view',ui.view==='weapons');
    document.body.classList.toggle('journeys-view',ui.view==='journeys');
    syncNavigation();
    $('#app').hidden=ui.view==='atelier';$('#atelier-panel').hidden=ui.view!=='atelier';
    if(ui.view==='atelier'){
      window.KalistarDice?.cancel();
      if(!$('#atelier-frame')){
        const frame=document.createElement('iframe');frame.id='atelier-frame';frame.title='Atelier Kalistar V4';frame.src='/?embedded=1';
        $('#atelier-panel').append(frame);
      }
      $('#account-name').textContent=accountId===KalistarOwnership.PARIS?'Paris':'Tokyo';
      icons();persist();return;
    }
    $('#app').innerHTML=ui.view==='account'?'<div id="account-root"></div>':ui.view==='journeys'?'<div id="journey-root"></div>':ui.view==='guide'?'<div id="guide-root"></div>':ui.view==='library'?'<div id="library-root"></div>':ui.view==='map'?'<div id="map-root"></div>':ui.view==='home'?'<div id="home-root"></div>':ui.view==='collection'?collection():ui.view==='story'?'<div id="story-reader-root"></div>':ui.view==='decks'?decksPage():ui.view==='weapons'?'<div id="weapons-root"></div>':ui.view==='statistics'?'<div id="statistics-root"></div>':arena();
    if(ui.view==='account')cloudRegistryUI.mount($('#account-root'),accountSection());
    if(ui.view==='journeys')journeyView.mount($('#journey-root'));
    if(ui.view==='guide')guideView.mount($('#guide-root'));
    if(ui.view==='library')libraryView.mount($('#library-root'));
    if(ui.view==='map')mapView.mount($('#map-root'));
    if(ui.view==='home')homeScreen.mount($('#home-root'));
    if(ui.view==='weapons')weaponsUI.mount($('#weapons-root'));
    if(ui.view==='statistics'){
      statisticsSheet??=KalistarStatistics.create({data,getDB:collectionDB,onDetail:id=>showDetail(id)});
      statisticsSheet.mount($('#statistics-root'));
    }
    if(ui.view==='decks')builder().mount($('#deck-builder-root'));
    if(ui.view==='collection')collectionView().mount($('#collection-binder-root'));
    if(ui.view==='story')storyReader.mount($('#story-reader-root'));
    syncConsole();icons();
    $('#account-name').textContent=accountId===KalistarOwnership.PARIS?'Paris':'Tokyo';
    $('[data-action="account"]').title=connectedAccess?'Mon compte Kalistar':'Profil local : '+(db?.registry?.user(accountId)?.email||'indisponible');
    if($('.battlefield-viewport'))$('.battlefield-viewport').scrollLeft=scroll;
    window.KalistarDice?.mount(document.querySelectorAll('.dice-stage'));
    if($('#journal-dialog').open){$('#journal-dialog').innerHTML=head('Journal du duel')+journal();icons();}
    if($('#detail-dialog').open&&ui.detailContext&&$('#detail-dialog .live-bonuses')){
      $('#detail-dialog .live-bonuses').outerHTML=bonusDetails(ui.detailContext)||'<div class="live-bonuses"><p class="muted">Cette carte n’est plus sur le plateau.</p></div>';
    }
    window.KalistarReservePreview?.mount({getGame:()=>ui.view==='arena'?game:null,data:matchData(game),engine:matchEngine(game),canPlace:canDeployReserve,onSelect:(side,uid)=>{if(['setup','replace'].includes(game?.phase)){ui.reserve=uid;render();}},onPlace:(side,uid,slot)=>act(()=>{placeReserve(side,uid,slot);ui.replacementSlot=null;}),onDetail:id=>showDetail(id,false,{source:'arena'})});
    if(ui.view!=='arena'){arenaFrame=null;pacePending=false;}
    decorateArena();
    window.KalistarAmbience?.mount($('.battlefield'),{arena:matchArena(game),game,engine:matchEngine(game)});
    window.KalistarFocus?.mount(game?.phase==='over'?[]:document.querySelectorAll('.formation'));
    if(ui.view==='arena')window.KalistarEquipmentFX.mount(game,matchEngine(game));
    if(ui.view==='arena')arenaAudio.warm([...document.querySelectorAll('.formation .slot[data-element]')].map(n=>n.dataset.element));
    syncDetailEquipment();
    presentLineup();persist();scheduleAI();
    if(ui.view==='arena'&&game?.journey){
      const context=journeyArenaContext();
      const banner=document.createElement('div');banner.className='journey-arena-strip';
      banner.innerHTML=`<span>${icon('book-open')} ${esc(context.title)} <b>${context.progressLabel}</b>${context.preview}</span><button data-action="journey-return">${icon('bookmark')}${context.label}</button>`;
      $('.game-shell').prepend(banner);icons();
    }
    if(ui.view==='arena'&&game?.phase==='over'){
      const ceremony=ui.finaleBoard!==game.matchId,shell=$('.game-shell');
      shell.dataset.finale=String(ceremony);
      if(ceremony){
        $('.arena-layout').insertAdjacentHTML('beforeend',KalistarFinale.render(game,matchEngine(game),{image:cardImage,arenaName:matchArena(game).name}));
        icons();finale.mount($('.arena-finale'),{focus:!ui.endShown&&!window.KALISTAR_INTRO_PENDING});
      }
      ui.endShown=true;
      if(KalistarGamingBook.victorious(game)){
        $('.finale-actions')?.insertAdjacentHTML('afterbegin','<button class="primary" data-action="journey-scene">'+icon('book-open')+'<span>Vivre la dernière page</span></button>');
        icons();scheduleGamingBook();
      }
    }
  }
  function collectionView(){
    if(!collectionBinder)collectionBinder=KalistarCollection.create({
      data,getOwned:owned,canView:canViewCatalogue,getCatalogueChanges:()=>catalogueUpdates.ids(),getFavorites:()=>favorites,getCareer:(id,instance)=>collectionDB()?.career(id,instance),artImage,getEquipment:c=>db?.equipment.weapon(accountId,c.characterId),onEquipment:id=>weaponsUI.open(id),
      profile:accountId===KalistarOwnership.PARIS?'Paris':'Tokyo',
      getDecks:()=>builder().listDecks(),
      onOpenDeck:async(id,cardId)=>{try{builder().openDeck(id,cardId);await setView('decks');}catch(error){toast(error.message);}},
      onFavorite:id=>{favorites.has(id)?favorites.delete(id):favorites.add(id);save('favorites',[...favorites]);},
      onRegistry:id=>openAccounts(id&&owned(id).length?'collection':'activation',id?owned(id)[0]?.id:null),
      onArchives:showDatabase,onHistory:id=>{const archived=db?.match(id);if(archived)showMatchStats(archived.state,archived);}
    });
    void refreshCatalogueAccess();return collectionBinder;
  }
  function collection(){return '<div id="collection-binder-root"></div>';}
  function changeDeck(id,delta){
    const c=E.byId[id],slots=Team.slots(teamDraft);if(!c)return;
    if(delta>0){
      if(deck.some(other=>E.byId[other].characterId===c.characterId))return toast('Ce personnage est deja dans cette equipe.');
      if(c.element==='RAINBOW'&&deck.some(other=>E.byId[other].element==='RAINBOW'))return toast('Une seule carte Rainbow par equipe.');
      const errors=ownershipErrors([...deck,id]);if(errors.length)return toast(errors[0]);
      let i=slots.findIndex((other,index)=>!other&&index<5&&c.positions.includes(index+1));
      if(i<0)i=slots.findIndex((other,index)=>!other&&index>=5);
      if(i<0)return toast('Choisissez un emplacement libre dans Composition.');slots[i]=id;
    }else{const i=slots.indexOf(id);if(i<0)return;slots[i]=null;}
    teamDraft=Team.edit(teamDraft,slots);deck=teamDraft.cards.filter(Boolean);persist();if(['collection','decks'].includes(ui.view))render();
  }
  function loadPreset(id){
    const preset=validatedPreset(id),errors=ownershipErrors(preset.cards);if(errors.length)throw new Error(errors.join(' '));deck=preset.cards.slice();deckName=preset.name.slice(0,50);deckPresetId=preset.id;teamDraft=Team.normalize({name:deckName,cards:deck});
    persist();showDeck();if(ui.view==='collection')render();
  }
function showDeck(){setView('decks');}
  function builder(){
    if(!deckBuilder)deckBuilder=KalistarDeckBuilder.create({data,engine:E,storage:cloudPlayer?.scopedStorage,registry:db?.registry,userId:accountId,getDraft:()=>Team.clone(teamDraft),onDraft:next=>{teamDraft=Team.clone(next);deck=next.cards.filter(Boolean);deckName=next.name;persist();},onPlay:newGameDialog,onDetail:id=>showDetail(id,false,{source:'deck'}),getEquipmentDefaults:()=>db?.equipment.profile(accountId).slots||KalistarEquipment.emptyLoadout(),renderHeaderTools:()=>`<div class="kdb-demo-tools" role="group" aria-label="Decks de démonstration"><label for="deck-preset"><span>Démo</span><select id="deck-preset" aria-label="Deck de démonstration">${presetOptions(deckPresetId)}</select></label><button type="button" class="kdb-icon" data-action="load-preset" title="Charger le deck sélectionné" aria-label="Charger le deck sélectionné">${icon('folder-open')}</button><button type="button" class="kdb-icon" data-action="export-deck" title="Exporter le deck courant" aria-label="Exporter le deck courant">${icon('download')}</button><button type="button" class="kdb-icon" data-action="import-deck" title="Importer un deck" aria-label="Importer un deck">${icon('upload')}</button><input hidden type="file" id="deck-file" accept="application/json,.json"></div>`,toast});
    return deckBuilder;
  }
  function decksPage(){
    builder().refresh();
    return '<div class="decks-shell"><div id="deck-builder-root"></div></div>';
  }
  function bonusDetails(context){
    const E=matchEngine(game);
    const p=game?.players[context?.side],u=p?.board.find(u=>u?.uid===context?.uid);
    if(!u||u.cardId!==ui.detail)return '';
    const c=E.card(u),arena=E.arenaBonuses(game,u),section=(key,title,text)=>`<section class="bonus-explanation ${context.bonus===key?'highlighted':''}" data-explains="${key}"><h3>${title}</h3><p>${text}</p></section>`;
    const group=(field,label,stat)=>{
      const matches=p.board.flatMap((other,index)=>other&&E.card(other)[field]===c[field]?[`${esc(E.card(other).name)} ${KalistarPositions.markup(index+1)}`]:[]),value=E.synergy(p,u,field);
      return section(field,`${label} · ${esc(c[field])} <b>${stat} +${value}</b>`,`${matches.length} carte${matches.length>1?'s':''} sur votre plateau, cette carte comprise. ${matches.join(', ')}.<br>Palier actuel : +${value} ${stat}. La réserve et les cartes éliminées ne comptent pas.`);
    };
    const leader=E.captainUnit(game,context.side),ca=E.captainBonus(game,u,'attack'),cd=E.captainBonus(game,u,'defense');
    const command=game.composition?section('captain',`Commandement <b>ATK +${ca} / DEF +${cd}</b>`,leader?`Capitaine : ${esc(E.card(leader).name)}. +10 ATK pour sa faction et +10 DEF pour sa race lorsqu'un autre allie actif partage le lien. Un seul +10 par lien, en plus de la synergie normale. La reserve ne compte pas.`:'Capitaine elimine : aucun bonus de Commandement.'):'';
    return `<div class="live-bonuses"><h2>Bonus sur le plateau · Joueur ${context.side+1}</h2><p class="single-trait-note">Les catégories de buffs se cumulent, avec une seule charge par catégorie. Résolution automatique : bouclier, puis trèfle, puis Reraise.</p>${group('faction','Faction','ATK')}${group('race','Race','DEF')}${command}${section('arena',`Arène · ${esc(matchArena(game).name)} <b>ATK +${arena.attack} / DEF +${arena.defense}</b>`,`Cristal : +${arena.element} ATK. Affinité du personnage : +${arena.homeAttack} ATK et +${arena.homeDefense} DEF. Bonus identiques pour les deux camps, sur les scores numériques uniquement.`)}${section('ward',`Garde physique <b>${u.ward?'+60 DEF':'Inactive'}</b>`,u.ward?'La prochaine défense numérique contre une ATK physique reçoit +60 DEF. Consommation unique, bonus conservé pour les relances du même duel. Magie, esquive et Mort ne le consomment pas ; Mort le contourne.':'Aucun bouclier physique en attente.')}${section('mana',`Potion <b>${u.mana?'+'+u.mana:'0'}</b>`,u.mana?'La prochaine attaque numérique magique de cette carte reçoit +60 ATK. Le jeton est ensuite consommé. Une attaque physique ne le consomme pas.':'Aucun jeton de potion actif.')}${section('physical',`Puissance physique <b>${u.physical?'+'+u.physical:'0'}</b>`,u.physical?'La prochaine attaque numérique physique de cette carte reçoit +60 ATK. Le jeton est ensuite consommé. Une attaque magique ne le consomme pas.':'Aucun bonus physique en attente.')}${section('luck',`Trèfle · Seconde chance <b>${u.luck?'Actif':'Inactif'}</b>`,u.luck?'Si le score DEF final est inférieur à l’ATK finale, ce trèfle est consommé et le dé DEF est relancé automatiquement. Tous les bonus sont recalculés sur le nouveau jet. Si cette seconde chance échoue, le Reraise sauve la carte s’il est actif ; sinon elle est éliminée. Le bouclier physique s’applique avant le trèfle et reste compté pendant la relance. Une égalité le conserve. Mort ignore les scores et ne déclenche pas ce jeton.':'Aucun trèfle actif. Un trèfle obtenu en ATK peut être attribué à cette carte par une carte alliée, ou par elle-même.')}${section('reraise',`Cœur · Reraise <b>${u.reraise?'Actif':'Inactif'}</b>`,u.reraise?'Une vie supplémentaire. À la prochaine élimination, même par Mort, ce cœur est consommé et la carte reprend vie à la même position. Un seul cœur actif à la fois.':'Aucune vie supplémentaire active. Un cœur obtenu en ATK peut être attribué à toute carte de votre plateau, elle-même comprise.')}</div>`;
  }
  function showDetail(id,art=false,context=null){
    ui.detail=id;ui.art=art;ui.detailContext=context;ui.careerInstance=context?.instanceId||game?.players[context?.side]?.board.find(u=>u?.uid===context?.uid)?.instanceId||'all';
    const state=detailState(context),sourceData=state?matchData(state):data;
    const current=E.byId[id],profile=context?.profile,frozen=state?.journey?.snapshot?matchEngine(state).byId[id]:null;
    if(profile&&!frozen)KalistarEngine.createEngine({...sourceData,cards:[profile]});
    const c=frozen||(profile?{...profile,id:current.id,slug:current.slug,pngUrl:current.pngUrl}:current),el=elementInfo(c,sourceData);
    const v=(x,attack=false)=>typeof x==='number'?x:`<img src="${asset('effets',x)}" alt="${dieLabel(x,attack)}" title="${dieLabel(x,attack)}">`;
    const source=profile?'archive':state===game&&ui.view==='arena'?'arena':context?.source==='deck'?'deck':'profile';
    const live=document.createElement('div');live.innerHTML=profile?'':bonusDetails(context);
    // Keep the existing live explanations, including their highlighted deep links.
    live.querySelectorAll('.bonus-explanation').forEach(section=>{
      const item=document.createElement('details'),summary=document.createElement('summary');
      item.className=section.className;item.dataset.explains=section.dataset.explains;
      summary.innerHTML=section.querySelector('h3').innerHTML;item.append(summary,...section.querySelectorAll('p'));
      item.open=section.classList.contains('highlighted');section.replaceWith(item);
    });
    const fold=(key,symbol,label,content,open=false)=>`<details class="detail-section" data-detail-section="${key}"${open?' open':''}><summary>${icon(symbol)}<span>${label}</span>${icon('chevron-down')}</summary><div class="detail-section-content">${content}</div></details>`;
    const faces=`<div class="detail-base-weapon">${icon('swords')}<span>${esc(c.weapon)}</span></div><table class="stats-table"><thead><tr><th scope="col">Dé</th>${[6,5,4,3,2,1].map(d=>`<th scope="col">${d}</th>`).join('')}</tr></thead><tbody><tr><th scope="row">ATK</th>${c.atk.map((x,i)=>`<td class="${c.magic.includes(6-i)?'magic':''}" title="${c.magic.includes(6-i)?'Magique':'Physique'}">${v(x,true)}</td>`).join('')}</tr><tr><th scope="row">DEF</th>${c.defense.map((x,i)=>`<td class="${hasCrystal(c,sourceData)&&c.barriers.includes(6-i)?'barrier':''}" title="${hasCrystal(c,sourceData)&&c.barriers.includes(6-i)?'Barrière : -'+(state?matchEngine(state):baseEngine).rules.barrier+' contre magie':'Défense sans barrière'}">${v(x)}</td>`).join('')}</tr></tbody></table><div class="affinities">${!hasCrystal(c,sourceData)?'Sans cristal · aucun bonus élémentaire ni barrière':c.element==='RAINBOW'?'+40 contre les cristaux classiques · +30 contre sans cristal':`+${esc(c.advantage)} ${esc(sourceData.elements[el.strong_against]?.label||'')}<span>-${esc(c.disadvantage)} ${esc(sourceData.elements[el.weak_against]?.label||'')}</span> · +20 contre sans cristal`}</div>`;
    const dialog=$('#detail-dialog');dialog.classList.add('card-detail');dialog.dataset.detailSource=source;
    modal('detail-dialog',head(c.name)+`<div class="dialog-body detail-body"><div class="detail-media"><div class="detail-visual" style="--element-color:#${el.color}"><img src="${art?artImage(c):duelImage(c)}" alt="${art?'Illustration':'Carte'} de ${esc(c.name)}"></div>${equippedCard(c,context)}</div><div class="detail-info"><div class="detail-heading"><span class="eyebrow">${esc(c.element)} · #${c.id}</span><h2>${esc(c.title)}</h2>${profile?'<p class="detail-source-note">Profil du match archivé · visuel actuel</p>':''}</div>${profile||frozen?'':Catalogue.versionStrip(id)}<div class="identity-strip"><img src="${asset('factions',c.faction)}" alt="Drapeau ${esc(c.faction)}"><span><b>${esc(c.faction)}</b><br>${esc(c.job)}</span><img class="race-icon" src="${asset('races',c.race)}" alt=""><span>${esc(c.race)}<br>${KalistarPositions.list(c.positions)}</span></div>${live.innerHTML?fold('live','sparkles','Bonus en direct',live.innerHTML,true):''}${fold('faces','dices',profile?'Faces du match archivé':'Faces et affinités',faces,source!=='arena')}${fold('lore','book-open','Histoire',`<p class="story">${esc(c.text)}</p>`)}${fold('career','medal','Carrière et exemplaires',`${profile?'':'<div class="detail-ownership"></div>'}${Catalogue.career(id,profile?db:collectionDB(),ui.careerInstance)}`)}</div></div><div class="detail-actions"><button data-action="toggle-art">${icon(art?'credit-card':'image')}${art?'Carte':'Illustration'}</button><a href="${esc(globalThis.KalistarSite?.url(c.pngUrl)||c.pngUrl)}" download title="PNG d’impression${profile?' actuel':''}" aria-label="PNG d’impression${profile?' actuel':''}">${icon('download')}<span>PNG${profile?' actuel':''}</span></a>${ib('favorite','star','Favori',`data-id="${id}" aria-pressed="${favorites.has(id)}"`)}</div>`);
    if(!profile){$('#detail-dialog .detail-ownership').innerHTML=ownershipBanner(id);icons();}
    syncDetailEquipment();
    if(context?.bonus)requestAnimationFrame(()=>$('#detail-dialog .highlighted')?.scrollIntoView({block:'nearest'}));
  }
  function showRules(){
    modal('rules-dialog',head('Règles · V4')+`<div class="dialog-body rules-body"><h3>Formation et victoire</h3><p>10 cartes, 5 positions : Tank, DPS physique, Middle, DPS magique et Support. Les cinq titulaires et leur capitaine sont sauvegardés dans Composition avant la rencontre ; les cinq autres cartes forment une réserve commune. Chaque deck doit couvrir au moins deux fois chaque position P1 à P5. Une carte polyvalente compte dans chacun de ses postes. Une seule carte par personnage, toutes versions confondues, et une seule Rainbow. Une carte vivante reste à sa position après le début du match. ATK strictement supérieure à DEF élimine la cible ; une égalité la conserve. Le premier à dix éliminations définitives gagne ; un Reraise sauve la carte et ne compte pas comme kill. Limite de démo : match nul après 200 échanges.</p><div class="formula">ATK = jet + arme + cristal + faction + capitaine faction + jeton + arène − barrière + équipement<br>DEF = jet + race + capitaine race + arène + ward + équipement<br>Totaux négatifs ramenés à zéro. Faces spéciales résolues séparément.</div><h3>Arènes</h3><p>Lieu verrouillé au début du match, identique pour les deux camps. Cristal correspondant : +15 ATK. Affinité de personnage : +10 ATK et +10 DEF, toutes ses versions comprises. Maximum +25 ATK et +10 DEF, uniquement sur les scores numériques.</p><h3>Cristaux et barrières</h3><p>Classique contre sans cristal : +20 ATK. Rainbow contre sans cristal : +30. Sans cristal contre un cristal : 0. Sans cristal n’a ni halo ni barrière élémentaire. Rainbow contre classique : +40 ; classique contre Rainbow : −40.</p><p>Air &gt; Eau &gt; Feu &gt; Glace &gt; Plante &gt; Terre &gt; Roche &gt; Électricité &gt; Air. Sang &gt; Ténèbres &gt; Lumière &gt; Sang. Les avantages imprimés et la matrice d’armes s’appliquent une seule fois à l’ATK. Une barrière retire 30 ATK uniquement contre une attaque magique.</p><h3>Buffs complémentaires</h3><p>Garde, trèfle, Reraise, potion magique et puissance physique peuvent coexister. Une seule charge par catégorie : attribuer à nouveau le même buff ne le double pas. Résolution automatique : bouclier dans le score DEF, trèfle si ce score ne suffit pas, puis Reraise si la seconde chance échoue. Faction, race et arène restent cumulables.</p><table><tr><th>Garde / ward 60</th><td>La face bouclier ATK permet de choisir un allié vivant du plateau, auteur compris. Il reçoit +60 DEF sur sa prochaine défense numérique contre une ATK physique. Le bonus est consommé une seule fois et conservé dans le même duel en cas de relance. Magie, esquive et Mort ne le consomment pas. Mort le contourne.</td></tr><tr><th>Trèfle</th><td>En ATK : choix d’un allié, auteur compris. Sa prochaine défense insuffisante déclenche une relance automatique. Égalité et Mort ne le consomment pas. En DEF : relance immédiate.</td></tr><tr><th>Potion / puissance</th><td>+60 sur la prochaine attaque numérique du type correspondant : magique pour la potion, physique pour la puissance. La potion magique et la puissance physique sont toutes deux attribuables à un allié vivant du plateau, auteur compris.</td></tr><tr><th>Reraise</th><td>Face réservée aux soigneurs P5. Choix d’un allié vivant, auteur compris. À sa prochaine élimination, même par Mort, le cœur est consommé et la carte reste à sa place.</td></tr><tr><th>Esquive / Mort</th><td>Esquive annule l’attaque, y compris Mort. Mort ignore les scores, la barrière et ward ; Reraise peut sauver la cible.</td></tr></table><h3>Synergies</h3><p>Pour 1 à 5 cartes de même faction ou race sur le plateau : +0, +10, +20, +30, +40. Faction en ATK, race en DEF. Réserve et cartes éliminées exclues. Capitaine vivant sur le plateau : +10 ATK à sa faction et +10 DEF à sa race si au moins un autre allié actif partage le lien. Un seul +10 par lien ; mort définitive annule ce commandement, Reraise le conserve.</p><h3>Archives V4</h3><p>Les parties et statistiques V4 sont séparées de V2. Une sauvegarde V2 est refusée sans modifier les données V2.</p></div>`);
    $('#rules-dialog .formula').insertAdjacentHTML('beforebegin','<h3>Initiative des capitaines</h3><p>Un D6 par capitaine : le plus grand ouvre, une égalité relance les deux dés. A désigne le gagnant, B son adversaire. Ordre des actions : A, B, B, A, A, B, B, A… Un soutien compte comme une action ; la défense et les remplacements ne changent pas cet ordre. Le capitaine des decks prédéfinis est leur titulaire P1. Les anciennes rencontres conservent leur alternance.</p>');
    $('#rules-dialog .formula').insertAdjacentHTML('beforebegin','<h3>Éclats de Kalistel</h3><p>Deux éclats par joueur dans les nouvelles rencontres, partagés par toute l’équipe, même sans cristal. Après le premier jet ATK et avant la défense, gardez le jet ou utilisez le diamant. Une seule relance par attaque, avec les mêmes participants ; le nouveau résultat est obligatoire, même moins favorable. Les effets et jetons ne sont appliqués qu’au résultat conservé. Aucun objet de collection n’est consommé. Les sauvegardes antérieures conservent leurs règles sans éclats.</p>');
    $('#rules-dialog .formula').insertAdjacentHTML('beforebegin','<h3>Arme, protection et relique</h3><p>Un objet par emplacement, soit trois équipements simultanés. L’arme, entre ATK 6 et 5, ajoute son bonus seulement sur un 6 numérique conservé. La protection, entre DEF 6 et 5, ajoute le sien seulement sur un 6 numérique en défense. Une face spéciale ne devient jamais numérique. Le type d’arme imprimé reste celui de la matrice d’avantages.</p><p>La relique reste sur le médaillon inférieur : ses conditions, effets et charges sont propres à chaque objet. Le bonus de l’arme ou de la protection s’ajoute au meilleur bonus de relique applicable ; plusieurs cadeaux de reliques ne s’additionnent pas. La Flûte des Petits Bonheurs de Momo est une arme. Sa Boîte des Petits Bonheurs est une relique : en infériorité numérique, si Momo est attaqué, elle offre une fois par partie un trèfle aux autres alliés actifs sans trèfle.</p><p>Avant de garder le jet ATK, aucun bonus direct n’est engagé. Un 6 abandonné ne compte pas ; le second jet Kalistel est obligatoire. Chaque relance DEF recalcule le bonus de protection, sans consommer plusieurs fois une charge de relique valable pour le duel. Une protection utilisée s’anime même si la défense échoue ; un Block sans son bonus garde le bouclier habituel.</p><p>Les équipements sont figés au lancement : les modifier ensuite ne change pas une rencontre en cours. Les anciennes sauvegardes conservent leurs effets historiques ; les nouvelles rencontres utilisent les trois emplacements.</p>');
  }
  async function createGame(mode,seed,arenaId=load('arena',arenas[0].id),opponentId=enemyPresetId==='random'?'enemy':enemyPresetId,playerDeck=teamDraft,aiProfile='soren'){
    if(cloudPlayer){const saved=await cloudSync.flush();if(!saved.canWrite)throw Error('La sauvegarde doit etre synchronisee sur cet appareil avant de jouer.');await cloudPlayer.refresh();await cloudPlayer.validateDeck(playerDeck.cards.filter(Boolean));}
    if(!['grantGuard','aiGuardChoice','arenaBonuses','setArena'].every(key=>typeof E[key]==='function')||cards.some(c=>!/^[34]\d{7}$/.test(c.id)||!c.characterId))throw new Error('Moteur ou profils V4 en attente. Aucune partie V2 ne sera créée dans V4.');
    const errors=deckErrors(playerDeck);if(errors.length)throw new Error(errors.join(' '));
    const selected=matchOpponentByChoice(opponentId),opponent=selected?Team.clone(selected):null;
    if(!opponent)throw new Error('Equipe adverse introuvable.');
    opponent.id=opponentId;
    playerDeck=Team.clone(playerDeck);if(db?.registry?.restrictTeam)playerDeck=db.registry.restrictTeam(accountId,playerDeck);
    await db.idle();
    const next=E.newGame(playerDeck,opponent.formation?opponent:opponent.cards.slice(),{mode,seed,arenaId:arenaById(arenaId).id,deckCoverage:2,turnOrder:'ABBA',...(mode==='ai'?{aiProfile}:{})});
    KalistarLocalDB.validateGame(next);E.assertState(next);
    if(game?.journey&&!game.journey.preview&&game.phase!=='over')await journeys.abandon(game.journey.attemptId);
    const bound=db.registry.bindGame(accountId,next);
    await db.idle();
    await db.saveGame(bound);
    if(game?.collection&&game.phase!=='over')await db.registry.releaseGame(accountId,game.matchId);
    cancelLineup();clearTimeout(aiTimer);epoch++;game=bound;pendingLineup=bound;enemyPresetId=opponent.id;ui.attacker=ui.target=ui.reserve=null;ui.endShown=false;statsSort='kills';statsSide='all';save('arena',game.arenaId);persist();
    // Presentation progress is a profile preference, never a combat/save-schema change.
    save('openingMatch',game.matchId);
    if(cloudSync){const saved=await cloudSync.flush();if(!saved.canWrite||saved.pending)throw Error('La partie reste sur cet appareil, en attente de synchronisation.');}
  }
  async function installJourney(next,{opening=true,navigate=true,expectedMatch=game?.matchId||null}={}){
    if(expectedMatch!==(game?.matchId||null)){toast('Parcours pret. Reprends-le depuis Story.');return;}
    if(game?.collection&&game.phase!=='over'&&game.matchId!==next.matchId&&!game.journey?.preview)await db.registry.releaseGame(accountId,game.matchId);
    cancelLineup();clearTimeout(aiTimer);epoch++;game=next;lastStored='';ui.attacker=ui.target=ui.reserve=null;ui.endShown=false;
    const originView=ui.view,ticket=epoch;
    pendingLineup=navigate&&opening&&game.phase==='initiative'?game:null;
    save('openingMatch',opening&&game.phase==='initiative'?game.matchId:null);
    if(!next.journey.preview){await db.saveGame(next);persist();await db.idle();await cloudSync.flush();}
    if(navigate&&ui.view===originView&&epoch===ticket){ui.view='arena';KalistarDialogHistory.replace('#arena');}render();
  }
  async function startJourney(bookId){
    const originView=ui.view,ticket=epoch,expectedMatch=game?.matchId||null;
    if(!cloudPlayer)throw Error('Connecte-toi au site Kalistar pour obtenir les cartes des parcours.');
    const active=Object.values(journeys.snapshot().progress).find(p=>p.activeAttempt);
    if(active){
      if(active.id===bookId)return resumeJourney(bookId);
      if(!confirm('Abandonner le combat en cours pour ouvrir ce livre ? Les etapes deja gagnees restent conservees.'))return;
      await journeys.abandon(active.activeAttempt.id);
    }else if(game&&game.phase!=='over'&&!game.journey?.preview&&!confirm('Remplacer la partie en cours par ce parcours ? Ses archives seront conservees.'))return;
    const next=await journeys.start(bookId,Team.clone(teamDraft));await journeys.refresh().catch(error=>toast(error.message));await installJourney(next,{navigate:ui.view===originView&&epoch===ticket,expectedMatch});
  }
  async function resumeJourney(bookId){
    const originView=ui.view,ticket=epoch,expectedMatch=game?.matchId||null;
    const active=journeys.snapshot().progress[bookId]?.activeAttempt;if(!active)return startJourney(bookId);
    try{const next=await journeys.resume(active.id);await installJourney(next,{opening:false,navigate:ui.view===originView&&epoch===ticket,expectedMatch});}
    catch(error){
      if(error.code==='runtime_changed'&&confirm('Cette etape utilise d anciennes regles. La recommencer en conservant tes victoires ?')){await journeys.abandon(active.id);return startJourney(bookId);}
      throw error;
    }
  }
  async function previewJourney(bookId,stage=0){
    if(!journeys.snapshot().isAdmin)throw Error('Apercu reserve a l administration.');
    if(game&&game.phase!=='over'&&!game.journey?.preview&&!confirm('Ouvrir un apercu sans recompense et quitter cette partie ?'))return;
    const runtime=KalistarJourneyCombat.create(data),book=runtime.books.find(b=>b.id===bookId);
    if(!book||!Number.isInteger(stage)||stage<0||stage>=book.stages.length)throw Error('Etape inconnue.');
    const next=runtime.initial({id:crypto.randomUUID(),bookId,revision:book.revision,stage,seed:'preview-'+crypto.randomUUID(),deck:Team.clone(teamDraft),localProfile:accountId,cards:owned().map(c=>({...c,modelId:c.modelId||c.cardId}))});
    if(game?.journey&&!game.journey.preview&&game.phase!=='over')await journeys.abandon(game.journey.attemptId);
    next.journey.preview=true;await installJourney(next);
  }
  const gamingBook=KalistarGamingBook.create({userId:cloudPlayer?.userId||accountId}),gamingSeen=new Set();
  let gamingTimer=0,gamingFlow=false;
  function scheduleGamingBook(){
    clearTimeout(gamingTimer);
    if(ui.view!=='arena'||!KalistarGamingBook.victorious(game)||gamingSeen.has(game.matchId)||gamingFlow)return;
    const match=game.matchId;
    gamingTimer=setTimeout(()=>{
      if(ui.view!=='arena'||game?.matchId!==match||document.hidden||window.KALISTAR_INTRO_PENDING||document.querySelector('dialog[open]'))return;
      gamingSeen.add(match);void openVictoryStory({automatic:true}).catch(error=>toast(error.message));
    },3000);
  }
  async function openVictoryStory({automatic=false}={}){
    if(!KalistarGamingBook.victorious(game))return;
    const preview=!!game.journey.preview,match=game.matchId,ticket=epoch,bookId=game.journey.bookId;
    const state=await journeys.refresh();
    if(game?.matchId!==match||epoch!==ticket||ui.view!=='arena')return;
    if(automatic&&state.progress[bookId]?.claimed)return;
    if(!KalistarGamingBook.supports(state.books.find(book=>book.id===bookId)))return;
    gamingSeen.add(game.matchId);
    await setView('journeys');await playGamingBook(bookId,{preview,replay:!!state.progress[bookId]?.claimed});
  }
  async function playGamingBook(bookId,{preview=false,replay=false}={}){
    if(gamingFlow||ui.view!=='journeys')return;
    gamingFlow=true;const ticket=epoch;
    try{
      const state=await journeys.refresh(),book=state.books.find(b=>b.id===bookId),progress=state.progress[bookId];
      if(ui.view!=='journeys'||epoch!==ticket)return;
      if(!KalistarGamingBook.supports(book)||!(preview?state.isAdmin:progress?.completed))throw Error('Cette scène se débloque après la quatrième victoire de Momo.');
      journeyView.openBook(bookId);
      const finished=await gamingBook.open({replay:preview||replay});
      if(!finished||ui.view!=='journeys'||epoch!==ticket||preview||replay||progress.claimed)return;
      await claimJourney(bookId,{afterScene:true});
    }finally{gamingFlow=false;}
  }
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)scheduleGamingBook();});
  async function claimJourney(bookId,{afterScene=false}={}){
    if(!afterScene&&KalistarGamingBook.supports(journeys.snapshot().books.find(book=>book.id===bookId)))return playGamingBook(bookId);
    const ticket=epoch;
    const result=await journeys.claim(bookId);await ownershipChanged();
    if(ui.view!=='journeys'||epoch!==ticket)return;
    if(await journeyView.revealReward(E.byId[result.card.modelId],{alreadyOwned:result.alreadyOwned})){
      await journeys.acknowledge(bookId);
      if(ui.view==='journeys'&&epoch===ticket)await journeyView.revealSequel(bookId,4);
    }
  }
  async function claimJourneyEquipment(bookId,stage){
    const ticket=epoch;
    const result=await journeys.claimEquipment(bookId,stage);await ownershipChanged();
    if(ui.view!=='journeys'||epoch!==ticket)return;
    const item=KalistarWeapons.weapons.find(w=>w.id===result.equipmentId);
    if(!item)throw Error('Equipement de parcours indisponible.');
    if(await journeyView.revealEquipment(item,{alreadyOwned:result.alreadyOwned})){
      await journeys.acknowledgeEquipment(bookId,stage);
      if(ui.view==='journeys'&&epoch===ticket&&stage<6)await journeyView.revealSequel(bookId,stage+1);
    }
  }
  async function journeyStep(state,method,args=[]){
    if(state.journey&&!state.journey.preview)return journeys.move(state,[{method,args}]);
    const next=E.clone(state);E[method](next,...args);return next;
  }
  function retainJourney(next){
    if(next?.journey&&!next.journey.preview&&game?.matchId===next.matchId&&next.journey.sequence>game.journey.sequence&&!cloudBlocked()){game=next;epoch++;}
  }
  function arenaRule(a,source=data){
    const crystal=a.element&&a.element!=='NONE'?(source.elements[a.element]?.label||a.element)+' : +'+(a.elementBonus||0)+' ATK':a.homeCharacters?.length?'Sans bonus de cristal':'Terrain neutre';
    const home=(a.homeCharacters||[]).map(id=>source.cards.find(c=>c.characterId===id)?.name||id);
    return esc(crystal+(home.length?' · '+home.join(', ')+' : +'+(a.homeAttack||0)+' ATK / +'+(a.homeDefense||0)+' DEF':''));
  }
  function arenaChoices(id){return `<fieldset class="arena-options"><legend>Lieu de la rencontre</legend>${arenas.map(a=>`<label class="arena-option"><input type="radio" name="arena" value="${a.id}" ${arenaById(id).id===a.id?'checked':''}><img src="${a.image}" alt="${a.name}" loading="lazy" decoding="async"><span>${a.name}<small>${esc(a.subtitle)}</small><small class="arena-bonus-rule">${arenaRule(a)}</small></span></label>`).join('')}</fieldset>`;}
  function matchDeckSources(){
    let saved=[];try{saved=builder().listDecks();}catch{}
    return [{...Team.clone(teamDraft),id:'active'},...saved.map(value=>({...Team.clone(value),id:'saved:'+value.id}))];
  }
  function matchDeckOptions(selected){return matchDeckSources().map(value=>`<option value="${esc(value.id)}" ${value.id===selected?'selected':''}>${esc(value.name)}</option>`).join('');}
  function matchDeckByChoice(choice){return matchDeckSources().find(value=>value.id===choice)||null;}
  function matchOpponentByChoice(choice){return choice==='random'?matchLobby.random:choice.startsWith('saved:')?matchDeckByChoice(choice):{...Team.fromPreset(validatedPreset(choice)),id:choice};}
  function matchDeckSummary(value,errors){
    const captain=E.byId[value?.captain];
    return `<figure class="match-captain" data-captain="${esc(captain?.id||'')}">${captain?`<img class="match-captain-art" src="${artImage(captain)}" alt="${esc(captain.name)}"><img class="match-captain-crown" src="assets/ui/captain-crown-v1.webp" alt=""><figcaption>${esc(captain.name)}</figcaption>`:`<div class="match-captain-empty">${icon('crown')}<span>Capitaine à choisir</span></div>`}</figure>${errors.length?`<p class="match-deck-state is-invalid">${icon('triangle-alert')}<span>${esc(errors[0])}</span></p>`:''}`;
  }
  function matchArenaSummary(id){
    const a=arenaById(id);
    return `<img src="${a.image}" alt=""><div class="match-arena-copy"><h3>${esc(a.name)}</h3><div class="match-arena-rule">${icon(a.element&&a.element!=='NONE'?'gem':'compass')}<span>${arenaRule(a)}</span></div></div>`;
  }
  function matchArenaOptions(id){return `<div class="match-arena-controls"><label class="match-arena-select"><span class="sr-only">Arène</span><select name="arena" id="match-arena">${arenas.map(a=>`<option value="${esc(a.id)}" ${arenaById(id).id===a.id?'selected':''}>${esc(a.name)}</option>`).join('')}</select></label><button type="button" data-action="match-random-arena" title="Arène au hasard" aria-label="Arène au hasard">${icon('shuffle')}</button></div>`;}
  function refreshMatchLobby(){
    const form=$('#new-game-form');if(!form)return;
    const playerChoice=$('#player-match-deck').value,player=matchDeckByChoice(playerChoice),playerErrors=player?deckErrors(player):['Deck introuvable.'];
    const enemyChoice=$('#enemy-deck-preset').value;let enemy=null,enemyErrors=[];
    try{enemy=matchOpponentByChoice(enemyChoice);if(!enemy)throw new Error('Equipe introuvable.');enemyErrors=E.validateComposition(enemy);}catch(error){enemyErrors=[error.message];}
    $('#match-player-preview').innerHTML=matchDeckSummary(player||[],playerErrors);
    $('#match-enemy-preview').innerHTML=matchDeckSummary(enemy,enemyErrors);
    const arenaId=new FormData(form).get('arena');$('#match-arena-summary').innerHTML=matchArenaSummary(arenaId);
    const mode=$('#game-mode').value,enemyTitle=$('#match-enemy-title');
    const ai=KalistarAI.get($('#match-ai-profile').value)||KalistarAI.get('soren');
    enemyTitle.textContent=mode==='ai'?ai.name.toLocaleUpperCase('fr-FR')+' · '+ai.title:'JOUEUR 2';
    $('#match-ai-controls').hidden=mode!=='ai';
    $('#match-ai-profile').disabled=mode!=='ai'||preMatch.busy||matchLobby.launching;
    $('#match-ai-summary').innerHTML=`${icon(ai.icon)}<div><strong>${esc(ai.style)}</strong><span>${esc(ai.priorities)}</span></div>`;
    $('#enemy-deck-label').textContent=mode==='ai'?'Deck IA':'Deck du joueur 2';
    const submit=form.querySelector('[type="submit"]');submit.disabled=!!(preMatch.busy||matchLobby.launching||playerErrors.length||enemyErrors.length||!arenas.some(a=>a.id===arenaId));
    icons();
  }
  function shuffleMatchOpponent(){
    if(preMatch.busy||matchLobby.launching)return;
    const difficulty=$('#match-difficulty').value,seed=crypto.randomUUID();
    const team=Matchmaking.generate({seed,difficulty});
    const target=$('#match-enemy-preview');
    preMatch.shuffle(target,step=>{
      const caption=target.querySelector('figcaption');
      if(caption)caption.textContent=E.byId[team.formation[step%5]].name;
    },()=>{
      matchLobby.random=team;$('#enemy-deck-preset').value='random';enemyPresetId='random';
      save('matchDifficulty',difficulty);refreshMatchLobby();
      $('#match-shuffle-status').textContent='Adversaire tiré au hasard.';
    });
  }
  function shuffleMatchArena(){
    if(preMatch.busy||matchLobby.launching)return;
    const select=$('#match-arena'),id=KalistarMatchmaking.arena(arenas,select.value,crypto.randomUUID());
    const target=$('#match-arena-summary'),start=arenas.findIndex(a=>a.id===select.value);
    preMatch.shuffle(target,step=>{target.querySelector('h3').textContent=arenas[(start+step+1)%arenas.length].name;},()=>{
      select.value=id;refreshMatchLobby();$('#match-shuffle-status').textContent='Arène tirée au hasard.';
    });
  }
  function showArenaPicker(){
    if(rolling)return toast('Le duel se termine…');
    if(game&&game.phase!=='setup')return toast('Arène verrouillée : la rencontre a commencé.');
    modal('arena-dialog',head('Choisir une arène')+`<div class="dialog-body"><form id="arena-form">${arenaChoices(game?.arenaId||load('arena','ruins'))}<div class="actions"><button type="button" data-action="close">Annuler</button><button class="primary" type="submit">${icon('check')}Choisir cette arène</button></div></form></div>`);
  }
  function showMatchStats(state=reportGame||game,archive=state===reportGame?reportArchive:null){
    const focused=$('#match-dialog').contains(document.activeElement)?document.activeElement:null;
    const focusAction=focused?.dataset.action,focusId=focused?.dataset.id,focusLabel=focused?.getAttribute('aria-label');
    const battleScroll=state===reportGame&&$('#match-dialog .match-report')?.dataset.tab==='battle'?$('#match-dialog .match-view').scrollTop:0;
    if(state!==reportGame){statsTab=state?.phase==='over'?'awards':'lineup';statsPage=0;statsGroup='core';statsAward=0;statsSpotlight='rating';statsSide='all';statsBattle=null;}
    reportGame=state;reportArchive=archive;
    if(state)modal('match-dialog',head(state.phase==='over'?'Palmarès de la rencontre':'Statistiques du match')+KalistarMatchReport.render(state,{sort:statsSort,side:statsSide,tab:statsTab,page:statsPage,group:statsGroup,award:statsAward,spotlight:statsSpotlight,battle:statsBattle,profiles:archive?.profiles,arenas:archive?.arenas,rules:archive?.rules}));
    if(statsTab==='battle')$('#match-dialog .match-view').scrollTop=battleScroll;
    if(focusAction){
      const controls=[...$('#match-dialog').querySelectorAll('[data-action]')].filter(b=>b.dataset.action===focusAction&&!b.disabled&&b.getClientRects().length);
      const paging=focusAction==='stats-page'||focusAction==='stats-award'||focusAction==='stats-battle';
      const control=focused?.matches('.battle-point')?$('#match-dialog .battle-point[aria-pressed=true]'):controls.find(b=>paging?b.getAttribute('aria-label')===focusLabel:b.dataset.id===focusId)||(paging?controls[0]:null);
      (control||$('#match-dialog [role=tab][aria-selected=true]'))?.focus({preventScroll:true});
    }
  }
  function newGameDialog(){
    preMatch.cancel();matchLobby.launching=false;
    const arenaId=game?.arenaId||load('arena','ruins'),player=matchDeckSources()[0];
    if(enemyPresetId==='random'&&!matchLobby.random)enemyPresetId='enemy';
    const difficulty=load('matchDifficulty','balanced'),aiProfile=(KalistarAI.get(load('aiProfile','soren'))||KalistarAI.get('soren')).id;
    $('#new-game-dialog').classList.add('arena-picker-dialog','pre-match-dialog');
    modal('new-game-dialog',head('Préparation')+`<div class="dialog-body"><form id="new-game-form" class="pre-match-form">
      <div class="match-lobby-scroll">
      <section class="match-roster" aria-label="Composition des équipes">
      <div class="match-lobby-bar"><h3 class="match-section-title">Face-à-face</h3><label class="match-mode-control"><span class="sr-only">Rencontre</span><select id="game-mode"><option value="ai">Solo · contre l’IA</option><option value="local">Duel local · 2 joueurs</option></select></label></div>
      <div class="matchup-decks">
        <section class="match-side-player"><h3 class="match-side-heading">VOTRE ÉQUIPE</h3><div id="match-player-preview">${matchDeckSummary(player,deckErrors(player))}</div><label class="match-deck-select"><span>Deck de départ</span><select id="player-match-deck">${matchDeckOptions(player.id)}</select></label></section>
        <div class="match-versus" aria-hidden="true"><span>VS</span>${icon('swords')}</div>
        <section class="match-side-enemy"><h3 class="match-side-heading" id="match-enemy-title">ADVERSAIRE IA</h3><div id="match-enemy-preview"></div><label class="match-deck-select"><span id="enemy-deck-label">Deck IA</span><select id="enemy-deck-preset">${presetOptions(enemyPresetId)}<option value="random" ${enemyPresetId==='random'?'selected':''}>Composition au hasard</option>${builder().listDecks().filter(d=>!E.validateComposition(d).length).map(d=>`<option value="saved:${d.id}" ${enemyPresetId==='saved:'+d.id?'selected':''}>${esc(d.name)} · Equipe</option>`).join('')}</select></label></section>
      </div></section>
      <div class="match-settings">
      <section class="match-opponent-section" aria-labelledby="match-opponent-heading"><h3 class="match-section-title" id="match-opponent-heading">${icon('swords')}Adversaire</h3>
      <div class="match-ai-controls" id="match-ai-controls"><label><span>Style de jeu</span><select id="match-ai-profile" aria-describedby="match-ai-summary">${KalistarAI.profiles.map(p=>`<option value="${p.id}" ${p.id===aiProfile?'selected':''}>${esc(p.name)} · ${esc(p.title)}</option>`).join('')}</select></label><div class="match-ai-summary" id="match-ai-summary" aria-live="polite"></div></div>
      <div class="match-opponent-controls"><label><span>Cohésion adverse</span><select id="match-difficulty">${[['relaxed','Détente'],['balanced','Équilibré'],['tactical','Tactique']].map(([id,name])=>`<option value="${id}" ${difficulty===id?'selected':''}>${name}</option>`).join('')}</select></label><button type="button" data-action="match-random-opponent">${icon('shuffle')}Deck au hasard</button></div></section>
      <section class="match-arena-section" aria-labelledby="match-arena-heading"><h3 class="match-section-title" id="match-arena-heading">${icon('map')}Champ de bataille</h3><div class="match-arena-showcase" id="match-arena-summary">${matchArenaSummary(arenaId)}</div>${matchArenaOptions(arenaId)}</section>
      </div>
      <details class="match-advanced"><summary>${icon('settings-2')}Options avancées</summary><label>Graine des dés<input id="game-seed" maxlength="60" value="KALI-${Math.floor(Math.random()*999999)}" required></label></details>
      ${game&&game.phase!=='over'?'<p class="validation match-replace-warning">Cette rencontre remplacera la partie actuellement en cours. Son historique restera archivé.</p>':''}
      <span id="match-shuffle-status" class="sr-only" role="status"></span></div>
      <footer class="match-footer"><button type="button" data-action="close" aria-label="Retour">${icon('arrow-left')}Retour</button><button class="primary match-launch" type="submit">${icon('swords')}<span>Lancer la rencontre</span>${icon('chevron-right')}</button></footer>
    </form></div>`);
    refreshMatchLobby();
  }
  function buffs(p,u,side){
    const E=matchEngine(game);
    const f=E.synergy(p,u,'faction'),r=E.synergy(p,u,'race'),arena=E.arenaBonuses(game,u),ca=E.captainBonus(game,u,'attack'),cd=E.captainBonus(game,u,'defense');
    const chip=(key,text,title)=>`<button class="buff-chip ${key}" data-action="bonus" data-side="${side}" data-uid="${u.uid}" data-bonus="${key}" title="${title}" aria-label="${title}">${text}</button>`;
    return `${f?chip('faction','ATK +'+f,'Bonus de faction : ATK +'+f):''}${r?chip('race','DEF +'+r,'Bonus de race : DEF +'+r):''}${ca||cd?chip('captain',icon('crown')+(ca?' ATK +'+ca:'')+(cd?' DEF +'+cd:''),'Commandement : ATK +'+ca+' / DEF +'+cd):''}${arena.attack||arena.defense?chip('arena','A +'+arena.attack+'/'+arena.defense,'Arène : ATK +'+arena.attack+' / DEF +'+arena.defense):''}`;
  }
  function traitBadge(side,u){
    const keys=E.traits(u);if(!keys.length)return '';
    return '<div class="trait-stack" aria-label="Buffs actifs">'+keys.map(key=>{
      const info=traitInfo[key],title=info.name+(u[key]>1?' : +'+u[key]+(key==='ward'?' DEF':' ATK'):' actif');
      return `<button class="life-badge trait-badge ${key}-badge ${key==='luck'?'clover-badge':''}" data-action="bonus" data-side="${side}" data-uid="${u.uid}" data-bonus="${key}" aria-label="${title}" title="${title}"><img src="${asset('effets',info.asset)}" alt="">${u[key]>1?`<b>${u[key]}</b>`:''}</button>`;
    }).join('')+'</div>';
  }
  function reserveTrait(u){
    const keys=E.traits(u);if(!keys.length)return '';
    return '<span class="reserve-traits">'+keys.map(key=>`<span class="reserve-trait" title="${traitInfo[key].name}"><img src="${asset('effets',traitInfo[key].asset)}" alt="${traitInfo[key].name}">${u[key]>1?`<b>${u[key]}</b>`:''}</span>`).join('')+'</span>';
  }
  function canDeployReserve(side,uid,slot){
    if(rolling||!game||game.mode==='ai'&&side===1||!(game.phase==='setup'||game.phase==='replace'&&game.replacing===side))return false;
    const E=matchEngine(game);
    if(E.equipmentChoice(game))return false;
    const p=game.players[side],u=p?.reserve.find(u=>u.uid===uid);
    return !!u&&Number.isInteger(slot)&&slot>=0&&slot<5&&E.card(u).positions.includes(slot+1)&&(game.phase==='setup'||!p.board[slot]);
  }
  function placeReserve(side,uid,slot){
    if(!canDeployReserve(side,uid,slot))throw new Error('Cette carte ne peut pas occuper cette position.');
    const next=E.clone(game);
    if(next.players[side].board[slot])E.recall(next,side,slot);
    E.deploy(next,side,uid,slot);E.assertState(next);game=next;ui.reserve=null;
  }
  function arenaCardPrompt(side,u,{beneficiary=false,compatible=false}={}){
    if(rolling||presentationOpening||!game)return '';
    if(E.equipmentChoice(game))return beneficiary?'support':'';
    if(game.phase==='choose'&&u&&!(game.mode==='ai'&&game.turn===1)){
      return side===game.turn?(ui.attacker===null?'attacker':''):(ui.target===null?'target':'');
    }
    if(beneficiary)return 'support';
    return compatible?'placement':'';
  }
  function supportDecision(s,gift){
    if(presentationOpening)return null;
    if(gift){
      if(!KalistarUltimateUI.targetChoice(gift)||KalistarUltimateUI.automatic(s,gift)||!gift.targets?.length)return null;
      const trait=Object.values(KalistarDuelDecisions.support).find(item=>item.key===gift.trait);
      return {source:gift.sourceUid,targets:gift.targets,color:trait?.color||'#e2c48d',art:trait?'<img src="'+asset('effets',trait.asset)+'" alt="">':KalistarDuelDecisions.symbol(KalistarWeaponCards.effectIcon(gift.weapon))};
    }
    const trait=KalistarDuelDecisions.support[s.phase],duel=s.duel;
    if(!trait||!duel||s.mode==='ai'&&duel.side===1)return null;
    const allies=s.players[duel.side].board.filter(Boolean);
    const ready=allies.filter(u=>!u[trait.key]);
    // A full team still needs a legal recipient to resolve the support action.
    return {source:duel.attacker,targets:allies.map(u=>u.uid),allHeld:!ready.length,
      color:trait.color,art:'<img src="'+asset('effets',trait.asset)+'" alt="">'};
  }
  function board(side,support,gift){
    const E=matchEngine(game),data=E.data;
    const p=game.players[side],selectedReserve=p.reserve.find(u=>u.uid===ui.reserve);
    const stats=E.matchStats(game),performance=new Map(stats.units.map(u=>[u.uid,u]));
    const participants=consoleParticipants(game),chosen=side===participants.side?participants.a:participants.b;
    const mobileStats=!support&&chosen&&p.board.includes(chosen)&&['choose','attack','kalistel','defense','result'].includes(game.phase)?`<div class="mobile-duel-stats" role="group" aria-label="${esc(E.card(chosen).name)} · statistiques du match">${KalistarMatchMetrics.strip(performance.get(chosen.uid),stats)}</div>`:'';
    return `${mobileStats}<div class="formation cross-formation ${side?'right-cross':'left-cross'}" data-player="${side}">${p.board.map((u,slot)=>{
      const c=u?E.card(u):null,duel=['attack','kalistel','defense','result'].includes(game.phase)?game.duel:null;
      const isA=!!u&&!support&&(duel?duel.side===side&&duel.attackerSlot===slot:game.phase==='choose'&&game.turn===side&&ui.attacker===slot),isT=!!u&&!support&&(duel?duel.side!==side&&duel.targetSlot===slot:game.phase==='choose'&&game.turn!==side&&ui.target===slot);
      const equipmentBeneficiary=u&&KalistarUltimateUI.canTarget(game,gift,u.uid);
      const beneficiary=!!u&&!!support?.targets.includes(u.uid),source=!!u&&support?.source===u.uid;
      const grantKey=KalistarDuelDecisions.support[game.phase]?.key,grantName=grantKey?traitInfo[grantKey].name:'';
      const charged=beneficiary&&!gift&&!!u[grantKey],blocked=charged&&!support.allHeld;
      const grantTitle=equipmentBeneficiary?`Attribuer ${gift.weapon.name} : ${KalistarWeaponCards.effectLabel(gift.weapon)} à ${c.name}`:beneficiary?`Attribuer ${grantName} à ${c.name}${u[grantKey]?' · déjà actif, sans charge supplémentaire':''}`:'';
      const saved=u&&game.duel?.reraised===u.uid?'reraise-saved':'';
      const prompt=arenaCardPrompt(side,u,{beneficiary:beneficiary&&!blocked,compatible:!!selectedReserve&&canDeployReserve(side,selectedReserve.uid,slot)});
      const cue=(source?KalistarDuelDecisions.seal('source',support.art):'')+(beneficiary?KalistarDuelDecisions.seal(charged?'held':'target',charged?icon('check'):support.art):'');
      return `<div class="slot ${side?'enemy':''} ${isA?'selected':''} ${isT?'target':''} ${isA||isT?'challenger':''} ${saved} ${beneficiary?'trait-eligible':''} ${selectedReserve&&canDeployReserve(side,selectedReserve.uid,slot)?'compatible':''}" ${source?'data-decision-source':''} ${beneficiary?`data-decision-target="${charged?'held':'ready'}"`:''} data-position="${slot+1}" data-key="${side}-${slot}" data-unit="${u?.uid||''}" data-element="${c?.element||''}" style="--element-color:#${elementInfo(c,data).color}"><div class="position-label">${KalistarPositions.markup(slot+1)}</div><button class="slot-card ${u?'':'empty'}" ${prompt?`data-arena-prompt="${prompt}"`:''} data-action="${equipmentBeneficiary?'equipment-recipient':'slot'}" ${equipmentBeneficiary?`data-uid="${u.uid}"`:''} data-side="${side}" data-slot="${slot}" ${support&&(!beneficiary||blocked)?'disabled':''} aria-pressed="${isA||isT}" ${beneficiary?`title="${esc(grantTitle)}"`:''} aria-label="${beneficiary?esc(grantTitle):`${side?'Adversaire':'Joueur'} P${slot+1}${c?' '+c.name:', emplacement libre'}`}">${c?`<img src="${duelImage(c)}" alt="${c.name}" width="797" height="1388" draggable="false">${u&&E.captainUnit(game,side)?.uid===u.uid?`<span class="arena-captain ${E.captainBonus(game,u,'attack')||E.captainBonus(game,u,'defense')?'is-commanding':''}" role="img" aria-label="Capitaine : ${esc(c.name)}" title="Capitaine"><img src="${KalistarSite.url('assets/ui/captain-crown-v1.webp')}" alt="" aria-hidden="true" draggable="false"></span>`:''}`:icon('plus')}${cue}</button>${(isA||isT)&&hasCrystal(c,data)?'<canvas class="element-aura" aria-hidden="true"></canvas>':''}${u?traitBadge(side,u):''}${c?`<button class="inspect" data-action="detail" data-id="${c.id}" data-side="${side}" data-uid="${u.uid}" aria-label="Inspecter ${c.name}" title="Inspecter ${c.name}">${icon('scan-eye')}</button>`:''}<div class="slot-buffs">${u?buffs(p,u,side):''}</div>${isA||isT?KalistarMatchMetrics.strip(performance.get(u.uid),stats):''}</div>`;
    }).join('')}</div>`;
  }
  function sideHeading(side){const p=game.players[side];return `<div class="side-heading"><div class="player-name ${side?'enemy':'ally'}">${side?(game.mode==='ai'?KalistarAI.name(game)+' · IA':'Joueur 2'):'Joueur 1'}${game.turn===side&&game.phase!=='setup'?' · ATK':''}</div><div class="resources"><span>${p.board.filter(Boolean).length}/5</span><button data-action="reserves" data-side="${side}">${icon('layers-3')}${p.reserve.length}</button><button data-action="grave" data-side="${side}">${icon('skull')}${p.dead.length}</button></div></div>`;}
  function dice(side){
    const E=matchEngine(game),data=E.data;
    const d=['attack','kalistel','defense','clover','potion','physical','heart','guard','result'].includes(game.phase)?game.duel:null,isAttack=d?d.side===side:game.turn===side,rolls=d?(isAttack?d.attackRolls:d.defenseRolls):[],die=rolls.at(-1);
    const selected=game.phase==='choose'?game.players[side].board[isAttack?ui.attacker:ui.target]:null;
    const participants=consoleParticipants(game),unit=side===participants.side?participants.a:participants.b,c=unit?E.card(unit):null;
    const locked=!!d,element=c?.element||'NONE',crystal=element==='NONE'?'':asset('cristaux',element);
    const weapon=c&&element==='NONE'?asset('armes',String(c.weapon_index).padStart(2,'0')):'';
    const stageData=`data-selected="${!!c}" data-locked="${locked}" data-element="${element}" data-crystal="${crystal}" data-weapon="${weapon}" data-color="#${data.elements[element]?.color||'B8C7BC'}" data-slot="${d?(isAttack?d.attackerSlot:d.targetSlot)+1:0}" data-role="${isAttack?'ATK':'DEF'}" data-result="${die||''}"`;
    const name=d?(isAttack?d.attackerName:d.targetName):selected?E.card(selected).name:'En attente';
    const active=(game.phase==='attack'&&game.turn===side)||(game.phase==='defense'&&game.turn!==side);
    const charges=E.kalistelRemaining(game,side),available=game.phase==='kalistel'&&game.turn===side&&!(game.mode==='ai'&&side===1)&&!rolling&&!E.equipmentChoice(game);
    const hint=`Éclat de Kalistel · ${charges}/2 · Relancer l’attaque, nouveau résultat obligatoire`;
    const shard=game.kalistel?`<button class="kalistel-control ${charges?'':'depleted'}" data-action="kalistel" data-side="${side}" ${available?'':'disabled'} title="${hint}" aria-label="${hint}">${available?icon('rotate-cw'):''}<span class="kalistel-art" aria-hidden="true"><img src="${asset('cristaux','RAINBOW')}" alt="" draggable="false"></span><span class="kalistel-charges" aria-hidden="true">${[0,1].map(i=>`<i class="${i<charges?'lit':''}"></i>`).join('')}</span></button>`:'';
    return `<div class="duel-die player-${side} ${active?'active':''}" data-player="${side}"><div class="dice-owner">Joueur ${side+1}<span>${isAttack?'ATK':'DEF'}</span></div><b>${esc(name)}</b><div class="dice-well"><div class="dice-stage" ${stageData} data-player="${side}" data-value="${die||6}" role="img" aria-label="${weapon?esc(c.weapon):'Kalistel'} du joueur ${side+1}${die?' : '+die:' en attente'}"><div class="die-fallback"><img src="${weapon||crystal||'assets/navigation/kalistel-rainbow-v2.webp'}" alt="" draggable="false"></div></div>${shard}</div><small>${die?die+' · '+esc(dieLabel(isAttack?d.attackValue:d.defenseValue,isAttack)):'En attente'}</small></div>`;
  }
  function consoleParticipants(s){
    const d=['attack','kalistel','defense','clover','potion','physical','heart','guard','result'].includes(s.phase)?s.duel:null,side=d?.side??s.turn;
    const unit=(player,uid)=>[...player.board,...player.reserve,...player.dead].find(u=>u?.uid===uid);
    return {side,a:d?unit(s.players[side],d.attacker):s.phase==='choose'?s.players[side].board[ui.attacker]:null,b:d?unit(s.players[1-side],d.target):s.phase==='choose'?s.players[1-side].board[ui.target]:null};
  }
  function syncConsole(s=game){
    const node=$('.duel-console');if(!node||!s)return;
    const {a,b}=consoleParticipants(s),ac=a?matchEngine(s).card(a):null,bc=b?matchEngine(s).card(b):null;
    const color=c=>c&&matchData(s).elements[c.element]?'#'+matchData(s).elements[c.element].color:null;
    node.style.setProperty('--ritual-color',color(ac)||'#d3b7ab');
    node.style.setProperty('--ward-color',color(bc)||'#9acdd5');
    node.style.setProperty('--action-color',s.phase==='guard'?'#a6d8eb':s.phase==='heart'?'#ff96b7':s.phase==='potion'?'#8adbf5':s.phase==='physical'?'#f4b08a':s.phase==='clover'||s.duel?.autoDefense?'#9bebac':s.phase==='defense'?color(bc)||'#9acdd5':color(ac)||'#d3b7ab');
    node.dataset.phase=s.phase;node.dataset.element=ac?.element||'NONE';
    const gift=E.equipmentChoice(s),actor=gift?Number(gift.sourceUid[0]):['choose','attack','kalistel','clover','potion','physical','heart','guard'].includes(s.phase)?s.turn:s.phase==='defense'?1-s.turn:s.phase==='replace'?s.replacing:null;
    node.dataset.actingSide=actor===0||actor===1?String(actor):'';
  }
  function recapRow(key,label,value,bonus=true,help='',equipment=null){
    const symbols={baseAttack:'swords',weapon:'axe',element:'gem',faction:'flag',buff:'sparkles',barrier:'shield-half',baseDefense:'shield',race:'users',arenaAttack:'map',arenaDefense:'map',ward:'shield-check',captainAttack:'crown',captainDefense:'crown',equipmentAttack:'sword',equipmentDefense:'shield',ultimateAttack:'sparkles',ultimateDefense:'shield-plus'};
    return `<div class="recap-row${equipment?' recap-equipment':''}" data-bonus="${key}" ${help?`title="${esc(help)}"`:''}><span>${equipment?`<img class="recap-equipment-art" src="${esc(KalistarEquipmentFX.art(equipment))}" alt="${esc(KalistarWeapons.categories[KalistarWeapons.kind(equipment)].singular)}" draggable="false">`:icon(symbols[key])}${label}</span><b class="${value==null?'unknown':typeof value!=='number'?'conditional':bonus&&value>0?'positive':value<0?'negative':''}">${value==null?'…':bonus&&value>0?'+'+value:esc(value)}</b></div>`;
  }
  function equipmentRows(s,stat){
    const E=matchEngine(s);
    const {a,b}=consoleParticipants(s),d=s.duel;
    const bonus=['choose','setup'].includes(s.phase)?E.equipmentModifier(s,stat==='ATK'?a:b,stat):d?.equipment?.[stat==='ATK'?'attack':'defense'];
    const direct=d?.equipment?.[stat==='ATK'?'weapon':'protection'];
    const ordinary=[bonus,direct].filter(Boolean).map(entry=>{
      const w=s.equipment.definitions.find(w=>w.id===entry.weaponId);
      return recapRow(stat==='ATK'?'equipmentAttack':'equipmentDefense',esc(entry.name),entry.value,true,(w?.effect.trigger==='RETAINED_SIX'?'D6 conserv\u00e9 : ':'Relique : ')+entry.stat,w);
    }).join('');
    if(['choose','setup','replace'].includes(s.phase))return ordinary;
    return ordinary+KalistarUltimateUI.modifiers(s,stat).map(entry=>{
      const w=s.equipment?.definitions.find(w=>w.id===entry.weaponId),source=s.players.flatMap(p=>[...p.board,...p.reserve,...p.dead]).find(u=>u?.uid===entry.sourceUid);
      return recapRow(stat==='ATK'?'ultimateAttack':'ultimateDefense',esc(w?.name||'Relique'),entry.value,true,'Ultime'+(source?' de '+E.card(source).name:'')+' : '+stat,w);
    }).join('');
  }
  function detailEquipment(c,context){
    const state=detailState(context);
    if(!c||context?.profile&&!state)return null;
    if(context?.source==='deck'&&ui.view==='decks'){
      return KalistarEquipment.items(teamDraft.equipment).filter(item=>item.characterId===c.characterId).map(item=>{
        const w=KalistarWeapons.weapons.find(w=>w.id===item.id);
        return {weapon:w&&KalistarEquipment.compatible(w,c)?w:null,slot:item.slot,active:null};
      });
    }
    if(state){
      const units=state.players.flatMap(p=>[...p.board,...p.reserve,...p.dead]).filter(u=>u&&u.cardId===c.id&&(context.uid?u.uid===context.uid:context.instanceId?u.instanceId===context.instanceId:true));
      const u=units.length===1?units[0]:null;
      return u?matchEngine(state).equipmentViews(state,u):[];
    }
    return null;
  }
  function syncDetailEquipment(){
    const dialog=$('#detail-dialog'),state=detailState(ui.detailContext),states=detailEquipment((state?matchEngine(state):baseEngine).byId[ui.detail],ui.detailContext)||[];
    const visible=dialog.open&&!ui.art?states:[];
    window.KalistarEquipmentFX.mountDetail(dialog.querySelector('.detail-visual'),visible,{bonus:ui.detailContext?.source!=='deck',arena:ui.view==='arena'});
  }
  function equippedCard(c,context){
    const state=detailState(context),data=state?matchData(state):baseEngine.data;
    const states=detailEquipment(c,context);
    const entries=states||(!context?.profile?(db?.equipment.items(accountId,c.characterId)||[]).map(weapon=>({weapon,active:null})):[]);
    const source=context?.profile?'archive':states!==null?(context?.source==='deck'?'deck':'arena'):'profile';
    const items=entries.filter(state=>state.weapon&&(source!=='profile'||KalistarEquipment.compatible(state.weapon,c))).map(state=>{
      const w=state.weapon,category=KalistarWeapons.categories[KalistarWeapons.kind(w)];
      const runtime=source==='arena',status=runtime?state.status==='lost'?'Cible perdue':state.status==='spent'||state.status==='invalidated'?'Épuisée':state.status==='choice'?'Don à attribuer':state.targetUid?'Cible marquée':state.ready?'Éveillée':state.active?'Actif':'Inactif':'Porté';
      const card=KalistarWeaponCards.markup(w,{cards:data.cards,medallion:KalistarEquipmentFX.markup,url:p=>globalThis.KalistarSite?.url(p)||p,carrier:c,cardImage});
      return `<button type="button" class="card-equipped detail-equipment-card" data-action="equipment-detail" data-id="${esc(w.id)}" data-equipment-state="${runtime?(state.active?'active':'inactive'):'snapshot'}" title="${esc(w.condition)}" aria-label="${esc(category.singular+' : '+w.name+' · '+status+'. Voir la fiche équipement.')}"><span class="detail-equipment-art" aria-hidden="true">${card}</span><span class="detail-equipment-name">${esc(w.name)}</span><span class="detail-equipment-meta"><span>${icon(category.icon)}${esc(category.singular)}</span><b>${status}</b></span></button>`;
    }).join('');
    const label={deck:'Composition du deck · hors combat',arena:'Équipements du match · état en direct',profile:'Préférences du profil · hors combat',archive:state?'Équipements du match archivé':'Équipements non documentés dans cette fiche archivée'}[source];
    return `<section class="detail-equipment" data-equipment-source="${source}" aria-label="Équipements portés"><h3>Équipements portés</h3><p class="detail-source-note">${label}</p>${items?`<div class="detail-equipment-list">${items}</div>`:source==='archive'?'':`<p class="detail-equipment-empty">Aucun équipement ${source==='arena'?'dans ce match':source==='deck'?'dans ce deck':'sur ce profil'}.</p>`}</section>`;
  }
  function scoreTotals(side,attackLabel,attackValue,defenseLabel,defenseValue,preview=false){
    const scores=[{role:'attack',label:attackLabel,value:attackValue},{role:'defense',label:defenseLabel,value:defenseValue}];
    if(side===1)scores.reverse();
    const cell=(score,player)=>`<div class="score-player-${player}" data-score-player="${player}" data-score-role="${score.role}"><small class="score-owner">Joueur ${player+1}</small><span class="score-role">${score.label}</span><strong data-${preview?'preview-total':'total'}="${score.role}" class="${String(score.value).startsWith('-')?'negative':''}">${esc(score.value)}</strong></div>`;
    return `<div class="recap-totals ${preview?'preview-totals':''}">${cell(scores[0],0)}<span class="recap-versus">/</span>${cell(scores[1],1)}</div>`;
  }
  function compactRecap(content='',symbol=''){
    return `<div class="duel-recap duel-glance">${symbol?`<span class="duel-glance-emblem" aria-hidden="true">${icon(symbol)}</span>`:''}${content}${ib('duel-details','list-plus','Calculs et effets du duel','aria-haspopup="dialog" aria-controls="mobile-dialog"')}</div>`;
  }
  function previewRecap(s,compact){
    const E=matchEngine(s),data=E.data;
    const {side,a,b}=consoleParticipants(s),ac=a?E.card(a):null,bc=b?E.card(b):null,pair=!!a&&!!b;
    const weapon=pair?(data.weapons[ac.weapon]?.[bc.weapon]||0):null,element=pair?E.elementModifier(ac,bc):null;
    const faction=a?E.synergy(s.players[side],a,'faction'):null,race=b?E.synergy(s.players[1-side],b,'race'):null;
    const attackArena=a?E.arenaBonuses(s,a):null,defenseArena=b?E.arenaBonuses(s,b):null;
    const tokens=a?[a.mana?'M +'+a.mana:'',a.physical?'P +'+a.physical:''].filter(Boolean).join(' / ')||0:null;
    const barrier=pair?(hasCrystal(bc,data)&&ac.atk.some((v,i)=>typeof v==='number'&&ac.magic.includes(6-i))&&bc.defense.some((v,i)=>typeof v==='number'&&bc.barriers.includes(6-i))?'-'+E.rules.barrier+' possible':0):null;
    const ward=b?(b.ward?'+60 si physique':0):null;
    const fixed=pair?weapon+element+faction+attackArena.attack+(E.equipmentModifier(s,a,'ATK')?.value||0)+E.captainBonus(s,a,'attack'):null,defense=b?race+defenseArena.defense+(E.equipmentModifier(s,b,'DEF')?.value||0)+E.captainBonus(s,b,'defense'):null;
    const signed=v=>v==null?'…':v>0?'+'+v:String(v),row=recapRow;
    const arenaHelp=bonus=>bonus?`Cristal +${bonus.element} ATK ; affinité +${bonus.homeAttack} ATK / +${bonus.homeDefense} DEF.`:'Selon le personnage et le lieu';
    const totals=scoreTotals(side,'Modif. ATK',signed(fixed),'Bonus DEF',signed(defense),true);
    if(compact)return compactRecap(pair?totals:'',pair?'':'swords');
    return `<section class="duel-recap preview-recap ${!a&&!b?'pending-recap':''}" aria-label="Aperçu des forces engagées"><div class="recap-type">${icon('scan-eye')}<span>Forces engagées</span><small>AVANT L’ASSAUT</small></div>${row('baseAttack','Puissance ATK','À révéler',false)}${row('weapon','Arme',weapon)}${equipmentRows(s,'ATK')}${row('element','Cristal',element,true,pair?elementInfo(ac,data).label+' contre '+elementInfo(bc,data).label:'Selon les deux cristaux')}${row('faction','Faction',faction)}${s.composition?row('captainAttack','Capitaine Faction',a?E.captainBonus(s,a,'attack'):null):''}${row('arenaAttack','Arène ATK',attackArena?.attack,true,arenaHelp(attackArena))}${row('buff','Jeton',tokens,true,'M : attaque magique. P : attaque physique. Aucun jeton consommé avant le jet.')}${row('barrier','Barrière',barrier,true,'Seulement contre une attaque magique ; aucune barrière sans cristal.')}<div class="recap-defense">${row('baseDefense','Puissance DEF','À révéler',false)}${row('race','Race',race)}${s.composition?row('captainDefense','Capitaine Race',b?E.captainBonus(s,b,'defense'):null):''}${row('arenaDefense','Arène DEF',defenseArena?.defense,true,arenaHelp(defenseArena))}${equipmentRows(s,'DEF')}${row('ward','Garde',ward,true,'Ward 60 : prochaine défense numérique contre une ATK physique. Mort le contourne.')}</div>${totals}<p class="preview-note">Hors effets conditionnels</p></section>`;
  }
  function duelRecap(s,compact=false){
    const E=matchEngine(s),data=E.data;
    const d=['attack','kalistel','defense','clover','potion','physical','heart','guard','result'].includes(s.phase)?s.duel:null;
    if(!d?.attackRolls.length)return previewRecap(s,compact);
    const numeric=typeof d.attackValue==='number',final=d.formula;
    if(s.phase==='result'&&numeric&&!final)return compact?compactRecap('',d.defenseValue==='dodge'?'move-up-right':'shield-check'):`<div class="duel-recap special-recap">${icon(d.defenseValue==='dodge'?'move-up-right':'shield-check')}<span>${esc(format(d.defenseValue))}</span><span>Attaque annulée · aucun score appliqué</span></div>`;
    if(!numeric){
      const support=['retry','mana','buff_atk','revive','guard'].includes(d.attackValue),label=s.phase==='guard'?'Garde à attribuer':d.attackValue==='death'?'Mort · ignore les scores':s.phase==='heart'?'Reraise à attribuer':s.phase==='clover'?'Trèfle à attribuer':s.phase==='potion'?'Potion magique à attribuer':s.phase==='physical'?'Puissance physique à attribuer':dieLabel(d.attackValue,true);
      if(compact)return compactRecap(support?`<img class="duel-glance-effect" src="${asset('effets',d.attackValue)}" alt="">`:'',support?'':'swords');
      return `<div class="duel-recap special-recap">${support?`<img class="recap-clover" src="${asset('effets',d.attackValue)}" alt="">`:''}<span>${esc(label)}</span>${support?`<span>${d.attackValue==='guard'?'+60 DEF contre la prochaine ATK physique':d.attackValue==='revive'?'Une vie supplémentaire':d.attackValue==='mana'?'+60 à la prochaine attaque magique':d.attackValue==='buff_atk'?'+60 à la prochaine attaque physique':'Seconde chance en défense'}</span><span class="single-trait-note">Buffs différents cumulables.<br>Une seule charge par catégorie.</span>`:''}${d.defenseRolls.length?`<span>DEF · ${esc(format(d.defenseValue))}</span>`:''}</div>`;
    }
    const a=s.players[d.side].board[d.attackerSlot],b=s.players[1-d.side].board[d.targetSlot];
    if(!final&&(!a||!b))return '';
    // Resolved duels retain their original synergies, including an eliminated target.
    const f=final||{baseAttack:d.attackValue,weapon:data.weapons[E.card(a).weapon]?.[E.card(b).weapon]||0,element:E.elementModifier(E.card(a),E.card(b)),captainAttack:E.captainBonus(s,a,'attack'),captainDefense:E.captainBonus(s,b,'defense'),faction:E.synergy(s.players[d.side],a,'faction'),buff:s.phase==='kalistel'?a[d.magic?'mana':'physical']||0:d.buff||0,race:E.synergy(s.players[1-d.side],b,'race'),arenaAttack:E.arenaBonuses(s,a).attack,arenaDefense:E.arenaBonuses(s,b).defense,ward:d.magic?0:d.ward||b.ward||0,equipmentAttack:(d.equipment?.attack?.value||0)+(d.equipment?.weapon?.value||0)};
    const row=recapRow;
    const subtotal=Math.max(0,f.baseAttack+f.weapon+f.element+f.faction+f.buff+(f.arenaAttack||0)+(f.equipmentAttack||0)+(f.captainAttack||0)+(f.ultimateAttack??KalistarUltimateUI.total(s,'ATK')));
    const totals=scoreTotals(d.side,final?'ATK finale':'ATK avant DEF',final?f.attack:subtotal,final?'DEF finale':'DEF',final?f.defense:'…');
    if(compact)return compactRecap(totals,d.magic?'sparkles':'swords');
    return `<section class="duel-recap" aria-label="Détail des bonus du duel"><div class="recap-type">${icon(d.magic?'sparkles':'swords')}<span>${d.magic?'Attaque magique':'Attaque physique'}</span></div>${row('baseAttack','Puissance ATK · '+d.attackDie,f.baseAttack,false)}${row('weapon','Arme',f.weapon)}${equipmentRows(s,'ATK')}${row('element','Cristal',f.element)}${row('faction','Faction',f.faction)}${s.composition?row('captainAttack','Capitaine Faction',f.captainAttack||0):''}${row('arenaAttack','Arène ATK',f.arenaAttack||0)}${row('buff','Jeton',f.buff)}${row('barrier','Barrière',final?f.barrier:null)}<div class="recap-defense">${row('baseDefense','Puissance DEF'+(d.defenseDie?' · '+d.defenseDie:''),final?f.baseDefense:null,false)}${row('race','Race',f.race)}${s.composition?row('captainDefense','Capitaine Race',f.captainDefense||0):''}${row('arenaDefense','Arène DEF',f.arenaDefense||0)}${equipmentRows(s,'DEF')}${row('ward','Garde',final?f.ward||0:f.ward?'+60 si numérique':0)}</div>${!final&&d.defenseRolls.length?`<p class="recap-event">${esc(format(d.defenseValue))}${s.phase==='defense'?' · nouvel élan':''}</p>`:''}${totals}</section>`;
  }
  function duelAction(action,symbol,label,{disabled=false,mode=action}={}){
    return `<button class="primary ritual-action" data-action="${action}" data-mode="${mode}" ${disabled?'disabled':''}><span class="action-sigil" aria-hidden="true">${KalistarDuelDecisions.symbol(symbol)}</span><span class="action-label">${label}</span><span class="action-tail" aria-hidden="true">${icon(action==='next'?'chevrons-right':'chevron-right')}</span><span class="action-charge" aria-hidden="true"></span><span class="arena-action-cue" aria-hidden="true"></span></button>`;
  }
  function consoleBody(s=game){
    const E=matchEngine(s),data=E.data;
    const words=KalistarDuelDecisions.actions;
    const command=(action,name,options)=>duelAction(action,...words[name],options);
    const trait=KalistarDuelDecisions.support[s.phase];
    const gift=E.equipmentChoice(s),support=supportDecision(s,gift);
    let label,title,actions='';
    if(s.phase==='setup'){
      label='AVANT LE COMBAT';title='Formation initiale';actions=`<div class="setup-actions"><button class="formation-auto" data-action="auto-formation">${icon('shuffle')}Formation auto</button>${duelAction('start','swords','Commencer',{disabled:s.players.some(p=>p.board.some(u=>!u))})}</div>`;
    }else if(s.phase==='initiative'){
      label='INITIATIVE';title=words.initiative[1];
    }else if(s.phase==='choose'){
      const a=ui.attacker!==null?s.players[s.turn].board[ui.attacker]:null,b=ui.target!==null?s.players[1-s.turn].board[ui.target]:null;
      label=`JOUEUR ${s.turn+1} · CHOIX DU DUEL`;title=`${a?E.card(a).name:'Attaquant'} ${a&&b?'contre':' / '} ${b?E.card(b).name:'Cible'}`;
      if(s.turn===1&&s.mode==='ai')title=KalistarAI.name(s)+' choisit son duel';
      else actions=command('lock','engage',{disabled:!a||!b});
    }else if(s.phase==='kalistel'){
      const auto=s.mode==='ai'&&s.turn===1;
      label='ÉCLAT DE KALISTEL';title=s.duel.attackerName+' rassemble sa puissance';
      actions=auto?duelAction('accept-attack','check','Décision adverse…',{disabled:true}):command('accept-attack','accept',{disabled:rolling});
    }else if(trait){
      label=trait.label;title=support?.allHeld?'Déjà actif':s.duel.attackerName;
    }else if(s.phase==='attack'||s.phase==='defense'){
      const atk=s.phase==='attack',actor=atk?s.turn:1-s.turn,second=!atk&&s.duel.autoDefense,auto=second||s.mode==='ai'&&actor===1,retry=(atk?s.duel.attackRolls:s.duel.defenseRolls).length>0;
      const name=atk?s.duel.attackerName:s.duel.targetName;label=second?'SECONDE CHANCE':atk?'ATTAQUE':'DÉFENSE';title=name+(second?' saisit sa chance':retry?' rassemble ses forces':atk?' prépare son assaut':' fait front');
      const options={disabled:auto||rolling,mode:second?'luck':atk?'attack':'defense'};
      actions=auto?duelAction('roll','kalistel',second?'Seconde chance…':'Puissance en éveil…',options):command('roll',retry?'retry':atk?'attack':'defense',options);
    }else if(s.phase==='replace'){
      label=`RENFORTS · JOUEUR ${s.replacing+1}`;title='Position libérée';actions=command('auto-replace','reinforce',{disabled:s.mode==='ai'&&s.replacing===1});
    }else if(s.phase==='over'){
      label='FIN DE PARTIE';title=s.winner==='draw'?'Match nul':s.winner===0?'Victoire du joueur 1':s.mode==='ai'?KalistarAI.name(s)+' l’emporte':'Victoire du joueur 2';actions=duelAction('finale-show','trophy','Cérémonie');
    }else{
      const terminal=KalistarFinale.endsAfterResult(s,E);
      label='DUEL RÉSOLU';title=s.duel.traitRefreshed?'Déjà actif':s.duel.outcome;actions=command('next',terminal?'finish':'next',{disabled:rolling});
    }
    if(gift){
      if(gift.type==='ultimate'){
        label='ULTIME \u00b7 JOUEUR '+(Number(gift.sourceUid[0])+1);title=gift.weapon.name;
        const name=uid=>{const u=s.players.flatMap(p=>[...p.board,...p.reserve,...p.dead]).find(u=>u?.uid===uid);return u?E.card(u).name:uid;};
        actions=KalistarUltimateUI.choiceMarkup(s,gift,{art:KalistarEquipmentFX.art,name,busy:rolling});
      }else{
        const auto=s.mode==='ai'&&gift.sourceUid[0]==='1';
        const source=s.players.flatMap(p=>[...p.board,...p.reserve,...p.dead]).find(u=>u?.uid===gift.sourceUid),bonus=KalistarWeaponCards.effectLabel(gift.weapon);
        label=`${gift.weapon.name} · ${bonus}`;
        title=auto?'Attribution…':gift.trait==='reraise'&&source?'Dernier don de '+E.card(source).name:'Destinataire';
        actions=auto?'':`<div class="clover-choice-status eq-choice" role="status" data-source-uid="${esc(gift.sourceUid)}" data-weapon-id="${esc(gift.weapon.id)}" data-trait="${esc(gift.trait||'')}"><img src="${esc(KalistarEquipmentFX.art(gift.weapon))}" alt="${esc(gift.weapon.name)}"><span>${icon(KalistarWeaponCards.effectIcon(gift.weapon))}${esc(bonus)}</span></div>`;
      }
    }
    const {a}=consoleParticipants(s),element=a?E.card(a).element:null;
    const seal=support&&trait&&!gift?`<div class="duel-recap duel-glance decision-glance" style="--decision-color:${support.color}">${KalistarDuelDecisions.seal('source',support.art)}${trait.stat?`<b>+${trait.key==='ward'?60:E.rules.token_bonus} ${trait.stat}</b>`:''}</div>`:null;
    return `<div class="duel-status" tabindex="0" role="region" aria-label="État du duel"><div class="phase-label">${trait&&!gift?icon(trait.icon):hasCrystal({element},data)?`<img class="console-crystal" src="${asset('cristaux',element)}" alt="Cristal ${element}">`:icon(element==='NONE'?'circle-slash':'swords')}<span>${esc(label)}</span></div><h2 class="${s.phase==='result'?'outcome':''}">${esc(title)}</h2></div>${seal||duelRecap(s,true)}<div class="duel-actions">${actions}</div>`;
  }
  function reserveZone(side){
    const E=matchEngine(game),data=E.data;
    const p=game.players[side],hidden=game.mode==='ai'&&side===1,draggable=!hidden&&(game.phase==='setup'||game.phase==='replace'&&game.replacing===side);
    const slot=game.phase==='replace'&&game.replacing===side?replacementSlot():null;
    return `<div class="reserve-zone"><div class="reserve-heading"><h3>${slot===null?'Réserve':'Renfort '+KalistarPositions.markup(slot+1)} <span class="muted">${p.reserve.length}</span></h3></div><div class="reserve-cards">${p.reserve.map(u=>{const c=E.card(u),eligible=slot!==null&&canDeployReserve(side,u.uid,slot);return hidden?'<div class="reserve-card face-down"><img src="assets/back-obsidian-v1.webp" alt="Carte adverse face cachée" draggable="false"></div>':`<button class="reserve-card ${ui.reserve===u.uid?'selected':''} ${slot!==null?eligible?'reinforcement-eligible':'reinforcement-unavailable':''}" data-element="${c.element}" data-reserve-card data-uid="${u.uid}" data-side="${side}" ${draggable?'data-drag-reserve="true"':''} style="--element-color:#${elementInfo(c,data).color}" aria-label="${esc(c.name)} · ${c.positions.map(p=>'P'+p).join('/')} ${eligible?'· compatible P'+(slot+1):''}"><img src="${cardImage(c)}" alt="${c.name}" draggable="false">${eligible?`<span class="reserve-eligibility">${KalistarPositions.markup(slot+1)}</span>`:''}${reserveTrait(u)}</button>`;}).join('')||'<span class="muted">Aucune carte</span>'}</div></div>`;
  }
  function replacementSlot(){
    if(game?.phase!=='replace')return null;
    const E=matchEngine(game);
    const p=game.players[game.replacing],vacant=p.board.flatMap((u,i)=>!u&&p.reserve.some(r=>E.card(r).positions.includes(i+1))?[i]:[]);
    return vacant.includes(ui.replacementSlot)?ui.replacementSlot:vacant[0]??null;
  }
  function decorateArena(){
    const shell=$('.game-shell'),console=$('.duel-console');if(!shell||!console||!game)return;
    // A reload or return to a saved match is not a newly played action.
    const previous=arenaFrame;
    arenaFrame={matchId:game.matchId,turn:game.round,phase:game.phase};
    const fresh=previous&&previous.matchId===game.matchId&&previous.turn===game.round&&previous.phase!==game.phase;
    if(!previous||previous.phase!==game.phase||previous.turn!==game.round||previous.matchId!==game.matchId){
      pacePending=fresh&&fastDuels;
    }
    console.insertAdjacentHTML('beforeend','<span class="console-turn-light" aria-hidden="true"></span>');
    console.insertAdjacentHTML('beforeend','<span class="console-inlay" aria-hidden="true"></span>');
    const arena=matchArena(game),styles={aero:['wind','#acdccc','#152322','bridge'],hydro:['waves','#82dce3','#112429','water'],electro:['zap','#f2d668','#20232c','circuit'],pyro:['flame','#ee9b72','#2b1c1e','forge'],cryo:['snowflake','#b8eaf0','#1b2830','ice'],luxo:['sun','#e8d590','#262521','sun'],minero:['mountain','#b5cbae','#232922','stone'],herbo:['leaf','#a6d88d','#1b2a23','leaves'],hemato:['droplets','#ee879a','#291d28','gates'],necro:['moon','#b2aedf','#211f2e','gates'],geo:['brick-wall','#cfb87f','#282620','stone'],rainbow:['gem','#e4c5e2','#242231','prism'],z13:['pickaxe','#7fded6','#162a2c','circuit'],'trone-fer':['crown','#ddc799','#24282a','gates'],astraball:['goal','#e5b184','#242924','street'],ruins:['landmark','#b7c7ae','#232723','stone']};
    const [,accent,surface,material]=styles[arena.id]||styles.ruins;
    shell.dataset.arena=arena.id;console.dataset.material=material;console.style.setProperty('--arena-accent',accent);console.style.setProperty('--arena-surface',surface);
    const journey=journeyArenaContext(),menuLabel=journey?`Options du match, Story, ${journey.progressLabel}`:'Options du match';
    $('.arena-toolbar .tools').insertAdjacentHTML('beforeend',`<button class="icon-button mobile-only${journey?' journey-arena-options':''}" data-action="arena-menu" aria-label="${menuLabel}" title="${menuLabel}" aria-haspopup="dialog" aria-controls="mobile-dialog" aria-expanded="false">${icon('ellipsis')}${journey?`<span class="journey-arena-progress" aria-hidden="true">${journey.progress}</span>`:''}</button>`);
    shell.querySelectorAll('.resources [data-action]').forEach(button=>button.setAttribute('aria-label',(button.dataset.action==='reserves'?'Réserve':'Cimetière')+' du joueur '+(Number(button.dataset.side)+1)));
    console.insertAdjacentHTML('beforeend',`<div class="arena-crown" title="${esc(arena.name)}" aria-label="${esc(arena.name)}"><img src="assets/navigation/arena-v1.webp" alt="" width="128" height="128" draggable="false"></div>`);
    const score=[game.players[1].dead.length,game.players[0].dead.length];
    const opponent=KalistarAI.name(game);
    const toolbar=$('.arena-toolbar');toolbar.querySelector('.tools').insertAdjacentHTML('beforebegin',`<div class="match-scoreboard" role="group" aria-label="Score du match : Joueur 1 ${score[0]}, ${opponent} ${score[1]}"><div class="score-plate" data-score-side="0"><small>Joueur 1</small><strong data-kills="0">${score[0]}</strong></div><span class="score-seal" aria-hidden="true"><img src="assets/navigation/kalistel-rainbow-v2.webp" alt="" width="24" height="34"><small>10 KILLS</small></span><div class="score-plate" data-score-side="1"><small>${opponent}</small><strong data-kills="1">${score[1]}</strong></div></div>`);
    toolbar.querySelector('.tools').append(toolbar.querySelector('.board-navigation'));
    if(fresh&&game.phase==='result'&&game.match?.events.at(-1)?.kill){
      const point=KalistarBattleReport.model(game).kills.at(-1);
      if(point?.turn===game.round&&point.comeback){
        const panel=toolbar.querySelector('.match-scoreboard');
        panel.dataset.comeback=point.side;
        panel.querySelector('[data-score-side="'+point.side+'"]').classList.add('is-rallying');
        panel.setAttribute('aria-label',panel.getAttribute('aria-label')+' · Retour à un point');
      }
    }
    const timeline=turnTimeline();shell.classList.toggle('has-turn-timeline',!!timeline);
    if(timeline)toolbar.insertAdjacentHTML('afterend',timeline);
    if(game.phase==='replace'){
      const slot=replacementSlot(),target=$(`.formation[data-player="${game.replacing}"] .slot[data-position="${slot+1}"]`);
      target?.classList.add('replacement-target');
      if(target&&phoneLayout()&&!(game.mode==='ai'&&game.replacing===1))target.querySelector('.slot-card').setAttribute('aria-label','Ouvrir la réserve pour la position P'+(slot+1));
    }
    icons();
  }
  function turnTimeline(){
    if(['setup','over'].includes(game.phase))return '';
    if(game.phase==='initiative')return `<section class="turn-timeline is-pending" aria-label="Initiative en attente">${icon('dice-6')}</section>`;
    const steps=KalistarCombatTimeline.view(game),position=KalistarCombatTimeline.position(game);
    const current=`Round ${position.round}, tour ${position.turn}, joueur ${position.side+1}${game.phase==='result'?', résolu':game.phase==='replace'?', renforts':', attaque'}`;
    const roundLabel=(step,scope)=>step[scope+'Lead']?`<span class="tt-round tt-round-${scope}" style="--tt-span:${step[scope+'Span']}" aria-hidden="true">R${step.round}<b>J${step.side+1}</b></span>`:'';
    return `<section class="turn-timeline" aria-label="Progression du combat"><span class="tt-now" role="status" aria-label="${current}"></span><ol>${steps.map(step=>`<li class="${step.side?'is-enemy':'is-ally'} ${step.past?'is-past':''} ${step.current?'is-current':''} ${step.resolved?'is-resolved':''} ${step.desktopLead?'round-start':''} ${step.phoneLead?'phone-round-start':''}" data-turn-side="${step.side}" data-turn-round="${step.turn}" data-combat-round="${step.round}" data-phone="${step.phone}" ${step.current?'aria-current="step"':''} aria-label="Round ${step.round}, tour ${step.turn}, joueur ${step.side+1}${step.past?', passé':step.resolved?', résolu':step.current?', en cours':', à venir'}" title="Round ${step.round} · Tour ${step.turn} · Joueur ${step.side+1}">${roundLabel(step,'desktop')}${roundLabel(step,'phone')}<span class="tt-stop" aria-hidden="true"><span class="tt-dot">${step.resolved?icon('check'):''}</span><span class="tt-turn">T${step.turn}</span></span></li>`).join('')}</ol></section>`;
  }
  function weaponMatchupGrid(attacker){
    const data=matchData(game);
    const weapons=Object.keys(data.weapons);
    return weapons.map((defender,index)=>{
      const modifier=data.weapons[attacker]?.[defender]||0,sign=modifier>0?'+':'';
      return `<div class="weapon-matchup" data-defender="${esc(defender)}" data-modifier="${modifier}" title="${esc(attacker)} contre ${esc(defender)}"><img src="${asset('armes',String(index).padStart(2,'0'))}" alt=""><span>${esc(defender)}</span><b class="weapon-modifier ${modifier>0?'positive':modifier<0?'negative':'neutral'}">${sign}${modifier}</b></div>`;
    }).join('');
  }
  function showCombatReference(kind){
    const E=matchEngine(game),data=E.data;
    if(kind==='elements'){
      const matchups=Object.values(data.elements).filter(e=>e.strong_against&&data.elements[e.strong_against]);
      const grid=matchups.map(e=>{
        const defender=data.elements[e.strong_against];
        return `<article class="element-matchup" data-attacker="${esc(e.id)}" data-defender="${esc(defender.id)}"><img src="${asset('cristaux',e.id)}" alt="Cristal ${esc(e.label)}"><span class="element-matchup-names"><b>${esc(e.label)}</b><small>contre ${esc(defender.label)}</small></span>${icon('arrow-right')}<img src="${asset('cristaux',defender.id)}" alt="Cristal ${esc(defender.label)}"><span class="element-matchup-result">AVANTAGE ATK</span></article>`;
      }).join('');
      return modal('combat-reference-dialog',head('Codex · Affinités des cristaux')+`<div class="dialog-body combat-reference"><p class="reference-intro">Le cristal de l’attaquant est avantagé contre celui de la cible.</p><div class="element-matchup-grid">${grid}</div><section class="element-specials" aria-label="Règles spéciales des cristaux"><h3>Affinités spéciales</h3><div class="element-special-grid"><p><img src="${asset('cristaux','RAINBOW')}" alt=""> <span><b>Rainbow contre un cristal classique</b><small>+40 ATK · un cristal classique contre Rainbow : −40</small></span></p><p><img src="${asset('cristaux','RAINBOW')}" alt=""> <span><b>Rainbow contre sans cristal</b><small>+30 ATK</small></span></p><p><img src="${asset('cristaux','NONE')}" alt=""> <span><b>Classique contre sans cristal</b><small>+20 ATK · sans cristal n’apporte aucun bonus élémentaire</small></span></p></div></section><p class="reference-note">Entre cristaux classiques, la valeur d’avantage ou de désavantage dépend du profil de la carte (généralement 30). Même cristal : aucun bonus.</p></div>`);
    }
    const weapons=Object.keys(data.weapons),duel=game?.duel;
    const unit=duel?game.players[duel.side]?.board[duel.attackerSlot]:game?.phase==='choose'&&Number.isInteger(ui.attacker)?game.players[game.turn]?.board[ui.attacker]:null;
    const selected=weapons.includes(unit?E.card(unit).weapon:'')?E.card(unit).weapon:weapons[0];
    modal('combat-reference-dialog',head('Codex · Avantages des armes')+`<div class="dialog-body combat-reference"><p class="reference-intro">Choisis l’arme de l’attaquant pour comparer son bonus contre chaque arme en défense.</p><label class="weapon-reference-select">Arme attaquante<select id="weapon-reference-attack">${weapons.map(weapon=>`<option value="${esc(weapon)}" ${weapon===selected?'selected':''}>${esc(weapon)}</option>`).join('')}</select></label><div class="weapon-reference-legend"><span class="positive">Bonus ATK</span><span class="neutral">Neutre</span><span class="negative">Malus ATK</span></div><div id="weapon-reference-grid" class="weapon-matchup-grid" aria-label="Arme attaquante contre arme en défense">${weaponMatchupGrid(selected)}</div><p class="weapon-icon-credit">Pictogramme Fléau : <a href="https://game-icons.net/1x1/delapouite/flail.html" target="_blank" rel="noopener noreferrer">Delapouite</a> · <a href="https://creativecommons.org/licenses/by/3.0/" target="_blank" rel="noopener noreferrer">CC BY 3.0</a></p></div>`);
  }
  function journal(){
    const d=game.duel||game.lastDuel,f=d?.formula;
    const row=(label,v,cls='')=>`<div class="formula-row ${cls}"><span>${label}</span><b class="${v>0?'positive':v<0?'negative':''}">${v>0&&cls!=='total'?'+':''}${v}</b></div>`;
    const equipment=part=>[d?.equipment?.[part],d?.equipment?.[part==='attack'?'weapon':'protection']].filter(Boolean).map(entry=>row(esc(entry.name),entry.value)).join('');
    return `<aside class="journal"><div class="journal-top"><h2>Journal du duel</h2>${ib('export-log','download','Exporter le journal')}</div><div class="combat-summary">${f?row('Jet ATK',f.baseAttack)+row('Arme',f.weapon)+row('Cristal',f.element)+row('Faction',f.faction)+row('Capitaine Faction',f.captainAttack||0)+row('Arène ATK',f.arenaAttack||0)+row('Jeton',f.buff)+row('Barrière',f.barrier)+equipment('attack')+row('ATK finale',f.attack,'total')+row('Jet DEF',f.baseDefense)+row('Race',f.race)+row('Capitaine Race',f.captainDefense||0)+row('Arène DEF',f.arenaDefense||0)+row('Garde',f.ward||0)+equipment('defense')+row('DEF finale',f.defense,'total'):'<span class="muted">Aucun calcul numérique résolu.</span>'}</div><ol class="log-list" aria-label="Historique">${game.log.slice(-80).reverse().map(l=>`<li class="${esc(l.type)}"><small>Échange ${l.turn} · #${l.n}</small>${esc(l.text).replace(/ = (retry|mana|buff_atk|revive|guard|death|dodge)\./g,(_,n)=>' = '+dieLabel(n,l.text.includes(' : ATK '))+'.')}</li>`).join('')}</ol></aside>`;
  }
  function arena(){
    if(!game)return '<div class="resume-strip"><h2>Arène de Kalistar</h2><button class="primary" data-action="new-game">Préparer une partie</button></div>';
    const gift=matchEngine(game).equipmentChoice(game),support=supportDecision(game,gift);
    return `${!storageAvailable?'<div class="storage-note">Sauvegarde navigateur indisponible. Exportez la partie pour la conserver.</div>':''}<div class="game-shell" style="--board-scale:${boardScale/100};--arena-image:url('${matchArena(game).image}')"><div class="arena-toolbar"><div><h1>${matchArena(game).name} <span class="round">Échange ${game.round} / 200</span></h1><span class="muted game-seed">${esc(game.seed)} · ${game.mode==='ai'?'Adversaire automatique':'Deux joueurs locaux'}</span><span class="arena-rules">${arenaRule(matchArena(game),matchData(game))}</span></div><div class="tools"><label class="board-zoom" title="Taille des cartes">${icon('scan')}<input id="board-scale" type="range" min="85" max="140" step="5" value="${boardScale}" aria-label="Taille des cartes"><output>${boardScale}%</output></label>${ib('arena-picker','map',game.phase==='setup'?'Choisir une arène':'Arène verrouillée',game.phase==='setup'?'':'disabled')}${ib('combat-reference','gem','Avantages des cristaux','data-reference="elements"')}${ib('combat-reference','swords','Avantages des armes','data-reference="weapons"')}${ib('match-stats','trophy','Bilan et statistiques du match')}${ib('journal','scroll-text','Ouvrir le journal du duel')}${ib('fullscreen','maximize','Plein écran')}${ib('exit-arena','log-out','Quitter l’arène')}${ib('save-game','save','Exporter la sauvegarde')}${ib('load-game','upload','Importer une sauvegarde')}${ib('new-game','rotate-ccw','Nouvelle partie')}<input hidden type="file" id="game-file" accept="application/json,.json"></div><div class="board-navigation">${ib('focus-left','panel-left','Centrer le joueur 1')}${ib('focus-duel','gem','Centrer le duel')}${ib('focus-right','panel-right','Centrer le joueur 2')}</div></div><div class="arena-reference-dock" aria-label="Codex de combat">${ib('combat-reference','gem','Avantages des cristaux','data-reference="elements"')}${ib('combat-reference','swords','Avantages des armes','data-reference="weapons"')}</div><div class="arena-layout"><div class="battlefield-viewport"><section class="battlefield" ${support?`data-support-choice style="--decision-color:${support.color}"`:''} aria-label="Plateau de jeu"><section class="team team-left" data-team="0">${sideHeading(0)}${board(0,support,gift)}${reserveZone(0)}</section><div class="duel-console" aria-live="polite">${dice(0)}<div class="duel-centre">${consoleBody()}</div>${dice(1)}</div><section class="team team-right" data-team="1">${sideHeading(1)}${board(1,support,gift)}${reserveZone(1)}</section></section></div></div></div>`;
  }
  async function act(fn){
    if(rolling||presentationOpening||E.equipmentChoice(game))return;
    const before=E.clone(game);let awaiting=false;
    try{
      checkGame();const commands=[];journeyCommands=commands;fn();journeyCommands=null;E.assertState(game);
      if(commands.length){game=before;rolling=awaiting=true;clearTimeout(aiTimer);game=await journeys.move(before,commands);}
      epoch++;if(awaiting){rolling=false;awaiting=false;}render();if(KalistarUltimateUI.newEvents(before,game).length)void playCommittedEquipment(before);
      if(before.phase!=='over'&&game.phase==='over')void arenaAudio.play('victory');
    }catch(e){if(before.journey&&!before.journey.preview)game=before;toast(e.message);}
    finally{journeyCommands=null;if(awaiting){rolling=false;render();}}
  }
  async function playCommittedEquipment(before){
    rolling=true;clearTimeout(aiTimer);combatController=new AbortController();
    try{await window.KalistarEquipmentFX.play({before,after:game,signal:combatController.signal});}
    catch(error){toast(error.message);}
    finally{combatController?.abort();combatController=null;rolling=false;render();}
  }
  async function engageDuel(){
    if(rolling||presentationOpening||game?.phase!=='choose'||E.equipmentChoice(game))return;
    await act(()=>{E.lock(game,ui.attacker,ui.target);ui.attacker=ui.target=null;});
    if(game?.phase==='attack'){
      void arenaAudio.play('engage');
      window.KalistarDice?.engage();window.KalistarAmbience?.engage();window.KalistarFocus?.engage();
    }
  }
  function slotClick(side,slot){
    if(game.phase==='setup'||game.phase==='replace'){
      if(game.mode==='ai'&&side===1)return;
      if(game.phase==='replace'&&side!==game.replacing)return;
      if(ui.reserve){placeReserve(side,ui.reserve,slot);}
      else if(game.phase==='setup'){E.recall(game,side,slot);ui.setupSide=side;}
      else if(!game.players[side].board[slot])ui.replacementSlot=slot;
      return;
    }
    if(game.phase!=='choose'||game.mode==='ai'&&game.turn===1)return;
    if(!game.players[side].board[slot])return;
    if(side===game.turn)ui.attacker=slot;else ui.target=slot;
  }
  async function animatedRoll(kalistel=false){
    if(rolling||presentationOpening||E.equipmentChoice(game)||!(kalistel?game.phase==='kalistel':['attack','defense'].includes(game.phase)))return;
    const token=epoch,phase=kalistel?'attack':game.phase,actor=phase==='attack'?game.turn:1-game.turn;let next=null;
    let celebration=null;
    try{
      checkGame();
      rolling=true;clearTimeout(aiTimer);next=await journeyStep(game,kalistel?'useKalistel':phase==='attack'?'rollAttack':'rollDefense');E.assertState(next);
      const value=phase==='attack'?next.duel.attackDie:next.duel.defenseDie;
      rolling=true;clearTimeout(aiTimer);$('#app').classList.add('rolling');
      document.querySelectorAll('.kalistel-control').forEach(button=>{button.disabled=true;if(kalistel&&Number(button.dataset.side)===actor)button.classList.add('is-spent');});
      const button=$('[data-action="roll"]');if(button){button.disabled=true;button.classList.add('is-casting');button.setAttribute('aria-busy','true');button.querySelector('.action-label').textContent='Puissance en éveil…';}
      $('.duel-console').dataset.casting=phase;
      const reduced=matchMedia('(prefers-reduced-motion:reduce)').matches;
      combatController=new AbortController();
      await window.KalistarFocus?.ready(combatController.signal);
      window.KalistarAmbience?.action();
      if(kalistel)await window.KalistarCombat?.shatterKalistel($(`.kalistel-control[data-side="${actor}"]`),{reduced,signal:combatController.signal});
      if(token!==epoch||combatController.signal.aborted)return;
      void arenaAudio.play(kalistel?'magic':'roll',{signal:combatController.signal});
      const landed=window.KalistarDice?await KalistarDice.play(actor,value,reduced,combatController.signal):await new Promise(r=>setTimeout(()=>r(true),reduced?30:700));
      if(token===epoch&&landed){
        void arenaAudio.play('land');
        $('.duel-centre').innerHTML=consoleBody(next);syncConsole(next);delete $('.duel-console').dataset.casting;icons();
        const label=$(`.duel-die[data-player="${actor}"] small`);
        if(label)label.textContent=value+' · '+dieLabel(phase==='attack'?next.duel.attackValue:next.duel.defenseValue,phase==='attack');
        const d=next.duel,c=matchEngine(game).card(game.players[d.side].board[d.attackerSlot]);
        await window.KalistarEquipmentFX.play({before:game,after:next,signal:combatController.signal});
        await window.KalistarCombat?.play({before:game,after:next,weapon:c.weapon,element:c.element,color:'#'+(matchData(game).elements[c.element]?.color||'E4D5FB'),reduced,signal:combatController.signal});
        if(token===epoch&&!combatController.signal.aborted){
          checkGame(next);
          const medal=window.KalistarTrophies?.killMilestone(E.matchStats(game),E.matchStats(next),d.attacker);
          if(medal)celebration={tier:medal.tier,name:c.name,side:d.side,reduced};
          game=next;epoch++;
        }
      }
    }catch(e){toast(e.message);}
    finally{retainJourney(next);combatController?.abort();combatController=null;rolling=false;$('#app').classList.remove('rolling');render();if(celebration&&ui.view==='arena')window.KalistarCombat?.celebrateKill(celebration);}
  }
  async function animatedTrait(uid){
    if(rolling||presentationOpening||E.equipmentChoice(game)||!['clover','potion','physical','heart','guard'].includes(game.phase))return;
    const token=epoch,keyboard=!!document.activeElement?.matches('.slot-card:focus-visible');let next=null;
    try{
      checkGame();
      rolling=true;clearTimeout(aiTimer);$('#app').classList.add('rolling');next=await journeyStep(game,game.phase==='guard'?'grantGuard':game.phase==='heart'?'grantReraise':game.phase==='potion'?'grantPotion':game.phase==='physical'?'grantPhysical':'grantClover',[uid]);
      E.assertState(next);
      combatController=new AbortController();
      await window.KalistarEquipmentFX.play({before:game,after:next,signal:combatController.signal});
      await window.KalistarCombat?.play({before:game,after:next,element:'',color:'#7eeb9b',reduced:matchMedia('(prefers-reduced-motion:reduce)').matches,signal:combatController.signal});
      if(token===epoch&&!combatController.signal.aborted){checkGame(next);game=next;epoch++;}
    }catch(e){toast(e.message);}
    finally{retainJourney(next);combatController?.abort();combatController=null;rolling=false;$('#app').classList.remove('rolling');render();if(keyboard&&ui.view==='arena')($('[data-action="next"]:enabled')||$('[data-arena-prompt="support"]'))?.focus({preventScroll:true});}
  }
  function advanceDuel(){
    if(game?.phase!=='result'||rolling||E.equipmentChoice(game))return;
    pacePending=false;
    return act(()=>{E.next(game);ui.attacker=ui.target=ui.reserve=ui.replacementSlot=null;});
  }
  function pauseActions(){
    clearTimeout(aiTimer);
    $('.ritual-action[data-paced]')?.removeAttribute('data-paced');
  }
  function actionsBlocked(){
    return window.KALISTAR_INTRO_PENDING||cloudBlocked()||!game||ui.view!=='arena'||rolling||presentationOpening||pendingLineup||document.hidden||overlayOpen();
  }
  function scheduleAI(){
    pauseActions();if(actionsBlocked())return;
    const p=game.phase,token=epoch;
    const second=p==='defense'&&game.duel.autoDefense;
    const gift=E.equipmentChoice(game);
    if(fastDuels&&pacePending&&!gift){
      const delay=KalistarDuelDecisions.pace(game,KalistarFinale.endsAfterResult(game,matchEngine(game)));
      if(delay){
        const action=$('.duel-actions .ritual-action:enabled');
        if(!action)return;
        action.style.setProperty('--pace-duration',delay+'ms');
        action.dataset.paced='true';
        aiTimer=setTimeout(()=>{
          if(token!==epoch||actionsBlocked()||!fastDuels||!pacePending||game.phase!==p||E.equipmentChoice(game))return;
          pacePending=false;
          action.removeAttribute('data-paced');
          if(p==='result')return advanceDuel();
          return animatedRoll();
        },delay);
        return;
      }
    }
    const active=gift?KalistarUltimateUI.automatic(game,gift):second||game.mode==='ai'&&((p==='choose'&&game.turn===1)||(['kalistel','clover','potion','physical','heart','guard'].includes(p)&&game.turn===1)||(p==='attack'&&game.turn===1)||(p==='defense'&&game.turn===0)||(p==='replace'&&game.replacing===1));
    if(!active)return;
    // Card focus needs 520ms to settle; the crystal ignition then gets its own beat.
    const delay=second?1000:p==='choose'?(ui.attacker===null?450:650):p==='attack'||p==='defense'?850:650;
    aiTimer=setTimeout(async()=>{if(token!==epoch||ui.view!=='arena'||presentationOpening||pendingLineup||document.hidden||overlayOpen())return;
      if(gift)return animatedEquipmentGift(E.aiEquipmentChoice(game));
      if(p==='choose'){
        if(ui.attacker!==null&&ui.target!==null)return engageDuel();
        const state=game,round=game.round;
        const cancelled=()=>token!==epoch||game!==state||ui.view!=='arena'||document.hidden||overlayOpen();
        if(aiThinking?.state===state&&aiThinking.token===token)return;
        const thinking={state,token};aiThinking=thinking;
        try{
          const pair=aiPlan?.state===state&&aiPlan.round===round?aiPlan.pair:await E.aiChoiceAsync(state,{cancelled});
          if(!pair||cancelled())return;
          aiPlan={state,round,pair};
          return act(()=>{if(ui.attacker===null)ui.attacker=pair[0];else ui.target=pair[1];});
        }catch(error){toast(error.message);}
        finally{if(aiThinking===thinking)aiThinking=null;}
        return;
      }
      if(p==='attack'||p==='defense')return animatedRoll();
      if(p==='kalistel')return E.aiUseKalistel(game)?animatedRoll(true):animatedAcceptAttack();
      if(['clover','potion','physical','heart','guard'].includes(p))return animatedTrait(p==='guard'?E.aiGuardChoice(game):p==='heart'?E.aiReraiseChoice(game):p==='potion'?E.aiPotionChoice(game):p==='physical'?E.aiPhysicalChoice(game):E.aiCloverChoice(game));
      if(p==='replace')act(()=>E.autoDeploy(game,1));
    },delay);
  }
  async function animatedEquipmentGift(uid){
    if(rolling||presentationOpening||!E.equipmentChoice(game))return;
    const gift=E.equipmentChoice(game);
    if(gift.type==='ultimate'&&!KalistarUltimateUI.options(gift).some(option=>option.value===uid))return;
    const token=epoch,restoreFocus=!!document.activeElement?.closest('.ultimate-choice');let next=null;
    try{
      rolling=true;clearTimeout(aiTimer);checkGame();next=await journeyStep(game,'grantEquipment',[uid]);E.assertState(next);
      document.querySelectorAll('.ultimate-options button').forEach(button=>{button.disabled=true;});$('.ultimate-choice')?.setAttribute('aria-busy','true');
      combatController=new AbortController();
      await window.KalistarEquipmentFX.play({before:game,after:next,signal:combatController.signal});
      if(window.KalistarDeparture?.changed(game,next).length){
        const unit=consoleParticipants(game).a,c=unit&&matchEngine(game).card(unit);
        await window.KalistarCombat?.play({before:game,after:next,element:c?.element,weapon:c?.weapon,color:'#'+(matchData(game).elements[c?.element]?.color||'E4D5FB'),reduced:matchMedia('(prefers-reduced-motion:reduce)').matches,signal:combatController.signal});
      }
      if(token===epoch&&!combatController.signal.aborted){checkGame(next);game=next;epoch++;}
    }catch(e){toast(e.message);}
    finally{retainJourney(next);combatController?.abort();combatController=null;rolling=false;render();if(restoreFocus)$('.ultimate-options button:not(:disabled),.duel-status')?.focus({preventScroll:true});}
  }
  async function animatedAcceptAttack(){
    if(rolling||presentationOpening||game?.phase!=='kalistel'||E.equipmentChoice(game))return;
    const token=epoch,attacker=consoleParticipants(game).a,keyboard=!!document.activeElement?.matches('[data-action="accept-attack"]:focus-visible');let next=null;
    try{
      rolling=true;clearTimeout(aiTimer);next=await journeyStep(game,'acceptAttack');E.assertState(next);combatController=new AbortController();
      $('.duel-centre').innerHTML=consoleBody(next);syncConsole(next);icons();
      await window.KalistarEquipmentFX.play({before:game,after:next,signal:combatController.signal});
      const c=attacker&&matchEngine(game).card(attacker);
      await window.KalistarCombat?.play({before:game,after:next,weapon:c?.weapon,element:c?.element||'',color:'#'+(matchData(game).elements[c?.element]?.color||'E4D5FB'),reduced:matchMedia('(prefers-reduced-motion:reduce)').matches,signal:combatController.signal});
      if(token===epoch&&!combatController.signal.aborted){checkGame(next);game=next;epoch++;}
    }catch(e){toast(e.message);}
    finally{retainJourney(next);combatController?.abort();combatController=null;rolling=false;render();if(keyboard&&ui.view==='arena')($('.slot[data-decision-target="ready"] .slot-card')||$('[data-arena-prompt="support"]')||$('[data-action="roll"]:enabled'))?.focus({preventScroll:true});}
  }
  function download(name,value){const blob=new Blob([JSON.stringify(value,null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
  function inspectUnit(side,uid,bonus){
    const u=game?.players[side]?.board.find(u=>u?.uid===uid);
    if(u)showDetail(u.cardId,false,{side,uid,bonus});
  }
  window.KalistarFormationDrag?.init({
    source:button=>!rolling&&!presentationOpening&&ui.view==='arena'?{side:Number(button.dataset.side),uid:button.dataset.uid,epoch}:null,
    valid:(source,side,slot)=>source.epoch===epoch&&source.side===side&&canDeployReserve(side,source.uid,slot),
    drop:(source,side,slot)=>{if(source.epoch===epoch&&source.side===side)act(()=>placeReserve(side,source.uid,slot));}
  });
  const phoneLayout=()=>matchMedia(phoneQuery).matches;
  function syncNavigation(){
    const button=$('.nav-more'),selected=['map','guide','library','journeys','account'].includes(ui.view)||phoneLayout()&&['story','atelier'].includes(ui.view);
    button?.classList.toggle('active',selected);button?.setAttribute('aria-current',selected?'page':'false');
    const home=$('.nav-home'),homeSelected=phoneLayout()&&['home','collection','weapons'].includes(ui.view);
    home?.classList.toggle('active',homeSelected);home?.setAttribute('aria-current',homeSelected?'page':'false');
  }
  function showMenu(title,groups,emblem='kalistel-rainbow-v2'){
    modal('mobile-dialog',head(title)+`<div class="dialog-body mobile-menu">${groups}</div>`);
    const dialog=$('#mobile-dialog'),heading=dialog.querySelector('.dialog-head h2');
    dialog.classList.add('navigation-sheet');heading.id='kalistar-menu-title';dialog.setAttribute('aria-labelledby',heading.id);
    heading.insertAdjacentHTML('afterbegin',`<img class="kalistar-nav-icon" src="assets/navigation/${emblem}.webp" alt="" width="128" height="128">`);
  }
  function showNavigation(){
    const music=menuItem('data-theme-music-toggle aria-pressed="'+themeMusic.snapshot().enabled+'"','Musique de Kalistar',icon('music-2'),themeMusic.snapshot().enabled?'Activée':'Coupée');
    const account=music+(window.KalistarCloudConfig?.enabled?menuAction('cloud-account','fingerprint','Mon compte'):'')+
      (window.KalistarSite?.online?'':menuItem('data-view="atelier"','Atelier',icon('paintbrush')));
    showMenu('Kalistar',menuGroup('Explorer',learningNavigation()+navigationItem('story','Book')+navigationItem('map','Map'))+(account?menuGroup('Personnel',account):''));
    themeMusic.refresh();$('.nav-more')?.setAttribute('aria-expanded','true');
  }
  function learningNavigation(){
    return navigationItem('journeys','Story')+navigationItem('guide','Guide')+navigationItem('library','Library · R\u00e8gles');
  }
  function journeyArenaContext(){
    if(!game?.journey)return null;
    const book=KalistarJourneyDefinitions.catalogue(data).find(b=>b.id===game.journey.bookId);
    const step=game.journey.stage+1,progress=step<=4?`${step}/4`:String(step),progressLabel=step<=4?`\u00c9tape ${progress}`:`Chapitre ${step}`;
    return {title:book?.title||'Story',step,progress,progressLabel,preview:game.journey.preview?' · Aper\u00e7u administrateur':'',label:game.phase==='over'?(game.winner===0?'\u00c9tape remport\u00e9e':'Retrouver le livre'):'Le parcours'};
  }
  function showArenaMenu(){
    const journey=journeyArenaContext();
    const journeyLink=journey?menuGroup('Story',menuItem('data-action="journey-return"',journey.title,'<img class="kalistar-nav-icon" src="assets/navigation/kalistel-rainbow-v2.webp" alt="" width="128" height="128">',`${journey.progressLabel}${journey.preview} · ${journey.label}`)):'';
    const pace=`<button class="kalistar-menu-item duel-pace" role="switch" aria-checked="${fastDuels}" data-action="duel-pace"><span class="kalistar-menu-symbol" aria-hidden="true">${icon('fast-forward')}</span><span class="kalistar-menu-label">Enchaînement rapide<small>Assaut et duel suivant</small></span><span class="pace-switch" aria-hidden="true"></span></button>`;
    const combat=pace+menuAction('duel-details','list-plus','Calculs et effets du duel')+menuAction('match-stats','trophy','Bilan du match')+
      menuAction('journal','scroll-text','Journal du duel')+menuAction('reserves','layers-3',`Réserve adverse · ${game.players[1].reserve.length}`,'data-side="1"')+menuAction('grave','skull',`Cimetière adverse · ${game.players[1].dead.length}`,'data-side="1"');
    const items=[['fullscreen',document.fullscreenElement?'minimize':'maximize',document.fullscreenElement?'Quitter le plein écran':'Plein écran'],['arena-picker','map','Choisir l’arène'],['auto-formation','shuffle','Formation automatique'],['rules','book-open','Règles'],['save-game','download','Exporter la partie'],['load-game','upload','Importer une partie'],['new-game','rotate-ccw','Nouvelle partie']].filter(([action])=>action!=='auto-formation'||!game.composition);
    const actions=items.map(([action,symbol,label])=>menuAction(action,symbol,label,['arena-picker','auto-formation'].includes(action)&&game.phase!=='setup'?'disabled title="Disponible avant le combat"':'')).join('');
    const audio=KalistarThemeMusic.controls(themeMusic.snapshot(),{menu:true})+KalistarArenaAudio.controls(arenaAudio.snapshot(),{menu:true});
    showMenu('La rencontre',journeyLink+menuGroup('Son',audio)+menuGroup('Combat',combat)+menuGroup('Partie',actions)+menuGroup('Explorer',navigationItem('collection','Collection')+navigationItem('decks','Mes decks')+navigationItem('weapons','Équipements')+navigationItem('statistics','Statistiques')+learningNavigation()),'arena-v1');
    themeMusic.refresh();arenaAudio.refresh();
    $('[data-action=arena-menu]')?.setAttribute('aria-expanded','true');
  }
  function showArchive(side,kind,slot=null){
    const E=matchEngine(game);
    if(slot===null&&kind==='reserve'&&phoneLayout()&&game.phase==='replace'&&game.replacing===side)slot=replacementSlot();
    const p=game.players[side],hidden=kind==='reserve'&&side===1&&game.mode==='ai',target=kind==='reserve'&&!hidden&&Number.isInteger(slot)?slot:null;
    const units=(kind==='dead'?p.dead:p.reserve).filter(u=>target===null||canDeployReserve(side,u.uid,target));
    modal('detail-dialog',head(`${kind==='dead'?'Cimetière':'Réserve'} · ${side===0?'Joueur 1':'Adversaire'}`)+`<div class="dialog-body archive-list">${units.map(u=>{
      const c=E.card(u),positions=kind==='reserve'&&!hidden?c.positions.filter(pos=>(target===null||pos===target+1)&&canDeployReserve(side,u.uid,pos-1)):[];
      const direct=phoneLayout()&&target!==null&&positions.length;
      if(direct)return `<figure class="reinforcement-choice"><div class="reinforcement-image"><button class="card-open reinforcement-card" data-action="deploy-reserve" data-side="${side}" data-uid="${u.uid}" data-slot="${target}" aria-label="Déployer ${esc(c.name)} en P${target+1}"><img src="${cardImage(c)}" alt="${esc(c.name)}"></button><button class="reinforcement-inspect" data-action="detail" data-id="${u.cardId}" data-side="${side}" data-uid="${u.uid}" aria-label="Inspecter ${esc(c.name)}" title="Inspecter ${esc(c.name)}">${icon('scan-eye')}</button></div><figcaption><span class="reinforcement-position">${KalistarPositions.markup(target+1)}</span>${esc(c.name)}</figcaption></figure>`;
      return `<figure>${hidden?'<img src="assets/back-obsidian-v1.webp" alt="Carte adverse face cachée">':`<button class="card-open" data-action="detail" data-id="${u.cardId}" data-side="${side}" data-uid="${u.uid}" aria-label="Inspecter ${esc(c.name)}"><img src="${cardImage(c)}" alt="${esc(c.name)}"></button>`}<figcaption>${hidden?'Carte en réserve':esc(c.name)}${u.revived?'<br><span class="revived">Déjà ressuscitée</span>':''}</figcaption>${positions.length?`<div class="reserve-placements" aria-label="Déployer ${esc(c.name)}">${positions.map(pos=>`<button data-action="deploy-reserve" data-side="${side}" data-uid="${u.uid}" data-slot="${pos-1}" title="${p.board[pos-1]?'Remplacer '+esc(E.card(p.board[pos-1]).name):'Déployer'} en P${pos}">${KalistarPositions.markup(pos)}</button>`).join('')}</div>`:''}</figure>`;
    }).join('')||'<p class="muted">Aucune carte.</p>'}</div>`);
    if(target!==null)$('#detail-dialog .dialog-head h2').insertAdjacentHTML('beforeend',KalistarPositions.markup(target+1));
  }
  document.addEventListener('click',event=>{
    const view=event.target.closest('[data-view]');if(view){view.closest('dialog')?.close();setView(view.dataset.view);return;}
    const b=event.target.closest('[data-action]');if(!b||b.disabled)return;const action=b.dataset.action,id=b.dataset.id;
    if(cloudBlocked()&&b.closest('.game-shell')&&!['detail','exit-arena','journal','match-stats','combat-reference','fullscreen','focus-left','focus-right','focus-duel','save-game','duel-details','archive'].includes(action)){cloudSyncUI?.open();return;}
    try{
      if(action==='close'){b.closest('dialog').close();return;}
      if(action==='duel-pace'){
        fastDuels=!fastDuels;pacePending=fastDuels;
        b.setAttribute('aria-checked',String(fastDuels));
        try{localStorage.setItem(preferencePrefix+'fastDuels',JSON.stringify(fastDuels));}catch{storageAvailable=false;}
        pauseActions();return;
      }
      if(b.closest('#mobile-dialog')&&action!=='duel-details')$('#mobile-dialog').close();
      if(action==='arena-menu')return showArenaMenu();
      if(action==='nav-more')return showNavigation();
      if(action==='retry-lineup'){pendingLineup=game;render();return;}
      if(action==='skip-lineup'){
        pendingLineup=null;cancelLineup();
        void(async()=>{rolling=true;try{while(game?.phase==='initiative')Object.assign(game,await journeyStep(game,'rollInitiative'));E.assertState(game);save('openingMatch',null);}catch(error){toast(error.message);}finally{rolling=false;render();}})();return;
      }
      if(action==='journey-return')return setView('journeys');
      if(action==='journey-scene')return openVictoryStory();
      if(action==='equipment-detail')return weaponsUI.open(id);
      if(action==='combat-reference')return showCombatReference(b.dataset.reference);
      if(action==='match-random-opponent')return shuffleMatchOpponent();
      if(action==='match-random-arena')return shuffleMatchArena();
      if(action==='exit-arena')return setView('collection');
      if(action==='duel-details')return modal('mobile-dialog',head('Calculs du duel')+`<div class="dialog-body mobile-recap">${duelRecap(game)}</div>`);
      if(action==='deploy-reserve'){
        const side=Number(b.dataset.side),slot=Number(b.dataset.slot);
        if(!canDeployReserve(side,b.dataset.uid,slot))return toast('Ce poste n’est plus disponible.');
        $('#detail-dialog').close();return act(()=>placeReserve(side,b.dataset.uid,slot));
      }
      if(action==='slot'&&phoneLayout()&&game.phase==='setup'){
        $('#detail-dialog').classList.remove('card-detail');return showArchive(Number(b.dataset.side),'reserve',Number(b.dataset.slot));
      }
      if(action==='slot'&&phoneLayout()&&game.phase==='replace'&&!rolling){
        const side=Number(b.dataset.side),slot=Number(b.dataset.slot);
        if(side===game.replacing&&!game.players[side].board[slot]&&game.players[side].reserve.some(u=>canDeployReserve(side,u.uid,slot))){
          ui.replacementSlot=slot;ui.reserve=null;render();
          $('#detail-dialog').classList.remove('card-detail');return showArchive(side,'reserve',slot);
        }
      }
      if(action==='catalogue-refresh')return refreshCatalogue();
      if(action==='phone-preview'){
        if(rolling)return toast('Le duel se termine…');
        persist();
        if(!storageAvailable)return toast('La sauvegarde locale est indisponible.');
        clearTimeout(aiTimer);
        Promise.resolve(db?.idle()).then(()=>{if(!window.KalistarPhonePreview.enter())scheduleAI();}).catch(error=>{toast(error.message);scheduleAI();});return;
      }
      if(action==='account')return openAccounts();
      if(action==='cloud-account')return cloudRegistryUI.open();
      if(action==='owned-cards')return openAccounts(owned(id).length?'collection':'activation',owned(id)[0]?.id||null);
      if(action==='detail'){
        const context=b.dataset.instance?{instanceId:b.dataset.instance}:b.dataset.uid?{side:Number(b.dataset.side),uid:b.dataset.uid}:{};
        if(b.closest('#match-dialog')){
          context.matchState=reportGame;
          context.profile=reportGame?.journey?.snapshot?matchEngine(reportGame).byId[id]:reportArchive?.profiles.find(c=>c.id===id);
        }
        return showDetail(id,false,context);
      }
      if(action==='detail-version')return showDetail(id,false,ui.detailContext);
      if(action==='database')return showDatabase();
      if(action==='export-library'){if(accountId!==KalistarOwnership.PARIS)return toast('Sauvegarde complete reservee au profil administrateur local.');db?.exportBackup().then(value=>download('Kalistar-collection-'+new Date().toISOString().slice(0,10)+'.json',value)).catch(e=>toast(e.message));return;}
      if(action==='import-library')return $('#library-file').click();
      if(action==='history-match'){const archived=db?.match(id);if(archived)return showMatchStats(archived.state,archived);return;}
      if(action==='bonus')return inspectUnit(Number(b.dataset.side),b.dataset.uid,b.dataset.bonus);
      if(action==='toggle-art')return showDetail(ui.detail,!ui.art,ui.detailContext);
      if(action==='favorite'){favorites.has(id)?favorites.delete(id):favorites.add(id);persist();if($('#detail-dialog').open)b.setAttribute('aria-pressed',favorites.has(id));if(ui.view==='collection')render();return;}
      if(action==='add'||action==='remove')return changeDeck(id,action==='add'?1:-1);
      if(action==='deck')return showDeck();
      if(action==='rules')return showRules();
      if(action==='arena-picker')return showArenaPicker();
      if(action==='match-stats')return showMatchStats(game);
      if(action==='finale-board'){ui.finaleBoard=game.matchId;render();$('.duel-status')?.focus({preventScroll:true});return;}
      if(action==='finale-show'){ui.finaleBoard=null;render();$('.arena-finale h2')?.focus({preventScroll:true});return;}
      if(action==='stats-sort'){statsSort=id;statsPage=0;return showMatchStats();}
      if(action==='stats-side'){statsSide=id;statsPage=0;return showMatchStats();}
      if(action==='stats-tab'){statsTab=id;statsPage=0;return showMatchStats();}
      if(action==='stats-battle'){statsBattle=Math.max(0,Number(id)||0);return showMatchStats();}
      if(action==='stats-page'){statsPage=Math.max(0,Number(id)||0);return showMatchStats();}
      if(action==='stats-group'){statsGroup=id;statsSort=id==='extras'?'debuff':'kills';statsPage=0;return showMatchStats();}
      if(action==='stats-award'){statsAward=Math.max(0,Number(id)||0);return showMatchStats();}
      if(action==='stats-spotlight'){statsSpotlight=id;return showMatchStats();}
      if(action==='export-stats'){const state=reportGame||game;return download('Kalistar-bilan-'+state.seed.replace(/[^a-zA-Z0-9_-]/g,'')+'.json',E.matchStats(state));}
      if(action==='rematch'){$('#match-dialog').close();return newGameDialog();}
      if(action==='journal')return modal('journal-dialog',head('Journal du duel')+journal());
      if(action==='fullscreen'){
        if(document.fullscreenElement)exitFullscreen();else enterFullscreen();return;
      }
      if(action.startsWith('focus-')){
        const viewport=$('.battlefield-viewport'),team=$(action==='focus-left'?'.team-left':action==='focus-right'?'.team-right':'.duel-console'),target=team.querySelector('.challenger')||team;
        const bounds=target.getBoundingClientRect();viewport.scrollTo({left:viewport.scrollLeft+bounds.left-viewport.getBoundingClientRect().left-(viewport.clientWidth-bounds.width)/2,behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'instant':'smooth'});return;
      }
      if(action==='load-preset')return loadPreset($('#deck-preset').value);
      if(action==='default-deck')return loadPreset('player');
      if(action==='deck-play'){newGameDialog();return;}
      if(action==='new-game')return newGameDialog();
      if(action==='export-deck')return download('Kalistar-V4-deck.json',{schema:2,edition:'V4',...Team.clone(teamDraft)});
      if(action==='import-deck')return $('#deck-file').click();
      if(action==='save-game')return download('Kalistar-partie-'+game.seed.replace(/[^a-zA-Z0-9_-]/g,'')+'.json',game);
      if(action==='load-game')return $('#game-file').click();
      if(action==='equipment-option'||action==='equipment-recipient'){
        const gift=E.equipmentChoice(game);
        if(gift&&!KalistarUltimateUI.automatic(game,gift)){
          if(action==='equipment-option')return animatedEquipmentGift(b.dataset.value);
          if(KalistarUltimateUI.canTarget(game,gift,b.dataset.uid))return animatedEquipmentGift(b.dataset.uid);
        }
        return;
      }
      if(action==='export-log')return download('Kalistar-journal.json',{seed:game.seed,rules:matchData(game).demo,log:game.log});
      if(action==='grave'||action==='reserves'){$('#detail-dialog').classList.remove('card-detail');return showArchive(Number(b.dataset.side),action==='grave'?'dead':'reserve');}
      if(action==='slot'&&['clover','potion','physical','heart','guard'].includes(game.phase)){
        const side=Number(b.dataset.side),u=game.players[side].board[Number(b.dataset.slot)];
        if(rolling||game.mode==='ai'&&game.turn===1)return;
        if(side!==game.turn||!u)return toast('Choisissez une carte de votre plateau.');
        return animatedTrait(u.uid);
      }
      if(action==='slot'&&!['setup','replace','choose'].includes(game.phase)){
        const side=Number(b.dataset.side),unit=game.players[side].board[Number(b.dataset.slot)];
        if(unit)inspectUnit(side,unit.uid);return;
      }
      if(action==='kalistel'||action==='accept-attack'){
        if(rolling||game.phase!=='kalistel'||game.mode==='ai'&&game.turn===1||action==='kalistel'&&Number(b.dataset.side)!==game.turn)return;
        return action==='kalistel'?animatedRoll(true):animatedAcceptAttack();
      }
      if(action==='roll'){
        const actor=game.phase==='attack'?game.turn:1-game.turn;
        if(game.mode==='ai'&&actor===1)return;
        pacePending=false;
        return animatedRoll();
      }
      if(action==='next')return advanceDuel();
      if(action==='lock'){
        if(game.mode==='ai'&&game.turn===1)return;
        return engageDuel();
      }
      if(game?.mode==='ai'&&action==='auto-replace'&&game.replacing===1)return;
      act(()=>{
        if(action==='slot')slotClick(Number(b.dataset.side),Number(b.dataset.slot));
        else if(action==='reserve'){if(game.phase==='setup'||game.phase==='replace')ui.reserve=ui.reserve===b.dataset.uid?null:b.dataset.uid;else showDetail(game.players[Number(b.dataset.side)].reserve.find(u=>u.uid===b.dataset.uid).cardId);}
        else if(action==='auto-formation'){E.autoDeploy(game,0);E.autoDeploy(game,1);ui.reserve=null;}
        else if(action==='setup-side'){ui.setupSide=1-(ui.setupSide||0);ui.reserve=null;}
        else if(action==='start'){E.start(game);ui.reserve=null;}
        else if(action==='auto-replace')E.autoDeploy(game,game.replacing);
      });
      if(action==='slot'&&game.phase==='choose'&&innerWidth<=900)window.KalistarFocus?.reveal(Number(b.dataset.side));
    }catch(e){toast(e.message);}
  });
  document.addEventListener('input',e=>{
    if(e.target.id==='board-scale'){
      boardScale=Number(e.target.value);$('.game-shell').style.setProperty('--board-scale',boardScale/100);
      $('.board-zoom output').value=boardScale+'%';save('boardScale',boardScale);
    }
    if(e.target.id==='deck-name'){deckName=e.target.value;persist();}
  });
  document.addEventListener('change',async e=>{
    if(e.target.id==='weapon-reference-attack'){
      $('#weapon-reference-grid').innerHTML=weaponMatchupGrid(e.target.value);return;
    }
    if(e.target.id==='deck-preset'||e.target.id==='enemy-deck-preset'){
      const enemy=e.target.id==='enemy-deck-preset';
      if(enemy&&e.target.value==='random'){shuffleMatchOpponent();return;}
      try{const preset=enemy&&e.target.value.startsWith('saved:')?matchDeckByChoice(e.target.value):validatedPreset(e.target.value);if(!preset)throw new Error('Equipe introuvable.');if(enemy)enemyPresetId=preset.id;else deckPresetId=preset.id;save(enemy?'enemyDeckPreset':'deckPreset',preset.id);}
      catch(error){e.target.value=enemy?enemyPresetId:deckPresetId;toast(error.message);}if(enemy)refreshMatchLobby();return;
    }
    if(e.target.id==='match-difficulty'){
      save('matchDifficulty',e.target.value);
      if($('#enemy-deck-preset').value==='random')shuffleMatchOpponent();return;
    }
    if(e.target.id==='match-ai-profile'){save('aiProfile',e.target.value);refreshMatchLobby();return;}
    if(e.target.id==='player-match-deck'||e.target.id==='game-mode'||e.target.name==='arena'&&e.target.closest('#new-game-form')){refreshMatchLobby();return;}
    if(e.target.id==='career-instance'){ui.careerInstance=e.target.value;$('#detail-dialog .career-panel').outerHTML=Catalogue.career(ui.detail,ui.detailContext?.profile?db:collectionDB(),ui.careerInstance);icons();}
    if(e.target.id==='library-file'){
      const file=e.target.files[0];if(!file||!db)return;
      try{
        if(accountId!==KalistarOwnership.PARIS)throw new Error('Restauration reservee au profil administrateur local.');
        if(file.size>50000000)throw new Error('Fichier trop volumineux (50 Mo maximum).');
        const value=JSON.parse(await file.text());
        if(value.schema>=3&&!confirm('Restaurer cette sauvegarde ? Les donnees sauvegardees peuvent revenir a leur ancien etat. Les nouveaux exemplaires et leurs historiques lies seront conserves. Fermez les autres onglets Kalistar et conservez d’abord une sauvegarde actuelle.'))return;
        await db.importBackup(value,{replaceRegistry:value.schema>=3});await db.registry.refresh();
        if(value.schema>=3){try{for(const prefix of ['kalistar.v4.','kalistar.v4.user-tokyo.'])localStorage.removeItem(prefix+'game');}catch{storageAvailable=false;}suspendGame();}
        await ownershipChanged();showDatabase();toast('Collection et historique importés.');
      }catch(error){toast('Import refusé : '+error.message);}return;
    }
    if(e.target.id==='deck-file'||e.target.id==='game-file'){
      const file=e.target.files[0];if(!file)return;
      try{if(file.size>3000000)throw new Error('Fichier trop volumineux.');const value=JSON.parse(await file.text());
        if(e.target.id==='deck-file'){if(!Array.isArray(value.cards))throw new Error('Deck invalide.');if(value.edition!=='V4'||value.cards.filter(Boolean).some(id=>!/^[34]\d{7}$/.test(id)))throw new Error('Import V2 refusé : deck incompatible avec V4. Vos données V2 restent intactes.');const imported=Team.normalize({...value,name:String(value.name||'Deck importe').slice(0,50)}),errors=ownershipErrors(imported.cards.filter(Boolean));if(errors.length)throw new Error(errors.join(' '));teamDraft=imported;deck=teamDraft.cards.filter(Boolean);deckName=teamDraft.name;persist();showDeck();if(ui.view==='collection')render();}
        else{const imported=E.restoreGame(KalistarLocalDB.validateGame(value));db.registry.validateGame(imported,accountId);await db.saveGame(imported);const retained=game?.collection&&game.phase!=='over'&&game.matchId!==imported.matchId;clearTimeout(aiTimer);epoch++;game=imported;ui.endShown=false;ui.attacker=ui.target=ui.reserve=null;await setView('arena');if(retained){toast('Partie importee. L’ancienne reste archivee ; ses cartes restent engagees jusqu’a abandon dans le registre.');return;}}
        toast('Import terminé.');
      }catch(err){toast('Import refusé : '+err.message);}
    }
  });
  document.addEventListener('submit',async e=>{
    if(e.target.id==='arena-form'){
      e.preventDefault();if(rolling)return;const id=new FormData(e.target).get('arena');
      if(!arenas.some(a=>a.id===id))return;
      try{if(game){checkGame();E.setArena(game,id);}save('arena',id);$('#arena-dialog').close();render();}catch(error){toast(error.message);}return;
    }
    if(e.target.id!=='new-game-form')return;
    e.preventDefault();if(rolling||preMatch.busy||matchLobby.launching||e.target.querySelector('[type="submit"]').disabled)return;
    if(game?.collection&&game.phase!=='over'&&!confirm('Remplacer cette partie ? La partie actuelle sera abandonnee et ne pourra plus etre reprise. Ses archives seront conservees.'))return;
    const form=e.target,mode=$('#game-mode').value,seed=$('#game-seed').value.trim()||'KALISTAR',arenaId=new FormData(form).get('arena'),opponentId=$('#enemy-deck-preset').value,selectedDeck=matchDeckByChoice($('#player-match-deck').value),aiProfile=$('#match-ai-profile').value;
    matchLobby.launching=true;form.querySelectorAll('select,input,button:not([data-action="close"])').forEach(el=>el.disabled=true);
    try{if(!selectedDeck)throw new Error('Deck de départ introuvable.');await createGame(mode,seed,arenaId,opponentId,selectedDeck,aiProfile);$('#new-game-dialog').close();await setView('arena');}catch(err){toast(err.message);}finally{matchLobby.launching=false;form.querySelectorAll('select,input,button').forEach(el=>el.disabled=false);refreshMatchLobby();}
  });
  document.addEventListener('error',event=>{
    const img=event.target;
    if(img instanceof HTMLImageElement&&img.getAttribute('src')===asset('effets','guard'))img.src=asset('effets','shield_physical');
  },true);
  window.addEventListener('hashchange',()=>{const view=hashView();if(view!==ui.view)setView(view);else if(view==='account')cloudRegistryUI?.route(accountSection());});
  window.addEventListener('message',event=>{
    if(event.origin!==location.origin||event.source!==$('#atelier-frame')?.contentWindow||event.data?.type!=='kalistar:card-published')return;
    markCatalogueOutdated();
    toast('Carte publiee. Le catalogue peut etre actualise sans effacer la partie.');
  });
  function markCatalogueOutdated(){void catalogueUpdates.check();}
  function updateCatalogueNotice(ids){
    $('#catalogue-refresh').hidden=!ids.length;
    $('#catalogue-refresh span').textContent='Nouvelles cartes'+(ids.length?' ('+ids.length+')':'');icons();
    if(ui.view==='collection')collectionBinder?.refresh();
    accountsUI?.refresh();
  }
  async function refreshCatalogue(){
    if(rolling)return toast('Le duel se termine…');
    try{persist();if(!storageAvailable)throw Error('Sauvegarde locale indisponible : rechargement annule.');await db?.idle();location.hash='collection';location.reload();}
    catch(error){toast(error.message);}
  }
  $('#catalogue-refresh').addEventListener('click',refreshCatalogue);
  document.addEventListener('kalistar:media-error',event=>toast(event.detail));
  new ResizeObserver(entries=>{
    document.documentElement.style.setProperty('--masthead-height',entries[0].target.getBoundingClientRect().height+'px');
  }).observe($('.masthead'));
  window.addEventListener('kalistar-overlay',scheduleAI);
  let reportResize=0;
  window.addEventListener('resize',()=>{clearTimeout(reportResize);reportResize=setTimeout(()=>{if($('#match-dialog').open&&!$('#detail-dialog').open)showMatchStats();},100);});
  $('#match-dialog').addEventListener('keydown',event=>{
    const point=event.target.closest('.battle-point');
    if(point&&['ArrowLeft','ArrowRight','Home','End','Enter',' '].includes(event.key)){
      event.preventDefault();
      const count=Number($('#match-dialog .match-battle')?.dataset.battleCount)||0,index=Number(point.dataset.id);
      statsBattle=event.key==='Home'?0:event.key==='End'?count-1:Math.max(0,Math.min(count-1,index+(event.key==='ArrowLeft'?-1:event.key==='ArrowRight'?1:0)));
      showMatchStats();$('#match-dialog .battle-point[aria-pressed=true]')?.focus({preventScroll:true});return;
    }
    const current=event.target.closest('[role=tab],[data-action=stats-spotlight]');if(!current||!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;
    const selector=current.matches('[role=tab]')?'[role=tab]':'[data-action=stats-spotlight]';
    const tabs=[...current.parentElement.querySelectorAll(selector)],index=tabs.indexOf(current);
    const next=event.key==='Home'?0:event.key==='End'?tabs.length-1:(index+(event.key==='ArrowRight'?1:-1)+tabs.length)%tabs.length;
    event.preventDefault();tabs[next].focus();tabs[next].click();
  });
  document.addEventListener('visibilitychange',scheduleAI);
  document.addEventListener('close',scheduleAI,true);
  $('#mobile-dialog').addEventListener('close',()=>document.querySelectorAll('.nav-more,[data-action=arena-menu]').forEach(button=>button.setAttribute('aria-expanded','false')));
  matchMedia(phoneQuery).addEventListener('change',syncNavigation);
  document.addEventListener('fullscreenchange',()=>{const b=$('[data-action="fullscreen"]');if(b){const label=document.fullscreenElement?'Quitter le plein écran':'Plein écran';b.title=label;b.setAttribute('aria-label',label);b.innerHTML=icon(document.fullscreenElement?'minimize':'maximize');icons();}});
  document.querySelectorAll('dialog').forEach(d=>d.addEventListener('click',e=>{if(e.target===d){const r=d.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)d.close();}}));
  if(ui.view==='arena'&&!game){try{await createGame('ai','KALI-2026');}catch{ui.view='collection';}}
  cloudRegistryUI=KalistarCloudRegistryUI.create({data,onNavigate:section=>{document.querySelectorAll('dialog[open]').forEach(d=>d.close());return setView('account',section);},onLocal:()=>connectedAccess?showDatabase():openAccounts(),sync:cloudSync,onSync:()=>cloudSyncUI?.open(),onChanged:cloudPlayer?async()=>{await cloudPlayer.refresh();await ownershipChanged();}:null});
  if(db?.registry&&!connectedAccess)accountsUI=KalistarAccountsUI.create({db,getCatalogueChanges:()=>catalogueUpdates.ids(),getUserId:()=>accountId,onChanged:ownershipChanged,modal,toast,download,onCloud:window.KalistarCloudConfig?.enabled?()=>cloudRegistryUI.open():null,onSwitch:async id=>{if(!db.registry.user(id))throw new Error('Profil inconnu.');persist();await db.idle();localStorage.setItem('kalistar.v4.activeUser',id);location.reload();}});
  else if(!db?.registry)toast('Registre local indisponible : '+dbError);
  if(connectedAccess){
    const button=$('[data-action=account]');button.title='Mon compte Kalistar';button.setAttribute('aria-label','Mon compte Kalistar');
    KalistarCloudSession.beforeLogout=async()=>{persist();await db?.idle();if(cloudSync){await cloudSync.changed();await cloudSync.flush();await cloudSync.pause();cloudSyncUI?.destroy();cloudSync.destroy();}};
  }
  const stopCatalogueRefresh=db?.onCatalogueChange(()=>{
    markCatalogueOutdated();
    if(ui.view==='collection')collectionBinder?.refresh();
    accountsUI?.refresh();
  });
  const stopEquipmentRefresh=db?.equipment.subscribe(()=>{
    if(!cloudPlayer?.applying)cloudSync?.changed();
    if(ui.view==='collection')collectionBinder?.refresh();
    if(ui.view==='decks')deckBuilder?.refresh();
  });
  window.addEventListener('pagehide',()=>{preMatch.cancel();pendingLineup=null;cancelLineup();finale.destroy();stopCatalogueRefresh?.();catalogueUpdates.destroy();stopEquipmentRefresh?.();weaponsUI.destroy();});
  window.KALISTAR_JOURNEYS=journeys;
  if(game?.journey&&!game.journey.preview&&cloudPlayer&&!cloudBlocked()){
    try{game=await journeys.resume(game.journey.attemptId);}catch(error){restoreError=error.message;ui.view='journeys';}
  }
  cloudBooting=false;
  startup?.activate();render();syncActivity();window.KALISTAR_READY=true;themeMusic.activate();arenaAudio.activate();
  if(cloudSync)cloudSyncUI=KalistarCloudSyncUI.create({sync:cloudSync,mount:$('.header-actions'),modal,toast});
  if(ui.view==='journeys')void journeys.refresh().catch(error=>toast(error.message));
  window.addEventListener('pagehide',event=>{if(!event.persisted){journeyView?.destroy();journeys.destroy();cloudRegistryUI.destroy();cloudSyncUI?.destroy();cloudSync?.destroy();}});
  if(restoreError)toast(restoreError);if(cloudPlayer?.notice)toast(cloudPlayer.notice);
  presentLineup();scheduleAI();
  const cloudRequest=new URL(location.href).searchParams;
  if(window.KalistarCloudConfig?.enabled&&(cloudRequest.get('registry')==='1'||cloudRequest.has('specimen'))){
    const id=cloudRequest.get('specimen'),url=new URL(location.href);
    url.searchParams.delete('registry');url.searchParams.delete('specimen');KalistarDialogHistory.replace(url);
    void cloudRegistryUI.open({id});
  }
})();
