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
    function startCaldera() {
      Math.random=()=>1.1/Object.keys(BIOMES).length;
      startNewRun();
      if(state.biomeId!=="caldera") throw Error("Caldera expected");
    }
    function fight(seed) {
      setSeed(seed); beginBattle();
      let steps=0;
      while(state.phase==="battle"&&steps++<5400) {
        stepCombat(1/30);
        if(canvas.width!==1060||canvas.height!==340||![...state.party,...state.enemies].every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)))throw Error("invalid arena geometry");
        state.hitSparks.length=0;state.projectiles.length=0;state.floatTexts.length=0;state.slashEffects.length=0;
      }
      return {phase:state.phase,steps,hp:state.party.map(p=>[p.id,p.hp]),drops:state.groundDrops.map(d=>[d.ingId,d.isPrime])};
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
    function settleNoEvent(firstShop=false) {
      let n=0;
      Math.random=()=>firstShop ? (n++===0?.9:.05) : .9;
      testSettle();
      if(state.phase!=="prep")throw Error("expected actual next prep");
    }
    function eatDisplayed(recipient,uid) {
      switchTab("party");
      const i=state.bag.findIndex(p=>p.uid===uid),j=state.party.findIndex(p=>p.id===recipient);
      if(i<0||j<0)throw Error("actual menu food/recipient required");
      if(state.selectedBagUid!==uid)el.quickFeedList.children[i].click();
      el.partyGrid.children[j].click();
    }
    function transfer(from,to,override=false) {
      if(override)state.shopCandidates=[to];
      switchTab("shop");
      const i=state.shopCandidates.indexOf(to);
      const j=state.party.findIndex(p=>p.id===from);
      if(i<0||j<0)throw Error("expected actual donor and offered heir");
      el.shopCards.children[i].querySelector(".shop-inherit-btn").click();
      el.inheritList.children[j].click();
      if(state.party[j].id!==to)throw Error("paid inheritance not executed");
    }
    function describe(id) {
      const p=state.party.find(x=>x.id===id);
      return [p.id,p.hp,p.maxHp,p.atk,p.def,p.foodHp,p.foodDef,p.eaten,hasPassive(p,"antibody")];
    }
    function naturalCaldera(a,b,target="arin",awakening=.1,stopBefore=false) {
      startCaldera();
      const f1=fight(a);
      if(f1.phase!=="transition")return {skip:"F1 loss",f1};
      settleNoEvent();
      const old=state.bag.find(x=>x.baseId==="onsen_yolk"&&!x.isSpoiled&&!x.isPrime&&x.freshness===1);
      const firstMeal=state.bag.find(x=>x.baseId==="ember_husk"&&!x.isSpoiled);
      if(!old||!firstMeal)return {skip:"needed both real F1 species"};
      const oldUid=old.uid;
      eatDisplayed("bardo",firstMeal.uid);
      const f2=fight(b);
      if(f2.phase!=="transition")return {skip:"F2 loss",f1,f2};
      settleNoEvent(true);
      const curse=state.bag.find(x=>x.uid===oldUid&&x.isSpoiled);
      const nextRaw=state.bag.find(x=>!x.isDish&&!x.isSpoiled);
      if(!curse||!nextRaw)return {skip:"natural decay/second-floor food unavailable",f1,f2};
      if(!state.shopCandidates.includes(target))return {skip:"no actual heir offer",offers:[...state.shopCandidates],f1,f2};
      const before=describe("bardo");
      Math.random=()=>awakening;
      eatDisplayed("bardo",curse.uid);
      const afterAwakening=describe("bardo");
      eatDisplayed("bardo",nextRaw.uid);
      const beforeHandoff=describe("bardo"),goldBefore=state.gold;
      if(goldBefore<20||beforeHandoff[7]!==3)return {skip:"fee or three-meal gate failed",f1,f2};
      const proof={f1,f2,before,afterAwakening,beforeHandoff,goldBefore,
        cursedId:curse.baseId,ordinaryId:nextRaw.baseId};
      if(stopBefore)return proof;
      transfer("bardo",target);
      return {...proof,heir:describe(target),goldAfter:state.gold,slot:state.party.map(p=>[p.gridCol,p.gridRow])};
    }
    function realTrail(a,b,seed,target="arin",feed=false) {
      const inc=naturalCaldera(a,b,target);
      if(inc.skip)return inc;
      const rounds=[];
      for(let f=3;f<=5;f++){
        const result=fight((seed^Math.imul(f,1664525))>>>0);
        rounds.push({...result,focus:describe(target),floor:f});
        if(result.phase!=="transition"||f===5)break;
        settleNoEvent();
        if(feed)for(const item of [...state.bag]) {
          if(state.party[0].fullness===MAX_FULLNESS)break;
          if(!item.isSpoiled)eatDisplayed(target,item.uid);
        }
      }
      return {inc,rounds,phase:state.phase};
    }
    function stagedRaw(ingredient) {
      addIngredientToBag(ingredient);
      return state.bag.find(i=>i.baseId===ingredient&&!i.isSpoiled).uid;
    }
    function stagedCurse(ingredient) {
      const uid=stagedRaw(ingredient);
      convertToSpoiled(state.bag.find(i=>i.uid===uid));
      return uid;
    }
  `);
  return {run,storage,read:(expr)=>JSON.parse(run("JSON.stringify("+expr+")"))};
}
module.exports={boot};

if(require.main===module){
  const a=3668339987,b=2654435761;
  test("natural Caldera food spoilage and successful first awakening transfer +14 HP/+2 DEF through the real 20G offer",()=>{
    const r=boot().read(`naturalCaldera(${a},${b})`);
    assert.equal(r.cursedId,"onsen_yolk");
    assert.deepEqual(r.before,["bardo",99,195,32,5,0,-1,1,false]);
    assert.deepEqual(r.afterAwakening,["bardo",99,223,32,9,28,3,2,true]);
    assert.deepEqual(r.beforeHandoff,["bardo",99,285,32,11,90,5,3,true]);
    assert.deepEqual(r.heir,["arin",225,225,22,11,45,3,0,false]);
    assert.deepEqual([r.goldBefore,r.goldAfter,r.slot],[27,7,[[1,1]]]);
  });

  test("failed awakening does not credit food stats or give the heir immunity",()=>{
    const r=boot().read(`naturalCaldera(${a},${b},"arin",.7)`);
    assert.deepEqual(r.afterAwakening,["bardo",60,195,32,5,0,-1,2,false]);
    assert.deepEqual(r.heir,["arin",211,211,22,9,31,1,0,false]);
  });

  test("the two actual awakening food entries survive the existing saved camp format before inheritance",()=>{
    const g=boot();
    const r=g.read(`naturalCaldera(${a},${b},"arin",.1,true)`);
    assert.deepEqual(r.beforeHandoff.slice(5,8),[90,5,3]);
    const after=boot(g.storage);
    assert.deepEqual(after.read('describe("bardo")'),r.beforeHandoff);
    after.run('transfer("bardo","arin",true);');
    assert.deepEqual(after.read('describe("arin")'),["arin",225,225,22,11,45,3,0,false]);
  });

  test("repeated safe disposal in unchanged stock rules never keeps adding to the inheritance ledger",()=>{
    const r=boot().read(`(()=>{
      startCaldera();camp(5);
      Math.random=()=>.1;eatDisplayed("bardo",stagedCurse("onsen_yolk"));
      camp(6);eatDisplayed("bardo",stagedCurse("onsen_yolk"));eatDisplayed("bardo",stagedCurse("onsen_yolk"));
      const donor=describe("bardo");
      state.gold=20;transfer("bardo","arin",true);
      return {donor,heir:describe("arin"),gold:state.gold};
    })()`);
    assert.deepEqual(r.donor,["bardo",195,279,24,18,28,4,3,true]);
    assert.deepEqual(r.heir,["arin",194,194,18,10,14,2,0,false]);
    assert.equal(r.gold,0);
  });

  test("legacy save with existing immunity does not reconstruct an unrecorded historical gain",()=>{
    const old=boot();
    old.run(`startCaldera();camp(5);
      const p=state.party[0];p.passives.push({id:"antibody"});p.maxHp+=28;p.def+=4;saveRunState();`);
    const g=boot(old.storage);
    g.run('eatDisplayed("bardo",stagedCurse("onsen_yolk"));');
    assert.deepEqual(g.read('describe("bardo").slice(5)'),[0,0,1,true]);
  });

  test("the additional stat gain keeps the existing halving rule through a second genuine handoff",()=>{
    const g=boot();
    g.run(`naturalCaldera(${a},${b});
      camp(4,"abyssreef");eatDisplayed("arin",stagedRaw("glow_liver"));eatDisplayed("arin",stagedRaw("glow_liver"));
      camp(5,"abyssreef");eatDisplayed("arin",stagedRaw("glow_liver"));state.gold=20;
      transfer("arin","kain",true);`);
    const r=g.read('describe("kain")');
    assert.deepEqual([r[0],r[2],r[4],r[5],r[6],r[8]],["kain",133,4,23,2,false]);
  });
}
