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
      emit: (name, event) => events.get(name)?.(event),
      getBoundingClientRect: () => ({left:0,top:0,width:1060,height:340}), getContext: () => ({}), querySelectorAll: () => [],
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
    function ingredient(id,prime=false){
      addIngredientToBag(id,prime);
      const p=state.bag.find(it=>it.baseId===id&&!it.isSpoiled&&!!it.isPrime===prime);
      if(!p)throw Error("missing actual ingredient "+id);
      return p.uid;
    }
  `);
  return {run,storage,read:(expr)=>JSON.parse(run("JSON.stringify("+expr+")"))};
}
const js=(x)=>JSON.stringify(x);
function buy(g,id){
 return g.run(`(()=>{
  const n=state.shopCandidates.indexOf(${js(id)});
  if(n<0||state.gold<getNextRecruitCost())return false;
  switchTab("shop");el.shopCards.children[n].querySelector(".shop-buy-btn").click();
  return state.party.some(p=>p.id===${js(id)});
 })()`);
}
function cheapSetup(g,floor,zone,hp,healer="serin",food="sparse",mode="classic"){
 g.run(`state.mode=${js(mode)}; state.biomeId=${js(zone)}; camp(1,${js(zone)});state.gold=25;state.shopCandidates=[${js(healer)}]`);
 assert.equal(buy(g,healer),true);
 if(food!=="none"){
  const feeds=(f)=>g.run(`{camp(${f},${js(zone)});const x=BIOMES[state.biomeId].monsters[0].dropTable.common;
       feedMember("bardo",ingredient(x,${food==="dense"}));
       ${food==="dense"?'feedMember("bardo",ingredient(x));':''}
       if(${f}%3===0)feedMember(${js(healer)},ingredient(x));}`);
  for(let f=1;f<Math.min(floor,25);f++){
    // Ingredients go through the actual game insert and consume rules.
    feeds(f);
  }
 }
 g.run(`camp(${floor},${js(zone)}); state.party[0].hp=Math.max(1,Math.round(state.party[0].maxHp*${hp}));`);
}
function sampleFight(g,seed){
 return g.read(`(()=>{
  const rawAct=partyAct; let heals=0,healed=0,shoots=0,mark=null;
  partyAct=(u)=>{
    if(u.id!=="serin"){rawAct(u);return;}
    const prior=state.party.reduce((n,p)=>n+p.hp,0), hits=u.hitCount||0;
    rawAct(u);
    const gain=state.party.reduce((n,p)=>n+p.hp,0)-prior;
    if(gain>0){heals++;healed+=gain;if(mark===null)mark=step;}
    if((u.hitCount||0)>hits)shoots++;
  };
  setSeed(${seed}); beginBattle();
  let step=0;
  const init=state.party.map(p=>[p.id,p.hp,p.maxHp,p.atk]);
  for(;state.phase==="battle"&&step<5400;step++){
    stepCombat(1/30);
    if(canvas.width!==1060||canvas.height!==340||![...state.party,...state.enemies].every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)))throw Error("invalid finite geometry");
    state.hitSparks.length=0;state.projectiles.length=0;state.floatTexts.length=0;state.slashEffects.length=0;
  }
  partyAct=rawAct;
  return {phase:state.phase,step,init,hadWave:state.subWave,survivors:state.party.map(p=>[p.id,p.hp]),heals,healed,shoots,firstHealStep:heals?mark+1:null};
 })()`);
}
function exactTick(g,zone,healing,opts={}){
 const {id="serin",gauge=0,dist=100}=opts;
 cheapSetup(g,2,zone,.5,id,"none");
 return g.read(`(()=>{
  Math.random=()=>.9; beginBattle();
  const b=state.party[0],p=state.party[1],target=state.enemies[0];
  b.hp=${healing?"52":"b.maxHp"};b.x=105;b.y=240;
  p.x=400;p.y=240;p.atb=${gauge};
  target.x=p.x+${dist};target.y=240;
  state.enemies.slice(1).forEach(e=>{e.x=955;e.y=290;});
  let steps=0,heal=0,hit=0,startingHP=b.hp;
  const oldM=moveUnitToward,enemyTurn=enemyAct,allyTurn=partyAct;
  // Isolate one real activation without moving the target or letting another hit change the selected action.
  moveUnitToward=(u,t,dt,a)=>{if(u===p)oldM(u,t,dt,a);};enemyAct=()=>{};
  partyAct=(u)=>{if(u!==p)return;const old=b.hp,oldHit=u.hitCount||0;allyTurn(u);heal=b.hp-old;hit=(u.hitCount||0)>oldHit?1:0;};
  while(!heal&&!hit&&steps<120){steps++;stepCombat(1/30);}
  moveUnitToward=oldM; enemyAct=enemyTurn;partyAct=allyTurn;
  return {steps,heal,hit,baseHeal:Math.round(p.atk*1.7),start:startingHP,atX:p.x};
 })()`);
}
function runProfile(g,floor,zone,hp,seed,food="sparse",healer="serin",mode="classic"){
 cheapSetup(g,floor,zone,hp,healer,food,mode);
 return sampleFight(g,seed);
}
function campaign(g,zone,seed,limit=8){
 g.run(`(()=>{
    const i=Object.keys(BIOMES).indexOf(${js(zone)});let n=0;
    Math.random=()=>n++===0?(i+.25)/Object.keys(BIOMES).length:.9;
    startNewRun();
    if(state.biomeId!==${js(zone)})throw Error("wrong starting region");
 })()`);
 const log=[];
 for(let f=1;f<=limit;f++){
  if(g.run("state.stage")!==f)throw Error("bad floor");
  if(g.run('state.party.length===1&&state.gold>=25&&state.shopCandidates.includes("serin")'))buy(g,"serin");
  g.run(`(()=>{
    const meal=state.bag.filter(i=>!i.isSpoiled&&!i.isDish).sort((a,b)=>b.hp-a.hp)[0];
    if(meal)feedMember("bardo",meal.uid);
  })()`);
  const r=sampleFight(g,seed^Math.imul(f,1664525));
  log.push({f,...r});
  if(r.phase!=="transition")break;
  g.run("Math.random=()=>.9;testSettle()");
 }
 return log;
}
module.exports={boot,runProfile,exactTick,buy,cheapSetup,sampleFight,campaign};
if(require.main===module){
 test("cloudsea reports the ranged-action +15% for shots and healing",()=>{
  const g=boot(),got=exactTick(g,"cloudsea",true);
  const traitCopy=/행동 게이지 충전 \+15%\(공격·치유\)/;
  assert.match(g.run("el.biomeNextHint.textContent"),traitCopy);
  const chooser=boot();
  chooser.run('openBiomeChoiceModal([BIOMES.cloudsea,BIOMES.caldera])');
  assert.match(chooser.run("el.biomeChoiceCards.children[0].innerHTML"),traitCopy);
  assert.doesNotMatch(chooser.run("el.biomeChoiceCards.children[1].innerHTML"),traitCopy);
  assert.equal(got.steps,44);
  assert.equal(got.heal,29);
  assert.equal(got.hit,0);
  const ordinary=exactTick(boot(),"saltflats",true);
  assert.equal(ordinary.steps,50);
  assert.equal(ordinary.heal,29);
 });
 test("both ranged actors still shoot with +15% attack charge",()=>{
  assert.deepEqual(exactTick(boot(),"cloudsea",false).steps,44);
  assert.deepEqual(exactTick(boot(),"cloudsea",false,{id:"kain"}).steps,40);
  assert.equal(exactTick(boot(),"saltflats",false,{id:"kain"}).steps,46);
 });
 test("cloudsea keeps the attack range bonus and does not require heal targets in attack range",()=>{
  const shoot=exactTick(boot(),"cloudsea",false,{dist:365});
  assert.equal(shoot.atX,400);assert.equal(shoot.hit,1);assert.equal(shoot.steps,44);
  assert.ok(exactTick(boot(),"saltflats",false,{dist:365}).atX>400);
  const heal=exactTick(boot(),"cloudsea",true,{dist:535});
  assert.equal(heal.atX,400);assert.equal(heal.hit,0);assert.equal(heal.heal,29);
 });
 test("the global thundersteppe speed increase still boosts the healer",()=>{
  const storm=exactTick(boot(),"thundersteppe",true);
  assert.equal(storm.steps,43);
  assert.equal(storm.heal,29);
 });
 test("actual classic and endless cloudsea boss fights retain both waves and finite geometry",()=>{
  const a=runProfile(boot(),10,"cloudsea",.75,2654435761,"dense","serin","classic");
  const b=runProfile(boot(),10,"cloudsea",.75,2654435761,"dense","serin","endless");
  assert.deepEqual(a,b);
  assert.equal(a.hadWave,2);
  assert.ok(a.heals>0);
 });
}
