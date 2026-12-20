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

    function rankOffer(policy) {
      const picks={
        offer: [],
        serin: ["serin","mina","bram","arin","kain","luna","marco","bardo"],
        ranged: ["kain","marco","serin","bram","arin","luna","mina","bardo"],
        melee: ["bram","arin","mina","luna","kain","marco","serin","bardo"]
      }[policy];
      if (!picks.length) return state.shopCandidates[0];
      return picks.find(id=>state.shopCandidates.includes(id));
    }

  `);
  return { run, storage, elements, fire, result: (expression) => JSON.parse(run("JSON.stringify(("+expression+"))")) };
}

const setup=`
  initialize("saltflats",23);
  camp(10,"saltflats");state.gold=45;state.shopCandidates=["serin","kain","arin"];
  shopAction("serin");
  const bardo=state.party[0],serin=state.party[1];
  beginBattle();setSeed(18733621);
`;

test("native wave transition raises only charge below 50 for living hunters; enemy spawn, positions, HP, counters and clock stay exact",()=>{
  const h=boot();
  const v=h.result(`(() => {${setup}
    const dead=instantiateHunter("kain",0,0,45);state.party.push(dead);
    bardo.atb=17;serin.atb=71;dead.atb=8;dead.hp=0;
    bardo.hitCount=6;serin.hitCount=2;bardo.x=811;bardo.y=231;bardo.hp=54;
    state.biomeTickClock=2.4;
    state.enemies.forEach(e=>e.hp=0);
    stepCombat(1/30);
    const q=state.party.map(p=>[p.atb,p.hp,p.hitCount,p.x,p.y]);
    return {q,sub:state.subWave,hz:state.biomeTickClock,enemy:state.enemies.map(e=>[e.id,e.atb])};
  })()`);
  assert.equal(v.sub,2);
  assert.equal(v.hz,2.4);
  assert.deepEqual(v.q.map(x=>x[0]),[50,71,8]);
  assert.deepEqual(v.q[0],[50,54,6,811,231]);
  assert.equal(v.q[1][2],2);
  assert.equal(v.enemy[0][0],"boss-10-2");
  assert.equal(v.enemy[0][1],55);
  assert.equal(v.q[2][1],0);
});

test("native Serin makes an earlier actual ally heal after the second wave, not upon formal transition",()=>{
  function heal(trial){
    return boot().result(`(() => {${setup}
      bardo.hp=38;serin.atb=0;
      state.enemies.forEach(e=>e.hp=0);
      stepCombat(1/30);
      const initial = [bardo.hp,serin.atb,serin.x,serin.y,state.subWave];
      if(!${trial})serin.atb=0;
      let at=0,v=bardo.hp;
      for(let tick=1;tick<=120;tick++){
        stepCombat(1/30);
        if(bardo.hp>v){at=tick;break;}
        v=bardo.hp;
      }
      return [initial,at,bardo.hp];
    })()`);
  }
  const [carry,regroup]=[heal(false),heal(true)];
  assert.deepEqual(carry[0],regroup[0]);
  assert.deepEqual(regroup[0].slice(0,2),[38,50]);
  assert.equal(carry[0][4],2);
  assert.deepEqual([carry[1],regroup[1]],[50,25]);
  assert.equal(carry[2],regroup[2]);
});

test("ordinary victory never applies the charge floor",()=>{
  const h=boot();
  const v=h.result(`(() => {
    camp(4,"saltflats");beginBattle();
    const a=state.party[0];a.atb=5;
    state.enemies.forEach(e=>e.hp=0);
    stepCombat(1/30);
    return [a.atb,state.phase,state.subWave];
  })()`);
  assert.deepEqual(v,[5,"transition",1]);
});

test("second-wave intro does not add another charge award after fighting starts or after winning",()=>{
  const h=boot();
  const v=h.result(`(() => {${setup}
    serin.atb=50;bardo.atb=98;
    state.enemies.forEach(e=>e.hp=0);stepCombat(1/30);
    const first=[bardo.atb,serin.atb];
    serin.atb=2;
    stepCombat(1/30);
    const during=serin.atb;
    state.enemies.forEach(e=>e.hp=0);stepCombat(1/30);
    return [first,during,serin.atb,state.phase];
  })()`);
  assert.deepEqual(v[0],[98,50]);
  assert.ok(v[1]<10);
  assert.equal(v[1],v[2]);
  assert.equal(v[3],"transition");
});

test("a team already defeated never spawns the second wave or gets a charge award",()=>{
  const h=boot();
  const v=h.result(`(() => {${setup}
    state.party.forEach(p=>{p.hp=0;p.atb=5;});
    state.enemies.forEach(e=>e.hp=0);stepCombat(1/30);
    return [state.subWave,state.phase,state.party.map(p=>p.atb)];
  })()`);
  assert.deepEqual(v,[1,"ended",[5,5]]);
});
