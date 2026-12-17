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
  run(`
    function seedRandom(seed) {
      Math.random=()=>{ seed=(Math.imul(seed,1664525)+1013904223)>>>0; return seed/4294967296; };
    }
    function startRegion(seed, biomeRoll=0) {
      Math.random=()=>biomeRoll;
      startNewRun();
      seedRandom(seed);
    }
    function cookFood(a,b) {
      addToPot(state.bag.find(i=>!i.isDish && !i.isSpoiled && i.baseId===a).uid);
      const next=state.bag.find(i=>!i.isDish && !i.isSpoiled && i.baseId===b && (i.uid!==state.potUids[0] || i.qty>=2));
      if (!next) throw new Error("Second ingredient not available");
      addToPot(next.uid);
      el.btnCookNow.click();
    }
    function courseCards() {
      switchTab("course");
      return el.courseGrid.children;
    }
    function register(id) {
      const index=FULL_COURSE_SLOTS.findIndex(s=>s.id===id);
      courseCards()[index].click();
    }
    function playAndPickup(onPickup) {
      el.btnStartBattle.click();
      for(let frame=0; frame<2000 && state.phase==="battle"; frame++) {
        stepCombat(1/30);
        if (![...state.party,...state.enemies].every(u=>Number.isFinite(u.x) && Number.isFinite(u.y))) {
          throw new Error("non-finite combat coordinates");
        }
        for(const drop of state.groundDrops) {
          if(drop.collected) continue;
          collectDrop(drop);
          if(onPickup(drop)) return;
        }
      }
    }
    function firstCampsToStew() {
      const pickups=[];
      for (let floor=1; floor<=2; floor++) {
        if(state.stage!==floor || state.phase!=="prep") throw new Error("wrong camp");
        playAndPickup((d)=>{
          pickups.push([floor,d.ingId,d.isPrime]);
          if(floor!==2 || state.bag.reduce((n,i)=>n+(i.baseId==="salt_scallop"?i.qty:0),0)<2) return false;
          cookFood("salt_scallop","salt_scallop");
          for(const item of [...state.bag].filter(i=>i.baseId==="smoked_eel")) {
            const count=item.qty;
            for(let j=0;j<count;j++) sellItem(item.uid);
          }
          return true;
        });
        if(floor===1) settle();
      }
      return pickups;
    }
    function calderaCarpaccio() {
      startRegion(4,0.06);
      const pickups=[];
      playAndPickup((d)=>{
        pickups.push([d.ingId,d.isPrime]);
        if (!["onsen_yolk","ember_husk"].every(k=>state.bag.some(i=>i.baseId===k))) return false;
        cookFood("onsen_yolk","ember_husk");
        return true;
      });
      return pickups;
    }
  `);
  ctx.settle=()=>{
    const entry=[...timers].find(([,t])=>t.delay===750);
    if(!entry) throw new Error("No victory settlement.");
    timers.delete(entry[0]); entry[1].fn();
  };
  return {run,storage,read:(expr)=>JSON.parse(run("JSON.stringify(" + expr + ")"))};
}

test("2F actual Saltflats first stew fills one course, so the next expedition still starts at 24 ATK", (t) => {
  const game=boot();
  game.run("startRegion(2); const drops=firstCampsToStew();");
  assert.deepEqual(game.read("[state.stage,state.biomeId,state.party[0].hp,drops,state.bag.map(i=>i.name)]"),
    [2,"saltflats",149,[[1,"salt_scallop",true],[2,"salt_scallop",false]],["★★★ 야전 미식 전골"]]);
  game.run("register('hors'); register('soup'); el.btnReset.click();");
  const observed=game.read("[getCourseFilledCount(),state.party[0].atk]");
  t.diagnostic("course count / next-run Bardo ATK: " + JSON.stringify(observed));
  assert.deepEqual(observed,[1,24]);
  assert.deepEqual(game.read("state.fullCourse"),{hors:"🍳 야전 미식 전골"});
  assert.match(game.run("courseCards()[1].innerHTML"),/이미 다른 코스에 등록됨/);
});

test("booking soup first is allowed and an independent fresh eel completes the two-set without consumption", () => {
  const game=boot();
  game.run("startRegion(2); firstCampsToStew(); register('soup'); register('hors');");
  assert.deepEqual(game.read("state.fullCourse"),{soup:"🍳 야전 미식 전골"});
  game.run("addIngredientToBag('smoked_eel'); register('hors')");
  assert.equal(game.run("state.bag.find(i=>i.baseId==='smoked_eel').qty"),1);
  assert.deepEqual(game.read("state.fullCourse"),{soup:"🍳 야전 미식 전골",hors:"🍢 기름진 훈제 등살"});
  game.run("el.btnReset.click()");
  assert.equal(game.run("state.party[0].atk"),28);
});

