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
    function prepStew() {
      switchTab("cook");
      for(const id of ["obsidian_rib","cinder_nectar"]) {
        const raw=state.bag.filter(i=>!i.isDish&&!i.isSpoiled);
        const j=raw.findIndex(i=>i.baseId===id);
        if(j<0)throw Error("original ingredient missing "+id);
        el.cookIngGrid.children[j].click();
      }
      el.btnCookNow.click();
      const d=state.bag.find(i=>i.uid===state.selectedBagUid);
      if(d?.baseDishName!=="발광 심해 스튜")throw Error("wrong dish");
      return d;
    }
    function traceFight(seed) {
      setSeed(seed);beginBattle();
      let steps=0,hits=[];
      while(state.phase==="battle"&&steps++<3600){
        stepCombat(1/30);
        if(canvas.width!==1060||canvas.height!==340||![...state.party,...state.enemies].every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)))throw Error("bad geometry");
        for(const t of state.floatTexts)if(t.text.startsWith("✨-"))hits.push(Number(t.text.slice(2)));
        state.hitSparks.length=0;state.projectiles.length=0;state.floatTexts.length=0;state.slashEffects.length=0;
      }
      return {phase:state.phase,steps,hits,wave:state.subWave,
        hp:state.party.map(p=>[p.id,p.hp,p.maxHp,p.atk,p.def,p.spd]),
        casualties:state.party.filter(p=>p.hp<=0).map(p=>p.id),drops:state.groundDrops.filter(d=>!d.collected).map(d=>[d.ingId,d.isPrime])};
    }
    function buyStaged(id) {state.shopCandidates=[id];if(!choose(id))throw Error("paid setup");}
    function natural(seed,owner="arin",last=9) {
      startInBiome("magmariver");
      const rounds=[];
      let selected=null, fedOn=null;
      for(let f=1;f<=last;f++){
        if(f>=3 && !state.party.some(p=>p.id===owner)&&state.shopCandidates.includes(owner))choose(owner);
        const ownerHere=state.party.some(p=>p.id===owner);
        if(!fedOn&&selected&&ownerHere){
          const ready=state.bag.find(d=>d.uid===selected&&!d.isSpoiled);
          if(ready){
            feedMember(owner,ready.uid);
            if(state.party.find(p=>p.id===owner).fullness===2)fedOn=f;
          }
        }
        rounds.push(traceFight((seed^Math.imul(f,1013904223))>>>0));
        if(state.phase!=="transition"||f===last)break;
        state.visitedEvents.add(f+1);setSeed((seed^Math.imul(f+10,293123331))>>>0);testSettle();
        if(f===1){
          if(!["obsidian_rib","cinder_nectar"].every(id=>state.bag.some(i=>i.baseId===id)))return {skip:"different first-drop pair"};
          selected=prepStew().uid;
        } else {
          const b=state.party[0];
          for(const i of [...state.bag].filter(i=>!i.isDish&&!i.isSpoiled)){
            for(let n=i.qty;n>0&&b.fullness<2;n--)feedMember("bardo",i.uid);
          }
        }
      }
      return {rounds,fedOn,stage:state.stage};
    }
    function staged(seed,floor,biome,owner,trained=false){
      startInBiome("magmariver");camp(5,"magmariver");state.gold=100;
      buyStaged(owner);
      if(owner!=="serin")buyStaged("serin");
      for(let f=5;f<floor;f++){
        camp(f,biome);
        addIngredientToBag("salt_scallop");feedMember("bardo",state.bag.find(i=>i.baseId==="salt_scallop").uid);
        if(trained){addIngredientToBag("onsen_yolk");feedMember("bardo",state.bag.find(i=>i.baseId==="onsen_yolk").uid);}
      }
      camp(floor,biome);addIngredientToBag("obsidian_rib");addIngredientToBag("cinder_nectar");
      feedMember(owner,prepStew().uid);
      return traceFight(seed);
    }
    function exact(opts={}){
      startInBiome("magmariver");camp(6,"magmariver");
      state.gold=45;buyStaged("arin");
      addIngredientToBag("obsidian_rib");addIngredientToBag("cinder_nectar");feedMember("arin",prepStew().uid);
      const hunter=state.party.find(p=>p.id==="arin");
      if(opts.extraAtk)hunter.atk+=opts.extraAtk;
      if(opts.noStew)hunter.passives=[];
      if(opts.nova)hunter.passives.push({...LEGACY_RESONANCES.find(r=>r.id==="res_nova")});
      if(opts.stacks)getPassive(hunter,"aug_splash").stacks=opts.stacks;
      if(opts.one)state.enemies=state.enemies.slice(0,1);
      const foes=state.enemies;
      hunter.x=550;hunter.y=240;
      foes.forEach((e,i)=>{e.x=590+20*i;e.y=240;e.def=12;});
      const before=foes.map(e=>e.hp);
      Math.random=()=>.5;partyAct(hunter);
      return foes.map((e,i)=>before[i]-e.hp);
    }
  `);
  return {run,storage,read:(expr)=>JSON.parse(run("JSON.stringify("+expr+")"))};
}
module.exports={boot};

if(require.main===module){
  test("a low-output original deep sea recipe keeps the direct hit and changes only the two secondary hits",()=>{
    assert.deepEqual(boot().read("exact()"),[11,1,1]);
  });
  test("a stronger ordinary hit, existing six-stack cap and existing Nova multiplier stay exactly as authored",()=>{
    const g=boot();
    assert.deepEqual(g.read("exact({extraAtk:40})"),[51,6,6]);
    assert.deepEqual(g.read("exact({stacks:6})"),[11,7,7]);
    assert.deepEqual(g.read("exact({nova:true})"),[35,26,26]);
  });
  test("no additional effect is created for nonusers or single-target fights",()=>{
    const g=boot();
    assert.deepEqual(g.read("exact({noStew:true})"),[11,0,0]);
    assert.deepEqual(g.read("exact({one:true})"),[11]);
  });
  test("the lower normal floor changes an actual two-wave F10 casualty without converting the clear into a defeat",()=>{
    const r=boot().read('staged(1401181143,10,"magmariver","arin",false)');
    assert.equal(r.phase,"transition");
    assert.equal(r.wave,2);
    assert.deepEqual(r.casualties,["arin"]);
    assert.deepEqual(r.hp.map(x=>[x[0],x[1]]),[["bardo",194],["arin",0],["serin",99]]);
    assert.equal(r.steps,1900);
  });
}
