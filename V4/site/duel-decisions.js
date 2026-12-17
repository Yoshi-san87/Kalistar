(function(root,factory){
  const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.KalistarDuelDecisions=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const actions=Object.freeze({engage:['swords','Engager le duel'],attack:['kalistel','Porter l’assaut'],defense:['kalistel','Tenir bon'],retry:['kalistel','Raviver la puissance'],accept:['check','Conserver l’élan'],spark:['kalistel','Éclat de Kalistel'],next:['arrow-right','Poursuivre le combat'],finish:['flag','Duel terminé'],reinforce:['replace','Déployer les renforts'],initiative:['kalistel','Tirage des capitaines']});
  const support=Object.freeze({
    guard:{key:'ward',icon:'shield-check',asset:'guard',label:'Garde physique',color:'#a6d8eb',stat:'DEF'},
    heart:{key:'reraise',icon:'heart-pulse',asset:'revive',label:'Reraise',color:'#ff96b7'},
    potion:{key:'mana',icon:'flask-conical',asset:'mana',label:'Potion magique',color:'#8adbf5',stat:'ATK'},
    physical:{key:'physical',icon:'swords',asset:'buff_atk',label:'Puissance physique',color:'#f4b08a',stat:'ATK'},
    clover:{key:'luck',icon:'clover',asset:'retry',label:'Trèfle',color:'#9cf3b7'}
  });
  const symbol=name=>name==='kalistel'?'<img class="decision-kalistel" src="assets/navigation/kalistel-rainbow-v2.webp" alt="" draggable="false">':`<i data-lucide="${name}" aria-hidden="true"></i>`;
  const seal=(kind,art)=>`<span class="decision-seal decision-seal--${kind}" aria-hidden="true"><span>${art}</span></span>`;
  function pace(state,terminal){
    if(state.phase==='attack'&&!(state.mode==='ai'&&state.turn===1)&&!state.duel.attackRolls.length)return 850;
    return state.phase==='result'&&!terminal?2200:0;
  }
  return Object.freeze({actions,support,symbol,seal,pace});
});