test("two actual recipes across Saltflats and Caldera no longer unlock the four-set free shop reroll", (t) => {
  const game=boot();
  game.run("startRegion(2); firstCampsToStew(); register('hors'); register('soup'); const calderaDrops=calderaCarpaccio();");
  assert.deepEqual(game.read("[state.stage,state.biomeId,state.party[0].hp,calderaDrops,state.bag.map(i=>i.baseDishName)]"),
    [1,"caldera",159,[["onsen_yolk",false],["ember_husk",false]],["고압 혈류 카르파초"]]);
  game.run("register('meat'); register('main'); el.btnReset.click(); const before=[getCourseFilledCount(),state.freeRerollAvailable,state.gold]; el.btnShopReroll.click();");
  const observed=game.read("[before,state.gold]");
  t.diagnostic("set count / free flag / reroll purse before and after: " + JSON.stringify(observed));
  assert.deepEqual(observed,[[2,false,15],5]);
});

test("stale cards can neither reuse a registered dish nor replace a slot already filled", () => {
  const game=boot();
  game.run("startRegion(2); firstCampsToStew(); const oldHors=courseCards()[0]; const oldSoup=courseCards()[1];");
  game.run("addIngredientToBag('smoked_eel'); register('hors'); oldHors.click(); register('soup'); oldSoup.click();");
  assert.deepEqual(game.read("state.fullCourse"),{hors:"🍢 기름진 훈제 등살",soup:"🍳 야전 미식 전골"});
  const other=boot();
  other.run("startRegion(2); firstCampsToStew(); const oldSoup=courseCards()[1]; register('hors'); oldSoup.click();");
  assert.deepEqual(other.read("state.fullCourse"),{hors:"🍳 야전 미식 전골"});
});

test("a sold or spoiled raw ingredient is not registered through an obsolete card", () => {
  const game=boot();
  game.run("addIngredientToBag('smoked_eel'); const stale=courseCards()[0]; sellItem(state.bag[0].uid); stale.click();");
  assert.deepEqual(game.read("state.fullCourse"),{});
  game.run("addIngredientToBag('smoked_eel'); const aboutToSpoil=courseCards()[0]; convertToSpoiled(state.bag[0]); aboutToSpoil.click();");
  assert.deepEqual(game.read("state.fullCourse"),{});
});

test("a different quality of the same recipe cannot fill another course, including after reload", () => {
  const game=boot();
  game.run("startRegion(2); firstCampsToStew(); register('hors'); startRegion(4); firstCampsToStew();");
  assert.deepEqual(game.read("state.bag.map(i=>i.name)"),["★★ 야전 미식 전골"]);
  const restored=boot(game.storage);
  restored.run("register('soup');");
  assert.deepEqual(restored.read("[state.fullCourse,[...state.discoveredDishes]]"),[{hors:"🍳 야전 미식 전골"},["야전 미식 전골"]]);
});

test("older duplicate registrations keep their earned bonuses in the existing save format", () => {
  const storage=new Map([["gourmet_rogue_course_v5",JSON.stringify({
    hors:"🍳 야전 미식 전골",soup:"🍳 야전 미식 전골",meat:"🍳 고압 혈류 카르파초",main:"🍳 고압 혈류 카르파초"
  })]]);
  const game=boot(storage);
  assert.deepEqual(game.read("[getCourseFilledCount(),state.party[0].atk,state.freeRerollAvailable]"),[4,28,true]);
  game.run("el.btnShopReroll.click();");
  assert.deepEqual(game.read("[state.gold,state.freeRerollAvailable]"),[15,false]);
  assert.equal(Object.keys(JSON.parse(storage.get("gourmet_rogue_course_v5"))).length,4);
});

test("all eight courses can still be registered with eight distinct foods and set tiers remain unchanged", () => {
  const game=boot();
  game.run(`startRegion(2); firstCampsToStew(); register('soup'); startRegion(2);
    for (const [raw,slot] of [["smoked_eel","hors"],["salt_scallop","fish"],["aged_loin","meat"],
        ["prism_roe","main"],["frost_nerve","salad"],["onsen_yolk","dessert"],["glow_liver","drink"]]) {
      addIngredientToBag(raw); register(slot);
    }
    const unique=Object.values(state.fullCourse);
    el.btnReset.click(); addIngredientToBag("salt_scallop");
  `);
  assert.equal(game.run("new Set(unique).size"),8);
  assert.deepEqual(game.read("[getCourseFilledCount(),state.party[0].maxHp,state.party[0].spd,state.party[0].atk,state.freeRerollAvailable,state.bag[0].freshness]"),
    [8,244,1.21,28,true,4]);
});
