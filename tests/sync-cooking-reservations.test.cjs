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
      addEventListener: (name, fn) => events.set(name, fn), click() { if (!this.disabled) events.get("click")?.(); },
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
    function material(id,prime=false){
      spawnGroundDrop(id,620,235,prime);
      collectDrop(state.groundDrops.at(-1));
      return state.bag.findLast(x=>x.baseId===id&&!x.isSpoiled&&!!x.isPrime===prime);
    }
    function clickCookMaterial(uid){
      switchTab("cook");
      const i=state.bag.filter(x=>!x.isDish&&!x.isSpoiled).findIndex(x=>x.uid===uid);
      if(i<0)throw Error("missing raw selection "+uid);
      el.cookIngGrid.children[i].click();
    }
    function selectBag(uid){
      switchTab("bag");
      const i=state.bag.findIndex(x=>x.uid===uid);
      if(i<0||i>=MAX_BAG_SLOTS)throw Error("missing visible bag selection "+uid);
      el.invGrid.children[i].click();
    }
    function sellInBag(uid){
      selectBag(uid);
      document.getElementById("btn-sell-sel").click();
    }
    function serveInParty(uid){
      selectBag(uid);switchTab("party");el.partyGrid.children[0].click();
    }
    function clearPot(which){
      switchTab("cook");
      (which===0?el.potSlot0:el.potSlot1).click();
    }
    function cookButton(){
      switchTab("cook");
      el.btnCookNow.click();
      return state.bag.find(x=>x.uid===state.selectedBagUid&&x.isDish)||null;
    }
    function shelf(){return state.bag.map(p=>[p.uid,p.baseId||p.baseDishName,p.qty,p.freshness,!!p.isSpoiled]);}
    function board(){return {slots:[...state.potUids],enabled:!el.btnCookNow.disabled,active:[el.potSlot0.className,el.potSlot1.className],room:state.cooksLeftThisStage};}
    function diagram(){return {frame:board(),gold:state.gold,bag:shelf(),known:[...state.discoveredDishes],party:state.party.map(p=>[p.id,p.hp,p.maxHp,p.fullness])};}
    function healingPairWithout(uid){
      const raws=state.bag.filter(x=>!x.isDish&&!x.isSpoiled&&x.uid!==uid);
      return raws.flatMap((a,i,bag)=>bag.slice(i+(a.qty>1?0:1)).map(b=>[a,b,getRecipeResult(a,b)]))
        .filter(([,,r])=>r.healPct||r.partyHealPct)
        .sort((p,q)=>(q[2].healPct||q[2].partyHealPct)-(p[2].healPct||p[2].partyHealPct))[0];
    }
    function battle(seed){
      setSeed(seed);beginBattle();
      let ticks=0;
      while(state.phase==="battle"&&ticks++<10000){
        stepCombat(1/30);
        if(canvas.width!==1060||canvas.height!==340||![...state.party,...state.enemies].every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)))throw Error("invalid arena");
        state.hitSparks.length=state.projectiles.length=state.floatTexts.length=state.slashEffects.length=0;
      }
      const phase=state.phase, drops=state.groundDrops.filter(x=>!x.collected).map(x=>[x.ingId,!!x.isPrime]);
      const roster=state.party.map(p=>[p.id,p.hp,p.maxHp,p.atk,p.def,p.fullness]);
      if(phase==="transition"){
        state.visitedEvents.add(state.stage+1);state.biomeTransitionDone.add(state.stage+1);testSettle();
      }
      return {phase,ticks,roster,drops,wallet:state.gold,bag:shelf(),next:Math.random()};
    }
    function initializeRoute(biome,seed){
      const index=Object.keys(BIOMES).indexOf(biome);
      setSeed(seed);
      const seeded=Math.random;
      let first=true;
      Math.random=()=>{if(first){first=false;return (index+.25)/Object.keys(BIOMES).length;}return seeded();};
      startNewRun();
      if(state.biomeId!==biome)throw Error("unexpected starter region");
      for(let i=2;i<=11;i++)state.visitedEvents.add(i);
      state.biomeTransitionDone.add(11);
    }
    function traceRoute(biome,seed,clearGhost=false,trySale=true){
      initializeRoute(biome,seed);
      const history=[];
      for(let f=1; f<=6;f++){
        if(state.phase!=="prep"||state.stage!==f)throw Error("unexpected current floor");
        const before=diagram();
        let attempt=null;
        if(f>=3&&trySale){
          const market=state.bag.filter(x=>!x.isDish&&!x.isSpoiled&&x.qty===1).map(item=>[item,healingPairWithout(item.uid)]).find(x=>x[1]);
          if(market){
            const [retired,[a,b,recipe]]=market;
            const price=getSellPrice(retired), wallet=state.gold, hp=state.party[0].hp;
            clickCookMaterial(retired.uid);
            sellInBag(retired.uid);
            if(clearGhost)clearPot(0);
            clickCookMaterial(a.uid); clickCookMaterial(b.uid);
            const preview=board();
            const meal=cookButton();
            if(meal)serveInParty(meal.uid);
            attempt={retired:retired.baseId,pair:[a.baseId,b.baseId],recipe:recipe.name,wallet,price,afterSale:state.gold,preview,cooked:meal?.baseDishName||null,hp,healedTo:state.party[0].hp,foodFullness:state.party[0].fullness};
          }
        }
        const outcome=battle((seed+Math.imul(f,2654435761))>>>0);
        const node={f,before,attempt,outcome};
        history.push(node);
        if(attempt||outcome.phase!=="transition")break;
      }
      return history;
    }
  `);
  return {run,storage,read:(expr)=>JSON.parse(run("JSON.stringify("+expr+")")),fire};
}
module.exports={boot};

if(require.main===module){
  test("selling the first reserved native ingredient really releases its empty-looking slot",()=>{
    const g=boot();const result=g.read(`(() => {
      camp(3,"sporemire");
      const gone=material("chitin_marrow",true), a=material("chitin_marrow"), b=material("ferment_tongue");
      clickCookMaterial(gone.uid); sellInBag(gone.uid);
      const released=board();
      clickCookMaterial(a.uid);clickCookMaterial(b.uid);const meal=cookButton();
      return [released,meal?.baseDishName,state.cooksLeftThisStage,state.bag.length];
    })()`);
    assert.deepEqual(result,[{slots:[null,null],enabled:false,active:["pot-slot","pot-slot"],room:1},"삭힌 발효 찜",0,1]);
  });
  test("feeding away one reservation preserves the other numbered slot and accepts a new ingredient",()=>{
    const g=boot();const result=g.read(`(() => {
      camp(4,"saltflats");
      const a=material("salt_scallop"), b=material("smoked_eel"), c=material("chitin_marrow");
      clickCookMaterial(a.uid);clickCookMaterial(b.uid);
      serveInParty(a.uid);
      const after=board();
      clickCookMaterial(c.uid);
      return {after,expected:[null,b.uid],meal:cookButton()?.baseDishName};
    })()`);
    assert.deepEqual(result.after.slots,result.expected);
    assert.equal(result.meal,"결정 젤리 냉채");
  });
  test("selling one from a valid two-of-three reservation keeps both; selling again keeps only the earlier slot",()=>{
    const g=boot();const result=g.read(`(() => {
      camp(5,"saltflats");
      const a=material("salt_scallop");material("salt_scallop");material("salt_scallop");
      const b=material("smoked_eel");
      clickCookMaterial(a.uid);clickCookMaterial(a.uid);
      sellInBag(a.uid);const still=board();
      sellInBag(a.uid);const after=board();
      const blank=el.potSlot1.innerHTML;
      const boughtNothing=cookButton();
      const untouched=state.cooksLeftThisStage;
      clickCookMaterial(b.uid);
      return {still,after,blank,boughtNothing,untouched,id:a.uid,meal:cookButton()?.baseDishName};
    })()`);
    assert.deepEqual(result.still.slots,[result.id,result.id]);
    assert.equal(result.still.enabled,true);
    assert.deepEqual(result.after.slots,[result.id,null]);
    assert.equal(result.after.enabled,false);
    assert.equal(result.blank,"재료 2");
    assert.equal(result.boughtNothing,null);
    assert.equal(result.untouched,1);
    assert.equal(result.meal,"결정 젤리 냉채");
  });
  test("actual aging that spoils a selected raw releases it without substituting or spending anything",()=>{
    const g=boot();const result=g.read(`(() => {
      camp(4,"sporemire");
      const a=material("ferment_tongue"), b=material("chitin_marrow");
      clickCookMaterial(a.uid);clickCookMaterial(b.uid);
      const turns=a.freshness;
      for(let i=0;i<turns;i++)decayIngredientFreshness();
      renderDeck();
      const old=state.bag.find(x=>x.uid===a.uid);
      return {v:diagram(),old:old?.isSpoiled,other:b.uid};
    })()`);
    assert.equal(result.old,true);
    assert.deepEqual(result.v.frame.slots,[null,result.other]);
    assert.equal(result.v.frame.enabled,false);
    assert.equal(result.v.frame.room,1);
  });
  test("selling an unrelated ingredient is a no-op for the staged pair and does not change recipe output",()=>{
    const g=boot();const result=g.read(`(() => {
      camp(3,"saltflats");
      const a=material("salt_scallop"), b=material("smoked_eel"), c=material("ferment_tongue");
      clickCookMaterial(a.uid);clickCookMaterial(b.uid);const before=board();
      sellInBag(c.uid);const after=board();const meal=cookButton();
      return {before,after,name:meal.baseDishName};
    })()`);
    assert.deepEqual(result.before,result.after);
    assert.equal(result.name,"결정 젤리 냉채");
  });
}
