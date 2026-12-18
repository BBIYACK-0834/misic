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
  Object.assign(ctx,{ testSettle() {
    const entry=[...timers].find(([,t])=>t.delay===750);
    if(!entry)throw Error("Missing victory timer");
    timers.delete(entry[0]);entry[1].fn();
  }});
  run(`
    function setSeed(seed) {
      Math.random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
    }
    function camp(floor,biome="saltflats") {
      if(!BIOMES[biome])throw Error("unknown actual biome "+biome);
      state.biomeId=biome;state.visitedEvents.add(floor);state.biomeTransitionDone.add(floor);
      enterPrepStage(floor);
    }
    function offer(id) {
      state.shopCandidates=[id];
      switchTab("shop");
      return el.shopCards.children[0];
    }
    function buy(id) {
      offer(id).querySelector(".shop-buy-btn").click();
      if (!state.party.some(p=>p.id===id)) throw Error("real paid hire failed for " + id);
    }
    function handover(from,to) {
      const idx=state.party.findIndex(p=>p.id===from);
      if(idx<0||state.party[idx].eaten<3||state.party[idx].hp<=0)throw Error("invalid satisfied-donor fixture");
      offer(to).querySelector(".shop-inherit-btn").click();
      el.inheritList.children[idx].click();
      if(state.party[idx].id!==to)throw Error("real paid inheritance failed for " + to);
    }
    function feedRaw(id,ingredient,prime=false) {
      addIngredientToBag(ingredient,prime);
      const item=state.bag.find(x=>x.baseId===ingredient&&!x.isSpoiled&&!x.isDish&&x.isPrime===prime);
      if(!item)throw Error("raw unavailable");
      feedMember(id,item.uid);
      if(state.bag.some(x=>x.uid===item.uid))throw Error("raw not eaten");
    }
    function feedStew(id) {
      for(const ingredient of ["obsidian_rib","cinder_nectar"])addIngredientToBag(ingredient);
      switchTab("cook");
      for(const ingredient of ["obsidian_rib","cinder_nectar"]){
        const i=state.bag.filter(x=>!x.isDish&&!x.isSpoiled).findIndex(x=>x.baseId===ingredient);
        el.cookIngGrid.children[i].click();
      }
      el.btnCookNow.click();
      const dish=state.bag.find(x=>x.uid===state.selectedBagUid);
      if(dish?.baseDishName!=="발광 심해 스튜")throw Error("expected authored stew");
      feedMember(id,dish.uid);
      if(state.bag.some(x=>x.uid===dish.uid))throw Error("stew not eaten");
    }
    function prepare(stacks=2,nova=true,floor=24,biome="obsidianpeak",extra=1) {
      // Staged shop offers, earned-gold budget and held ingredients; no fabricated
      // battle stats, food passives or resonances. Each meal and exchange is paid via UI.
      Math.random=()=>.9;startNewRun();
      camp(8,"saltflats"); state.gold=150;
      buy("kain");buy("serin");
      for(let f=8;f<=11;f++){
        camp(f,"saltflats");
        feedRaw("bardo","salt_scallop");
        if(extra>1)feedRaw("bardo","salt_scallop",true);
        feedRaw("kain",f%2 ? "smoked_eel":"ember_husk");
        if(extra>0)feedRaw("serin","onsen_yolk");
      }
      if(nova)handover("kain","bram");
      for(let f=12;f<=14;f++){
        camp(f,"caldera");
        feedRaw("bardo","onsen_yolk");
        if(extra>1)feedRaw("bardo","chitin_marrow");
        if(nova)feedRaw("bram","ember_husk");
        if(extra>0)feedRaw("serin","ember_husk");
      }
      if(nova)handover("bram","luna");
      const id=nova?"luna":"kain";
      for(let f=15;f<15+stacks;f++){camp(f,"obsidianpeak");feedStew(id);}
      for(let f=15+stacks;extra>0&&f<floor;f++){
        camp(f,biome);
        feedRaw("bardo",biome==="obsidianpeak"?"chitin_marrow":"salt_scallop");
        if(extra>1)feedRaw("bardo","onsen_yolk",true);
        if(f%2===0)feedRaw("serin","ember_husk");
        else feedRaw(id,nova?"obsidian_rib":"smoked_eel");
      }
      camp(floor,biome);
      const unit=state.party.find(p=>p.id===id);
      if(hasPassive(unit,"res_nova")!==nova||getPassiveStacks(unit,"aug_splash")!==stacks)throw Error("wrong dish/resonance setup "+JSON.stringify([unit.passives,stacks,state.stage]));
      return unit;
    }
    function profile(unit) {
      return {id:unit.id,hp:unit.hp,maxHp:unit.maxHp,atk:unit.atk,def:unit.def,spd:unit.spd,crit:unit.crit,
        passives:unit.passives.map(v=>[v.id,v.stacks??null,v.label])};
    }
    function exact(stacks,nova=true,single=false) {
      const unit=prepare(stacks,nova,24,"saltflats",0);
      const setup=profile(unit);
      [unit.x,unit.y]=[710,235];
      const targets=state.enemies;
      if(single)state.enemies=targets.slice(0,1);
      state.enemies.forEach((e,i)=>{e.x=750+i*43;e.y=235+i*6;});
      const before=state.enemies.map(e=>e.hp);
      state.battleStats[unit.id]={dmg:0,heal:0};
      Math.random=()=>.5;
      partyAct(unit);
      const dmg=state.enemies.map((e,i)=>before[i]-e.hp);
      return {dmg,setup,gold:state.gold,effect:state.battleStats[unit.id]};
    }
    function replay(seed,stacks=2,nova=true,floor=24,biome="obsidianpeak",extra=1) {
      const u=prepare(stacks,nova,floor,biome,extra);
      const setup=state.party.map(profile);
      setSeed(seed);beginBattle();
      let frames=0,firstSplash=null,splash=0,w1=0;
      while(state.phase==="battle"&&frames++<5400){
        stepCombat(1/30);
        if(canvas.width!==1060||canvas.height!==340||![...state.party,...state.enemies].every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)))throw Error("bad arena");
        const hits=state.floatTexts.filter(x=>x.text.startsWith("✨-"));
        if(firstSplash===null&&hits.length)firstSplash=Number(hits[0].text.slice(2));
        splash+=hits.reduce((sum,x)=>sum+Number(x.text.slice(2)),0);
        if(state.subWave===1)w1=frames;
        state.hitSparks.length=0;state.projectiles.length=0;state.floatTexts.length=0;state.slashEffects.length=0;
      }
      return {phase:state.phase,frames,w1,firstSplash,splash,hp:state.party.map(p=>[p.id,p.hp]),dead:state.party.filter(p=>p.hp<=0).length,
        wave:state.subWave,foes:state.enemies.filter(p=>p.hp>0).length,setup,damage:state.battleStats[u.id]?.dmg};
    }
  `);
  return {run,storage,read:(expr)=>JSON.parse(run("JSON.stringify("+expr+")"))};
}
module.exports={boot};

