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
  `);
  return { run, storage };
}

const KEY="gourmet_rogue_run_v6";
const snap=(g,expr)=>JSON.parse(g.run("JSON.stringify("+expr+")"));
function pickTwo(g) {
  return g.run(`{
    switchTab("fullcourse");
    const register=(id)=>{el.courseGrid.children[FULL_COURSE_SLOTS.findIndex(x=>x.id===id)].click()};
    register("hors"); register("fish");
    if(!state.fullCourse.hors || !state.fullCourse.fish) throw Error("native food course missing");
    getCourseFilledCount();
  }`);
}
function attack(g) {
  return snap(g,"state.party.map(p=>({id:p.id,atk:p.atk,foodAtk:p.foodAtk,hp:p.hp,maxHp:p.maxHp,spd:p.spd}))");
}
function battle(g,seed,doSettle=true) {
  const outcome=snap(g,`(()=>{
    setSeed(${seed}); beginBattle();
    const opening=state.party.map(p=>[p.id,p.atk,p.foodAtk,p.hp]);
    let steps=0;
    while(state.phase==="battle"&&steps++<5400) {
      stepCombat(1/30);
      if(canvas.width!==1060||canvas.height!==340||![...state.party,...state.enemies].every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)))throw Error("invalid arena geometry");
      state.hitSparks.length=0;state.projectiles.length=0;state.floatTexts.length=0;state.slashEffects.length=0;
    }
    return {opening,phase:state.phase,steps,party:state.party.map(p=>[p.id,p.hp]),drops:state.groundDrops.filter(d=>!d.collected).map(d=>[d.ingId,d.isPrime])};
  })()`);
  if(doSettle&&outcome.phase==="transition")g.run("Math.random=()=>.9; testSettle()");
  return outcome;
}
function fromNativeDrops(g,seed) {
  g.run('startInBiome("saltflats")');
  const first=battle(g,seed);
  const hasPair=g.run('state.bag.some(x=>x.baseId==="salt_scallop") && state.bag.some(x=>x.baseId==="smoked_eel")');
  if(first.phase!=="transition"||!hasPair)return null;
  return first;
}
function feedNative(g,onlyOne=false) {
  g.run(`for(const id of ${onlyOne ? '["salt_scallop"]' : '["salt_scallop","smoked_eel"]'}){
    const first=state.bag.find(i=>i.baseId===id&&!i.isSpoiled&&!i.isDish);
    if(first)feedMember("bardo",first.uid);
  }`);
}
function route(g,seed,unlock=true,strategy="feed",through=4) {
  const hashes=(step)=>Math.imul(seed^step,2654435761)>>>0;
  const first=fromNativeDrops(g,hashes(1));
  if(!first)return null;
  if(unlock)pickTwo(g);
  const history={1:first};
  for(let floor=2;floor<=through;floor++){
    if(strategy==="support"){
      // Recruit only when the current game has accumulated 25G and actually offers Serin.
      if(g.run("state.gold>=25 && state.party.length===1"))g.run('choose("serin")');
    }
    if(strategy!=="noFood")feedNative(g,strategy==="oneFood");
    const won=battle(g,hashes(floor));
    history[floor]=won;
    if(won.phase!=="transition")break;
  }
  return history;
}
module.exports={boot,attack,battle,route,pickTwo,fromNativeDrops,feedNative};

function actualCandidate(g) {
  for(let i=1;i<=16;i++) {
    const seed=Math.imul(i,1597334677)>>>0, f1=Math.imul(seed^1,2654435761)>>>0;
    if(fromNativeDrops(g,f1))return seed;
  }
  throw Error("no suitable real native drops");
}
function saved(g) { return boot(new Map(g.storage)); }
if(require.main===module){
 test("actual early drops register two distinct foods and add exactly Bardo base +4 on the next battle",()=>{
  const g=boot(), seed=actualCandidate(g);
  assert.equal(g.run("state.stage"),2);
  assert.equal(attack(g)[0].atk,24);
  pickTwo(g);
  assert.equal(attack(g)[0].atk,24);
  feedNative(g);
  const fed=attack(g)[0];
  const r=battle(g,seed);
  assert.deepEqual(r.opening[0].slice(0,3),["bardo",fed.atk+4,fed.foodAtk]);
  const next=battle(g,seed^917);
  assert.deepEqual(next.opening[0].slice(0,3),["bardo",fed.atk+4,fed.foodAtk]);
 });
 test("the first-unlock switch never modifies a live attack mid-battle",()=>{
  const g=boot(),seed=actualCandidate(g);
  g.run(`setSeed(${seed});beginBattle()`);
  const before=attack(g)[0];
  pickTwo(g);
  assert.deepEqual(attack(g)[0],before);
  g.run("let ticks=0; while(state.phase==='battle'&&ticks++<5400){stepCombat(1/30);state.hitSparks.length=0;state.projectiles.length=0;state.floatTexts.length=0;state.slashEffects.length=0;}");
  assert.equal(g.run("state.phase"),"transition");
  g.run("Math.random=()=>.9;testSettle()");
  assert.deepEqual(battle(g,seed^123).opening[0].slice(0,3),["bardo",28,0]);
 });
 test("a new hunter hired after unlock starts boosted, as before, without a second bonus",()=>{
  const g=boot(),seed=actualCandidate(g);
  pickTwo(g);
  g.run('state.gold=25; state.shopCandidates=["serin","mina","kain"]');
  assert.equal(g.run('choose("serin")'),true);
  assert.equal(attack(g)[1].atk,20); // 17 base, rounded 19.55.
  assert.deepEqual(battle(g,seed).opening.map(x=>x.slice(0,3)),[["bardo",28,0],["serin",20,0]]);
 });
 test("reloading before and after application never adds another +4",()=>{
  const g=boot(),seed=actualCandidate(g);
  pickTwo(g);
  const before=saved(g);
  assert.equal(attack(before)[0].atk,24);
  assert.equal(battle(before,seed).opening[0][1],28);
  const after=saved(before);
  assert.equal(attack(after)[0].atk,28);
  assert.equal(battle(after,seed^401).opening[0][1],28);
 });
 test("legacy saves with unknown eligibility are safe in both directions",()=>{
  const g=boot(),seed=actualCandidate(g);
  pickTwo(g);
  for(const expected of [24,28]){
   const s=new Map(g.storage), item=JSON.parse(s.get(KEY));
   item.party[0].atk=expected; delete item.party[0].courseAtkApplied;
   s.set(KEY,JSON.stringify(item));
   assert.equal(battle(boot(s),seed).opening[0][1],expected);
  }
 });
 test("no two-set means no grant; an already-active eight-set keeps HP, SPD and attack",()=>{
  const g=boot(),seed=actualCandidate(g);
  assert.equal(battle(g,seed).opening[0][1],24);
  g.run('state.fullCourse=Object.fromEntries(FULL_COURSE_SLOTS.map(x=>[x.id,"fixture"])); startInBiome("saltflats")');
  assert.deepEqual(attack(g)[0],{id:"bardo",atk:28,foodAtk:0,hp:244,maxHp:244,spd:1.21});
  assert.equal(battle(g,seed).opening[0][1],28);
 });
}
