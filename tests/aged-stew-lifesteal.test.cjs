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
  Object.assign(ctx, { testSettle() {
    const entry = [...timers].find(([, t]) => t.delay === 750);
    if (!entry) throw Error("victory timer missing");
    timers.delete(entry[0]);entry[1].fn();
  } });
  run(`
    function setSeed(seed) {
      Math.random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
    }
    function camp(floor,biome) {
      state.biomeId=biome;
      state.biomeTransitionDone.add(floor);state.visitedEvents.add(floor);
      enterPrepStage(floor);
    }
    function item(id) { return state.bag.find((i)=>i.baseId===id && !i.isSpoiled); }
    function getMeal(id,a,prime=false) {
      addIngredientToBag(a,prime);
      feedMember(id,state.bag.find(x=>x.baseId===a&&!x.isSpoiled&&x.isPrime===prime).uid);
    }
    function makeStew() {
      for(const id of ["ferment_tongue","chitin_marrow"]) {
        addIngredientToBag(id);
        addToPot(item(id).uid);
      }
      cookNow();
      const dish=state.bag.find(x=>x.uid===state.selectedBagUid);
      if(dish.baseDishName!=="삭힌 발효 찜") throw Error("authored recipe failed");
      return dish;
    }
    function advance(to,biome) {
      Math.random=()=>.9;decayIngredientFreshness();camp(to,biome);
    }
    function plan(floor,feedingBiome,counts,owner="kain",train=0,other=[],reserve=1,feedBefore=0) {
      Math.random=()=>.9;
      const firstFeed=floor-feedBefore-counts+1;
      const start=firstFeed-5-train;
      camp(start,feedingBiome);
      state.shopCandidates=[owner,...other];
      state.gold=180;
      if(owner==="bardo") other.forEach(id=>buyHunter(id));
      else {buyHunter(owner);other.forEach(id=>buyHunter(id));}
      const t=state.party.find(p=>p.id===owner);
      if(owner==="kain") for(const p of state.party) {
        if(p.id==="bardo") { p.gridCol=0;p.gridRow=2; }
        if(p.id==="kain") { p.gridCol=1;p.gridRow=1; }
      }
      for(let i=0;i<train;i++) {
        if(i) advance(start+i,feedingBiome);
        getMeal(t.id,"ember_husk",i%3===0);
        if(t.id!=="bardo") getMeal("bardo",i%2===0?"chitin_marrow":"ferment_tongue");
        if(other.length&&i%2===0) getMeal(other[0],"salt_scallop");
      }
      const feed=[];
      for(let stage=firstFeed-5; stage<=floor;stage++){
        advance(stage,feedingBiome);
        if (stage>=firstFeed && stage<firstFeed+counts) {
          const aged=state.bag.find(x=>x.baseDishName==="삭힌 발효 찜"&&x.freshness===1);
          if(!aged)throw Error("dish not aged at "+stage);
          feed.push([stage,aged.qualityLabel,aged.freshness]);
          feedMember(owner,aged.uid);
        }
        if (stage>=firstFeed-3 && stage<firstFeed-3+counts) makeStew();
      }
      for(const p of state.party) p.hp=Math.max(1,Math.round(p.maxHp*reserve));
      return {feed,t};
    }
    function roster() { return state.party.map(p=>[p.id,p.hp,p.maxHp,p.atk,p.def,p.spd]); }
    function battle(floor, feedingBiome, battleBiome, counts, owner, train, other, reserve, feedBefore, seed) {
      const {feed}=plan(floor,feedingBiome,counts,owner,train,other,reserve,feedBefore);
      camp(floor,battleBiome);
      return fightCurrent(feed,owner,seed);
    }
    function fightCurrent(feed,owner,seed) {
      const initial=roster();
      setSeed(seed); beginBattle();
      let steps=0;
      while(state.phase==="battle" && steps++<5400) {
        stepCombat(1/30);
        if(canvas.width!==1060||canvas.height!==340||![...state.party,...state.enemies].every(x=>Number.isFinite(x.x)&&Number.isFinite(x.y))) throw Error("bad geometry");
        state.hitSparks.length=0;state.projectiles.length=0;state.floatTexts.length=0;state.slashEffects.length=0;
      }
      return {feed,initial,phase:state.phase,steps,party:roster(),heal:state.battleStats[owner].heal,dmg:state.battleStats[owner].dmg};
    }
    function battleAfterShift(biome,seed) {
      const {feed}=plan(21,"sporemire",3,"kain",6,["bram"],1,1);
      camp(21,biome); // full health at entrance, as after the normal 20F boss
      const first=fightCurrent(feed,"kain",seed);
      if (first.phase!=="transition") return {first,second:null};
      Math.random=()=>.9;
      testSettle();
      if (state.stage!==22 || state.phase!=="prep") throw Error("must reach legal 22F camp");
      return {first,second:fightCurrent(feed,"kain",seed+475333)};
    }
    function oneHit(hero, hp = 20, targetHP = null, inPlace = true) {
      Object.assign(hero,{hp,atb:100});
      const [t,...rest]=state.enemies;
      if(inPlace) Object.assign(t,{x:hero.x+20,y:hero.y,atb:0});
      if(targetHP!==null) Object.assign(t,{hp:targetHP});
      rest.forEach(e=>{e.hp=0;e.dropped=true;});
      Math.random=()=>.99;
      stepCombat(1/30);
      return {damage:state.battleStats[hero.id].dmg,healing:state.battleStats[hero.id].heal,hp:hero.hp,atk:hero.atk};
    }
  `);
  return {run,storage,read:(expr)=>JSON.parse(run("JSON.stringify("+expr+")"))};
}
module.exports={boot};