if (require.main===module) {
  test("two paid inheritances and two cooked stews leave both augments usable",()=>{
    const r=boot().read("exact(2)");
    assert.equal(r.setup.id,"luna");
    assert.equal(r.gold,40);
    assert.deepEqual(r.setup.passives.map(p=>p.slice(0,2)),[["leg_burn",null],["leg_echo",null],["res_nova",null],["aug_splash",2]]);
    assert.match(r.setup.passives[2][2],/100%/);
    assert.deepEqual(r.dmg,[88,87,87,87,87,87]);
  });
  test("Nova-only 75% and normal stew ratio and cap are unchanged",()=>{
    const g=boot();
    assert.deepEqual(g.read("exact(0).dmg"),[74,56,56,56,56,56]);
    assert.deepEqual(g.read("exact(2,false).dmg"),[80,19,19,19,19,19]);
    const p=g.read("exact(7,false).dmg");
    assert.deepEqual(p.slice(1),Array(5).fill(Math.round(p[0]*.65)));
  });
  test("Nova plus one stew is 87%; third and later stew stacks cannot exceed direct damage",()=>{
    const g=boot();
    assert.deepEqual(g.read("exact(1).dmg"),[81,70,70,70,70,70]);
    for(const s of [3,6]){
      const hits=g.read(`exact(${s}).dmg`);
      assert.deepEqual(hits,Array(6).fill(hits[0]));
    }
  });
  test("no extra hit, healing or effect for a single living enemy",()=>{
    const r=boot().read("exact(2,true,true)");
    assert.deepEqual(r.dmg,[88]);
    assert.deepEqual(r.effect,{dmg:88,heal:0});
  });
  test("a matched actual F24 Saltflats party protects its Nova heir and settles without a casualty",()=>{
    const g=boot();
    const r=g.read('replay(1013904226,2,true,24,"saltflats",1)');
    assert.equal(r.phase,"transition");
    assert.equal(r.frames,126);
    assert.equal(r.firstSplash,148);
    assert.equal(r.dead,0);
    assert.deepEqual(r.hp,[["bardo",457],["luna",25],["serin",261]]);
    g.run("Math.random=()=>.9;testSettle()");
    assert.deepEqual(g.read("[state.stage,state.phase,state.fallenCount,state.party.length]"),[25,"prep",0,3]);
  });
  test("two boss waves still resolve against full groups; underprepared normal builds still lose",()=>{
    const g=boot();
    const boss=g.read('replay(2654435761,2,true,20,"obsidianpeak",1)');
    assert.equal(boss.wave,2);
    assert.notEqual(boss.w1,boss.frames);
    assert.equal(boss.phase,"transition");
    const wipe=g.read('replay(2654435761,2,true,24,"obsidianpeak",0)');
    assert.equal(wipe.phase,"ended");
    assert.equal(wipe.dead,3);
  });
}
