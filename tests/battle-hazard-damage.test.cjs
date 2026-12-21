const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const vm = require("node:vm");

const root = process.env.MISIC_GAME_ROOT || path.resolve(__dirname, "..");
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
  const fire = (ms) => {
    const entry=[...timers].find(([,t])=>t.delay===ms);
    if(!entry) throw Error("No timer "+ms);
    timers.delete(entry[0]);entry[1].fn();
  };
  Object.assign(ctx,{ testSettle:()=>fire(750), testAuto:()=>[...timers].some(([,t])=>t.delay===350) && (fire(350),true) });
  run(String.raw`
    function setSeed(seed) {
      Math.random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
    }
    function camp(floor,biome) {
      state.biomeId=biome; state.visitedEvents.add(floor); state.biomeTransitionDone.add(floor);
      enterPrepStage(floor);
    }
    function initialize(zone,seed){
      setSeed(seed);
      const rng=Math.random,index=Object.keys(BIOMES).indexOf(zone);
      let first=true;
      Math.random=()=>first?(first=false,(index+.2)/Object.keys(BIOMES).length):rng();
      startNewRun();
      if(state.biomeId!==zone)throw Error("unexpected region");
      for(let f=2;f<=12;f++)state.visitedEvents.add(f);
      state.biomeTransitionDone.add(11);
    }
  `);
  return { run, storage, elements, fire, result: (expression) => JSON.parse(run("JSON.stringify(("+expression+"))")) };
}