if (require.main===module) {
  test("three naturally aged and separately cooked stews keep higher lifesteal after the 21F biome transition",()=>{
    const g=boot();
    g.run('const set=plan(21,"sporemire",3,"kain",6,["bram"],.5,1); camp(21,"caldera"); beginBattle();');
    assert.deepEqual(g.read("set.feed"),[[18,"★★★",1],[19,"★★★",1],[20,"★★★",1]]);
    assert.deepEqual(g.read("[getPassiveStacks(set.t,'aug_ferment'),getPassivePower(set.t,'aug_ferment')]"),[3,4.8]);
    assert.deepEqual(g.read("oneHit(set.t)"),{damage:163,healing:63,hp:83,atk:150});
    g.run("renderPartyTab()");
    assert.match(g.run("el.partyGrid.children[1].innerHTML"),/38\.4% · 3접시/);
  });

  test("same early fresh stew in wetland does not gain a regional boost to lifesteal",()=>{
    const g=boot();
    g.run('camp(15,"sporemire"); const fresh=makeStew(); feedMember("bardo",fresh.uid); beginBattle();');
    assert.equal(g.run("fresh.freshness"),4);
    assert.equal(g.run("getPassivePower(state.party[0],'aug_ferment')"),1);
    assert.deepEqual(g.read("oneHit(state.party[0])"),{damage:27,healing:2,hp:22,atk:28});
  });

  test("mixed fresh and aged portions use both actual contributions and don't scale fresh",()=>{
    const g=boot();
    g.run('const set=plan(21,"sporemire",2,"kain",5,[],.5,2); const fresh=makeStew(); feedMember("kain",fresh.uid);');
    assert.deepEqual(g.read("[getPassiveStacks(set.t,'aug_ferment'),getPassivePower(set.t,'aug_ferment')]"),[3,4.2]);
  });

  test("four aged stews reach but never exceed the existing 45% cap",()=>{
    const g=boot();
    g.run('const set=plan(23,"sporemire",4,"bardo",4,[],.5); beginBattle();');
    assert.deepEqual(g.read("[getPassiveStacks(set.t,'aug_ferment'),getPassivePower(set.t,'aug_ferment')]"),[4,6.4]);
    assert.deepEqual(g.read("oneHit(set.t)"),{damage:99,healing:45,hp:65,atk:100});
    assert.match(g.run("el.partyGrid.children[0].innerHTML"),/45% · 4접시/);
  });

  test("damaging and healing are still separate, and antibody attack uses actual portions",()=>{
    const a=boot(), b=boot();
    for(const g of [a,b]) g.run('const set=plan(21,"sporemire",3,"kain",6,["bram"],.5,1);set.t.passives.push({id:"antibody"});camp(21,"caldera");beginBattle();');
    b.run("delete getPassive(set.t,'aug_ferment').bonusStacks;");
    assert.deepEqual(a.read("oneHit(set.t)"),{damage:213,healing:82,hp:102,atk:150});
    assert.deepEqual(b.read("oneHit(set.t)"),{damage:213,healing:51,hp:71,atk:150});
  });

  test("round trip preserves new potency and missing legacy data keeps exactly 8%/portion",()=>{
    const a=boot();
    a.run('plan(21,"sporemire",3,"kain",6,["bram"],.5,1); saveRunState();');
    const key=a.run("STORAGE_RUN_KEY");
    const old=JSON.parse(a.storage.get(key));
    delete old.party.find(p=>p.id==="kain").passives.find(p=>p.id==="aug_ferment").bonusStacks;
    const b=boot(a.storage), c=boot(new Map([[key,JSON.stringify(old)]]));
    assert.equal(b.run("getPassivePower(state.party.find(p=>p.id==='kain'),'aug_ferment')"),4.8);
    assert.equal(c.run("getPassivePower(state.party.find(p=>p.id==='kain'),'aug_ferment')"),3);
  });

  test("actual HP caps and no-leech control still hold",()=>{
    const a=boot();
    a.run('const set=plan(21,"sporemire",3,"kain",6,["bram"],.5,1); camp(21,"caldera");beginBattle();');
    assert.equal(a.run("oneHit(set.t,set.t.maxHp-1).hp"),a.run("set.t.maxHp"));
    const b=boot();
    b.run('camp(21,"caldera");beginBattle();');
    assert.equal(b.run("oneHit(state.party[0],20).hp"),20);
  });
}
