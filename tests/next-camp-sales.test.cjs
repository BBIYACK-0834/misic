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
    function fight(seed){
      setSeed(seed);
      el.btnStartBattle.click();
      let ticks=0;
      while(state.phase==="battle"&&ticks++<6000){
        stepCombat(1/30);
        if(canvas.width!==1060||canvas.height!==340||![...state.party,...state.enemies].every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)))throw Error("invalid arena");
        state.hitSparks.length=state.projectiles.length=state.floatTexts.length=state.slashEffects.length=0;
      }
      const phase=state.phase,drops=state.groundDrops.filter(x=>!x.collected).map(x=>[x.ingId,!!x.isPrime]);
      const rest={phase,ticks,drops,party:state.party.map(p=>[p.id,p.hp,p.maxHp,p.atk,p.def,p.spd]),gold:state.gold};
      if(phase==="transition")testSettle();
      return rest;
    }
    function quote(item){
      selectBag(item.uid);
      return {view:el.bagDetailPanel.innerHTML.includes("승리 후 자연 노화")?el.bagDetailPanel.innerHTML.match(/승리 후 자연 노화:[^<]+/)[0].trim():null,
        value:typeof getNextCampSaleQuote==="function"?getNextCampSaleQuote(item):null,uid:item.uid,id:item.baseId||item.baseDishName,freshness:item.freshness,price:getSellPrice(item),prime:!!item.isPrime};
    }
    function sellObservation(uid){
      const item=state.bag.find(p=>p.uid===uid);
      if(!item)return null;
      const before=state.gold,qty=item.qty;
      sellInBag(uid);
      return {gain:state.gold-before,sold:state.bag.find(p=>p.uid===uid)?.qty!==qty,spoiled:!!item.isSpoiled,before,gold:state.gold,
        cost:getNextRecruitCost(),affordable:!item.isSpoiled&&getNextRecruitCost()!=null&&state.gold>=getNextRecruitCost(),freshness:item.freshness};
    }
    function route(zone,seed,floor,decision){
      initialize(zone,seed);
      const trail=[];
      for(let f=1;f<floor;f++){
        const b=fight((seed+Math.imul(f,2654435761))>>>0);
        trail.push(b);
        if(b.phase!=="transition")return {eligible:false,trail};
      }
      const item=state.bag.find(x=>!x.isSpoiled&&!x.isPermanent&&x.freshness<=2);
      if(!item)return {eligible:false,trail,bag:shelf()};
      const q=quote(item), initial={gold:state.gold,bag:shelf(),cost:getNextRecruitCost()};
      let transaction=null;
      if(decision==="sell-now")transaction=sellObservation(item.uid);
      const next=fight((seed+Math.imul(floor,2654435761))>>>0);
      if(next.phase==="transition"&&decision==="wait")transaction=sellObservation(item.uid);
      return {eligible:true,trail,init:initial,quote:q,next,transaction,stage:state.stage,bag:shelf(),rng:Math.random()};
    }
  `);
  return {run,storage,read:(expr)=>JSON.parse(run("JSON.stringify("+expr+")")),fire};
}
module.exports={boot};

if(require.main===module){
  test("actual sale compares live regional amount, aged transition and no RNG or state change from preview",()=>{
    const g=boot();const r=g.read(`(()=>{
      camp(1,"abyssreef");const raw=material("glow_liver");
      let randomCalls=0;Math.random=()=>{randomCalls++;return .9;};
      const stock=JSON.stringify(state.bag), gold=state.gold, timers=state.stage;
      const before=quote(raw);
      return {before,randomCalls,unchanged:stock===JSON.stringify(state.bag)&&gold===state.gold&&timers===state.stage};
    })()`);
    assert.deepEqual(r.before.value,{currentPrice:27,agedPrice:60,spoils:false,freezeChance:0});
    assert.match(r.before.view,/27G → 60G/);
    assert.equal(r.randomCalls,0);assert.equal(r.unchanged,true);
  });

  test("natural decay or cold preservation pays the exact stated amount; spoiled sale stays disabled",()=>{
    const g=boot();const r=g.read(`(()=>{
      camp(2,"aurorasea");const raw=material("starlight_gel"), prime=material("starlight_gel",true);
      const base=quote(raw),heldPrice=base.price, aged=base.value.agedPrice;
      Math.random=()=>.1;decayIngredientFreshness();const frozen=sellObservation(raw.uid);
      Math.random=()=>.9;decayIngredientFreshness();decayIngredientFreshness();const ripe=quote(prime),ripePrice=ripe.price;
      Math.random=()=>.9;decayIngredientFreshness();const end=sellObservation(prime.uid);
      return {base,heldPrice,aged,frozen,ripe,ripePrice,end};
    })()`);
    assert.match(r.base.view,/22G → 49G.*22G 유지 \(50%\)/);
    assert.equal(r.frozen.gain,r.heldPrice);
    assert.equal(r.aged,49);
    assert.match(r.ripe.view,/65G → 0G \(상함·판매 불가\).*65G 유지 \(50%\)/);
    assert.deepEqual([r.end.gain,r.end.sold,r.end.spoiled],[0,false,true]);
  });

  test("cooked aging quote follows the actual stored batch and saltflats stock sale",()=>{
    const g=boot();const r=g.read(`(()=>{
      camp(3,"saltflats");
      const a=material("ferment_tongue"), b=material("salt_scallop");clickCookMaterial(a.uid);clickCookMaterial(b.uid);
      const dish=cookButton();if(!dish)throw Error("native cook did not produce a dish");
      for(let i=0;i<2;i++)decayIngredientFreshness();
      const info=quote(dish);decayIngredientFreshness();
      const sold=sellObservation(dish.uid);return {info,sold};
    })()`);
    assert.equal(r.info.id,"삭힌 발효 찜");
    assert.equal(r.info.freshness,2);
    assert.equal(r.info.value.agedPrice,r.sold.gain);
    assert.ok(r.sold.gain>r.info.value.currentPrice);
  });

  test("hide stationary/permanent/spoiled, battle and both modes' biome boundaries",()=>{
    const g=boot();const r=g.read(`(()=>{
      camp(3,"saltflats");
      const a=material("aged_loin"), b=material("ember_husk"), c=material("smoked_eel");
      clickCookMaterial(b.uid);clickCookMaterial(c.uid);const permanent=cookButton();
      if(!permanent?.isPermanent)throw Error("permanent recipe missing");
      const stable=quote(a), forever=quote(permanent);
      const wet=material("glow_liver"), atCamp=quote(wet);
      state.phase="battle";const busy=quote(wet);
      state.phase="prep";state.stage=10;const classic=quote(wet);
      state.mode="endless";state.stage=20;const endless=quote(wet);
      state.stage=21;const ordinary=quote(wet);
      convertToSpoiled(wet);const cursed=quote(wet);
      return {stable,forever,atCamp,busy,classic,endless,ordinary,cursed};
    })()`);
    for(const n of ["stable","forever","busy","classic","endless","cursed"]){
      assert.equal(r[n].value,null,n);assert.equal(r[n].view,null,n);
    }
    assert.ok(r.atCamp.value);assert.ok(r.ordinary.value);
  });

  test("display agrees with actual post-victory aging in a native 1060x340 route in both cold and normal biomes",()=>{
    const g=boot();
    for(const zone of ["aurorasea","sporemire","saltflats","abyssreef"]){
      let exercised=0;
      for(let i=0;i<10;i++){
        const seed=Math.imul(i+1,2654435761)>>>0;
        const r=g.read(`route("${zone}",${seed},2,"wait")`);
        if(!r.eligible||!r.quote.value||!r.transaction)continue;
        exercised++;
        const q=r.quote.value,t=r.transaction;
        assert.ok(t.gain===q.agedPrice||(q.freezeChance&&t.gain===q.currentPrice),JSON.stringify({zone,q,t}));
      }
      assert.ok(exercised>0,zone);
    }
  });
}
