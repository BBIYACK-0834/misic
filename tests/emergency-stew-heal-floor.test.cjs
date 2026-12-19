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
    function cookButton(){
      switchTab("cook");
      el.btnCookNow.click();
      return state.bag.find(x=>x.uid===state.selectedBagUid&&x.isDish)||null;
    }
    function shelf(){return state.bag.map(p=>[p.uid,p.baseId||p.baseDishName,p.qty,p.freshness,!!p.isSpoiled]);}
    function partyClick(index=0){
      switchTab("party");
      const card=el.partyGrid.children[index];
      const armed=card.className.includes("feedable");
      card.click();
      return armed;
    }
    function picked(){return state.bag.find(x=>x.uid===state.selectedBagUid)||null;}
    function details(){
      return {
        selection:picked()?.uid??null, gold:state.gold, shelf:shelf(),
        party:state.party.map(p=>[p.id,p.hp,p.maxHp,p.atk,p.def,p.spd,p.fullness,p.eaten,!!p.upsetStomach,hasPassive(p,"antibody")]),
      };
    }
    function plate(uidA,uidB){
      clickCookMaterial(uidA);clickCookMaterial(uidB);
      const dish=cookButton();
      if(!dish)throw Error("actual pot could not cook the matched parts");
      return dish;
    }
    function lowPair(){
      const old=material("salt_scallop");
      decayIngredientFreshness();
      const newer=material("salt_scallop");
      decayIngredientFreshness();
      return [old.uid,newer.uid];
    }
    function serve(uid,index=0){
      selectBag(uid);
      return partyClick(index);
    }
    function signature(x){
      return [x.baseDishName,x.qualityLabel,x.hp,x.atk,x.def,x.healPct,x.partyHealPct,getSellPrice(x),x.freshness,x.augment?.id||null];
    }
    function genericPairs(){
      const raws=state.bag.filter(x=>!x.isDish&&!x.isSpoiled);
      return raws.flatMap((a,i)=>raws.slice(i+(a.qty>1?0:1)).filter(b=>a.cat===b.cat).map(b=>{
        const quality=getFreshnessQuality(a,b);
        return {a,b,quality,price:getSellPrice(a)+getSellPrice(b)};
      })).sort((a,b)=>b.quality.mult-a.quality.mult||a.price-b.price);
    }
    function initialize(biome,seed){
      const index=Object.keys(BIOMES).indexOf(biome);
      setSeed(seed);
      const seeded=Math.random;
      let first=true;
      Math.random=()=>{if(first){first=false;return (index+.25)/Object.keys(BIOMES).length;}return seeded();};
      startNewRun();
      if(state.biomeId!==biome)throw Error("unexpected initial region");
      for(let i=2;i<=11;i++)state.visitedEvents.add(i);
      state.biomeTransitionDone.add(11);
    }
    function battle(seed){
      setSeed(seed);
      el.btnStartBattle.click();
      let ticks=0;
      while(state.phase==="battle"&&ticks++<10000){
        stepCombat(1/30);
        if(canvas.width!==1060||canvas.height!==340||![...state.party,...state.enemies].every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)))throw Error("invalid arena");
        state.hitSparks.length=state.projectiles.length=state.floatTexts.length=state.slashEffects.length=0;
      }
      const phase=state.phase,drops=state.groundDrops.filter(x=>!x.collected).map(x=>[x.ingId,!!x.isPrime]),after=details();
      if(phase==="transition")testSettle();
      return {phase,ticks,drops,after,settled:details(),next:Math.random()};
    }
    function nativeRoute(biome,seed,policy){
      initialize(biome,seed);
      const history=[];
      for(let floor=1;floor<=9;floor++){
        if(state.phase!=="prep"||state.stage!==floor)throw Error("unexpected camp");
        const before=details();let meal=null;
        const h=state.party[0];
        if(policy!=="none"&&h.hp/h.maxHp<=.8){
          const pair=genericPairs().find(x=>policy!=="higher-only"||x.quality.mult>=1);
          if(pair){
            const dish=plate(pair.a.uid,pair.b.uid);
            if(dish.baseDishName!==GENERIC_STEW_NAME)throw Error("wrong native recipe");
            const plated=signature(dish), budget=getSellPrice(dish);
            const oldHp=h.hp;serve(dish.uid);
            meal={parts:[pair.a,pair.b].map(p=>[p.baseId,p.isPrime,p.freshness]),plated,budget,oldHp,hp:h.hp,maxHp:h.maxHp,fullness:h.fullness,atk:h.atk,def:h.def,wallet:state.gold};
          }
        }
        const fight=battle((seed+Math.imul(floor,2654435761))>>>0);
        history.push({floor,before,meal,fight});
        if(fight.phase!=="transition")break;
      }
      return history;
    }
  `);
  return {run,storage,read:(expr)=>JSON.parse(run("JSON.stringify("+expr+")")),fire};
}
module.exports={boot};

if(require.main===module){
  test("a real one-star same-tag cook keeps its stats, listed price, and 25% next meal",()=>{
    const g=boot();const r=g.read(`(() => {
      camp(1,"saltflats");const [a,b]=lowPair();const dish=plate(a,b);const spec=signature(dish);
      state.party[0].hp=80;serve(dish.uid);
      return {spec,after:details(),left:state.cooksLeftThisStage};
    })()`);
    assert.deepEqual(r.spec,["야전 미식 전골","★",26,2,10,.25,0,27,3,null]);
    assert.equal(r.after.party[0][1],135);
    assert.equal(r.after.party[0][2],221);
    assert.equal(r.after.party[0][6],2);
    assert.equal(r.after.shelf.length,0);
    assert.equal(r.left,0);
  });

  test("same-tag quality above one star retains its original effect and price differences",()=>{
    for(const [age,grade,heal,price] of [[1,"★★",.25,34],[0,"★★★",.31,43]]){
      const g=boot();const r=g.read(`(() => {
        camp(1,"saltflats");const a=material("salt_scallop");material("salt_scallop");
        if(${age})decayIngredientFreshness();
        return signature(plate(a.uid,a.uid));
      })()`);
      assert.deepEqual([r[1],r[5],r[7]],[grade,heal,price]);
    }
  });

  test("fixed one-star self and party recipes still scale from their own 45% and 25% bases",()=>{
    const a=boot().read(`(() => {
      camp(1,"caldera");const a=material("salt_scallop");decayIngredientFreshness();const b=material("onsen_yolk");decayIngredientFreshness();
      return signature(plate(a.uid,b.uid));
    })()`);
    const b=boot().read(`(() => {
      camp(1,"caldera");const a=material("onsen_yolk");decayIngredientFreshness();const b=material("cinder_nectar");
      return signature(plate(a.uid,b.uid));
    })()`);
    assert.deepEqual([a[0],a[1],a[5],a[6]],["온천수 수란 탕","★",.36,0]);
    assert.deepEqual([b[0],b[1],b[5],b[6]],["백년 숙성 사골곰탕","★",0,.2]);
  });

  test("Sapforest still multiplies the cooked amount, and only the consumer recovers up to max HP",()=>{
    for(const [start,expected] of [[60,129],[195,221]]){
      const g=boot();const r=g.read(`(() => {
        camp(1,"sapforest");const [a,b]=lowPair();const dish=plate(a,b);
        state.gold=25;state.shopCandidates=["kain"];buyHunter("kain");
        state.party[0].hp=${start};state.party[1].hp=47;
        serve(dish.uid);
        return [state.party[0].hp,state.party[0].maxHp,state.party[1].hp];
      })()`);
      assert.deepEqual(r,[expected,221,47]);
    }
  });

  test("legacy one-star stew stays at its saved potency when an equivalent batch stacks into it",()=>{
    const g=boot();const r=g.read(`(() => {
      camp(1,"saltflats");const old=material("salt_scallop");material("salt_scallop");
      decayIngredientFreshness();const newer=material("salt_scallop");material("salt_scallop");
      decayIngredientFreshness();
      const first=plate(old.uid,newer.uid);first.healPct=.2;
      saveRunState();
      camp(2,"saltflats");
      const next=plate(old.uid,newer.uid);
      return [first.uid,next.uid,next.qty,next.healPct,signature(next).slice(0,2)];
    })()`);
    assert.equal(r[0],r[1]);
    assert.deepEqual(r.slice(2),[2,.2,["야전 미식 전골","★"]]);
  });
}
