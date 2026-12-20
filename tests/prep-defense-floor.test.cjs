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
const DEF_NOTE_TEXT = "1웨이브: 추가 DEF로 일반 피해 감소 없음";
function criteria(unit){
  const env=getBiomeTrait();
  const def=Math.max(0,unit.def+(env.allDefDelta||0)+(unit.rangeType==="melee"?(env.meleeDefDelta||0):0));
  const live=state.enemies.filter(x=>x.hp>0);
  const needed=live.length?Math.max(0,...live.map(e=>Math.round(e.atk*(env.allAtkMult||1))-2)):null;
  return [def,needed,unit.hp>0&&state.phase==="prep"&&state.subWave===1&&needed!==null&&def>=needed];
}
function prepMarks(){
  renderPartyTab();
  return state.party.map((p,i)=>{
    const [def,threshold,capped]=criteria(p);
    const reserve=state.bag.filter(x=>!x.isDish&&!x.isSpoiled&&x.def>0);
    return {id:p.id,hp:p.hp,rawDef:p.def,def,threshold,capped,seen:el.partyGrid.children[i].innerHTML.includes(DEF_NOTE_TEXT),
      reserve:reserve.map(x=>[x.baseId,x.def,x.freshness,x.qty]),available:p.fullness<2&&p.hp>0&&reserve.length>0,
      reflecting:hasPassive(p,"res_fortress")||hasPassive(p,"aug_frostguard")};
  });
}
function testedRawRolls(who){
  const party=state.party,attackerList=state.enemies;
  if(!party.includes(who))throw Error("not on test party");
  const en=attackerList.map(x=>({...x}));
  const here={hp:who.hp,atb:who.atb}, oldRng=Math.random;
  const samples=[];
  state.party=[who];
  try{
    for(const target of en){
      target.x=Math.max(45,Math.min(1015,who.x+20));target.y=who.y;
      const hit=[];
      for(const q of [.125,.375,.625,.875]){
        who.hp=who.maxHp;
        Math.random=()=>q;
        enemyAct(target);
        hit.push([who.maxHp-who.hp,state.floatTexts.at(-1)?.text]);
      }
      samples.push([target.sprite,hit]);
    }
  }finally{who.hp=here.hp;who.atb=here.atb;state.party=party;Math.random=oldRng;}
  return samples;
}
  `);
  return { run, storage, elements, fire, result: (expression) => JSON.parse(run("JSON.stringify(("+expression+"))")) };
}

test("a real F1 prime scallop activates the F2 defense floor; more DEF cannot improve ordinary first-wave hits",()=>{
  const h=boot();
  const out=h.result(`(() => {
    initialize("saltflats",1);
    const result=fights(1+0xc01d29);
    const b=state.party[0], original=testedRawRolls(b), first=prepMarks()[0];
    const food=state.bag.find(x=>x.baseId==="salt_scallop"&&x.isPrime&&!x.isSpoiled);
    if(!food)throw Error("no actual prime scallop");
    feedMember("bardo",food.uid);
    const trained=testedRawRolls(b), second=prepMarks()[0];
    b.def+=8;
    const extra=testedRawRolls(b);
    return {stage:state.stage,result,delta:food.def,first,second,original,trained,extra};
  })()`);
  assert.equal(out.result.phase,"transition");
  assert.equal(out.stage,2);
  assert.equal(out.delta,8);
  assert.deepEqual([out.first.rawDef,out.first.seen,out.second.rawDef,out.second.seen],[6,false,14,true]);
  assert.deepEqual(out.trained,out.extra);
  assert.notDeepEqual(out.original,out.trained);
  assert.deepEqual(out.trained.map(([,rolls])=>rolls.map(r=>r[0])),[[3,3,3,3],[3,3,3,3]]);
});

test("one stronger living enemy suppresses a floor that weaker enemies have already reached",()=>{
  const h=boot();
  h.run('camp(2,"saltflats");state.party[0].def=8;');
  assert.equal(h.result('prepMarks()[0].seen'),false);
  h.run('state.enemies.find(e=>e.rangeType==="ranged").hp=0;');
  assert.equal(h.result('prepMarks()[0].seen'),true);
  h.run('state.enemies.forEach(e=>e.hp=0);');
  assert.equal(h.result('prepMarks()[0].seen'),false);
});

test("melee-only DEF and terrain ATK contribute without promising actual raw damage at 3",()=>{
  const h=boot();
  const view=h.result(`(() => {
    camp(2,"geysermarsh");
    const b=state.party[0], k=instantiateHunter("kain",0,0,25);
    b.def=k.def=8;
    state.party.push(k);
    const steam=prepMarks();
    camp(2,"caldera");
    b.def=10;
    const heat=prepMarks()[0];
    camp(2,"meteorcrater");
    b.def=35;addOrStackPassive(b,{id:"res_fortress"});
    const crater=prepMarks()[0];
    const hits=testedRawRolls(b).map(s=>s[1].map(z=>z[0]));
    return {steam,heat,crater,hits};
  })()`);
  assert.deepEqual(view.steam.map(p=>[p.rawDef,p.def,p.seen]),[[8,11,true],[8,8,false]]);
  assert.equal(view.heat.threshold,12);
  assert.equal(view.heat.seen,false);
  assert.equal(view.crater.seen,true);
  assert.ok(view.hits.every(hits=>hits.every(d=>d===2)));
});

test("no first-wave floor label once battle starts, on a fallen hunter, or an injected preparation wave 2",()=>{
  const h=boot();
  h.run('state.party[0].def=99;');
  assert.equal(h.result('prepMarks()[0].seen'),true);
  h.run('state.subWave=2;');
  assert.equal(h.result('prepMarks()[0].seen'),false);
  h.run('state.subWave=1;beginBattle();');
  assert.equal(h.result('prepMarks()[0].seen'),false);
  h.run('camp(2,"saltflats");state.party[0].hp=0;');
  assert.equal(h.result('prepMarks()[0].seen'),false);
});

test("reflection can still improve with more DEF even when incoming ordinary damage is saturated",()=>{
  const h=boot();
  const view=h.result(`(() => {
    camp(3,"saltflats");
    const b=state.party[0];b.def=20;
    addOrStackPassive(b,{id:"aug_frostguard"});
    function trial(){
      const e={...state.enemies[0]}; e.hp=300;e.maxHp=300;
      e.x=b.x+20;e.y=b.y; b.hp=b.maxHp;
      Math.random=()=>.8;
      enemyAct(e);
      return [b.maxHp-b.hp,300-e.hp];
    }
    const taken1=trial();b.def=28;const taken2=trial();
    return [prepMarks()[0].seen,taken1,taken2,el.partyGrid.children[0].innerHTML.includes("반격 피해")];
  })()`);
  assert.deepEqual(view,[true,[3,12],[3,17],true]);
});
