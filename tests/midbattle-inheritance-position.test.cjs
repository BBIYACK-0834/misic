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
    function openOffer(id) {
      switchTab("shop");
      const i=state.shopCandidates.indexOf(id);
      if(i<0)throw Error("offer must be in the actual shop");
      el.shopCards.children[i].querySelector(".shop-inherit-btn").click();
      if(el.inheritModal.classList.contains("hidden"))throw Error("expected modal");
      return el.inheritList.children[0];
    }
    function snapshot() {
      return {floor:state.stage,wave:state.subWave,phase:state.phase,gold:state.gold,
        party:state.party.map(p=>({id:p.id,x:p.x,y:p.y,gridCol:p.gridCol,gridRow:p.gridRow,
          hp:p.hp,maxHp:p.maxHp,atk:p.atk,def:p.def,spd:p.spd,atb:p.atb,eaten:p.eaten,
          hitCount:p.hitCount,legacy:p.passives.map(x=>x.id)}))};
    }
    function tick() {
      stepCombat(1/30);
      if(canvas.width!==1060||canvas.height!==340||![...state.party,...state.enemies].every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)))throw Error("bad arena");
      state.hitSparks.length=0;state.projectiles.length=0;state.floatTexts.length=0;state.slashEffects.length=0;
    }
    function prepareNaturalF3() {
      Math.random=()=>0;startNewRun();
      if(fight(2654435761).phase!=="transition")throw Error("expected actual F1 clear");
      settle();feedAll("bardo");
      if(fight(197155665).phase!=="transition")throw Error("expected actual F2 clear");
      settle(.05);
      if(!el.eventTitle.textContent.includes("도굴단 습격"))throw Error("F3 Raider needed");
      const oldFood=state.bag[0]?.uid;
      const oldFood2=state.bag[1]?.uid ?? oldFood;
      if(!oldFood)throw Error("expected actual F2 food");
      const draws=[.1,.9,.9];
      Math.random=()=>draws.shift()??.9;
      el.eventChoices.children[1].click();
      dismiss();
      if(!choose("serin"))throw Error("need 25G Serin");
      feedMember("bardo",oldFood);
      feedMember("bardo",oldFood2);
      if(state.party[0].eaten!==3||state.gold!==29)throw Error("expected legal 3 meals and 29G");
    }
    function runWithHandoff(seed, target="mina", targetX=610, floor=3, wave=1, waitTicks=0) {
      prepareNaturalF3();
      if(floor>3){
        Math.random=()=>.9;
        camp(floor,"saltflats");
        // Retain the authentic F3-fed donor, but control later progression and initial health.
        state.party.forEach(p=>p.hp=p.maxHp);
      }
      setSeed(seed);
      beginBattle();
      let beforeTicks=0;
      while(state.phase==="battle" && state.party[0].hp>0 &&
          (state.subWave<wave||state.party[0].x<targetX) && beforeTicks++<5400)tick();
      if(state.phase!=="battle"||state.party[0].hp<=0||state.subWave!==wave||state.party[0].x<targetX)
        return {skip:true,phase:state.phase,beforeTicks,wave:state.subWave};
      const offered=state.shopCandidates.includes(target) ? target : null;
      if(!offered)return {skip:true,reason:"target not selected",offers:[...state.shopCandidates]};
      const atOpen=snapshot(),card=openOffer(offered);
      for(let i=0;i<waitTicks;i++)tick();
      if(state.phase!=="battle"||state.party[0].hp<=0)return {skip:true,reason:"donor did not survive dialog"};
      const before=snapshot();
      const foesBefore=state.enemies.filter(e=>e.hp>0).map(e=>[e.id,e.x,e.y,e.attackRange,e.hp]);
      card.click();
      const after=snapshot();
      const heir=state.party[0];
      let ticks=0,firstAttack=null,firstDamage=null,firstPhase=null;
      while(state.phase==="battle"&&ticks<3600){
        const lastHP=heir.hp;
        tick();ticks++;
        if(firstAttack===null && heir.hitCount>0)firstAttack=ticks;
        if(firstDamage===null && heir.hp<lastHP)firstDamage=ticks;
        if(firstPhase===null && state.subWave!==before.wave)firstPhase=ticks;
      }
      return {atOpen,before,after,foesBefore,beforeTicks,ticks,firstAttack,firstDamage,firstPhase,end:snapshot()};
    }
  `);
  return {run,storage,read:(expr)=>JSON.parse(run("JSON.stringify("+expr+")"))};
}
module.exports={boot};
if (require.main === module) {
  const natural = (booted, recipient) =>
    booted.read(`runWithHandoff(1013904223,"${recipient}",675,3,1,4)`);
  test("after genuine F1–2 food and a F3 event, a melee heir arrives where the donor was at click", () => {
    const r = natural(boot(), "mina");
    assert.notEqual(r.atOpen.party[0].x, r.before.party[0].x, "combat advances while the offer is open");
    assert.ok(r.before.party[0].x > 690);
    assert.deepEqual([r.before.party[0].id,r.before.party[0].eaten,r.before.gold],["bardo",3,29]);
    assert.deepEqual([r.after.party[0].x,r.after.party[0].y],[r.before.party[0].x,r.before.party[0].y]);
    assert.deepEqual([r.after.party[0].gridCol,r.after.party[0].gridRow],[1,1]);
    assert.deepEqual([r.after.party[0].id,r.after.party[0].hp,r.after.party[0].maxHp,r.after.gold],["mina",147,147,9]);
    assert.deepEqual([r.after.party[0].atb,r.after.party[0].eaten,r.after.party[0].legacy],[60,0,["leg_crit"]]);
    assert.deepEqual(r.after.party[1],r.before.party[1]);
    assert.deepEqual([r.firstDamage,r.firstAttack,r.end.phase],[3,21,"transition"]);
  });

  test("a ranged heir keeps the live position but does not gain immunity or a speed/HP change", () => {
    const r = natural(boot(), "kain");
    assert.deepEqual([r.after.party[0].x,r.after.party[0].y],[r.before.party[0].x,r.before.party[0].y]);
    assert.deepEqual([r.after.party[0].id,r.after.party[0].hp,r.after.party[0].atb],["kain",125,60]);
    assert.deepEqual([r.firstDamage,r.firstAttack,r.end.phase],[3,19,"transition"]);
    assert.deepEqual(r.end.party.map(p=>p.hp),[115,115]);
  });

  test("the current position applies in boss reinforcement as well without changing the stage or wave", () => {
    const r=boot().read('runWithHandoff(1013904223,"mina",675,10,2,4)');
    assert.deepEqual([r.before.wave,r.after.wave,r.after.floor,r.after.phase],[2,2,10,"battle"]);
    assert.ok(r.foesBefore.some(([id])=>id==="boss-10-2"));
    assert.deepEqual([r.after.party[0].x,r.after.party[0].y],[r.before.party[0].x,r.before.party[0].y]);
    assert.deepEqual([r.firstDamage,r.firstAttack],[14,31]);
  });

  test("inheritance still uses the selected formation slot in prep", () => {
    const r=boot().read(`(()=>{
      prepareNaturalF3();
      selectFormationCell(1,1);selectFormationCell(0,2);
      openOffer("mina").click();return snapshot();
    })()`);
    assert.deepEqual([r.phase,r.party[0].gridCol,r.party[0].gridRow,r.party[0].x,r.party[0].y,r.gold],
      ["prep",0,2,125,286,9]);
  });

  test("after a live inheritance, the original prep slot is still used on the next floor", () => {
    const r=boot().read(`(()=>{
      const result=runWithHandoff(1013904223,"mina",675,3,1,4);
      if(result.end.phase!=="transition")throw Error("expected F3 victory");
      settle();return snapshot();
    })()`);
    assert.deepEqual([r.floor,r.phase,r.party[0].id,r.party[0].gridCol,r.party[0].gridRow,r.party[0].x,r.party[0].y],
      [4,"prep","mina",1,1,265,240]);
  });
}
