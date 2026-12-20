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
    function fights(seed,settle=true,alreadyStarted=false) {
      if(!alreadyStarted){setSeed(seed);el.btnStartBattle.click();}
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
const code = String.raw`
function events(){
 for(let i=0;i<5&&(state.phase==="event"||state.phase==="biomeChoice");i++){
  if(state.phase==="biomeChoice"){el.biomeChoiceCards.children[0].click();continue;}
  const t=el.eventTitle.textContent;
  el.eventChoices.children[t.includes("습격")||t.includes("폭염")?0:1].click();
  el.btnEventContinue.click();
 }
 if(state.phase!=="prep")throw Error("not camp");
}
function buy(id){
 if(!state.shopCandidates.includes(id))return false;
 const n=state.party.length;
 shopAction(id);
 return state.party.length===n+1;
}
function buySmart(policy){
 if(state.stage<2||state.party.length>=3)return null;
 const cost=getNextRecruitCost();
 const sale=()=>state.bag.filter(x=>!x.isDish&&!x.isSpoiled).sort((a,b)=>getSellPrice(a)-getSellPrice(b)||a.uid-b.uid);
 if(sale().reduce((n,x)=>n+getSellPrice(x)*x.qty,state.gold)<cost)return null;
 const order=policy==="prefer-bram"?["bram","serin","arin","kain","mina","marco","luna"]:
  ["serin","bram","kain","arin","mina","marco","luna"];
 const choice=order.find(id=>state.shopCandidates.includes(id));
 while(state.gold<cost&&sale().length)sellItem(sale()[0].uid);
 return buy(choice)?choice:null;
}
function shockDish(h,a,b){
 if(!a||!b||!h||h.fullness>0||state.cooksLeftThisStage<1)return false;
 if(a.cat!=="crisp"||b.cat!=="umami")throw Error("invalid fixture recipe type");
 addToPot(a.uid);addToPot(b.uid);el.btnCookNow.click();
 const dish=state.bag.find(x=>x.uid===state.selectedBagUid&&x.augment?.id==="aug_shock");
 if(!dish)throw Error("native shock cook failed");
 const before=getPassiveStacks(h,"aug_shock");
 feedMember(h.id,dish.uid);
 if(getPassiveStacks(h,"aug_shock")!==before+1)throw Error("feed failed");
 return true;
}
function provision(policy){
 const recip=state.party.find(h=>h.id==="bram")||state.party.find(h=>h.humanType!=="serin");
 const pick=cat=>state.bag.filter(x=>!x.isDish&&!x.isSpoiled&&x.cat===cat).sort((a,b)=>b.freshness-a.freshness||a.uid-b.uid)[0];
 const a=pick("crisp"),b=pick("umami");
 const made=shockDish(recip,a,b);
 const order=()=>state.bag.filter(x=>!x.isDish&&!x.isSpoiled).sort((a,b)=>b.atk+b.def-a.atk-a.def||a.uid-b.uid);
 for(const h of state.party){
  while(h.fullness<2&&order().length)feedMember(h.id,order()[0].uid);
 }
 return made?recip.id:null;
}
function traceFight(seed,settle=true){
 const traces={shock:0,bramShock:0,bramVisual:0,withBramShock:false,first:null,lastWave:0,heal:0,bramHeal:0,secondaryPossible:0};
 const act=partyAct;
 partyAct=(p)=>{
  const living=state.enemies.filter(e=>e.hp>0).length, begin=state.floatTexts.length, count=p.hitCount||0;
  const bram=p.humanType==="bram" && getPassiveStacks(p,"aug_shock")>0;
  const hp=p.hp;
  if(bram)traces.withBramShock=true;
  act(p);
  traces.bramVisual+=+(bram&&p.hitCount>count);
  traces.secondaryPossible+=+(bram&&p.hitCount>count&&living>1);
  const entries=state.floatTexts.slice(begin);
  const shock=entries.find(x=>x.text.startsWith("🛡️+"));
  if(shock){
   traces.shock++;
   traces.heal+=p.hp-hp;
   if(bram){
    traces.bramShock++;
    traces.bramHeal+=p.hp-hp;
    traces.lastWave+=+(state.subWave===2);
    traces.first??={floor:state.stage,wave:state.subWave,action:p.hitCount,aliveBefore:living,heal:p.hp-hp,text:shock.text,party:state.party.map(x=>[x.id,x.hp,x.maxHp]), after:state.enemies.map(x=>[x.id,x.hp,x.maxHp])};
   }
  }
 };
 const opening=readParty();
 const b=fights(seed,settle);
 partyAct=act;
 return {b,traces,opening};
}
function natural(z,seed,policy,allowEvent,max){
 initialize(z,seed);
 if(allowEvent){state.visitedEvents.clear();state.biomeTransitionDone.clear();}
 const out=[];
 for(let f=1;f<=max;f++){
  events();
  const hired=buySmart(policy),cooked=provision(policy);
  const r=traceFight((seed^Math.imul(f,0x57a5bd35))>>>0);
  out.push({f,hired,cooked,...r});
  if(r.b.phase!=="transition")break;
 }
 return out;
}
function staged(z,seed,f,recipient,stacks,tired){
 initialize(z,seed);
 setSeed(seed^0x9a3d8362);
 state.gold=25;
 state.shopCandidates=[recipient,"kain","luna"];
 if(!buy(recipient))throw Error("staged hire incorrect");
 for(let j=0;j<Math.max(stacks,2);j++){
   camp(Math.max(1,f-Math.max(stacks,2)+j),z);
   serve("bardo","onsen_yolk");
   serve("bardo",j%2?"obsidian_rib":"quartz_plate");
   if(j<stacks){
    if(!shockDish(state.party[1],gain("frost_nerve"),gain("aged_loin")))throw Error("staged shock feeding incorrect");
   }else serve(recipient,"cloud_breast");
 }
 camp(f,z);
 state.party.forEach((p,i)=>p.hp=Math.max(1,Math.round(p.maxHp*(tired?(i===0?.54:.68):1))));
 return {f,...traceFight(seed,false)};
}
function shockTestSetup(opts={}){
 const hunter=opts.hunter||"bram";
 initialize("crevasse",5843);
 state.gold=25;state.shopCandidates=[hunter,"mina","luna"];
 if(!buy(hunter))throw Error("fixture hire selected");
 camp(opts.floor||6,"crevasse");
 if(!opts.without&&!opts.later&&!shockDish(state.party[1],gain("frost_nerve"),gain("aged_loin")))throw Error("fixture cook");
 el.btnStartBattle.click();
 const p=state.party[1];
 p.x=390;p.y=240;p.hp=Math.max(1,p.maxHp-110);
 return {p,hunter};
}
function placedEnemies(p,opts={}){
 const {one=false,delicate=false}=opts;
 const list=state.enemies.slice(0,one?1:2);
 list.forEach((e,i)=>{e.maxHp=9000;e.hp=i===1&&delicate?3:9000;e.x=p.x+42+i*15;e.y=p.y;e.def=0;});
 state.enemies=list;
}
function counts(p,turns){
 const snapshots=[];
 Math.random=()=>.5;
 for(let i=1;i<=turns;i++){
  const idx=state.floatTexts.length;
  partyAct(p);
  snapshots.push({count:p.hitCount,contact:p.shockContacts,heal:state.floatTexts.slice(idx).filter(x=>x.text.startsWith("🛡️+")).map(x=>x.text),enemies:state.enemies.map(x=>x.hp),hp:p.hp});
 }
 return snapshots;
}
function shockScript(opts){
 const {p}=shockTestSetup(opts);
 placedEnemies(p,opts);
 if(opts.otherAugment)addOrStackPassive(p,{id:"aug_splash",label:"test existing splash",stacks:3});
 if(opts.later){counts(p,1);if(!shockDish(p,gain("frost_nerve"),gain("aged_loin")))throw Error("midfight legitimate feed");}
 if(opts.refreshWave){
  counts(p,1);
  state.enemies.forEach(e=>e.hp=0);
  stepCombat(1/30);
  if(state.subWave!==2)throw Error("missing 2nd wave");
  placedEnemies(p);
 }
 if(opts.refreshFloor){
  counts(p,1);
  camp((opts.floor||6)+1,"crevasse");
  el.btnStartBattle.click();
  placedEnemies(p);
 }
 return {series:counts(p,opts.turns||8),stats:state.battleStats[p.id],wave:state.subWave};
}
function labelFixture(){
 initialize("crevasse",14852);
 state.gold=25;state.shopCandidates=["bram","kain","mina"];
 if(!buy("bram"))throw Error("fixture hire");
 camp(6,"crevasse");
 if(!shockDish(state.party[1],gain("frost_nerve"),gain("aged_loin")))throw Error("fixture feed");
 const h=state.party[1], own=h.passives.find(x=>x.id==="aug_shock");
 const fresh=own.label;
 camp(7,"crevasse");
 const a=gain("frost_nerve"),b=gain("aged_loin");
 addToPot(a.uid);addToPot(b.uid);el.btnCookNow.click();
 const dish=state.bag.find(x=>x.uid===state.selectedBagUid);
 const freshDesc=dish.desc;
 own.label="⚡ 4타 충격파·보호막(최대HP 4%×중첩)";
 dish.desc="🔥 단기 신선(⏳2 · 포만2): 공속 +0.08, 4타마다 최대 HP 4% 충격파+보호막 (중첩 가능)";
 saveRunState();
 const before={label:own.label,desc:dish.desc,run:localStorage.getItem(STORAGE_RUN_KEY)};
 renderDeck();
 const after={label:own.label,desc:dish.desc,run:localStorage.getItem(STORAGE_RUN_KEY)};
 const text={
  party:el.partyGrid.children.find(x=>x.innerHTML.includes("브람")).innerHTML,
  bag:el.bagDetailPanel.innerHTML,
  codex:el.codexGrid.children.find(x=>x.innerHTML.includes("빙결 신경 육회")).innerHTML,
  recipe:el.recipeList.children.find(x=>x.innerHTML.includes("빙결 신경 육회"))?.innerHTML||"",
 };
 return {fresh,freshDesc,before,after,text};
}
function healControl(){
 const {p}=shockTestSetup({hunter:"serin"});
 p.hp=p.maxHp;
 state.party[0].hp=40;
 placedEnemies(p);
 const before=p.hitCount;
 partyAct(p);
 return {before,after:p.hitCount,hp:state.party[0].hp};
}
`;
const run=(x)=>{const h=boot();h.run(code);return h.result(x);};
const procs=r=>r.series.filter(s=>s.heal.length).map(s=>s.count);
test("actual two-target Bram hits do not double-charge the existing attack-action cadence",()=>{
 const r=run("shockScript({turns:8})");
 assert(r.series[0].enemies[0]<9000&&r.series[0].enemies[1]<9000);
 assert.deepEqual(procs(r),[4,8]);
 assert.deepEqual(r.series.map(s=>s.count),[1,2,3,4,5,6,7,8]);
});
test("one foe, another attacker and boss reinforcement preserve the original action count",()=>{
 assert.deepEqual(procs(run("shockScript({one:true})")),[4,8]);
 assert.deepEqual(procs(run('shockScript({hunter:"kain"})')),[4,8]);
 const w=run("shockScript({floor:10,refreshWave:true,turns:4})");
 assert.equal(w.wave,2);assert.deepEqual(procs(w),[4]);
});
test("Serin's native healing action is not counted as an attack",()=>{
 const r=run("healControl()");
 assert(r.hp>40);assert.equal(r.after,r.before);
});
test("new recipe/eating and saved shock labels use attack action wording, without migrating old data",()=>{
 const r=run("labelFixture()");
 assert(r.fresh.includes("공격 행동 4회마다"));
 assert(r.freshDesc.includes("공격 행동 4회마다"));
 for(const key of ["party","bag","codex"]){
  const v=r.text[key];
  assert(v.includes("공격 행동 4회마다"),key);
  assert(!v.includes("4타"),key);
 }
 assert.deepEqual(r.after,r.before);
});
test("a different saved ability remains unchanged; old '4타' is scoped to shock",()=>{
 const s=run('[formatStoredShockCadence("기존 4타 안내","aug_splash"),formatStoredShockCadence("4타 충격파","aug_shock"),formatStoredShockCadence("4타마다 충격파","aug_shock"),SHOCK_ATTACK_ACTION_COUNT]');
 assert.deepEqual(s,["기존 4타 안내","공격 행동 4회마다 충격파","공격 행동 4회마다 충격파",4]);
});
