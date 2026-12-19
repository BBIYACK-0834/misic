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
    function vector(h){
      return [h.hp,h.maxHp,h.atk,h.def,h.spd,h.crit];
    }
    function legacyIds(h){
      return h.passives.map(p=>[p.id,p.stacks||1]);
    }
    function readOffer(html){
      const m=html.match(/교체 직후 HP (\d+)\/(\d+) · ATK (\d+) · DEF (\d+)<br>SPD ([\d.]+) · CRIT ([\d.]+)%/);
      return m?[...m.slice(1,6).map(Number),+Number(m[6]/100).toFixed(3)]:null;
    }
    function examine(target,act,config={}){
      const {limited=false}=config;
      if(!state.shopCandidates.includes(target))throw Error("offer missing");
      const before=snapshot();
      const known0=[...state.discoveredResonances];
      const random=Math.random;
      let draws=0;
      Math.random=()=>{draws++;return random();};
      shopAction(target,"inherit");
      const cards=el.inheritList.children.map((b,i)=>({id:state.party[i].id,html:b.innerHTML,quote:readOffer(b.innerHTML),
        locked:b.className.includes("locked"),raw:[state.party[i].foodHp||0,state.party[i].foodAtk||0,state.party[i].foodDef||0,state.party[i].foodSpd||0,state.party[i].foodCrit||0]}));
      const afterOpen=snapshot(), known1=[...state.discoveredResonances];
      const openDraws=draws;
      if(act){
        const index=state.party.findIndex(p=>p.id===act);
        if(index<0)throw Error("donor missing");
        el.inheritList.children[index].click();
      }
      Math.random=random;
      const next=state.party.find(p=>p.id===target);
      return {cards,before,afterOpen,after:snapshot(),known0,known1,discovered:[...state.discoveredResonances],
        openDraws,commitDraws:draws-openDraws,actual:next?vector(next):null,passives:next?legacyIds(next):null,paid:next?.paidCost??null};
    }
    function fund(n,reserve=0){
      const food=state.bag.filter(x=>!x.isSpoiled&&!x.isDish).sort((a,b)=>getSellPrice(a)-getSellPrice(b));
      while(state.gold<n&&food.length&&state.bag.filter(p=>!p.isSpoiled&&!p.isDish).reduce((a,b)=>a+b.qty,0)>reserve){
        const x=food[0];sellItem(x.uid);if(x.qty===0)food.shift();
      }
    }
    function grow(select,dynamic){
      if(state.party.length<2){
        const cost=getNextRecruitCost();
        const id=select.find(j=>state.shopCandidates.includes(j));
        if(id){fund(cost,1);if(state.gold>=cost)shopAction(id);}
      }
      let list=[...state.party].filter(x=>x.hp>0);
      if(dynamic)list.sort((a,b)=>a.eaten-b.eaten);
      for(const p of list){
        if(p.fullness>=2)continue;
        const i=state.bag.filter(x=>!x.isDish&&!x.isSpoiled).sort((a,b)=>{
          const focus=x=>p.rangeType==="melee"?2.8*(x.def||0)+(x.atk||0)+.025*(x.hp||0):
            1.65*(x.atk||0)+24*(x.spdDelta||0)+18*(x.critDelta||0);
          return focus(b)-focus(a);
        })[0];
        if(i)feedMember(p.id,i.uid);
      }
    }
    function normalRoute(zone,seed,floor,strategy,type="preferred"){
      initialize(zone,seed);
      const prefix=[];
      const order=strategy==="tank"?["arin","bram","serin","mina","kain","marco","luna"]:
        ["serin","kain","mina","arin","bram","marco","luna"];
      for(let f=1;f<floor;f++){
        if(f>1)grow(order,f%2===1);
        const b=fights((seed+Math.imul(3431857,f))>>>0);
        prefix.push({f,phase:b.phase,ticks:b.ticks,party:b.party,rng:b.rng,drops:b.enemyDrops});
        if(b.phase!=="transition")return {prefix};
      }
      grow(order,true);fund(20);
      const legals=state.party.filter(p=>p.hp>0&&p.eaten>=MIN_EATEN_FOR_INHERIT);
      if(!legals.length||state.gold<20||!state.shopCandidates.length)return {prefix,eligible:false};
      const chosen=state.shopCandidates.find(id=>id==="arin")||state.shopCandidates[0];
      const donors=[...legals].sort((a,b)=>b.eaten-a.eaten);
      const donor=type==="alternate"&&donors.length>1?donors[1]:donors[0];
      const q=examine(chosen,donor.id);
      const b=fights((seed^0x32bca31)>>>0);
      return {prefix,eligible:true,chosen,donor:donor.id,donors:donors.map(x=>x.id),q,b};
    }
    function stagedRoute(zone,seed,floor,tier,type,extreme=false){
      setSeed(seed);
      state.fullCourse=tier===0?{}:Object.fromEntries(FULL_COURSE_SLOTS.slice(0,tier).map(s=>[s.id,s.accept[0]]));
      camp(1,zone);state.gold=25;state.shopCandidates=["kain"];if(!shopAction("kain"))throw Error("expected real hire");
      const pair=BIOMES[zone].monsters.map(e=>e.dropTable.common);
      for(let f=2;f<floor;f+=2){
        camp(f,zone);
        serve("bardo",pair[0],f%3!==0);
        serve("kain",pair[1],f%3===0);
      }
      camp(floor,zone);state.visitedEvents.add(floor+1);state.biomeTransitionDone.add(floor+1);
      const [b,k]=state.party;
      if(extreme){
        Object.assign(k,{foodHp:-260,foodAtk:-136,foodDef:-66,foodSpd:4.44,foodCrit:2.6});
      }
      state.gold=40;state.shopCandidates=["arin","mina"];
      const donor=type==="alternate"?"kain":"bardo";
      const q=examine("arin",donor);
      const r=fights((seed^0x912bac9)>>>0);
      return {eligible:true,chosen:"arin",donor,donors:["bardo","kain"],q,b:r};
    }
    function caps(tier=8,up=true,mid=false,doConfirm=true){
      setSeed(73553);
      state.fullCourse=Object.fromEntries(FULL_COURSE_SLOTS.slice(0,tier).map(s=>[s.id,s.accept[0]]));
      camp(2,"caldera");serve("bardo","onsen_yolk");serve("bardo","ember_husk");
      camp(3,"caldera");serve("bardo","onsen_yolk");
      const p=state.party[0];
      Object.assign(p,up?{foodHp:-380,foodAtk:-140,foodDef:-68,foodSpd:12.3,foodCrit:4.5}:
        {foodHp:44,foodAtk:13,foodDef:11,foodSpd:-12.3,foodCrit:-4.5});
      state.gold=30;state.shopCandidates=["arin"];
      if(mid){el.btnStartBattle.click();stepCombat(1/30);}
      return examine("arin",doConfirm?"bardo":null);
    }
    function discoverOnlyAtPayment(){
      camp(2,"caldera");serve("bardo","onsen_yolk");serve("bardo","ember_husk");
      camp(3,"caldera");serve("bardo","onsen_yolk");
      state.party[0].passives.push({...HUNTER_POOL.marco.legacy});
      state.gold=30;state.shopCandidates=["kain"];return examine("kain","bardo");
    }
    function locked(){
      camp(2,"caldera");serve("bardo","onsen_yolk");serve("bardo","ember_husk");
      state.gold=30;state.shopCandidates=["arin"];return examine("arin","bardo");
    }
  `);
  const result=(expr)=>JSON.parse(run(`JSON.stringify((${expr}))`));
  return {result,run,storage};
}

if (require.main === module) {
  test("finished paid stats include lower floors, upper caps, negative inputs and unchanged currency",()=>{
    const q=boot().result("caps()");
    assert.deepEqual(q.cards[0].quote,[40,40,6,0,2.4,.85]);
    assert.deepEqual(q.cards[0].quote,q.actual);
    assert.equal(q.after.gold,q.before.gold-20);
    assert.equal(q.paid,20);
    assert.doesNotMatch(q.cards[0].html,/\+-/);
  });

  test("current full-course setup, both lower caps and fresh full HP are exact",()=>{
    const q=boot().result("caps(8,false)");
    assert.deepEqual(q.cards[0].quote,[247,247,28,14,.55,0]);
    assert.deepEqual(q.actual,q.cards[0].quote);
    const r=boot().result("caps(0,false)");
    assert.deepEqual(r.actual,[202,202,25,14,.55,0]);
  });

  test("opening and cancel leave the ledger and seeded route alone; purchase consumes the known single RNG draw",()=>{
    const x=boot().result("caps(0,false,false,false)");
    assert.deepEqual(x.before,x.afterOpen);assert.deepEqual(x.before,x.after);
    assert.equal(x.openDraws,0);assert.equal(x.commitDraws,0);
    const y=boot().result("caps(0,false,true,true)");
    assert.equal(y.openDraws,0);assert.equal(y.commitDraws,1);
    assert.equal(y.after.phase,"battle");assert.deepEqual(y.cards[0].quote,y.actual);
  });

  test("ineligible donor stays locked and cannot buy via the actual rendered button",()=>{
    const q=boot().result("locked()");
    assert.equal(q.cards[0].locked,true);assert.equal(q.cards[0].quote,null);
    assert.equal(q.actual,null);assert.equal(q.after.gold,30);
  });

  test("undiscovered resonance is not revealed or persisted until actual purchase",()=>{
    const q=boot().result("discoverOnlyAtPayment()");
    assert.doesNotMatch(q.cards[0].html,/폭풍 연격/);
    assert.deepEqual(q.known0,[]);assert.deepEqual(q.known1,[]);
    assert.deepEqual(q.discovered,["res_storm"]);
    assert.deepEqual(q.cards[0].quote,q.actual);
  });

  test("actual Aurora 7F same Arin differs by donor, with no quote discrepancy when committing either",()=>{
    const a=boot().result('normalRoute("aurorasea",557308832,7,"support","preferred")');
    const b=boot().result('normalRoute("aurorasea",557308832,7,"support","alternate")');
    assert.deepEqual(a.donors,["bardo","serin"]);
    assert.deepEqual(a.q.cards.map(c=>c.quote),[
      [251,251,25,10,.97,.257],[261,261,21,13,.95,.095],
    ]);
    assert.deepEqual(a.q.actual,a.q.cards[0].quote);
    assert.deepEqual(b.q.actual,a.q.cards[1].quote);
    assert.equal(a.q.after.gold,b.q.after.gold);
    assert.equal(a.q.before.gold-a.q.after.gold,20);
    assert.equal(a.b.phase,"transition");
    assert.equal(b.b.phase,"ended");
  });
}
module.exports={boot};
