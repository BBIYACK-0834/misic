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
    function nextCamp() {
      Math.random=()=>.9;testSettle();
      if(state.phase!=="prep")throw Error("expected next camp");
    }
    function stageFood(id, desiredFreshness, prime=false) {
      addIngredientToBag(id,prime);
      const x=state.bag[state.bag.length-1];
      x.freshness=desiredFreshness;
      return x;
    }
    function makeDish(a,b,feed=true) {
      const ids=[a.uid,b.uid];
      switchTab("cook");
      for(const id of ids){
        const idx=state.bag.filter(x=>!x.isDish&&!x.isSpoiled).findIndex(x=>x.uid===id);
        if(idx<0)throw Error("raw unavailable");
        el.cookIngGrid.children[idx].click();
      }
      const preview=el.potResultBox.innerHTML;
      el.btnCookNow.click();
      const d=state.bag.find(x=>x.uid===state.selectedBagUid);
      if(!d?.isDish)throw Error("cook failed");
      const dish={quality:d.qualityLabel,name:d.baseDishName,base:d.sellPrice,maxHp:d.hp,atk:d.atk,def:d.def,heal:d.healPct,augment:d.augment?.id,price:getSellPrice(d)};
      if(feed)feedMember("bardo",d.uid);
      if(feed&&state.bag.some(x=>x.uid===d.uid))throw Error("dish was not eaten");
      return {preview,dish,budget:state.cooksLeftThisStage,stomach:state.party[0].fullness,
        party:team()};
    }
    function team(){
      return state.party.map(p=>({id:p.id,hp:p.hp,max:p.maxHp,atk:p.atk,def:p.def,spd:p.spd,
        eaten:p.eaten,passives:p.passives.map(x=>[x.id,x.stacks])}));
    }
    function natural(seed, ceiling=4, cook=true) {
      startInBiome("sporemire");
      const fights=[], selected={};
      for(let f=1;f<=3;f++){
        const result=fight((seed^Math.imul(f,1013904223))>>>0);
        fights.push(result);
        if(result.phase!=="transition")return {skip:"lost",floor:f,fights};
        if(f===1&& !result.drops.some(([id,p])=>id==="chitin_marrow"&&!p))return {skip:"no regular chitin"};
        if(f===2&& !result.drops.some(([id,p])=>id==="ferment_tongue"&&!p))return {skip:"no regular tongue"};
        nextCamp();
        if(f===1)selected.a=state.bag.find(i=>i.baseId==="chitin_marrow"&&!i.isPrime).uid;
        if(f===2)selected.b=state.bag.find(i=>i.baseId==="ferment_tongue"&&!i.isPrime).uid;
        const spare=state.bag.filter(i=>!i.isSpoiled&&!Object.values(selected).includes(i.uid));
        if(f<3){
          // Real feed rules for any drops not kept to ripen; no inserted health, money or inventory.
          for(const item of spare){
            for(let n=item.qty;n>0&&state.party[0].fullness<2;n--)feedMember("bardo",item.uid);
          }
        }
        if(f===3){
          const a=state.bag.find(i=>i.uid===selected.a),b=state.bag.find(i=>i.uid===selected.b);
          if(!a||!b||a.freshness!==1||b.freshness!==1||!isFermentPeak(b))throw Error("actual harvest did not ripen as expected");
          const before=team();
          const prepared=cook?makeDish(a,b):null;
          const entry={before,items:[[a.baseId,a.freshness],[b.baseId,b.freshness]],prepared,stage:state.stage,bags:state.bag.map(x=>x.baseId),fights};
          if(ceiling>=4)entry.fight4=fight((seed^Math.imul(4,1013904223))>>>0);
          if(ceiling>=5&&entry.fight4.phase==="transition"){
            nextCamp();
            for(const item of [...state.bag])if(!item.isSpoiled&&state.party[0].fullness<MAX_FULLNESS)feedMember("bardo",item.uid);
            entry.fight5=fight((seed^Math.imul(5,1013904223))>>>0);
          }
          return entry;
        }
      }
    }
  `);
  return {run,storage,read:(expr)=>JSON.parse(run("JSON.stringify("+expr+")"))};
}
module.exports={boot};

if (require.main === module) {
  test("an actual F1 marrow and F2 tongue yield a three-star F4 dish that survives the matched fight", () => {
    const r = boot().read("natural(295853050,5)");
    assert.deepEqual(r.items, [["chitin_marrow",1],["ferment_tongue",1]]);
    assert.deepEqual(r.fights.map(x=>x.phase), Array(3).fill("transition"));
    assert.equal(r.stage,4);
    assert.equal(r.before[0].hp,49);
    assert.equal(r.prepared.dish.quality,"★★★");
    assert.match(r.prepared.preview,/★★★/);
    assert.deepEqual(r.prepared.party[0],{id:"bardo",hp:136,max:230,atk:28,def:10,spd:1.05,eaten:1,passives:[["aug_ferment",1]]});
    assert.equal(r.prepared.stomach,2);
    assert.equal(r.prepared.budget,0);
    assert.equal(r.fight4.phase,"transition");
    assert.deepEqual(r.fight4.hp,[["bardo",46]]);
    assert.equal(r.fight5.phase,"transition");
    assert.deepEqual(r.fight5.hp,[["bardo",27]]);
  });

  test("star eligibility is order-independent, with equal recipe, augment and consumption", () => {
    const expect={quality:"★★★",name:"삭힌 발효 찜",base:55,maxHp:28,atk:3,def:3,heal:.38,augment:"aug_ferment",price:55};
    for(const order of ["a,b","b,a"]) {
      const g=boot();g.run('camp(4,"saltflats");let a=stageFood("ferment_tongue",1);let b=stageFood("chitin_marrow",1);');
      const result=g.read(`makeDish(${order},false)`);
      assert.deepEqual(result.dish,expect);
      assert.match(result.preview,/★★★/);
      assert.deepEqual(g.read("state.bag.map(x=>[x.isDish,x.freshness,x.augment.stacks])"),[[true,4,1]]);
      assert.equal(result.budget,0);
    }
  });

  test("not-yet-ripe raw food and two non-fermented ingredients keep the same tiers", () => {
    const cases=[
      ["ferment_tongue",2,"chitin_marrow",1,"★"],
      ["ferment_tongue",3,"chitin_marrow",1,"★★"],
      ["ferment_tongue",3,"chitin_marrow",3,"★★★"],
      ["smoked_eel",1,"chitin_marrow",1,"★"],
      ["smoked_eel",2,"chitin_marrow",2,"★★"],
      ["smoked_eel",3,"chitin_marrow",3,"★★★"],
    ];
    for (const [a,x,b,y,label] of cases) {
      const g=boot();
      assert.equal(g.read(`(camp(4,"saltflats"), makeDish(stageFood("${a}",${x}),stageFood("${b}",${y}),false).dish.quality)`),label);
    }
  });

  test("a fresher partner or the existing waterfall bonus already gets three stars", () => {
    for (const [region,fresh] of [["saltflats",2],["redfall",1]]) {
      const g=boot();
      if (region==="redfall") g.run('camp(4,Object.values(BIOMES).find(x=>x.trait?.cookQualityBonus).id)');
      else g.run(`camp(4,"${region}")`);
      assert.equal(g.read(`makeDish(stageFood("ferment_tongue",1),stageFood("chitin_marrow",${fresh}),false).dish.quality`),"★★★");
    }
  });

  test("spoiled ferment cannot enter the pot or gain positive sale value", () => {
    const g=boot();g.run('camp(4,"saltflats");const p=stageFood("ferment_tongue",1);decayIngredientFreshness();switchTab("cook");');
    assert.equal(g.run("getSellPrice(p)"),0);
    assert.equal(g.run("isFermentPeak(p)"),false);
    assert.equal(g.run("el.cookIngGrid.children.length"),0);
    assert.deepEqual(g.read("state.potUids"),[null,null]);
    g.run("el.btnCookNow.click()");
    assert.equal(g.run("state.cooksLeftThisStage"),1);
  });

  test("raw ripe feed and sale and existing cooked star value do not change", () => {
    const g=boot();g.run('camp(4,"saltflats");const raw=stageFood("ferment_tongue",1);');
    assert.equal(g.run("getSellPrice(raw)"),29);
    g.run('feedMember("bardo",raw.uid)');
    assert.deepEqual(g.read("team().map(x=>[x.hp,x.max,x.atk,x.def,x.eaten])"),[[195,231,33,10,1]]);
    g.run('camp(5,"saltflats");const old=addDishToBag(TAG_RECIPES.find(r=>r.augment?.id==="aug_ferment"),1,"★★",1);');
    assert.deepEqual(g.read('state.bag.map(x=>[x.uid,x.qualityLabel,x.healPct,getSellPrice(x)])'),[[g.run("old"),"★★",.30,44]]);
  });

  test("another ferment ingredient and recipes use just the shared quality rule", () => {
    const g=boot();
    g.run('camp(11,"saltflats");const a=stageFood("ink_sac",1,true);const b=stageFood("smoked_eel",1);');
    const r=g.read("makeDish(a,b,false)");
    assert.equal(r.dish.name,"발효 탄산 절임");
    assert.equal(r.dish.quality,"★★★");
    assert.equal(r.dish.augment,"aug_haste");
    assert.equal(r.dish.heal,0);
    assert.equal(g.run("state.bag[0].augment.stacks"),1);
    assert.equal(g.run("state.bag[0].freshness"),5);
  });
}
