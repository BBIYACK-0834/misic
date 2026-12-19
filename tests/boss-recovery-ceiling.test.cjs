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
  const fire = (ms) => {
    const entry=[...timers].find(([,t])=>t.delay===ms);
    if(!entry) throw Error("No timer "+ms);
    timers.delete(entry[0]);entry[1].fn();
  };
  Object.assign(ctx,{ testSettle:()=>fire(750) });
  run(`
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
    function shopAction(id,action="buy"){
      switchTab("shop");
      const index=state.shopCandidates.indexOf(id);
      if(index<0)return false;
      el.shopCards.children[index].querySelector(".shop-"+action+"-btn").click();
      return true;
    }
    function nativeFeed(id,uid){
      state.selectedBagUid=uid;
      switchTab("bag");
      const idx=state.party.findIndex(p=>p.id===id);
      const buttons=document.getElementById("detail-feed-btns").children;
      buttons[buttons.length-state.party.length+idx].click();
    }
    function settleNow(){
      testSettle();state.groundDrops=state.groundDrops.filter(p=>!p.collected);
    }
    function stagedVictory(floor=10,zone="caldera"){
      camp(floor,zone);state.visitedEvents.add(floor+1);state.biomeTransitionDone.add(floor+1);
      el.btnStartBattle.click();
      state.subWave=state.maxSubWaves;
      state.enemies.forEach(e=>{e.hp=0});
      stepCombat(1/30);
      if(state.phase!=="transition")throw Error("fixture did not settle");
      return {phase:state.phase,floor:state.stage,hp:state.party[0].hp,maxHp:state.party[0].maxHp};
    }
    function transitionSave(){
      camp(10,"caldera");const x=gain("onsen_yolk");
      state.party[0].hp=80;
      const before=stagedVictory(10);
      nativeFeed("bardo",x.uid);
      const saved=JSON.parse(localStorage.getItem(STORAGE_RUN_KEY));
      return {
        before,
        sameFloor:[saved.stage,saved.gold,saved.party[0].hp,saved.party[0].maxHp,saved.party[0].eaten],
        replay:(loadRunState(),[state.stage,state.party[0].hp,state.party[0].maxHp]),
      };
    }
    function cookedBeforeSettle(){
      camp(10,"caldera");
      const a=gain("onsen_yolk"),b=gain("salt_scallop");
      state.party[0].hp=185;
      stagedVictory();
      addToPot(a.uid);addToPot(b.uid);el.btnCookNow.click();
      const meal=state.bag.find(x=>x.uid===state.selectedBagUid);
      nativeFeed("bardo",meal.uid);
      const p=state.party[0], before=[p.hp,p.maxHp];
      settleNow();
      return {name:meal.baseDishName,before,after:[p.hp,p.maxHp]};
    }
    function finalClassic(){
      camp(200,"caldera");state.party[0].hp=12;
      el.btnStartBattle.click();
      state.subWave=state.maxSubWaves;
      state.enemies.forEach(e=>{e.hp=0});
      stepCombat(1/30);
      return [state.phase,state.stage,state.party[0].hp,state.discoveredDishes.has("결정수 보석육"),localStorage.getItem(STORAGE_RUN_KEY)===undefined];
    }
    function laterRecruit(){
      camp(10,"caldera");
      const raw=gain("onsen_yolk");
      state.party[0].hp=80;
      stagedVictory();
      state.gold=25;state.shopCandidates=["bram"];shopAction("bram");
      nativeFeed("bram",raw.uid);
      const p=state.party.at(-1),before=[p.hp,p.maxHp];
      settleNow();
      return {before,after:[p.hp,p.maxHp],id:p.id};
    }
    function lastChanceFood(floor=10) {
      camp(floor,"caldera");const raw=gain("onsen_yolk");
      Math.random=()=>.99;decayIngredientFreshness();
      if(raw.freshness!==1)throw Error("expected real near-expiry food");
      const before=stagedVictory(floor);
      nativeFeed("bardo",raw.uid);
      settleNow();
      const p=state.party[0];
      return {before,after:[p.hp,p.maxHp,p.eaten,p.fullness],bag:state.bag.map(x=>[x.baseId,x.freshness,!!x.isSpoiled])};
    }
    function exactPrep(options={}) {
      const {early=false,ev=null,floor=10,zone="caldera"}=options;
      const x=gain("onsen_yolk");
      state.party[0].hp=80;
      const before=stagedVictory(floor,zone);
      if(early)nativeFeed("bardo",x.uid);
      settleNow();
      const campHp=state.party[0].hp;
      if(ev==="tomb"){
        // Real event choice: draw tomb (index 2), then force the failed option.
        Math.random=()=>.65;openSurvivalEvent(state.stage);
        Math.random=()=>.99;el.eventChoices.children[0].click();
        el.btnEventContinue.click();
      }
      const beforeMeal=state.party[0].hp;
      if(!early)nativeFeed("bardo",x.uid);
      const p=state.party[0];
      return {before,campHp,beforeMeal,after:[p.hp,p.maxHp,p.fullness,p.eaten],zone:state.biomeId,stage:state.stage,text:el.logTicker.textContent};
    }
  `);
  const result=(code)=>JSON.parse(run(`JSON.stringify(${code})`));
  return {result,run};
}

