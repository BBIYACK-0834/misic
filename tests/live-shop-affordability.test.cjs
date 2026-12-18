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
      addEventListener: (name, fn) => events.set(name, fn),
      click() { if (!this.disabled) return events.get("click")?.(); },
      getContext: () => ({}),
      querySelectorAll(selector) {
        if (selector!==".shop-buy-btn"&&selector!==".shop-inherit-btn")return [];
        return this.children.flatMap(x=>x.innerHTML.includes('class="'+selector.slice(1)+'"')?[x.querySelector(selector)]:[]);
      },
      querySelector(selector) {
        if (!queries.has(selector)) {
          const node=element();
          const tag=html.split("<button").find(t=>t.startsWith(' class="'+selector.slice(1)+'"'));
          node.disabled=Boolean(tag&&/\bdisabled\b/.test(tag.split(">")[0]));
          queries.set(selector,node);
        }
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
    function currentOffer() {
      return el.shopCards.children[0]?.querySelector(".shop-buy-btn");
    }
    function readShop() {
      return {gold:state.gold,hud:el.hudGold.textContent,cost:getNextRecruitCost(),wave:state.subWave,phase:state.phase,
        offers:[...state.shopCandidates],disabled:currentOffer()?.disabled??true,reroll:el.btnShopReroll.disabled,
        inherit:el.shopCards.children[0]?.querySelector(".shop-inherit-btn").disabled,
        team:state.party.map(p=>[p.id,p.hp,p.paidCost]),fallen:state.fallenCount};
    }
    function go(seed) {
      setSeed(seed);beginBattle();
      let ticks=0;
      const started=readShop();
      while(state.phase==="battle"&&ticks++<5400){
        stepCombat(1/30);
        if(canvas.width!==1060||canvas.height!==340||![...state.party,...state.enemies].every(u=>Number.isFinite(u.x)&&Number.isFinite(u.y)))throw Error("arena");
        state.hitSparks.length=0;state.projectiles.length=0;state.floatTexts.length=0;state.slashEffects.length=0;
      }
      return {ticks,started,drop:state.groundDrops.filter(d=>!d.collected).map(d=>[d.ingId,d.isPrime])};
    }
    function stormeyeClear(seed,decision="none",rerollSeed=true) {
      startInBiome("monsoonarch");switchTab("shop");
      const prep=readShop(),hold=currentOffer();
      const result=go(seed),win=readShop(),same=hold===currentOffer();
      if(state.phase!=="transition")return {prep,result,win,same};
      if(decision==="retab")switchTab("shop");
      if(decision==="click"||decision==="retab")currentOffer().click();
      const after=readShop();
      if(rerollSeed)setSeed((seed^0x4bed6501)>>>0);else Math.random=()=>.9;
      testSettle();
      return {prep,result,win,same,after,camp:readShop()};
    }
    function startThreshold(gold) {
      startInBiome("monsoonarch");
      state.gold=gold;switchTab("shop");
      const prep=readShop(),old=currentOffer();
      beginBattle();
      const started=readShop(),same=old===currentOffer();
      currentOffer().click();
      return {prep,started,same,after:readShop()};
    }
    function shopWithOffer(id) {
      state.shopCandidates=[id];switchTab("shop");
      return el.shopCards.children[0];
    }
    function eat(id,ingredient) {
      addIngredientToBag(ingredient);
      feedMember(id,state.bag.find(p=>p.baseId===ingredient).uid);
    }
    function legitimateGoldLegate() {
      startInBiome("saltflats");
      state.gold=90;
      shopWithOffer("luna").querySelector(".shop-buy-btn").click();
      for(let f=2;f<=4;f++){camp(f,"saltflats");eat("luna","salt_scallop");}
      shopWithOffer("arin").querySelector(".shop-inherit-btn").click();
      el.inheritList.children[1].click();
      const h=state.party.find(p=>p.id==="arin");
      if(!h||!hasPassive(h,"leg_gold"))throw Error("actual golden hunter inheritance");
      return h;
    }
    function killReward() {
      const h=legitimateGoldLegate();
      state.gold=41;shopWithOffer("serin");beginBattle();
      Math.random=()=>.5;
      [h.x,h.y,h.atb]=[735,235,99];
      state.enemies[0].hp=1;
      state.enemies[0].x=775;state.enemies[0].y=235;
      state.party[0].atb=0;
      const prep=readShop(),hold=currentOffer();
      stepCombat(1/30);
      const mid=readShop(),same=hold===currentOffer();
      currentOffer().click();
      return {prep,mid,same,after:readShop()};
    }
    function thresholdSnapshot(gold,free=false,donor=false) {
      startInBiome("saltflats");
      state.freeRerollAvailable=free;
      const h=state.party[0];
      if(donor)h.eaten=3;
      switchTab("shop");
      const old=currentOffer();
      state.gold=gold;updateHud();
      return {same:old===currentOffer(),...readShop()};
    }
  `);
  return {run,storage,read:(expr)=>JSON.parse(run("JSON.stringify("+expr+")"))};
}
module.exports={boot};
if(require.main===module){
  test("a natural Stormeye win updates the existing shop buttons and wallet before the new camp",()=>{
    const w=boot().read('stormeyeClear(1013904226,"click")');
    assert.deepEqual([w.prep.gold,w.result.started.gold,w.win.gold],[15,20,28]);
    assert.deepEqual([w.prep.disabled,w.result.started.disabled,w.win.disabled],[true,true,false]);
    assert.equal(w.win.hud,"💰 28G");
    assert.equal(w.win.phase,"transition");
    assert.equal(w.same,true);
    assert.deepEqual(w.win.offers,w.prep.offers);
    assert.deepEqual(w.after.team,[w.win.team[0],["mina",132,25]]);
    assert.equal(w.after.gold,3);
    assert.equal(w.after.reroll,true);
    assert.equal(w.camp.phase,"prep");
  });
  test("the actual 5G opening bonus unlocks the exact 25G boundary but not 24G",()=>{
    const g=boot();
    const a=g.read("startThreshold(20)"),b=g.read("startThreshold(19)");
    assert.deepEqual([a.started.phase,a.started.gold,a.started.hud,a.started.disabled,a.same,a.after.gold],["battle",25,"💰 25G",false,true,0]);
    assert.deepEqual([b.started.gold,b.started.disabled,b.after.gold,b.after.team.length],[24,true,24,1]);
    assert.equal(a.after.team.at(-1)[2],25);
    assert.equal(a.after.cost,45);
  });
  test("an actual earned direct-kill bounty changes live 45G shop eligibility without replaying the offer",()=>{
    const a=boot().read("killReward()");
    assert.equal(a.prep.disabled,true);
    assert.deepEqual([a.prep.gold,a.mid.gold,a.mid.disabled,a.same],[41,45,false,true]);
    assert.deepEqual(a.mid.offers,["serin"]);
    assert.deepEqual([a.after.phase,a.after.team.at(-1)[0],a.after.team.at(-1)[2],a.after.gold],["battle","serin",45,0]);
  });
  test("retab is not needed and reroll, inheritance and purchase thresholds follow the same reachable rules",()=>{
    const g=boot();
    const a=g.read("thresholdSnapshot(9)"), b=g.read("thresholdSnapshot(10)");
    const free=g.read("thresholdSnapshot(0,true)"), donorLow=g.read("thresholdSnapshot(19,false,true)"), donor=g.read("thresholdSnapshot(20,false,true)"),
          noDonor=g.read("thresholdSnapshot(20,false,false)");
    assert.deepEqual([a.reroll,b.reroll,free.reroll],[true,false,false]);
    assert.deepEqual([donorLow.inherit,donor.inherit,noDonor.inherit],[true,false,true]);
    assert.deepEqual([donor.same,donor.hud,donor.disabled],[true,"💰 20G",true]);
    g.run("el.btnShopReroll.click()");
    assert.equal(g.run("state.gold"),10);
  });
  test("refresh lowers affordability after a spend-like price decrease without replacing any current offer",()=>{
    const g=boot();
    g.run('thresholdSnapshot(25);const keep=currentOffer();const ids=[...state.shopCandidates];state.gold=24;updateHud();');
    assert.equal(g.run("currentOffer()===keep"),true);
    assert.equal(g.run("keep.disabled"),true);
    assert.deepEqual(g.read("state.shopCandidates"),g.read("ids"));
    g.run("keep.click()");
    assert.equal(g.run("state.gold"),24);
    assert.equal(g.run("state.party.length"),1);
  });
}
