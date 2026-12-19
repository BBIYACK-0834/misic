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
    function buildPostBoss(zone,floor,seed,profile,guest,hire=true) {
      setSeed(seed^0x9437b1);
      state.gold=140;state.bag=[];state.groundDrops=[];
      camp(1,zone);state.shopCandidates=["kain","mina","luna"];
      if (profile!=="solo"&&!shopAction("kain"))throw Error("prior companion purchase missing");
      if (profile==="full"){
        if(!shopAction("mina"))throw Error("prior Mina purchase missing");
      }
      const majorTraining = 3;
      const roster=state.party.map(p=>p.id);
      const count=(profile==="sparse"?Math.ceil(floor/10)*3:Math.ceil(floor/10)*5);
      const parts=Object.keys(INGREDIENTS);
      for(let i=0;i<count;i++){
        const at=1+Math.floor((floor-2)*i/count), mode=i%majorTraining;
        camp(at,zone);
        for(const h of roster){
          if(h==="bardo") {
            serve(h,mode===0?"aurora_blubber":mode===1?"salt_scallop":"chitin_marrow");
            if(profile!=="sparse")serve(h,i%2?"onsen_yolk":"pressure_jowl");
          }
          else if(h==="kain"){
            serve(h,i%2?"ember_husk":"spice_tongue");
            if (profile!=="sparse")serve(h,parts[(i*3+19)%parts.length]);
          }
          else if(h==="mina") {
            serve(h,"pearl_claw");
            if (profile!=="sparse")serve(h,"obsidian_rib");
          }
        }
        state.bag=[];state.groundDrops=[];
      }
      // Staged arrival from the previous boss, using the game's actual settlement heal.
      camp(floor-1,zone);
      state.biomeTransitionDone.add(floor);
      state.visitedEvents.add(floor);
      state.subWave=state.maxSubWaves;
      state.enemies.forEach(e=>{e.hp=0});
      stepCombat(1/30);
      if(state.phase!=="transition")throw Error("couldn't settle staged boss");
      testSettle();
      if(state.stage!==floor||state.phase!=="prep")throw Error("failed native next camp");
      state.groundDrops=[];
      state.gold=100;
      state.shopCandidates=[guest];
      const before=readParty();
      const cost=getNextRecruitCost();
      if(hire&&!shopAction(guest))throw Error("guest offer missing");
      const newcomer=state.party.find(p=>p.id===guest);
      const hired=newcomer?[newcomer.hp,newcomer.maxHp,newcomer.atk,newcomer.def,newcomer.spd,newcomer.gridCol,newcomer.gridRow]:null;
      const wallet=state.gold;
      // The exact same native opening seed is used for old/new versions, not no-hire.
      setSeed(seed);el.btnStartBattle.click();
      let ticks=0;
      const attacks=Object.fromEntries(state.party.map(p=>[p.id,0]));
      const orig=partyAct;
      partyAct=p=>{attacks[p.id]++;orig(p);};
      const slots=state.enemies.map(e=>[e.id,e.hp,e.atk,e.rangeType]);
      while(state.phase==="battle"&&ticks++<6000){
        stepCombat(1/30);
        if(canvas.width!==1060||canvas.height!==340||![...state.party,...state.enemies].every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)))throw Error("invalid arena");
        state.hitSparks.length=state.projectiles.length=state.slashEffects.length=state.floatTexts.length=0;
      }
      partyAct=orig;
      const applied=state.party.map(p=>[p.id,p.hp,p.maxHp,attacks[p.id],state.battleStats[p.id]?.dmg||0,state.battleStats[p.id]?.heal||0]);
      const phase=state.phase,falls=applied.filter(p=>p[1]<=0).length,damage=state.enemies.reduce((s,e)=>s+e.maxHp-e.hp,0);
      return {before,hired,wallet,cost,slots,ticks,phase,falls,damage,applied};
    }
    function firstPaid(zone,seed) {
      initialize(zone,seed);
      const first=fights(seed);
      if(first.phase!=="transition")return {first};
      const order=state.bag.filter(x=>!x.isSpoiled);
      while(state.gold<25&&order.length){
        const x=order[0];sellItem(x.uid);
        if(!state.bag.some(y=>y.uid===x.uid))order.shift();
      }
      if(state.gold<25||state.shopCandidates.length===0)return {first};
      const id=state.shopCandidates[0], isPaid=shopAction(id);
      if (!isPaid||state.party.length!==2)throw Error("hire rejected");
      return {first,id,party:readParty(),wallet:state.gold,next:fights((seed+291)>>>0)};
    }
    function paidFixture(stage,id,course=0) {
      state.fullCourse=Object.fromEntries(FULL_COURSE_SLOTS.slice(0,course).map((x,i)=>[x.id,"filled"+i]));
      camp(stage,"saltflats");state.gold=100;state.shopCandidates=[id];
      const eligible=getNextRecruitCost();
      switchTab("shop");const quote=el.shopCards.children[0].innerHTML;
      const another=instantiateHunter(id,0,0,20); // normal starter/inheritance stat path
      if(!shopAction(id))throw Error("paid buy rejected");
      const p=state.party.find(x=>x.id===id);
      return {quote,opening:[p.hp,p.maxHp,p.atk,p.def,p.spd,p.paidCost],ordinary:[another.hp,another.maxHp,another.atk,another.def,another.spd],spent:100-state.gold,eligible};
    }
  `);
  const result = (code) => JSON.parse(run(`JSON.stringify(${code})`));
  return {result,run};
}

test("paid replacements use the native floor food-tier HP budget at 11, 51 and 101", () => {
  for(const [floor,want] of [[2,115],[10,115],[11,155],[51,316],[101,518]]){
    const r=boot().result(`paidFixture(${floor},"serin")`);
    assert.equal(r.opening[0],want);
    assert.equal(r.opening[1],want);
    assert.deepEqual(r.opening.slice(2),[17,3,1.08,25]);
    assert.deepEqual(r.ordinary,[115,115,17,3,1.08]);
    assert.equal(r.spent,r.eligible);
    assert.match(r.quote,new RegExp("신규 HP "+want+" /"));
  }
});

test("eight-meta HP starts from the exact formula, with no double rounding or ATK/SPD changes", () => {
  const r=boot().result('paidFixture(51,"serin",8)');
  assert.deepEqual(r.opening,[395,395,20,3,1.24,25]);
  assert.deepEqual(r.ordinary,[144,144,20,3,1.24]);
  assert.match(r.quote,/신규 HP 395/);
});

test("ordinary paid hires leave real combat and early economy identical", () => {
  const c=boot();
  const r=c.result('firstPaid("caldera",1013904226)');
  assert.ok(r.id);
  assert.equal(r.wallet+25,r.first.after.gold+r.first.after.currentBag[0][5]);
  assert.ok(r.party[1][2]<200);
  assert.equal(r.next.phase,"transition");
});

test("hire cost follows the live roster and ordinary camp feeding does not refill added max HP", () => {
  const c=boot();
  const r=c.result(`(()=> {
    camp(1,"saltflats"); state.gold=25;state.shopCandidates=["kain"];shopAction("kain");
    const start=paidFixture(51,"bram"); const p=state.party.find(x=>x.id==="bram");
    serve("bram","onsen_yolk");
    return {start,after:[p.hp,p.maxHp,p.eaten]};
  })()`);
  assert.equal(r.start.spent,45);
  assert.deepEqual(r.start.opening,[468,468,23,5,0.96,45]);
  assert.equal(r.after[0],468);
  assert.ok(r.after[1]>468);
  assert.equal(r.after[2],1);
});

module.exports={boot};

test("the real late inheritance modal keeps normal intake health and its own cost", () => {
  const r=boot().result(`(()=> {
    camp(1,"saltflats");serve("bardo","salt_scallop");serve("bardo","salt_scallop");
    camp(2,"saltflats");serve("bardo","salt_scallop");
    camp(51,"saltflats");state.gold=25;state.shopCandidates=["kain"];
    if(!shopAction("kain","inherit"))throw Error("inheritance offer missing");
    el.inheritList.children[0].click();
    const h=state.party[0];
    return [h.id,h.hp,h.maxHp,h.def,state.gold,h.passives.map(p=>p.id)];
  })()`);
  assert.deepEqual(r,["kain",137,137,11,5,["leg_crit"]]);
});

test("the existing mid-battle paid recruit stays allowed and retains normal formation", () => {
  const r=boot().result(`(()=> {
    camp(51,"caldera");state.gold=25;state.shopCandidates=["bram"];
    el.btnStartBattle.click();stepCombat(1/30);
    if(!shopAction("bram"))throw Error("mid-combat purchase missing");
    const h=state.party.at(-1);
    return [state.phase,state.gold,h.id,h.hp,h.maxHp,h.gridCol,h.gridRow,h.atb];
  })()`);
  assert.deepEqual(r,["battle",0,"bram",468,468,1,0,60]);
});