const weatherControlSource = "\nfunction visibleWeather(){\n  return {note:el.hazardDamageNote.textContent,hidden:el.hazardDamageNote.classList.contains(\"hidden\"),stats:state.battleHazardStats};\n}\nfunction control(zone,floor=10,count=1){\n initialize(zone,19713);\n camp(floor,zone);\n if(count===2){\n  state.party.push(instantiateHunter(\"kain\",0,1));\n }\n el.btnStartBattle.click();\n for(const u of [...state.party,...state.enemies])u.atb=0;\n return state;\n}\nfunction pulse(){\n  state.biomeTickClock=getBiomeTrait().hazardInterval;\n  for(const u of [...state.party,...state.enemies])u.atb=0;\n  stepCombat(1/30);\n}\nfunction setLife(u,h,m){u.hp=h;u.maxHp=m;}\n";
function weatherGame(){
 const game=boot();
 game.run(weatherControlSource);
 return game;
}
test("actual 10F burn clips overkill on both sides and records only terrain KOs",()=>{
 assert.ok(html.split('<details id="dps-panel"')[1].split("</details>")[0].includes('id="hazard-damage-note"'));
 const g=weatherGame();
 const x=g.result(`(() => {
  control("magmariver",10,2);
  setLife(state.party[0],1,100);setLife(state.party[1],50,100);
  state.enemies=state.enemies.slice(0,2);
  setLife(state.enemies[0],2,100);setLife(state.enemies[1],40,200);
  pulse();
  return {note:visibleWeather(),hp:state.party.map(p=>p.hp),op:state.enemies.map(e=>e.hp)};
 })()`);
 assert.deepEqual(x.note.stats,{floor:10,kind:"burn",pulses:1,partyHp:4,enemyHp:8,partyKOs:1,enemyKOs:1,immunePulses:0});
 assert.deepEqual(x.hp,[0,47]);assert.deepEqual(x.op,[0,34]);assert.equal(x.note.hidden,false);
 assert.match(x.note.note,/10F 🔥 화상 실제 피해: 아군 4HP \/ 적 8HP/);
 assert.match(x.note.note,/쓰러짐 아군 1 \/ 적 1/);
});
test("poison immunity counts triggers, not pretend healing or incoming HP",()=>{
 const g=weatherGame();
 const x=g.result(`(() => {
  control("sulfurbadlands",10);
  const p=state.party[0];setLife(p,1,100);
  addOrStackPassive(p,{id:"antibody",label:"독항체"});
  state.enemies=state.enemies.slice(0,2);
  setLife(state.enemies[0],4,100);setLife(state.enemies[1],20,300);
  pulse();
  return {v:visibleWeather(),p:p.hp};
 })()`);
 assert.equal(x.p,1);assert.equal(x.v.stats.enemyHp,8);assert.equal(x.v.stats.partyHp,0);assert.equal(x.v.stats.immunePulses,1);
 assert.match(x.v.note,/독면역 1회/);assert.doesNotMatch(x.v.note,/쓰러짐/);
});
test("two real boss waves share one floor tally and keep original wave advancement",()=>{
 const g=weatherGame();
 const x=g.result(`(() => {
  control("magmariver",10);
  setLife(state.party[0],200,200);
  state.enemies.forEach(e=>setLife(e,1,150));
  pulse();
  const before=JSON.parse(JSON.stringify(visibleWeather()));
  stepCombat(1/30);
  const alive=state.enemies.filter(e=>e.isBoss&&e.hp>0).length;
  pulse();
  return {before,after:visibleWeather(),wave:state.subWave,alive};
 })()`);
 assert.equal(x.wave,2);assert.equal(x.alive,1);
 assert.equal(x.before.stats.pulses,1);assert.equal(x.before.stats.enemyKOs,3);
 assert.equal(x.after.stats.floor,10);assert.equal(x.after.stats.pulses,2);
 assert.equal(x.after.stats.partyHp,12);assert.ok(x.after.stats.enemyHp>x.before.stats.enemyHp);
});
test("ordinary health loss or a direct attack does not create a terrain row",()=>{
 const g=weatherGame();
 const x=g.result(`(() => {
  control("sulfurbadlands",9);
  const first=visibleWeather();
  const p=state.party[0],e=state.enemies[0];e.x=p.x+10;e.y=p.y;
  enemyAct(e);
  return {first,next:visibleWeather(),p:p.hp,m:p.maxHp};
 })()`);
 assert.ok(x.p<x.m);assert.equal(x.first.hidden,true);assert.equal(x.next.hidden,true);
 assert.equal(x.next.stats.pulses,0);assert.equal(x.next.stats.partyHp,0);
});
test("last weather floor is visible in camp; a new nonhazard fight clears it",()=>{
 const g=weatherGame();
 const x=g.result(`(() => {
  control("magmariver",7);
  pulse();
  state.visitedEvents.add(8);
  state.enemies.forEach(e=>e.hp=0);stepCombat(1/30);
  testSettle();
  const rested=visibleWeather(),at=state.stage;
  camp(8,"saltflats");el.btnStartBattle.click();
  return {rested,started:visibleWeather(),at};
 })()`);
 assert.equal(x.at,8);assert.match(x.rested.note,/7F 🔥 화상/);assert.equal(x.rested.hidden,false);
 assert.deepEqual(x.started,{note:"",hidden:true,stats:null});
});
test("regardless of previous meter, a fresh run clears it and no save data field is added",()=>{
 const g=weatherGame();
 const x=g.result(`(() => {
  control("magmariver",10);
  pulse();
  saveRunState();
  const previous=localStorage.getItem(STORAGE_RUN_KEY);
  startNewRun();
  return {previous:JSON.parse(previous),now:visibleWeather()};
 })()`);
 assert.ok(x.previous.party.length);assert.ok(!("battleHazardStats" in x.previous));
 assert.deepEqual(x.now,{note:"",hidden:true,stats:null});
});
test("fatal final pulse is shown immediately even with no enemy or hunter action afterward",()=>{
 const g=weatherGame();
 const x=g.result(`(() => {
  control("magmariver",10);
  setLife(state.party[0],1,120);
  pulse();
  return {phase:state.phase,v:visibleWeather()};
 })()`);
 assert.equal(x.phase,"ended");assert.equal(x.v.stats.partyHp,1);assert.equal(x.v.stats.partyKOs,1);assert.equal(x.v.hidden,false);
});
