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
    function gain(id,prime=false){
      spawnGroundDrop(id,620,235,prime);
      collectDrop(state.groundDrops.at(-1));
      const loot=state.bag.findLast(x=>x.baseId===id&&!x.isSpoiled&&!!x.isPrime===prime);
      if(!loot)throw Error("no usable loot "+id);
      return loot;
    }
    function serve(id,food,prime=false){
      const x=gain(food,prime);
      feedMember(id,x.uid);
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

const body = "function bossFixture(floor=10) {\n initialize(\"saltflats\",7719);\n camp(floor,\"saltflats\");\n for(const [i,id] of [\"arin\",\"bram\",\"kain\"].entries())state.party.push(instantiateHunter(id,0,i));\n return state.party;\n}\nfunction beginAndCross(){\n el.btnStartBattle.click();\n state.enemies.forEach(e=>e.hp=0);\n const before = state.party.map(p=>[p.id,p.hp,p.atb,p.eaten,p.fullness]);\n const bag=JSON.stringify(state.bag),g=state.gold,tries=state.cooksLeftThisStage,free=state.freeRerollAvailable;\n stepCombat(1/30);\n return {before,after:state.party.map(p=>[p.id,p.hp,p.atb,p.eaten,p.fullness]),bag,bagAfter:JSON.stringify(state.bag),g,gAfter:state.gold,tries,\n  triesAfter:state.cooksLeftThisStage,free,freeAfter:state.freeRerollAvailable,wave:state.subWave,text:el.logTicker.textContent};\n}\nfunction meal(){\n const a=gain(\"salt_scallop\"), b=gain(\"onsen_yolk\");\n addToPot(a.uid);addToPot(b.uid);el.btnCookNow.click();\n return state.bag.find(x=>x.uid===state.selectedBagUid&&x.isDish);\n}\n";
function game(){
 const h=boot();
 h.run(body);
 return h;
}
test("boss preparation explains that the two waves share cooking and fullness",()=>{
 const h=game();
 for(const f of [10,20,50,100,150,200]){
  const r=h.result(`(bossFixture(${f}),el.prepMsg.textContent)`);
  assert.match(r,new RegExp(f+"F 보스 2웨이브"));
  assert.match(r,/포만감과 조리 횟수 공유/);
  assert.match(r,/증원전에서 완성 요리를 먹이려면 위장 2칸을 비워/);
 }
});
test("ordinary preparation text and single wave remain unchanged",()=>{
 const h=game();
 const r=h.result('(bossFixture(9),[el.prepMsg.textContent,state.maxSubWaves])');
 assert.deepEqual(r,["🛠️ 9F 준비! 진형·요리·영입을 세팅하고 전투를 시작하세요!",1]);
});
test("regular battle message replaces the planning reminder when combat actually starts",()=>{
 const h=game();
 const r=h.result('(bossFixture(),el.btnStartBattle.click(),el.prepMsg.textContent)');
 assert.match(r,/10F 실시간 자동전투 진행 중/);
 assert.doesNotMatch(r,/조리 횟수 공유/);
});
test("wave change retains original fullness, cook allowance, HP, gold, and gauge",()=>{
 const h=game();
 const r=h.result(`(() => {
   const [p,a]=bossFixture();p.fullness=2;a.fullness=1;state.cooksLeftThisStage=0;
   return beginAndCross();
 })()`);
 assert.equal(r.wave,2);assert.deepEqual(r.before,r.after);
 assert.equal(r.tries,0);assert.equal(r.triesAfter,0);assert.equal(r.g,r.gAfter);
});
test("reserving zero fullness really permits a prepared recovery dish through the existing bag button",()=>{
 const h=game();
 const r=h.result(`(() => {
  const [p]=bossFixture();p.hp=55;const pre=el.prepMsg.textContent;
  const d=meal();beginAndCross();const r={pre,full:p.fullness,hp:p.hp};
  state.selectedBagUid=d.uid;renderBagTab();
  document.getElementById("detail-feed-btns").children[0].click();
  return {...r,newHp:p.hp,newFull:p.fullness,stillInBag:state.bag.some(t=>t.uid===d.uid),tries:state.cooksLeftThisStage};
 })()`);
 assert.match(r.pre,/완성 요리를 먹이려면/);
 assert.equal(r.full,0);assert.equal(r.newFull,2);assert.ok(r.newHp>r.hp);
 assert.equal(r.stillInBag,false);assert.equal(r.tries,0);
});
test("one raw before the boss still blocks a two-slot meal in the second wave",()=>{
 const h=game();
 const r=h.result(`(() => {
  const [p]=bossFixture();p.hp=55;const d=meal();
  serve("bardo","ember_husk");beginAndCross();
  const n=p.eaten;feedMember(p.id,d.uid);
  return [p.hp,p.fullness,p.eaten===n,state.bag.some(t=>t.uid===d.uid)];
 })()`);
 assert.deepEqual(r,[55,1,true,true]);
});