test("boss cap removes only the food-triggered extra automatic health, not the actual meal", () => {
  const early=boot().result('exactPrep({early:true})');
  const late=boot().result('exactPrep()');
  assert.deepEqual(early.after,[195,257,0,1]);
  assert.deepEqual(late.after,[195,257,1,1]);
  assert.match(early.text,/격파 시 최대 HP 기준/);
});

test("ordinary settlement, age and the last chance to eat before expiry remain available", () => {
  const r=boot().result('lastChanceFood()');
  const normal=boot().result('lastChanceFood(9)');
  assert.deepEqual(r.after,[195,257,1,0]);
  assert.deepEqual(r.bag,[]);
  assert.deepEqual(normal.bag,[]);
  assert.deepEqual(normal.after,[195,257,1,0]);
  const ordinaryNoWindow=boot().result('exactPrep({floor:9})');
  assert.deepEqual(ordinaryNoWindow.after,[80,257,1,1]);
});

test("food recovery during settlement stays intact, including points above the automatic cap", () => {
  const r=boot().result('cookedBeforeSettle()');
  assert.equal(r.name,"온천수 수란 탕");
  assert.deepEqual(r.before,[229,229]);
  assert.deepEqual(r.after,r.before);
});

test("next-floor event damage applies after the capped boss recovery and can't be erased", () => {
  const r=boot().result('exactPrep({early:true,ev:"tomb"})');
  assert.equal(r.campHp,195);
  assert.equal(r.beforeMeal,131);
  assert.deepEqual(r.after,[131,257,0,1]);
});

test("actual pre-settlement food save and new VM load preserve the old same-floor HP", () => {
  const storage=new Map();
  const g=boot(storage);
  const saving=g.result('transitionSave()');
  assert.deepEqual(saving.sameFloor,[10,23,80,257,1]);
  const reloaded=boot(storage).result('[state.stage,state.phase,state.party[0].hp,state.party[0].maxHp,state.party[0].eaten]');
  assert.deepEqual(reloaded,[10,"prep",80,257,1]);
});

test("Classic 200F win keeps the existing terminal trophy and removes the active save", () => {
  assert.deepEqual(boot().result('finalClassic()'),["ended",200,12,true,true]);
});

test("a newly paid hunter during settlement retains the existing health policy", () => {
  assert.deepEqual(boot().result('laterRecruit()'),{before:[170,234],after:[234,234],id:"bram"});
});

test("no meal in settlement still fully heals, and no healing is granted between waves", () => {
  const a=boot().result(`(() => {
    camp(10,"caldera");state.party[0].hp=80;el.btnStartBattle.click();
    state.enemies.forEach(e=>e.hp=0);stepCombat(1/30);
    const mid=[state.subWave,state.party[0].hp];
    state.enemies.forEach(e=>e.hp=0);stepCombat(1/30);
    const waiting=state.party[0].hp;
    settleNow();
    return [mid,waiting,state.stage,state.party[0].hp,state.party[0].maxHp];
  })()`);
  assert.deepEqual(a,[[2,80],80,11,195,195]);
});

module.exports={boot};
