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
  Object.assign(ctx,{testSettle() {
    const item=[...timers].find(([,t])=>t.delay===750);
    if(!item) throw Error("No victory timer");
    timers.delete(item[0]);item[1].fn();
  }});
  run(`
    function setSeed(seed) {
      Math.random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
    }
    function camp(floor,biome="caldera") {
      state.biomeId=biome;state.visitedEvents.add(floor);state.biomeTransitionDone.add(floor);
      Math.random=()=>.9; enterPrepStage(floor);
    }
    function fight(seed) {
      setSeed(seed); beginBattle();
      let steps=0;
      while(state.phase==="battle"&&steps++<5400) {
        stepCombat(1/30);
        if(canvas.width!==1060||canvas.height!==340||![...state.party,...state.enemies].every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)))throw Error("invalid arena geometry");
        state.hitSparks.length=0;state.projectiles.length=0;state.floatTexts.length=0;state.slashEffects.length=0;
      }
      return {phase:state.phase,steps,hp:state.party.map(p=>[p.id,p.hp]),drops:state.groundDrops.filter(d=>!d.collected).map(d=>[d.ingId,d.isPrime])};
    }
    function choose(id) {
      switchTab("shop");
      const j=state.shopCandidates.indexOf(id);
      if(j<0||state.gold<getNextRecruitCost())return false;
      el.shopCards.children[j].querySelector(".shop-buy-btn").click();
      return state.party.some(p=>p.id===id);
    }
    function startInBiome(id) {
      const i=Object.keys(BIOMES).indexOf(id);
      if(i<0)throw Error("unknown biome "+id);
      const candidates=Object.keys(BIOMES).length;
      let n=0;
      Math.random=()=>n++===0?(i+.25)/candidates:.9;
      startNewRun();
      if(state.phase==="biomeChoice")el.biomeChoiceCards.children[0].click();
      if(state.biomeId!==id||state.phase!=="prep")throw Error("wrong biome");
    }
    function settle(roll=.9) {
      Math.random=()=>roll;testSettle();
      if(state.phase!=="prep")throw Error("expected prep");
    }
    function stockBag() {
      return state.bag.map(x=>({id:x.baseId||x.baseDishName,fresh:x.freshness,stars:x.qualityLabel,
        qty:x.qty,prime:!!x.isPrime,spoiled:!!x.isSpoiled,price:getSellPrice(x),hp:x.hp,atk:x.atk,def:x.def}));
    }
    function pot(a,b) {
      switchTab("cook");
      for(const id of [a,b]){
        const idx=state.bag.filter(x=>!x.isDish&&!x.isSpoiled).findIndex(x=>x.baseId===id&&!x.isPrime);
        if(idx<0)throw Error("expected regular ground loot");
        el.cookIngGrid.children[idx].click();
      }
      const preview=el.potResultBox.innerHTML;
      el.btnCookNow.click();
      const d=state.bag.find(x=>x.uid===state.selectedBagUid);
      if(!d?.isDish)throw Error("real cook failed");
      const dish=stockBag().find(x=>x.id===d.baseDishName);
      feedMember("bardo",d.uid);
      return {preview,dish,budget:state.cooksLeftThisStage};
    }
    function natural(seed,biome,manual=false,policy="cook",ceiling=6) {
      startInBiome(biome);
      const rounds=[],prep=[];
      let firstLoot=null, meal=null;
      for(let i=1;i<=ceiling;i++){
        const r=fight((seed^Math.imul(i,1013904223))>>>0);
        rounds.push({...r,currentHp:state.party.map(p=>[p.id,p.hp,p.maxHp,p.atk,p.def]),gold:state.gold});
        if(r.phase!=="transition"||i===ceiling)break;
        if(manual)state.groundDrops.filter(d=>!d.collected).forEach(collectDrop);
        const inHand=stockBag();
        settle();
        const bag=stockBag();
        if(i===1){
          firstLoot={inHand,bag,gold:state.gold};
          if(policy==="cook"){
            const [a,b]=BIOMES[biome].monsters.map(x=>x.dropTable.common);
            if(!bag.some(x=>x.id===a&&!x.prime)||!bag.some(x=>x.id===b&&!x.prime))return {skip:"not two regular ingredients",first:rounds[0]};
            meal=pot(a,b);
          }
        }
        if(policy==="hire") {
          // Same camp-only choice; retain food if existing gold can pay.
          if(state.party.length<3) {
            const order=["serin","bram","kain","arin","mina","marco","luna"];
            const offer=order.find(x=>state.shopCandidates.includes(x));
            if(offer) {
              const price=getNextRecruitCost();
              const choices=state.bag.filter(x=>!x.isSpoiled).sort((a,b)=>getSellPrice(b)-getSellPrice(a));
              let idx=0;
              while(state.gold<price&&idx<choices.length){
                const item=choices[idx];
                for(let n=item.qty;n>0&&state.gold<price;n--)sellItem(item.uid);
                idx++;
              }
              if(state.gold>=price)choose(offer);
            }
          }
        }
        for(const item of [...state.bag])if(!item.isSpoiled&&state.party[0].fullness<MAX_FULLNESS)feedMember("bardo",item.uid);
        prep.push({stage:state.stage,bag,after:stockBag(),gold:state.gold,team:state.party.map(p=>p.id)});
      }
      return {rounds,prep,firstLoot,meal};
    }
    function makeHeld(id,day,prime=false) {
      addIngredientToBag(id,prime);
      const x=state.bag.find(p=>p.baseId===id&&p.isPrime===prime);
      x.freshness=day;
      return x;
    }
    function fixture({mode="normal",biome="caldera",manual=false}={}) {
      startInBiome(biome);state.biomeId=biome;
      let floor=1;
      if(mode==="boss"){floor=10;camp(floor,biome);state.party[0].hp=32;}
      else camp(1,biome);
      if(mode==="full"||mode==="matchFull"||mode==="mergeCurse"){
        const main=["salt_scallop","smoked_eel","frost_nerve","aged_loin","chitin_marrow","ferment_tongue"];
        for (const id of main) makeHeld(id,mode==="mergeCurse"&&id==="salt_scallop"?1:2);
        makeHeld(mode==="matchFull"?"ember_husk":"cinder_nectar",2);
        if(mode==="mergeCurse")makeHeld("salt_scallop",1,true);
        else makeHeld("pearl_claw",2);
      } else if(mode==="permanent"){
        addDishToBag(TAG_RECIPES.find(r=>r.preserveType==="permanent"),1,"★★",1);
        makeHeld("salt_scallop",1);
      } else {
        makeHeld("salt_scallop",2);
      }
      let draw = biome==="crevasse" ? (mode==="freeze"?.1:.9) : .9;
      const dropId = biome==="crevasse"?"frost_nerve":"ember_husk";
      spawnGroundDrop(dropId,800,240,false);
      const created=state.groundDrops[0];
      const before=stockBag();
      if(manual)collectDrop(created);
      state.visitedEvents.add(floor+1);
      if(floor%10===0)state.biomeTransitionDone.add(floor+1);
      onBattleVictory();
      settle(draw);
      return {before,after:stockBag(),phase:state.phase,gold:state.gold,marked:created.collected,
        health:state.party[0].hp,max:state.party[0].maxHp,stage:state.stage,biome:state.biomeId};
    }
  `);
  return {run,storage,read:(expr)=>JSON.parse(run("JSON.stringify("+expr+")"))};
}
module.exports={boot};

