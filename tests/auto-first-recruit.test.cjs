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
  Object.assign(ctx,{ testSettle:()=>fire(750),testAuto:()=>fire(350), hasAutoTimer:()=>[...timers.values()].some(t=>t.delay===350) });
  run(`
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
    function readParty(){
      return state.party.map(p=>[p.id,p.hp,p.maxHp,p.atk,p.def,p.spd,p.gridCol,p.gridRow,p.eaten,p.fullness,p.passives.map(x=>[x.id,x.stacks||1])]);
    }
    function shopAction(id,action="buy"){
      switchTab("shop");
      const index=state.shopCandidates.indexOf(id);
      if(index<0)return false;
      el.shopCards.children[index].querySelector(".shop-"+action+"-btn").click();
      return true;
    }
    function snapshot(){
      return {floor:state.stage,biome:state.biomeId,phase:state.phase,gold:state.gold,party:state.party.map(p=>[p.id,p.hp,p.maxHp,p.atk,p.def,p.spd,p.eaten,p.fullness]),
        currentBag:state.bag.map(p=>[p.baseId||p.baseDishName,p.qty,p.freshness,!!p.isPrime,!!p.isSpoiled,getSellPrice(p)])};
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
    function fights(seed,settle=true) {
      setSeed(seed);el.btnStartBattle.click();
      let ticks=0;
      let bonus=null;
      const old=onBattleVictory;
      onBattleVictory=()=>{
        const count=state.groundDrops.length;
        old();
        if(state.groundDrops.length>count){
          const d=state.groundDrops[count];
          bonus=[d.ingId,!!d.isPrime,d.x,d.y,d.vx,d.vy,d.groundY];
        }
      };
      while(state.phase==="battle"&&ticks++<8000){
        stepCombat(1/30);
        if(canvas.width!==1060||canvas.height!==340||![...state.party,...state.enemies].every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)))throw Error("invalid native arena");
        state.hitSparks.length=state.projectiles.length=state.slashEffects.length=state.floatTexts.length=0;
      }
      onBattleVictory=old;
      const enemyDrops=state.groundDrops.slice(0,state.groundDrops.length-(bonus?1:0)).map(d=>[d.ingId,!!d.isPrime,d.x,d.y,d.vx,d.vy,d.groundY]);
      const phase=state.phase, party=state.party.map(p=>[p.id,p.hp,p.maxHp,p.atk,p.def,p.spd,p.hitCount]), lootCount=state.dropsThisStage;
      const g=state.gold,step=state.subWave;
      if(phase==="transition"&&settle){
        testSettle();
        state.groundDrops=state.groundDrops.filter(p=>!p.collected);
      }
      return {phase,ticks,step,party,enemyDrops,bonus,lootCount,goldBeforeSettle:g,after:settle?snapshot():null,rng:Math.random()};
    }

    function currentOffer(plan){
      if(state.party.length!==1||state.gold<25||state.bag.length>=MAX_BAG_SLOTS||state.stage%10===0)return null;
      const prio=plan==="support"?["serin","kain","bram","mina","arin","marco","luna"]:["bram","kain","mina","arin","serin","luna","marco"];
      return prio.find(id=>state.shopCandidates.includes(id))??null;
    }
    function runRecruitCombat(seed,who,timing,option=false){
      let hireAt=null;
      if(who&&timing===0){shopAction(who);hireAt=0;}
      setSeed(seed);
      if(hasAutoTimer())testAuto();else el.btnStartBattle.click();
      if(state.phase==="prep"&&option){
        if(who&&timing==="held"){shopAction(who);hireAt=0;setSeed(seed);}
        el.btnStartBattle.click();
      }
      if(!["battle","transition","ended"].includes(state.phase))throw Error("didn't leave prep");
      let ticks=0;
      while(state.phase==="battle"&&ticks<5000){
        if(who&&timing===ticks&&hireAt===null&&ticks>0){shopAction(who);hireAt=ticks;}
        stepCombat(1/30);ticks++;
        if(canvas.width!==1060||canvas.height!==340||![...state.party,...state.enemies].every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)))throw Error("invalid arena");
        state.hitSparks.length=state.projectiles.length=state.slashEffects.length=state.floatTexts.length=0;
      }
      const phase=state.phase, party=state.party.map(p=>[p.id,p.hp,p.maxHp,p.hitCount]), gold=state.gold;
      const ground=state.groundDrops.map(p=>[p.ingId,!!p.isPrime,p.x,p.vx,p.vy,p.groundY]);
      if(phase==="transition"){
        testSettle();
        state.groundDrops=state.groundDrops.filter(p=>!p.collected);
      }
      return {phase,ticks,hireAt,party,gold,ground,after:snapshot(),nextRandom:Math.random()};
    }
    function firstRecruitRoute(zone,seed,goal,profile,plan,timing,option=false){
      state.autoAdvance=true;initialize(zone,seed);
      const log=[];
      let firstDecided=false;
      for(let f=1;f<=goal;f++){
        if(state.phase!=="prep")break;
        const p=state.party[0];
        if(profile==="raw"&&f%2===0&&p.hp>0&&p.fullness<2){
          const raw=state.bag.find(x=>!x.isDish&&!x.isSpoiled);
          if(raw)feedMember(p.id,raw.uid);
        }
        const who=firstDecided?null:currentOffer(plan), before=snapshot();
        const combat=runRecruitCombat((seed+Math.imul(f+57,0x719aba35))>>>0,who,timing,option);
        log.push({f,who,before,offers:[...state.shopCandidates],combat});
        if(who)firstDecided=true;
        if(combat.phase!=="transition")break;
      }
      return log;
    }
  `);
  return {elements,storage,timers,fire,run,result:(exp)=>JSON.parse(run("JSON.stringify(("+exp+"))"))};
}
module.exports={boot};


