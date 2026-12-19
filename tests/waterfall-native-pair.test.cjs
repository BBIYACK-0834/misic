const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const scriptFiles = [...html.matchAll(/<script src="([^"]+)">/g)].map(([, file]) => file);

function boot(storage = new Map()) {
  const elements = new Map(), timers = new Map();
  let nextTimer = 0;
  function element() {
    let html = "";
    const classes = new Set(["hidden"]), events = new Map(), queries = new Map();
    return {
      width: 1060, height: 340, children: [], setAttribute() {},
      classList: {
        add: (c) => classes.add(c), remove: (c) => classes.delete(c), contains: (c) => classes.has(c),
        toggle(c, yes) { if (yes) classes.add(c); else classes.delete(c); },
      },
      style: {},
      get innerHTML() { return html; },
      set innerHTML(value) { html = value; this.children = []; queries.clear(); },
      addEventListener: (name, fn) => events.set(name, fn), click: () => events.get("click")?.(),
      getContext: () => ({}), querySelectorAll: () => [],
      querySelector(selector) {
        if (!queries.has(selector)) queries.set(selector, element());
        return queries.get(selector);
      },
      appendChild(child) { this.children.push(child); },
    };
  }
  const ctx = vm.createContext({
    document: {
      createElement: element,
      querySelectorAll: () => [],
      getElementById(id) {
        if (!elements.has(id)) elements.set(id, element());
        return elements.get(id);
      },
    },
    localStorage: {
      getItem: (key) => storage.get(key),
      setItem: (key, value) => storage.set(key, value),
      removeItem: (key) => storage.delete(key),
    },
    setTimeout(fn, delay) { timers.set(++nextTimer, { fn, delay }); return nextTimer; },
    clearTimeout(id) { timers.delete(id); },
    requestAnimationFrame() {}, window: { confirm: () => true },
  });
  const run = (code, filename) => vm.runInContext(code, ctx, { filename });
  run("Math.random = () => 0.9");
  for (const file of scriptFiles) run(fs.readFileSync(path.join(root, file), "utf8"), file);
  const fire = (ms) => {
    const entry=[...timers].find(([,t])=>t.delay===ms);
    if(!entry) throw Error("No timer "+ms);
    timers.delete(entry[0]);entry[1].fn();
  };
  Object.assign(ctx,{ testSettle:()=>fire(750) });
  run(`
    function setSeed(seed) {
      Math.random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
    }
    function camp(floor,biome) {
      state.biomeId=biome; state.visitedEvents.add(floor); state.biomeTransitionDone.add(floor);
      enterPrepStage(floor);
    }
    function sale(uid){sellItem(uid);}
    function raw(){return state.bag.filter(x=>!x.isSpoiled&&!x.isDish);}
    function portionCounts(){
      const portions={};
      for(const x of raw())if(!x.isPrime)portions[x.baseId]=(portions[x.baseId]||0)+x.qty;
      return portions;
    }
    function stocks(){
      return state.bag.map(x=>[x.baseId||x.baseDishName,x.qty,x.freshness,!!x.isPrime,!!x.isSpoiled]);
    }
    function team(){return state.party.map(p=>[p.id,p.hp,p.maxHp,p.atk,p.def,p.spd,p.eaten,p.fullness]);}
    function openWaterfall(){
      const previous=Math.random;
      Math.random=()=>.9;
      openSurvivalEvent(state.stage);
      Math.random=previous;
      if(!el.eventTitle.textContent.includes("대폭포"))throw Error("wrong event selected");
    }
    function waterfallButton(which){
      const grants=[];
      const original=addIngredientToBag;
      addIngredientToBag=(id,prime)=>{grants.push(id);return original(id,prime);};
      try{el.eventChoices.children[which].click();}
      finally{addIngredientToBag=original;}
      return grants;
    }
    function fixedEvent(biome,which,wanted,bigger=false){
      camp(3,biome);
      if(bigger)BIOMES[biome].monsters.push({...BIOMES[biome].monsters[0],dropTable:{common:"ember_husk",rare:"ember_husk"}});
      const wallet=state.gold,oldHP=state.party[0].hp;
      const before=portionCounts();
      openWaterfall();
      let rolls=0;
      Math.random=()=>wanted[rolls++]??.6;
      const visible=el.eventChoices.children.length;
      const grants=waterfallButton(which);
      return {visible,grants,rolls,next:Math.random(),oldHP,hp:state.party[0].hp,delta:state.gold-wallet,before,after:portionCounts(),
              eventPhase:state.phase,result:el.eventOutcomeText.textContent};
    }
    function cookAndEat(first,second){
      switchTab("cook");addToPot(first.uid);addToPot(second.uid);el.btnCookNow.click();
      const meal=state.bag.find(x=>x.uid===state.selectedBagUid&&x.isDish);
      if(!meal)throw Error("legal new reward pair did not cook");
      const name=meal.baseDishName;
      feedMember(state.party[0].id,meal.uid);
      return name;
    }
    function pickRawPair(grants,inventoryBefore){
      if(grants.length!==2)return null;
      const [g1,g2]=grants, now=portionCounts();
      if ((now[g1]||0)-(inventoryBefore[g1]||0) < (g1===g2?2:1))return null;
      if (g1!==g2 && (now[g2]||0)-(inventoryBefore[g2]||0)<1)return null;
      const good=raw().filter(x=>!x.isPrime).sort((a,b)=>b.freshness-a.freshness);
      const first=good.find(x=>x.baseId===g1);
      const second=good.find(x=>x.baseId===g2&&(x.uid!==first.uid||x.qty>=2));
      return first&&second?[first,second]:null;
    }
    function buySupport(){
      const offer=["serin","bram","arin","kain","mina"].find(x=>state.shopCandidates.includes(x));
      if(!offer||state.party.length>1)return null;
      const cost=getNextRecruitCost();
      const item=raw().slice().sort((a,b)=>getSellPrice(b)-getSellPrice(a))[0];
      if(item&&state.gold<cost&&state.gold+getSellPrice(item)>=cost)sale(item.uid);
      if(state.gold<cost)return null;
      switchTab("shop");
      const index=state.shopCandidates.indexOf(offer);
      el.shopCards.children[index].querySelector(".shop-buy-btn").click();
      return state.party.some(x=>x.id===offer)?offer:null;
    }
    function feedRawBest(){
      const p=state.party[0];
      for(let i=0;i<2;i++){
        const rating=x=>x.hp*.16+x.def*4+x.atk*2;
        const x=raw().slice().sort((a,b)=>rating(b)-rating(a))[0];
        if(!x||p.fullness>=2)break;
        feedMember(p.id,x.uid);
      }
    }
    function liveBattle(seed){
      setSeed(seed);beginBattle();
      let ticks=0;
      while (state.phase==="battle" && ticks++<12000){
        stepCombat(1/30);
        if(canvas.width!==1060||canvas.height!==340||![...state.party,...state.enemies].every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)))throw Error("invalid arena");
        state.hitSparks.length=state.projectiles.length=state.floatTexts.length=state.slashEffects.length=0;
      }
      const phase=state.phase, roster=team(),drops=state.groundDrops.filter(x=>!x.collected).map(x=>[x.ingId,x.isPrime]);
      if(phase==="transition"){
        state.visitedEvents.add(state.stage+1);state.biomeTransitionDone.add(state.stage+1);testSettle();
      }
      return {phase,roster,drops,ticks,after:team(),stocks:stocks(),gold:state.gold,next:Math.random()};
    }
    function runtime(biome,seed,which,when,support,policy,followCount=0,conserve=false){
      const index=Object.keys(BIOMES).indexOf(biome);
      setSeed(seed);
      let first=true;const next=Math.random;
      Math.random=()=>{if(first){first=false;return (index+.25)/Object.keys(BIOMES).length;}return next();};
      startNewRun();
      for(let f=2;f<=11;f++)state.visitedEvents.add(f);
      state.biomeTransitionDone.add(11);
      const prior=[];
      for(let f=1;f<when;f++){
        if(support)buySupport();
        if(f>1&&!conserve)feedRawBest();
        const out=liveBattle((seed+Math.imul(f,2654435761))>>>0);
        prior.push(out);
        if(out.phase!=="transition")return {prior,appeared:false};
      }
      const initial={hp:team().map(x=>x[1]),wallet:state.gold,stock:stocks()}, before=portionCounts();
      openWaterfall();
      setSeed((seed^0x82a4611d)>>>0);
      const grants=waterfallButton(which);
      const after={hp:team().map(x=>x[1]),wallet:state.gold,stock:stocks(),next:Math.random()};
      el.btnEventContinue.click();
      const second=support?buySupport():null;
      const novel=pickRawPair(grants,before);
      let cooked=null;
      if(novel){
        const plan=getRecipeResult(...novel);
        if(policy==="always"||plan.healPct||plan.partyHealPct)cooked=cookAndEat(...novel);
      }
      if(!cooked)feedRawBest();
      const ready=team();
      const outcome=liveBattle((seed+Math.imul(when,2654435761))>>>0);
      const follow=[];
      let last=outcome.phase;
      for(let extra=1;extra<=followCount && last==="transition";extra++){
        if(support)buySupport();
        feedRawBest();
        const result=liveBattle((seed+Math.imul(when+extra,2654435761))>>>0);
        follow.push(result);last=result.phase;
      }
      return {prior,appeared:true,initial,grants,after,second,cooked,ready,outcome,follow};
    }
  `);
  return {run,storage,read:(expr)=>JSON.parse(run("JSON.stringify("+expr+")")),fire};
}
module.exports={boot};