if(require.main===module){
  test("auto-haul at camp is not aged immediately, but hand-picked loot still is",()=>{
    const g=boot(),a=g.read("fixture()"),m=g.read("fixture({manual:true})");
    assert.equal(a.stage,2);
    assert.deepEqual(a.after.map(x=>[x.id,x.fresh,x.price]),[["salt_scallop",1,8],["ember_husk",2,15]]);
    assert.deepEqual(m.after.map(x=>[x.id,x.fresh,x.price]),[["salt_scallop",1,8],["ember_husk",1,10]]);
    assert.deepEqual([a.marked,m.marked,a.gold,m.gold],[true,true,21,21]);
  });
  test("a new item ages on the next clear; old curse and permanent dishes remain unchanged",()=>{
    const g=boot();
    const r=g.read('fixture({mode:"permanent"})');
    assert.deepEqual(r.after.map(x=>[x.id,x.fresh,x.spoiled]),[
      ["탄화 향신 꼬치",99,false],["salt_scallop",0,true],["ember_husk",2,false],
    ]);
    g.run("state.visitedEvents.add(3);onBattleVictory();settle()");
    assert.deepEqual(g.read("stockBag().map(x=>[x.id,x.fresh])"),[["탄화 향신 꼬치",99],["salt_scallop",0],["ember_husk",1]]);
  });
  test("regional freezing applies to old items only, according to the original roll",()=>{
    const g=boot();
    for(const [mode,expected] of [["freeze",2],["normal",1]]){
      const r=g.read(`fixture({mode:"${mode}",biome:"crevasse"})`);
      assert.deepEqual(r.after.map(x=>[x.id,x.fresh]),[["salt_scallop",expected],["frost_nerve",3]]);
    }
  });
  test("a full bag still forces half-price auto-sale, not a hidden ninth stack",()=>{
    const g=boot();
    for(const m of ["full","matchFull"]){
      const r=g.read(`fixture({mode:"${m}"})`);
      assert.equal(r.after.length,8);
      assert.equal(r.gold,31);
      assert.equal(r.marked,true);
      assert.equal(r.after.filter(x=>x.id==="ember_husk").reduce((acc,x)=>acc+x.qty,0),m==="matchFull"?1:0);
    }
  });
  test("old per-grade stacks can now merge to make a real free slot before a haul",()=>{
    const g=boot();
    const r=g.read('fixture({mode:"mergeCurse"})');
    assert.equal(r.before.length,8);
    assert.equal(r.after.length,8);
    assert.equal(r.gold,21);
    assert.deepEqual(r.after.filter(x=>["salt_scallop","ember_husk"].includes(x.id)).map(x=>[x.id,x.qty,x.fresh,x.spoiled]),[
      ["salt_scallop",2,0,true],["ember_husk",1,2,false],
    ]);
  });
  test("boss settlement still heals survivors and uses defeated-region loot before the next tier",()=>{
    const g=boot();
    const r=g.read('fixture({mode:"boss"})');
    assert.equal(r.stage,11);
    assert.equal(r.health,r.max);
    assert.equal(r.biome,"caldera");
    assert.deepEqual(r.after.find(x=>x.id==="ember_husk"),{id:"ember_husk",fresh:2,qty:1,prime:false,spoiled:false,price:15,hp:0,atk:8,def:-1});
  });
  test("actual auto-collected salt ingredients improve freshness quality without extra cooks",()=>{
    const g=boot();
    const r=g.read('natural(2802362286,"saltflats",false,"cook",6)');
    assert.deepEqual(r.firstLoot.bag.map(x=>[x.id,x.fresh,x.price]),[["salt_scallop",3,16],["smoked_eel",3,17]]);
    assert.equal(r.meal.dish.stars,"★★★");
    assert.equal(r.meal.dish.def,5);
    assert.equal(r.meal.budget,0);
    assert.equal(r.rounds[5].phase,"transition");
  });
  test("actual abyssal ferment does not peak on pickup and one controlled F6 run loses",()=>{
    const g=boot();
    const r=g.read('natural(3189639203,"abyssreef",false,"cook",6)');
    assert.deepEqual(r.firstLoot.bag.map(x=>[x.id,x.fresh,x.price]),[["pearl_claw",3,24],["glow_liver",2,27]]);
    assert.equal(r.meal.dish.stars,"★★");
    assert.equal(r.rounds.length,6);
    assert.equal(r.rounds[5].phase,"ended");
  });
}
