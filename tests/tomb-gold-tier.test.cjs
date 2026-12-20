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
  run(String.raw`
function stageTomb(f,zone,count,purse,outcome,pickup=true){
  initialize(zone,991);
  state.party=[instantiateHunter("bardo",1,1,20)];
  ["serin","arin","kain"].slice(0,count-1).forEach(id=>{
    const seat=findEmptyGridCell(HUNTER_POOL[id].rangeType==="melee");
    state.party.push(instantiateHunter(id,seat.col,seat.row,getNextRecruitCost()));
  });
  camp(f,zone);state.gold=purse;
  const raw=BIOMES[zone].monsters[0].dropTable.common;
  if(pickup){gain(raw);gain(raw);}
  const ceil=getNextRecruitCost(),initial=snapshot();
  let draw=0;
  Math.random=()=>draw++===0?.63:.22;
  openSurvivalEvent(f);
  if(!el.eventTitle.textContent.includes("지하"))throw Error("expected real Tomb modal");
  const ch=outcome==="safe"?1:0;
  draw=0;
  Math.random=()=>draw++===0?(outcome==="failure"?.75:.25):.32;
  const shown=el.eventChoices.children[ch].innerHTML;
  el.eventChoices.children[ch].click();
  const final=snapshot(),msg=el.eventOutcomeText.textContent,countDraw=draw;
  el.btnEventContinue.click();
  const beforeBuy=snapshot();
  const want=rankOffer("serin");
  if(ceil!==null&&state.gold>=ceil&&want)shopAction(want);
  return {f,zone,purse,count,outcome,ceil,shown,msg,initial,final,beforeBuy,afterBuy:snapshot(),countDraw};
}
  `);
  return { run, storage, elements, fire, result: (expression) => JSON.parse(run("JSON.stringify(("+expression+"))")) };
}

test("native Tomb modal quotes and pays 15/30G through 10F, then the same 2× ratio at the tier boundaries",()=>{
  const stages=[[3,15],[10,15],[11,20],[20,20],[21,26],[51,41],[101,68],[151,94]];
  for(const [floor,safe] of stages){
    for(const [kind,mult,rng] of [["safe",1,0],["success",2,4]]){
      const h=boot(),pay=safe*mult;
      const x=h.result(`stageTomb(${floor},"saltflats",2,3,${JSON.stringify(kind)},false)`);
      assert.equal(x.final.gold-3,pay,`${floor}F ${kind}`);
      assert.match(x.shown,new RegExp("\\+"+pay+"G"));
      assert.match(x.msg,new RegExp("\\+"+pay+"G"));
      assert.equal(x.countDraw,rng);
      assert.equal(x.final.currentBag.reduce((n,v)=>n+v[1],0),kind==="safe"?0:2);
      assert.deepEqual(x.final.party,x.initial.party);
    }
  }
});

test("actual 51F safe choice makes the staged 70G fourth hire affordable without automatically buying before the shop",()=>{
  const x=boot().result('stageTomb(51,"saltflats",3,35,"safe",false)');
  assert.equal(x.ceil,70);
  assert.equal(x.final.gold,76);
  assert.equal(x.beforeBuy.party.length,3);
  assert.equal(x.afterBuy.party.length,4);
  assert.equal(x.afterBuy.gold,6);
});

test("failed deep choice still deals exact 25% max-HP loss at healthy HP with no gold or items",()=>{
  const x=boot().result('stageTomb(151,"saltflats",3,35,"failure",false)');
  assert.equal(x.final.gold,35);
  assert.equal(x.countDraw,1);
  assert.deepEqual(x.final.currentBag,[]);
  assert.deepEqual(x.final.party.map(r=>r[1]),x.initial.party.map(r=>r[1]-Math.round(r[2]*.25)));
  assert.match(x.msg,/독가스.*25%/);
});

test("a full bag's real auto-sell proceeds stay separate from the Tomb cash payout",()=>{
  const h=boot();
  const x=h.result(`(() => {
    initialize("saltflats",991);
    camp(51,"saltflats");
    const ids=Object.keys(INGREDIENTS),local=BIOMES.saltflats.monsters[0].dropTable.common;
    const global=ids[Math.floor(.32*ids.length)];
    for(const id of ids.filter(i=>i!==local&&i!==global).slice(0,8))gain(id);
    state.gold=0;
    Math.random=()=>.63;openSurvivalEvent(51);
    Math.random=()=>.32;el.eventChoices.children[0].click();
    const sale=[local,global].reduce((n,id)=>n+Math.round(INGREDIENTS[id].basePrice*getFloorTierMult()*.5),0);
    return [state.gold,state.bag.length,sale,el.eventOutcomeText.textContent];
  })()`);
  assert.match(x[3],/\+82G/);
  assert.equal(x[0],82+x[2]);
  assert.equal(x[1],8);
});

test("native Raider and Waterfall choices keep their fixed gold amounts at a later tier",()=>{
  for(const [draw,button,value,title] of [[.12,1,25,"도굴단"],[.87,0,15,"폭포"],[.87,1,10,"폭포"]]){
    const h=boot();
    const x=h.result(`(() => {
      initialize("saltflats",991);camp(51,"saltflats");state.gold=0;
      Math.random=()=>${draw};openSurvivalEvent(51);
      const quote=el.eventChoices.children[${button}].innerHTML;
      Math.random=()=>.32;el.eventChoices.children[${button}].click();
      return [state.gold,el.eventTitle.textContent,quote];
    })()`);
    assert.equal(x[0],value);
    assert.match(x[1],new RegExp(title));
    assert.match(x[2],new RegExp("\\+"+value+"G"));
  }
});
