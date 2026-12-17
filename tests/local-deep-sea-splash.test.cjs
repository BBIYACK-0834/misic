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
      state.biomeId=biome;state.visitedEvents.add(floor);state.biomeTransitionDone.add(floor);
      enterPrepStage(floor);
    }
    function fight(seed) {
      setSeed(seed);beginBattle();
      let frames=0;
      while(state.phase==="battle"&&frames++<5400){
        stepCombat(1/30);
        if(canvas.width!==1060||canvas.height!==340||![...state.party,...state.enemies].every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)))throw Error("bad arena");
        state.hitSparks.length=0;state.projectiles.length=0;state.floatTexts.length=0;state.slashEffects.length=0;
      }
      return {phase:state.phase,frames,hp:state.party.map(p=>[p.id,p.hp]),drops:state.groundDrops.filter(x=>!x.collected).map(x=>[x.ingId,x.isPrime])};
    }
    function settle(event=null) {
      const rolls=event===null?[]:[.1,event];
      Math.random=()=>rolls.shift()??.9;
      testSettle();
    }
    function dismiss() {
      Math.random=()=>.9;
      el.btnEventContinue.click();
    }
    function choose(id) {
      switchTab("shop");
      const i=state.shopCandidates.indexOf(id);
      if(i<0||state.gold<getNextRecruitCost())return false;
      el.shopCards.children[i].querySelector(".shop-buy-btn").click();
      return state.party.some(p=>p.id===id);
    }
    function feedAll(id) {
      for(const item of [...state.bag]) for(let i=item.qty;i>0;i--)feedMember(id,item.uid);
      if(state.bag.length)throw Error("expected actual F1/F2 food to fit the stomach budget");
    }
    function ingredient(id) {
      addIngredientToBag(id);
      const item=state.bag.find(p=>p.baseId===id && !p.isSpoiled && !p.isDish);
      if(!item)throw Error("ingredient unavailable " + id);
      return item.uid;
    }
    function soupFor(id) {
      addToPot(ingredient("obsidian_rib"));addToPot(ingredient("cinder_nectar"));
      cookNow();
      const dish=state.bag.find(p=>p.uid===state.selectedBagUid);
      if(dish?.baseDishName!=="발광 심해 스튜")throw Error("expected authored soup");
      feedMember(id,dish.uid);
    }
    function prepare(floor,biome,stacks=3,owner="kain",party=true,trained=false) {
      const actualOwner=party?owner:"bardo";
      state.gold=100;
      camp(2,"saltflats");
      if(party) {
        state.shopCandidates=["kain","serin","luna"];
        if(!choose("kain")||!choose("serin"))throw Error("party hire failed");
      }
      for(let i=2;i<=5;i++) {
        camp(i,"saltflats");
        feedMember("bardo",ingredient("salt_scallop"));
        if(party)feedMember(actualOwner,ingredient("smoked_eel"));
      }
      if(trained)for(let i=6;i<floor-stacks;i++){
        camp(i,"saltflats");
        feedMember("bardo",ingredient("salt_scallop"));
        if(trained===true)feedMember("bardo",ingredient("salt_scallop"));
        if(party&&i%2===0)feedMember("serin",ingredient("smoked_eel"));
        if(party&&i%2!==0)feedMember("kain",ingredient("smoked_eel"));
      }
      for(let i=floor-stacks;i<floor;i++){
        camp(i,"obsidianpeak");
        soupFor(actualOwner);
      }
      if(getPassiveStacks(state.party.find(p=>p.id===actualOwner),"aug_splash")!==stacks)
        throw Error("wrong authored soup count");
      camp(floor,biome);
    }
    function replay(floor,biome,seed,stacks=3,owner="kain",party=true,trained=false) {
      prepare(floor,biome,stacks,owner,party,trained);
      setSeed(seed);beginBattle();
      let ticks=0,aoe=0,firstAoe=null;
      while(state.phase==="battle"&&ticks++<2500){
        stepCombat(1/30);
        if(canvas.width!==1060||canvas.height!==340||![...state.party,...state.enemies].every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)))throw Error("bad arena");
        const hits=state.floatTexts.filter(x=>x.text.startsWith("✨-"));
        aoe+=hits.length;
        if(firstAoe===null&&hits.length)firstAoe=ticks;
        state.hitSparks.length=0;state.projectiles.length=0;state.floatTexts.length=0;state.slashEffects.length=0;
      }
      return {phase:state.phase,ticks,aoe,firstAoe,wave:state.subWave,
        party:state.party.map(p=>[p.id,p.hp,p.maxHp,p.atk,p.def,p.spd]),
        enemiesLeft:state.enemies.filter(o=>o.hp>0).length};
    }
    function buyInheritance(from,to) {
      state.shopCandidates=[to];
      switchTab("shop");
      const i=state.party.findIndex(p=>p.id===from);
      el.shopCards.children[0].querySelector(".shop-inherit-btn").click();
      el.inheritList.children[i].click();
      if(state.party[i].id!==to)throw Error("expected legal paid inheritance");
    }
    function exactSpreads(augment="soup",stacks=1,edgeKill=false) {
      let unit;
      if(augment==="nova"){
        prepare(18,"obsidianpeak",0);
        state.gold=65;
        buyInheritance("kain","bram");
        for(let f=19;f<=21;f++){
          camp(f,"obsidianpeak");
          feedMember("bram",ingredient("obsidian_rib"));
        }
        buyInheritance("bram","luna");
        camp(22,"obsidianpeak");
        soupFor("luna");
        camp(24,"saltflats");
        unit=state.party.find(p=>p.id==="luna");
        if(!hasPassive(unit,"res_nova"))throw Error("expected real Kain–Bram Nova");
      } else{
        prepare(24,"saltflats",augment==="shock" ? 0 : stacks);
        unit=state.party.find(p=>p.id==="kain");
      }
      if(augment==="shock") {
        addToPot(ingredient("smoked_eel"));addToPot(ingredient("onsen_yolk"));
        cookNow();
        const dish=state.bag.find(p=>p.uid===state.selectedBagUid);
        if(dish?.baseDishName!=="빙결 신경 육회")throw Error("expected authored shock");
        feedMember("kain",dish.uid);unit.hitCount=3;
      }
      const n=state.enemies;
      if(n.length!==6)throw Error("need actual f24 6-enemy pack");
      const coords=[[605,240],[690,205],[757,240],[758,240],[850,280],[940,240]];
      [unit.x,unit.y]=[420,240];
      n.forEach((e,i)=>{[e.x,e.y]=coords[i]});
      if(edgeKill){ n[2].hp=5; n[3].hp=5; }
      Math.random=()=>.5;
      const hp=n.map(e=>e.hp);
      partyAct(unit);
      return {dmg:n.map((e,i)=>hp[i]-e.hp), hp:n.map(e=>e.hp),
        labels:unit.passives.map(p=>[p.id,p.label,p.stacks]),coords,
        killed:n.map(e=>e.dropped),drops:state.groundDrops.filter(d=>!d.collected).map(d=>[d.ingId,d.x])};
    }
  `);
  return {run,storage,read:(expr)=>JSON.parse(run("JSON.stringify("+expr+")"))};
}
module.exports={boot};

if(require.main===module){
  test("one real soup applies 12% at 152px, not at 153px or anywhere distant",()=>{
    const r=boot().read("exactSpreads()");
    assert.deepEqual(r.dmg,[52,6,6,0,0,0]);
    assert.match(r.labels[0][1],/152px/);
  });
  test("the same 65% cap still applies to six authored stacks",()=>{
    const r=boot().read('exactSpreads("soup",6)');
    assert.deepEqual(r.dmg,[91,59,59,0,0,0]);
    assert.equal(r.labels[0][2],6);
  });
  test("a 152px soup kill still drops genuine loot, a 153px low-HP foe stays alive",()=>{
    const r=boot().read('exactSpreads("soup",1,true)');
    assert.deepEqual(r.killed,[false,false,true,false,false,false]);
    assert.deepEqual(r.hp.slice(2,4),[0,5]);
    assert.equal(r.drops.length,1);
    assert.equal(r.drops[0][1],757);
  });
  test("real Kain–Bram–Luna inheritance Nova with soup still hits the entire arena at 75%",()=>{
    const r=boot().read('exactSpreads("nova")');
    assert.ok(r.labels.some(p=>p[0]==="res_nova")&&r.labels.some(p=>p[0]==="aug_splash"));
    assert.deepEqual(r.dmg.slice(1),Array(5).fill(Math.round(r.dmg[0]*.75)));
    assert.ok(r.dmg.at(-1)>0);
  });
  test("authored fourth-hit lightning shock still spans the arena",()=>{
    const r=boot().read('exactSpreads("shock",0)');
    assert.deepEqual(r.dmg,[56,6,6,6,6,6]);
  });
  test("prepared three-soup build still clears both real F20 waves",()=>{
    const r=boot().read('replay(20,"redwoodcanopy",1,3,"kain",true,true)');
    assert.deepEqual([r.phase,r.wave,r.enemiesLeft,r.aoe,r.ticks],["transition",2,0,25,677]);
  });
}
