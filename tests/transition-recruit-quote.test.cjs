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
    function shopSnapshot() {
      return {price:getNextRecruitCost(),stage:state.stage,phase:state.phase,gold:state.gold,
        offers:[...state.shopCandidates],badge:el.shopCostBadge.textContent,
        firstCard:el.shopCards.children[0]?.innerHTML,partyCards:el.partyGrid.children.map(x=>x.innerHTML),
        party:state.party.map(p=>[p.id,p.hp,p.paidCost]),fallen:state.fallenCount};
    }
    function clickShown(id=state.shopCandidates[0]) {
      const i=state.shopCandidates.indexOf(id);
      if(i===-1)throw Error("no offered candidate: "+id);
      const row=el.shopCards.children[i];
      const markup=row.innerHTML.match(/<button class="shop-buy-btn"([^>]*)>/);
      if(!markup||markup[1].includes("disabled"))return false;
      row.querySelector(".shop-buy-btn").click();
      return state.party.some(p=>p.id===id);
    }
    function sequence(seed,when="none",floor=24,reserve=0,randomCamp=false) {
      prepare(2,true,floor,"saltflats",1);
      if(reserve){state.gold+=reserve;renderDeck();}
      const prep=shopSnapshot();
      setSeed(seed);beginBattle();
      let frames=0, lastBeforeVictory=null;
      while(state.phase==="battle"&&frames++<5400){
        if(state.enemies.every(p=>p.hp<=0)&&state.subWave===state.maxSubWaves)lastBeforeVictory=shopSnapshot();
        stepCombat(1/30);
        if(canvas.width!==1060||canvas.height!==340||![...state.party,...state.enemies].every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)))throw Error("bad arena");
        state.hitSparks.length=0;state.projectiles.length=0;state.floatTexts.length=0;state.slashEffects.length=0;
      }
      const before=shopSnapshot();
      if(state.phase!=="transition")return {prep,lastBeforeVictory,frames,before};
      const offered=before.offers[0];
      const clicked=when==="transition"&&clickShown(offered);
      const after=shopSnapshot();
      if(randomCamp){
        state.visitedEvents.add(state.stage+1);
        setSeed((seed^0x49d3b01e)>>>0);
      }else Math.random=()=>.9;
      testSettle();
      const camp=shopSnapshot();
      const clickedCamp=when==="camp"&&camp.offers.includes(offered)&&clickShown(offered);
      const afterCamp=shopSnapshot();
      return {prep,lastBeforeVictory,frames,before,offered,clicked,after,camp,clickedCamp,afterCamp};
    }
    function slotsFixture(phase, survivors, size) {
      Math.random=()=>.9;startNewRun();
      const ids=["bardo","mina","serin","kain","marco"];
      state.party=ids.slice(0,size).map((id,j)=>instantiateHunter(id,j%2,Math.floor(j/2)));
      for(let j=survivors;j<size;j++)state.party[j].hp=0;
      state.gold=120;state.shopCandidates=["arin","bram","luna"];
      state.phase=phase;
      renderDeck();
      const before=shopSnapshot();
      const clicked=clickShown();
      return {before,clicked,after:shopSnapshot()};
    }
  `);
  return {run,storage,read:(expr)=>JSON.parse(run("JSON.stringify("+expr+")"))};
}
module.exports={boot};
if(require.main===module){
  test("a real 24F casualty changes the quote only when victory enters settlement; visible buy works immediately",()=>{
    const a=boot().read('sequence(1013904226,"transition")');
    assert.equal(a.frames,462);
    assert.deepEqual([a.lastBeforeVictory.phase,a.lastBeforeVictory.price,a.lastBeforeVictory.gold],["battle",70,40]);
    assert.deepEqual([a.before.phase,a.before.price,a.before.gold,a.before.badge],["transition",45,63,"45G"]);
    assert.deepEqual(a.before.party,[["bardo",519,20],["luna",0,20],["serin",261,45]]);
    assert.match(a.before.firstCard,/<button class="shop-buy-btn" >💰 45G 신규 영입/);
    assert.ok(a.before.partyCards.some(x=>x.includes("슬롯 4 (45G)")));
    assert.match(a.before.firstCard,/20G 연쇄 계승/);
    assert.equal(a.offered,"mina");
    assert.equal(a.clicked,true);
    assert.deepEqual([a.after.gold,a.after.price,a.after.fallen],[18,70,0]);
  });
  test("the next camp still counts the loss once and charges exactly the same as waiting",()=>{
    const a=boot().read('sequence(1013904226,"transition")');
    const b=boot().read('sequence(1013904226,"camp")');
    assert.equal(b.clickedCamp,true);
    const normative=t=>[t.stage,t.phase,t.party,t.gold,t.fallen,t.price];
    assert.deepEqual(normative(a.afterCamp),normative(b.afterCamp));
    assert.deepEqual(normative(a.afterCamp),[25,"prep",[["bardo",519,20],["serin",261,45],["mina",132,45]],18,1,70]);
  });
  test("with budget for either price the same offer no longer costs an extra 25G after a fought casualty",()=>{
    const a=boot().read('sequence(1013904226,"transition",24,30)');
    assert.deepEqual([a.before.gold,a.before.price,a.clicked,a.after.gold],[93,45,true,48]);
    assert.equal(a.after.party.find(p=>p[0]==="mina")[2],45);
  });
  test("an active battle still prices roster slots and two already-fallen after victory price as one survivor",()=>{
    const g=boot();
    const a=g.read('slotsFixture("battle",1,3)');
    const b=g.read('slotsFixture("transition",1,3)');
    assert.deepEqual([a.before.price,a.after.gold,a.after.party.length],[70,50,4]);
    assert.deepEqual([b.before.price,b.after.gold,b.after.party.length],[25,95,4]);
  });
  test("full roster stays full during settlement; no extra hidden recruit slot is allocated",()=>{
    const g=boot();
    const x=g.read('slotsFixture("transition",2,5)');
    assert.equal(x.before.price,null);
    assert.equal(x.clicked,false);
    assert.equal(x.after.party.length,5);
    assert.equal(x.after.gold,120);
    const a=g.read('slotsFixture("transition",1,4)');
    assert.equal(a.before.price,25);
    assert.equal(a.after.party.length,5);
    assert.equal(a.after.price,null);
  });
  test("no-casualty quotes remain as before, and a hypothetical all-dead transition cannot recruit",()=>{
    const g=boot();
    const a=g.read('slotsFixture("transition",2,2)');
    assert.deepEqual([a.before.price,a.clicked,a.after.gold],[45,true,75]);
    const b=g.read('slotsFixture("transition",0,2)');
    assert.deepEqual([b.before.price,b.clicked,b.after.gold],[null,false,120]);
  });
}