if(require.main===module){
  function setup(gold=25,f=3){
    const b=boot();
    b.run("state.autoAdvance=true;state.gold="+gold+";camp("+f+",'saltflats');state.shopCandidates=['serin','kain'];");
    return b;
  }
  test("affordable first hire survives the actual 350ms deadline without spending or auto-hiring",()=>{
    const b=setup(),before=b.result("snapshot()");
    b.fire(350);
    assert.equal(b.result("state.phase"),"prep");
    assert.equal(b.result("state.autoFirstRecruitHold"),true);
    assert.deepEqual(b.result("snapshot()"),before);
    assert.match(b.result("el.prepMsg.textContent"),/25G/);
    b.run('shopAction("serin")');
    assert.equal(b.result("state.gold"),0);
    assert.equal(b.result("state.party.length"),2);
    assert.equal(b.result("state.phase"),"prep");
    assert.match(b.result("el.prepMsg.textContent"),/영입 완료/);
    assert.equal(JSON.parse(b.storage.get("gourmet_rogue_run_v6")).firstRecruitCheckpointPassed,true);
    b.run("el.btnStartBattle.click()");
    assert.equal(b.result("state.phase"),"battle");
    assert.deepEqual(b.result("Object.keys(state.battleStats)"),["bardo","serin"]);
  });
  test("explicit manual skip is persisted, and later affordable solo camps no longer pause",()=>{
    const b=setup();b.fire(350);
    b.run("el.btnStartBattle.click()");
    assert.equal(b.result("state.phase"),"battle");assert.equal(b.result("state.gold"),25);
    const x=JSON.parse(b.storage.get("gourmet_rogue_run_v6"));
    assert.equal(x.firstRecruitCheckpointPassed,true);
    const loaded=boot(b.storage);
    loaded.fire(350);
    assert.equal(loaded.result("state.phase"),"battle");
    loaded.run('camp(4,"saltflats")');loaded.fire(350);
    assert.equal(loaded.result("state.phase"),"battle");
  });
  test("reload before a decision does not spend or silently skip the first pending checkpoint",()=>{
    const b=setup();b.fire(350);
    const saved=JSON.parse(b.storage.get("gourmet_rogue_run_v6"));
    assert.equal(saved.firstRecruitCheckpointPassed,false);
    const loaded=boot(b.storage);
    loaded.fire(350);
    assert.equal(loaded.result("state.autoFirstRecruitHold"),true);
    assert.equal(loaded.result("state.gold"),25);
    assert.equal(loaded.result("state.party.length"),1);
  });
  test("an outstanding timer can't launch after a player opens the first hold by toggling auto and hires",()=>{
    const b=setup();
    b.run("el.btnAuto.click();el.btnAuto.click()");
    assert.equal(b.result("state.autoFirstRecruitHold"),true);
    b.run('shopAction("serin")');
    b.fire(350);
    assert.equal(b.result("state.phase"),"prep");
    assert.equal(b.result("state.autoFirstRecruitHold"),true);
    b.run("el.btnAuto.click()");
    assert.match(b.result("el.prepMsg.textContent"),/자동 진행을 껐습니다/);
    b.run("el.btnStartBattle.click()");
    assert.equal(b.result("state.phase"),"battle");
    assert.equal(b.result("state.autoFirstRecruitHold"),false);
  });
  test("unaffordable, absent offers, dead hunters and later hires do not interrupt auto",()=>{
    for(const prep of ["state.gold=24","state.shopCandidates=['bardo','invalid']","state.party[0].hp=0","state.firstRecruitCheckpointPassed=true"]){
      const b=setup();b.run(prep);b.fire(350);
      assert.equal(b.result("state.phase"),"battle");
      assert.equal(b.result("state.autoFirstRecruitHold"),false);
    }
    const b=setup(80);b.run('shopAction("serin");state.party=[state.party[0]];state.gold=75');b.fire(350);
    assert.equal(b.result("state.phase"),"battle");
  });
  test("existing boss/biome/full-bag timer stops and manual launch remain their own rules",()=>{
    for(const f of [10,11]){
      const b=setup(70,f);
      assert.equal(b.result("getAutoFirstRecruitCost()"),null);
      assert.equal([...b.timers.values()].some(t=>t.delay===350),false);
      b.run("el.btnStartBattle.click()");
      assert.equal(b.result("state.phase"),"battle");
    }
    const b=setup(25);
    b.run("for(let i=0;i<8;i++)gain(Object.keys(INGREDIENTS)[i]);");
    assert.equal(b.result("getAutoFirstRecruitCost()"),null);
    b.fire(350);
    assert.equal(b.result("state.phase"),"battle"); // keeps the stock stale-bag timer semantics; FB005 handles this separately.
  });
  test("starting a new run resets the first-hire marker; prior manual launch does not consume it",()=>{
    const b=setup();b.run("el.btnStartBattle.click()");
    assert.equal(b.result("state.firstRecruitCheckpointPassed"),false);
    b.run("state.firstRecruitCheckpointPassed=true;startNewRun()");assert.equal(b.result("state.firstRecruitCheckpointPassed"),false);
    assert.equal(b.result("state.autoFirstRecruitHold"),false);
  });
}
