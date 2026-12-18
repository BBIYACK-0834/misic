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
  run("Math.random=()=>.9");
  for (const file of scriptFiles) run(fs.readFileSync(path.join(root, file), "utf8"), file);
  Object.assign(ctx,{testDispatch() {
    const item=[...timers].find(([,t])=>t.delay===350);
    if(!item) return false;
    timers.delete(item[0]);item[1].fn();return true;
  }, testPending() {return [...timers].filter(([,t])=>t.delay===350).length;},
  testSettle() {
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
    function seat(id) {
      renderFullCourseTab();
      const j=FULL_COURSE_SLOTS.findIndex(s=>s.id===id);
      el.courseGrid.children[j].click();
      return !!state.fullCourse[id];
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
    function snack(id, part) {
      addIngredientToBag(part);
      feedMember(id,state.bag.find(i=>i.baseId===part).uid);
    }
    function inherit(from,to) {
      state.shopCandidates=[to];
      openInheritModal(to);
      const index=state.party.findIndex(p=>p.id===from);
      el.inheritList.children[index].click();
      if(!state.party.some(p=>p.id===to))throw Error("inheritance failed");
    }
    function buildTycoon() {
      startInBiome("saltflats");
      state.gold=65; // controlled amount covering actual 25G recruit & two 20G inheritances
      state.shopCandidates=["luna","arin","mina"];
      if(!choose("luna"))throw Error("Luna hire failed");
      for(const f of [3,4,5]) {camp(f,"saltflats");snack("luna","smoked_eel");}
      inherit("luna","serin");
      for(const f of [6,7,8]) {camp(f,"saltflats");snack("serin","salt_scallop");}
      inherit("serin","kain");
      if(!hasPassive(state.party.find(p=>p.id==="kain"),"res_tycoon")||state.gold!==0)throw Error("real resonance/economy not attained");
      for(const f of [9,10,11]){
        camp(f,"caldera");
        snack("bardo","onsen_yolk");snack("kain","ember_husk");
      }
    }
    function kainMeterLabel() {
      const token="<span>카인</span><span>";
      return el.dpsRows.innerHTML.split(token)[1]?.split("</span>")[0] || "";
    }
    function tycoonRun(seed,floor,biome,life=.55) {
      buildTycoon();camp(floor,biome);
      for(const p of state.party)p.hp=Math.max(1,Math.round(p.maxHp*life));
      setSeed(seed^0x1ab0);state.enemies=spawnEnemiesForSubWave(floor,1,false);
      setSeed(seed);beginBattle();
      const beforeMeter=state.battleStats.kain.heal;
      let trackedEffect=0,kills=0,frames=0,heals=[];
      const old=partyAct;
      partyAct=(u)=>{
        const before=state.party.map(p=>p.hp),gold=state.gold;
        old(u);
        if(u.id==="kain"&&state.gold-gold===8){
          const effective=state.party.reduce((n,p,i)=>n+Math.max(0,p.hp-before[i]),0);
          heals.push({effective,before,after:state.party.map(p=>p.hp)});
          trackedEffect+=effective;kills++;
        }
      };
      try {
        while(state.phase==="battle"&&frames++<5400){
          stepCombat(1/30);
          if(canvas.width!==1060||canvas.height!==340||![...state.party,...state.enemies].every(e=>Number.isFinite(e.x)&&Number.isFinite(e.y)))throw Error("non-finite arena");
          state.hitSparks.length=0;state.projectiles.length=0;state.slashEffects.length=0;state.floatTexts.length=0;
        }
      }finally {partyAct=old;}
      return {phase:state.phase, frames, beforeMeter, afterMeter:state.battleStats.kain.heal, dmg:state.battleStats.kain.dmg, displayed:kainMeterLabel(),
        trackedEffect,kills,heals, party:state.party.map(p=>[p.id,p.hp,p.maxHp]),
        drops:state.groundDrops.filter(d=>!d.collected).map(d=>[d.ingId,d.isPrime]),gold:state.gold};
    }
    function killGuard(missing=4, keepMeter=true, lethal=true) {
      buildTycoon();camp(12,"caldera");Math.random=()=>.9;beginBattle();
      const bardo=state.party[0], kain=state.party[1], expired=instantiateHunter("luna");
      bardo.hp=bardo.maxHp-missing; expired.hp=0; state.party.push(expired);
      const target=state.enemies[0];
      if(lethal)target.hp=1;
      const start=state.battleStats.kain.heal, gold=state.gold;
      if(!keepMeter)delete state.battleStats.kain;
      partyAct(kain);
      return {bardoHp:bardo.hp,bardoMax:bardo.maxHp,dead:expired.hp,gold:state.gold-gold,targetHp:target.hp,heal:state.battleStats.kain?.heal??null,start,dmg:state.battleStats.kain?.dmg??0,
        bardoRecorded:state.battleStats.bardo.heal,label:kainMeterLabel()};
    }
  `);
  return {run,read:(code)=>JSON.parse(run("JSON.stringify("+code+")"))};
}
module.exports={boot};

if(require.main===module){
  const test=require("node:test");
  const assert=require("node:assert/strict");

  test("actual two-generation Golden Feast credits only the capped recoverable HP to the killer",()=>{
    const out=boot().read("killGuard(4,true,true)");
    assert.equal(out.gold,8);
    assert.equal(out.targetHp,0);
    assert.equal(out.dead,0);
    assert.equal(out.bardoHp,out.bardoMax);
    assert.equal(out.heal-out.start,4);
    assert.equal(out.bardoRecorded,35);
    assert.equal(out.label,"⚔️"+out.dmg+" · 💚"+out.heal);
  });

  test("all-full target and nonlethal hit leave the newly accounted reward at zero",()=>{
    const full=boot().read("killGuard(0,true,true)");
    assert.equal(full.gold,8);
    assert.equal(full.heal,full.start);
    const unfinished=boot().read("killGuard(4,true,false)");
    assert.equal(unfinished.gold,0);
    assert.equal(unfinished.heal,unfinished.start);
    assert.equal(unfinished.bardoHp,unfinished.bardoMax-4);
  });

  test("unregistered actor still receives the exact same underlying kill reward, not a new meter entry",()=>{
    const out=boot().read("killGuard(4,false,true)");
    assert.equal(out.gold,8);
    assert.equal(out.bardoHp,out.bardoMax);
    assert.equal(out.heal,null);
  });

  test("actual 12F raid shows both damage and the 45 previously omitted heal without changing combat",()=>{
    const out=boot().read('tycoonRun(2654435761,12,"caldera",1)');
    assert.equal(out.phase,"transition");
    assert.equal(out.trackedEffect,45);
    assert.equal(out.afterMeter-out.beforeMeter,45);
    assert.equal(out.kills,3);
    assert.equal(out.displayed,"⚔️657 · 💚80");
  });
}