if(require.main===module){
  const event=(biome,choice,numbers,bigger=false)=>boot().read("fixedEvent("+[biome,choice,numbers,bigger].map(x=>JSON.stringify(x)).join(",")+")");
  test("the actual risky event gives both local types without changing current-HP cost, cash, or roll count",()=>{
    const q=event("sporemire",2,[.15,.1,.2,.1,.77]);
    assert.deepEqual(q.grants,["chitin_marrow","ferment_tongue"]);
    assert.equal(q.oldHP-q.hp,Math.round(q.oldHP*.18));
    assert.equal(q.delta,15);
    assert.equal(q.rolls,4);
    assert.equal(q.next,.77);
    assert.deepEqual(q.after,{chitin_marrow:1,ferment_tongue:1});
    assert.equal(q.eventPhase,"event");
    assert.equal(q.visible,3);
  });
  test("the old risk button can still roll two of the same stew input at the same price",()=>{
    const normal=event("caldera",0,[.8,.1,.9,.1,.77]);
    const choice=event("caldera",2,[.8,.1,.9,.1,.77]);
    assert.deepEqual(normal.grants,["ember_husk","ember_husk"]);
    assert.deepEqual(choice.grants,["ember_husk","onsen_yolk"]);
    assert.deepEqual([normal.hp,normal.delta,normal.rolls,normal.next],[choice.hp,choice.delta,choice.rolls,choice.next]);
    assert.deepEqual(event("saltflats",2,[.1,.1,.8,.8]).grants,["salt_scallop","smoked_eel"]);
  });
  test("the safe button still gives one ordinary raw, no damage, and +10G",()=>{
    const q=event("sporemire",1,[.15,.1,.77]);
    assert.deepEqual(q.grants,["chitin_marrow"]);
    assert.equal(q.oldHP,q.hp);
    assert.equal(q.delta,10);
    assert.equal(q.rolls,2);
    assert.equal(q.next,.77);
  });
  test("a future three-ID biome shows only the original two event options",()=>{
    const q=event("sporemire",0,[.05,.1,.15,.1,.77],true);
    assert.deepEqual(q.grants,["chitin_marrow","chitin_marrow"]);
    assert.equal(q.visible,2);
    assert.equal(q.rolls,4);
    assert.equal(q.next,.77);
  });
  test("a full bag still auto-sells both portions and the player can keep the high-value random roll",()=>{
    const after=(which)=>boot().read(`(() => {
      camp(10,"crevasse");
      const fill=(id,isPrime)=>addIngredientToBag(id,isPrime);
      for(let i=0;i<2;i++){
        for(const id of ["aged_loin","frost_nerve"]){fill(id,false);fill(id,true);}
        if(i===0)decayIngredientFreshness();
      }
      if(state.bag.length!==8)throw Error("staged bag incomplete");
      state.party.push(instantiateHunter("arin",1,0),instantiateHunter("kain",0,1));
      camp(11,"abyssreef");
      state.gold=17;
      openWaterfall();
      Math.random=()=>.8;
      const grants=waterfallButton(${which});
      el.btnEventContinue.click();
      const wallet=state.gold,cost=getNextRecruitCost();
      if(wallet>=cost){
        state.shopCandidates=["mina"];
        switchTab("shop");
        el.shopCards.children[0].querySelector(".shop-buy-btn").click();
      }
      return {grants,wallet,cost,bag:state.bag.length,recruited:state.party.some(p=>p.id==="mina")};
    })()`);
    assert.deepEqual(after(0),{grants:["glow_liver","glow_liver"],wallet:70,cost:70,bag:8,recruited:true});
    assert.deepEqual(after(2),{grants:["glow_liver","pearl_claw"],wallet:65,cost:70,bag:8,recruited:false});
  });

}
