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
    function shopAction(id,action="buy"){
      switchTab("shop");
      const index=state.shopCandidates.indexOf(id);
      if(index<0)return false;
      el.shopCards.children[index].querySelector(".shop-"+action+"-btn").click();
      return true;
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

const extra = "function rig(desired=\"battle\",before=0,next=\"kain\",dead=false){\n initialize(\"saltflats\",7782);camp(3,\"saltflats\");\n serve(\"bardo\",\"ember_husk\");serve(\"bardo\",\"ember_husk\");\n camp(4,\"saltflats\");serve(\"bardo\",\"ember_husk\");\n state.gold=55;state.shopCandidates=[next];\n if(desired===\"battle\" || desired===\"transition\")el.btnStartBattle.click();\n if(desired===\"transition\")state.phase=\"transition\";\n const old=state.party[0];\n old.atb=before;old.hp=dead?0:17;\n old.x+=250;\n if(!shopAction(next,\"inherit\"))throw Error(\"no shop button\");\n el.inheritList.children[0].click();\n const newH=state.party[0];\n return [{\n   atb:newH.atb,id:newH.id,hp:newH.hp,max:newH.maxHp,oldHp:old.hp,\n   gold:state.gold,before:old.atb,x:newH.x,gx:cellToPos(newH.gridCol,newH.gridRow).x,\n   legacy:hasPassive(newH,\"leg_crit\"),mode:state.phase,note:el.inheritGaugeNote?.textContent\n },newH];\n}\nfunction firstAction(atb){\n const [log,p]=rig(\"battle\",atb);\n state.enemies=state.enemies.slice(0,1);\n const e=state.enemies[0];\n e.x=p.x+200;e.y=p.y;e.atb=0;e.attackRange=355;e.atk=3;\n let i=0;\n while(i++<80&&p.hitCount===0)stepCombat(1/30);\n return {wait:i-1,body:log,hit:p.hitCount};\n}\n";
function game(){
 const h=boot();
 h.run(extra);
 return h;
}
const note="전투 중 교체 직후 행동 게이지: 60/100 (전임자 게이지는 이어받지 않음)";
test("both low and high active donor charge show the same actual successor 60",()=>{
 const h=game();
 for(const old of [0,26.5,72,92]){
   const x=h.result(`rig("battle",${old})[0]`);
   assert.equal(x.note,note);
   assert.equal(x.atb,60);
   assert.equal(x.before,old);
   assert.equal(x.x,x.gx);
   assert.equal(x.hp,x.max);assert.equal(x.gold,35);
 }
});
test("note refers to an active exchange, not the next normal combat's startup",()=>{
 const h=game();
 const x=h.result(`(() => {
   const [r,p]=rig("prep",92);
   el.btnStartBattle.click();
   return {r,atb:p.atb};
 })()`);
 assert.equal(x.r.note,note);assert.equal(x.r.atb,60);
 assert.ok(x.atb>=65&&x.atb<80);
});
test("one contextual note sits inside the inheritance modal, not on each candidate",()=>{
 const m=html.split('<div id="inherit-modal"')[1].split('id="btn-cancel-inherit"')[0];
 assert.equal(m.split('id="inherit-gauge-note"').length,2);
 assert.ok(m.indexOf('id="inherit-gauge-note"')<m.indexOf('id="inherit-list"'));
});
test("opening the modal changes neither gold, donor action gauge, nor the next random roll",()=>{
 const h=game();
 const x=h.result(`(() => {
   initialize("saltflats",41421);
   camp(7,"saltflats");
   state.gold=40;state.shopCandidates=["kain"];
   const p=state.party[0];p.eaten=3;
   el.btnStartBattle.click();p.atb=86;
   setSeed(981289);const predict=Math.random();setSeed(981289);
   shopAction("kain","inherit");
   return {expected:predict,observed:Math.random(),money:state.gold,donor:p.atb,note:el.inheritGaugeNote.textContent};
 })()`);
 assert.equal(x.expected,x.observed);assert.equal(x.money,40);assert.equal(x.donor,86);assert.equal(x.note,note);
});
test("first actual action timing is identical even if the donor's 0 or 95 gauge differs",()=>{
 const fast=game().result("firstAction(95)"),slow=game().result("firstAction(0)");
 assert.equal(fast.hit,1);assert.equal(slow.hit,1);
 assert.equal(fast.wait,19);assert.equal(slow.wait,19);
 assert.equal(fast.body.hp,slow.body.hp);assert.equal(fast.body.x,slow.body.x);
});
test("no new gauge field exists in a save, and ordinary active recruits keep their 60",()=>{
 const h=game();
 const x=h.result(`(() => {
   initialize("saltflats",7);camp(4,"saltflats");state.gold=55;
   state.shopCandidates=["kain"];el.btnStartBattle.click();shopAction("kain");
   const p=state.party.at(-1),save=JSON.parse(localStorage.getItem(STORAGE_RUN_KEY));
   return [p.atb,p.id,save.party.at(-1).atb,Object.keys(save).some(x=>x.toLowerCase().includes("gauge"))];
 })()`);
 assert.deepEqual(x,[60,"kain",60,false]);
});
