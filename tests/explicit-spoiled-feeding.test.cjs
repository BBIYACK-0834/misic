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
    function preparedCurse(first,second){
      const oldest=material(first), next=second?material(second):null;
      const turns=Math.max(oldest.freshness,next?.freshness||0);
      for(let i=0;i<turns;i++)decayIngredientFreshness();
      renderDeck();
      return [oldest,next];
    }
    function fight(seed){
      setSeed(seed);
      el.btnStartBattle.click();
      let ticks=0;
      while(state.phase==="battle"&&ticks++<10000){
        stepCombat(1/30);
        if(canvas.width!==1060||canvas.height!==340||![...state.party,...state.enemies].every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)))throw Error("invalid arena");
        state.hitSparks.length=state.projectiles.length=state.floatTexts.length=state.slashEffects.length=0;
      }
      const phase=state.phase;
      const drops=state.groundDrops.filter(x=>!x.collected).map(x=>[x.ingId,!!x.isPrime]);
      const after=details();
      if(phase==="transition")testSettle();
      return {phase,ticks,drops,after,settled:details(),next:Math.random()};
    }
    function initialize(biome,seed){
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
    function nativeRoute(biome,seed,kind="expiry",action="bare"){
      initialize(biome,seed);
      let watched=null;
      const history=[];
      for(let floor=1;floor<=9;floor++){
        if(state.phase!=="prep"||state.stage!==floor)throw Error("unexpected camp");
        const first=state.bag[0];
        const safe=state.bag.findLast(x=>!x.isSpoiled&&x.qty===1);
        const triggered=kind==="expiry"?first?.isSpoiled&&first.uid===watched:first?.isSpoiled&&safe;
        if(triggered){
          const before=details(), price=kind==="sale"?getSellPrice(safe):null;
          if(kind==="sale")sellInBag(safe.uid);
          const afterSale=details();
          let rolls=0;
          const roll=(seed>>>3)%10<4?.23:.73;
          Math.random=()=>{rolls++;return roll;};
          if(action==="explicit")selectBag(first.uid);
          const armed=action==="none"?false:partyClick();
          const after=details();
          const fightResult=fight((seed+Math.imul(floor,2654435761))>>>0);
          return {history,floor,first:first.baseId,uid:first.uid,before,afterSale,action,armed,roll,rolls,after,price,fight:fightResult};
        }
        if(kind==="expiry"&&first&&!first.isSpoiled&&first.freshness===1){
          selectBag(first.uid);
          watched=first.uid;
        }
        const outcome=fight((seed+Math.imul(floor,2654435761))>>>0);
        history.push({floor,outcome});
        if(outcome.phase!=="transition")break;
      }
      return {history,floor:null};
    }
  `);
  return {run,storage,read:(expr)=>JSON.parse(run("JSON.stringify("+expr+")")),fire};
}
module.exports={boot};

if(require.main===module){
  test("selling a selected fresh stack pays its exact price without arming a first-slot curse",()=>{
    const g=boot();const r=g.read(`(() => {
      camp(4,"saltflats");
      const [curse]=preparedCurse("salt_scallop");
      const fresh=material("smoked_eel",true);
      const price=getSellPrice(fresh), before=details();
      sellInBag(fresh.uid);
      const afterSale=details();
      let rolls=0;Math.random=()=>{rolls++;return .73;};
      const armed=partyClick();
      return {before,afterSale,after:details(),rolls,armed,price,uid:curse.uid};
    })()`);
    assert.equal(r.afterSale.gold-r.before.gold,r.price);
    assert.equal(r.afterSale.selection,null);
    assert.deepEqual(r.afterSale.shelf,[[r.uid,"salt_scallop",1,0,true]]);
    assert.deepEqual(r.after,r.afterSale);
    assert.equal(r.rolls,0);
    assert.equal(r.armed,false);
  });

  test("routing a second party click after the last fresh meal never feeds an unchosen curse",()=>{
    const g=boot();const r=g.read(`(() => {
      camp(4,"saltflats");
      const [old]=preparedCurse("salt_scallop");
      state.gold=25;state.shopCandidates=["kain"];buyHunter("kain");
      const fresh=material("smoked_eel");
      selectBag(fresh.uid); Math.random=()=>.73;
      const first=partyClick(0), afterMeal=details();
      const second=partyClick(1);
      return {first,afterMeal,second,after:details(),old:old.uid};
    })()`);
    assert.equal(r.first,true);
    assert.equal(r.afterMeal.party[0][6],1);
    assert.equal(r.afterMeal.selection,null);
    assert.equal(r.second,false);
    assert.deepEqual(r.after,r.afterMeal);
    assert.deepEqual(r.after.shelf,[[r.old,"salt_scallop",1,0,true]]);
  });

  test("explicit spoiled selection keeps the same awakening, failure, repeat-portion, and next-curse rules",()=>{
    const g=boot();const r=g.read(`(() => {
      camp(4,"saltflats");material("salt_scallop");
      const [a,b]=preparedCurse("salt_scallop","smoked_eel");
      selectBag(a.uid);
      let rolls=0;Math.random=()=>{rolls++;return .23;};
      const first=partyClick(), afterOne=details(), second=partyClick(), afterTwo=details(), awakeningRolls=rolls;
      camp(5,"saltflats");
      let failRolls=0;Math.random=()=>{failRolls++;return .73;};
      const kain=instantiateHunter("kain",0,0);state.party.push(kain);
      selectBag(b.uid);const explicitOther=partyClick(1);
      return {a:a.uid,b:b.uid,awakeningRolls,failRolls,first,afterOne,second,afterTwo,explicitOther,final:details()};
    })()`);
    assert.equal(r.first,true);
    assert.equal(r.afterOne.selection,r.a);
    assert.equal(r.afterOne.party[0][2],223);
    assert.equal(r.afterOne.party[0][4],10);
    assert.equal(r.afterOne.party[0][9],true);
    assert.equal(r.second,true);
    assert.equal(r.awakeningRolls,1);
    assert.equal(r.afterTwo.selection,null);
    assert.deepEqual(r.afterTwo.shelf,[[r.b,"smoked_eel",1,0,true]]);
    assert.equal(r.explicitOther,true);
    assert.equal(r.failRolls,2); // .73 for instantiateHunter walk phase, then .73 for the actual meal.
    assert.equal(r.final.party[1][1],88);
    assert.equal(r.final.party[1][8],true);
  });

  test("real floor settlement disarms explicitly selected fresh stock that expires",()=>{
    const g=boot();const r=g.read(`(() => {
      camp(1,"caldera");
      const a=material("onsen_yolk");decayIngredientFreshness();selectBag(a.uid);
      const result=fight(2654435761);
      const before=details(), armed=partyClick();
      return {result,before,after:details(),armed,chosen:a.uid};
    })()`);
    assert.equal(r.result.phase,"transition");
    assert.ok(r.before.shelf.some(x=>x[0]===r.chosen&&x[4]===true));
    assert.equal(r.before.selection,null);
    assert.equal(r.armed,false);
    assert.deepEqual(r.before,r.after);
  });

  test("both heatwave options disarm an expiring active raw selection without changing the choice effects",()=>{
    for(const i of [0,1]){
      const g=boot();const r=g.read(`(() => {
        camp(3,"caldera");const item=material("onsen_yolk");decayIngredientFreshness();
        selectBag(item.uid);Math.random=()=>.3;openSurvivalEvent(3);
        el.eventChoices.children[${i}].click();el.btnEventContinue.click();
        const after=details(), armed=partyClick();
        return {after,afterClick:details(),armed,uid:item.uid};
      })()`);
      assert.equal(r.after.selection,null);
      assert.deepEqual(r.after.shelf,[[r.uid,"onsen_yolk",1,0,true]]);
      assert.equal(r.after.party[0][1],i===0?195:160);
      assert.equal(r.armed,false);
      assert.deepEqual(r.after,r.afterClick);
    }
  });

  test("a cooked dish disarms at expiry while a permanent dish remains explicitly selected",()=>{
    const g=boot();const r=g.read(`(() => {
      camp(4,"saltflats");
      const a=material("smoked_eel"), b=material("frost_nerve");
      // First cook a short-lived dish through natural pot input, then preserve the permanent one.
      const c=material("quartz_plate");
      clickCookMaterial(b.uid);clickCookMaterial(c.uid);
      const perishable=cookButton();
      camp(5,"saltflats");
      const d=material("ember_husk");
      clickCookMaterial(a.uid);clickCookMaterial(d.uid);
      const permanent=cookButton();
      selectBag(perishable.uid);
      while(perishable.freshness>0)decayIngredientFreshness();
      renderDeck();
      const snapshot=details();
      selectBag(permanent.uid);decayIngredientFreshness();renderDeck();
      return {short:perishable.uid,keep:permanent.uid,snapshot,final:details(),isPermanent:permanent.isPermanent};
    })()`);
    assert.equal(r.isPermanent,true);
    assert.notEqual(r.snapshot.selection,r.short);
    assert.ok(r.snapshot.shelf.some(x=>x[0]===r.short&&x[4]));
    assert.ok(r.snapshot.shelf.some(x=>x[0]===r.keep&&x[3]===99&&!x[4]));
    assert.equal(r.final.selection,r.keep);
  });

  test("unaffected: fresh fallback, deliberate curse selection during unrelated sale, and spoil-stack merge",()=>{
    const g=boot();const r=g.read(`(() => {
      camp(4,"saltflats");
      const fresh=material("salt_scallop"), toSell=material("smoked_eel");
      sellInBag(toSell.uid);const freshFallback=details();
      const [old]=preparedCurse("salt_scallop");
      const newSafe=material("smoked_eel");
      selectBag(old.uid);
      // Sell by the established helper for another slot, not by changing explicit selection.
      sellItem(newSafe.uid);
      const remains=details();
      material("salt_scallop");decayIngredientFreshness();decayIngredientFreshness();decayIngredientFreshness();
      const merged=details();
      return {freshFallback,remains,merged,uid:old.uid,expectedFresh:fresh.uid};
    })()`);
    assert.equal(r.freshFallback.selection,r.expectedFresh);
    assert.equal(r.remains.selection,r.uid);
    assert.equal(r.merged.selection,r.uid);
    assert.deepEqual(r.merged.shelf,[[r.uid,"salt_scallop",3,0,true]]);
  });
}
