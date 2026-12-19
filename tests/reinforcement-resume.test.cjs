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
  Object.assign(ctx,{ testSettle:()=>fire(750) });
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
    function getSnap(){
      return {location:[state.stage,state.mode,state.biomeId,state.phase,state.subWave,state.maxSubWaves],
        party:state.party.map(p=>[p.id,p.hp,p.maxHp,p.atk,p.def,p.spd,p.x,p.y,p.atb,p.hitCount,p.fullness,!!p.upsetStomach,p.passives]),
        enemies:state.enemies.map(e=>[e.id,e.hp,e.maxHp,e.atk,e.def,e.x,e.y,e.atb,!!e.dropped]),
        loot:state.groundDrops.filter(d=>!d.collected).map(d=>[d.uid,d.ingId,!!d.isPrime,d.x,d.y,d.vx,d.vy,d.age]),
        bag:state.bag.map(i=>[i.uid,i.baseId||i.baseDishName,i.qty,i.freshness,!!i.isPrime,!!i.isSpoiled]),
        budget:[state.cooksLeftThisStage,state.freeRerollAvailable,state.gold,state.dropsThisStage,state.uidCounter,state.fallenCount],
        clock:state.biomeTickClock,stats:state.battleStats,shop:state.shopCandidates,
        title:el.prepMsg.textContent,start:!!el.btnStartBattle.disabled};
    }
    function validateWorld(){
      if(canvas.width!==1060||canvas.height!==340||![...state.party,...state.enemies].every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)))throw Error("invalid 1060x340 native state");
      state.hitSparks.length=state.projectiles.length=state.slashEffects.length=state.floatTexts.length=0;
    }
    function startToReinforce(seed){
      setSeed(seed);el.btnStartBattle.click();
      let t=0;
      while(state.phase==="battle"&&state.subWave===1&&t<8000){
        stepCombat(1/30);validateWorld();t++;
      }
      return {ticks:t,reached:state.phase==="battle"&&state.subWave===2,snap:getSnap()};
    }
    function goOn(seed){
      setSeed(seed);
      let t=0, wave1=0;
      if(state.phase==="prep")el.btnStartBattle.click();
      while(state.phase==="battle"&&t<8000){
        if(state.subWave===1)wave1++;
        stepCombat(1/30);validateWorld();t++;
      }
      const outcome=state.phase, pre=getSnap();
      if(outcome==="transition"){
        testSettle();state.groundDrops=state.groundDrops.filter(d=>!d.collected);
      }
      return {ticks:t,wave1,outcome,pre,post:getSnap(),trophy:state.discoveredDishes.has("결정수 보석육"),
        rng:Math.random(),save:!!localStorage.getItem(STORAGE_RUN_KEY)};
    }
    function prepRegular() {
      if(state.party.length<3){
        const list=["serin","kain","bram","mina","arin","marco","luna"];
        for(const id of list){
          const cost=getNextRecruitCost();
          if(state.party.length>=3||!state.shopCandidates.includes(id))continue;
          const cheap=state.bag.filter(x=>!x.isSpoiled&&!x.isDish).sort((a,b)=>getSellPrice(a)-getSellPrice(b));
          while(state.gold<cost&&cheap.length>0&&state.bag.filter(x=>!x.isSpoiled).length>2)sellItem(cheap.shift().uid);
          if(state.gold>=cost)shopAction(id);
        }
      }
      for(const p of state.party){
        const raw=state.bag.filter(x=>!x.isDish&&!x.isSpoiled).sort((a,b)=>{
          const score=x=>p.rangeType==="melee"?3*(x.def||0)+(x.atk||0)+.025*(x.hp||0):
            2*(x.atk||0)+(x.spdDelta||0)*18+(x.critDelta||0)*18;
          return score(b)-score(a);
        })[0];
        if(raw&&p.hp>0)feedMember(p.id,raw.uid);
      }
    }
    function nativeBegin(zone,seed) {
      initialize(zone,seed);
      const prefix=[];
      for(let f=1;f<10;f++){
        if(f>1)prepRegular();
        const b=fights((seed+Math.imul(3431857,f))>>>0,true);
        prefix.push([f,b.phase,b.ticks,b.party,b.after]);
        if(b.phase!=="transition")return {prefix,reached:false};
      }
      prepRegular();
      const w=startToReinforce((seed+Math.imul(3431857,10))>>>0);
      return {...w,prefix};
    }
    function trainedRoster(zone,seed,floor,mode,strong){
      setSeed(seed);state.mode=mode;
      camp(1,zone);state.gold=70;state.shopCandidates=["bram","kain"];
      if(!shopAction("bram")||!shopAction("kain"))throw Error("actual two recruits required");
      const food=BIOMES[zone].monsters.map(e=>e.dropTable.common);
      for(let f=1;f<floor;f+=floor>=50?6:2){
        camp(f,zone);
        serve("bardo",food[0],(f%3===0));
        serve("bram",food[0],false);
        serve("kain",food[1],true);
        state.bag=[];state.groundDrops=[];
      }
      // Staged pressure only: foe encounters after this setup are native.
      // Scale the builds to the selected floor, do not edit any enemy.
      for(let i=0;i<state.party.length;i++){
        const p=state.party[i];
        if(strong||floor>10){
          p.atk+=Math.round((floor/2+48)*(floor>=100?1.55:1));
          p.def+=Math.round(floor/4+11);
          p.maxHp+=Math.round(floor*(strong?7:4));
        }
        p.hp=p.maxHp;
      }
      camp(floor,zone);state.visitedEvents.add(floor+1);state.biomeTransitionDone.add(floor+1);
      return startToReinforce((seed^0x922ad)>>>0);
    }
    function afterBoundary(ticks,pick){
      for(let nt=0;nt<ticks&&state.phase==="battle";nt++){
        stepCombat(1/30);validateWorld();
      }
      if(pick&&state.phase==="battle"){
        const d=state.groundDrops.find(d=>!d.collected);
        if(d)collectDrop(d);
      }
      return {snap:getSnap(),hasCheckpoint:!!loadJSON(STORAGE_RUN_KEY,{})?.reinforcement};
    }
    function boundaryFixture(floor=10,zone="magmariver",mode="classic",fallen=false) {
      camp(floor,zone);
      state.mode=mode;
      state.gold=26;state.shopCandidates=["bram"];shopAction("bram");
      camp(floor,zone);
      const p=state.party[0];
      p.passives.push({id:"aug_feast",label:"staged",stacks:3});
      el.btnStartBattle.click();
      // Explicit short synthetic boundary, using normal spawn and normal checkMonsterDeath.
      // Separate native tests do not set enemy health.
      p.hp=77;p.fullness=2;state.cooksLeftThisStage=0;
      p.x=748;p.y=206;p.atb=74;p.hitCount=3;p.upsetStomach=true;
      if(fallen)state.party[1].hp=0;
      state.biomeTickClock=2.18;
      state.enemies.forEach(e=>{e.hp=0;});
      Math.random=()=>0.06;
      state.enemies.forEach(checkMonsterDeath);
      stepCombat(1/30);
      if(state.subWave!==2)throw Error("fixture did not reach wave 2");
      return getSnap();
    }
  `);
  const result=(expr)=>JSON.parse(run(`JSON.stringify((${expr}))`));
  return {result,run,storage};
}

function model(x) {
  const { title,...rest }=x;
  return rest;
}

if (require.main === module) {
  test("boundary reload restores HP, fallen roster, formation, ATB, clock, budgets and unclaimed ground supplies",()=>{
    const x=boot();const snap=x.result("boundaryFixture(10,'magmariver','classic',true)");
    const r=boot(new Map(x.storage));
    const got=r.result("getSnap()");
    assert.deepEqual(model(got),model(snap));
    assert.equal(got.party[0][1],77);assert.equal(got.party[1][1],0);
    assert.equal(got.clock,2.18);assert.equal(got.budget[0],0);assert.ok(got.loot.length>0);
    assert.match(got.title,/2\/2/);
    r.result("el.btnStartBattle.click(),getSnap()");
    assert.equal(r.result("getSnap()").party[0][1],77);
  });

  test("claimed wave-1 loot persists once; other pending drops still collect normally",()=>{
    const x=boot();const first=x.result("boundaryFixture()");
    const acquired=x.result("afterBoundary(0,true).snap");
    const y=boot(new Map(x.storage)),after=y.result("getSnap()");
    assert.deepEqual(model(after),model(acquired));
    assert.equal(acquired.loot.length,first.loot.length-1);
    assert.equal(acquired.bag.reduce((s,x)=>s+x[2],0),1);
    const second=y.result("afterBoundary(0,true).snap");
    assert.equal(second.bag.reduce((s,x)=>s+x[2],0),2);
    assert.equal(second.loot.some(d=>d[0]===first.loot[0][0]),false);
    assert.equal(new Set([...second.bag.map(x=>x[0]),...second.loot.map(x=>x[0])]).size,second.bag.length+second.loot.length);
  });

  test("legacy, ordinary and wave-1 saves still open prep; malformed reinforcement marker falls back",()=>{
    for(const stage of [5,10]){
      const x=boot();
      x.result(`camp(${stage},"caldera"),el.btnStartBattle.click(),saveRunState(),getSnap()`);
      const y=boot(new Map(x.storage));
      assert.deepEqual(y.result("[state.stage,state.phase,state.subWave]"),[stage,"prep",1]);
    }
    const x=boot();x.result("boundaryFixture()");
    const key=x.result("STORAGE_RUN_KEY");
    const raw=JSON.parse(x.storage.get(key));
    raw.reinforcement.stage=11;
    x.storage.set(key,JSON.stringify(raw));
    assert.deepEqual(boot(new Map(x.storage)).result("[state.stage,state.phase,state.subWave]"),[10,"prep",1]);
  });

  test("zero survivors at a valid active checkpoint resolves defeat rather than restoring live prep",()=>{
    const x=boot();x.result("boundaryFixture()");
    x.result("state.party.forEach(p=>p.hp=0),saveRunState(),getSnap()");
    const y=boot(new Map(x.storage));
    assert.equal(y.result("state.phase"),"ended");
    assert.equal(y.storage.has(x.result("STORAGE_RUN_KEY")),false);
  });

  test("Classic 200F finish remains terminal, Endless 200F still settles to 201F",()=>{
    for(const mode of ["classic","endless"]){
      const x=boot();x.result(`boundaryFixture(200,"caldera",${JSON.stringify(mode)})`);
      const y=boot(new Map(x.storage));
      const end=y.result("state.enemies.forEach(e=>e.hp=0),goOn(17777)");
      assert.equal(end.trophy,mode==="classic");
      assert.equal(end.outcome,mode==="classic"?"ended":"transition");
      assert.equal(end.post.location[0],mode==="classic"?200:201);
    }
  });

  test("actual meal during reinforcements keeps the same trained roster, spend and no second wave-entry reward",()=>{
    const x=boot();x.result("boundaryFixture()");
    const updated=x.result(`(function(){
      const x=gain("onsen_yolk");
      feedMember("bram",x.uid);
      return getSnap();
    })()`);
    const y=boot(new Map(x.storage));
    assert.deepEqual(model(y.result("getSnap()")),model(updated));
    assert.equal(updated.party[1][10],1);
    assert.equal(updated.bag.length,0);
    assert.equal(updated.party[0][1],77);
    assert.equal(updated.clock,2.18);
  });

  test("actual new-run reset removes the old checkpoint even after a restore",()=>{
    const x=boot();x.result("boundaryFixture()");
    const key=x.result("STORAGE_RUN_KEY");const y=boot(new Map(x.storage));
    y.result("el.btnReset.click(),getSnap()");
    const last=JSON.parse(y.storage.get(key));
    assert.equal(last.stage,1);assert.equal(last.reinforcement,undefined);
    assert.deepEqual(boot(new Map(y.storage)).result("[state.stage,state.phase,state.subWave]"),[1,"prep",1]);
  });
}
module.exports={boot,model};
