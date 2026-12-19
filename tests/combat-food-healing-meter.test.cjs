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
    function nativeFeed(id,uid){
      state.selectedBagUid=uid;
      switchTab("bag");
      const idx=state.party.findIndex(p=>p.id===id);
      const buttons=document.getElementById("detail-feed-btns").children;
      buttons[buttons.length-state.party.length+idx].click();
    }
    function optionalRecruit(priority){
      const cost=getNextRecruitCost();
      if(state.party.length>=3||cost===null)return null;
      const id=priority.find(k=>state.shopCandidates.includes(k));
      if(!id)return null;
      if(state.gold<cost){
        const stock=state.bag.filter(x=>!x.isDish&&!x.isSpoiled).sort((a,b)=>getSellPrice(a)-getSellPrice(b));
        while(state.gold<cost&&stock.length&&state.bag.filter(x=>!x.isDish&&!x.isSpoiled).reduce((n,x)=>n+x.qty,0)>2)sellItem(stock.shift().uid);
      }
      return state.gold>=cost&&shopAction(id)?id:null;
    }
    function prepMeal(){
      if(state.bag.some(x=>x.isDish&&!x.isSpoiled&&(x.healPct||x.partyHealPct)))return;
      const raw=state.bag.filter(x=>!x.isSpoiled&&!x.isDish).sort((a,b)=>getSellPrice(a)-getSellPrice(b));
      let best=null;
      for(let i=0;i<raw.length;i++)for(let j=i;j<raw.length;j++){
        if(i===j&&raw[i].qty<2)continue;
        const recipe=getRecipeResult(raw[i],raw[j]);
        const q=getFreshnessQuality(raw[i],raw[j]);
        const score=((recipe.healPct||0)+1.55*(recipe.partyHealPct||0))*q.mult;
        if(score>(best?.score||0))best={score,x:raw[i],y:raw[j]};
      }
      if(best){
        addToPot(best.x.uid);addToPot(best.y.uid);el.btnCookNow.click();
      }
    }
    function careBeforeStart(healChosen){
      for (const p of state.party){
        // Even floors spend one raw per hunter as growth unless a recovery dish is being saved for this fight.
        if(state.stage%2||healChosen&&p.fullness===0)continue;
        const raw=state.bag.filter(x=>!x.isDish&&!x.isSpoiled).sort((a,b)=>{
          const score=x=>(x.atk||0)+(p.rangeType==="melee"?2.6:.65)*(x.def||0)+(x.spdDelta||0)*18;
          return score(b)-score(a);
        })[0];
        if(raw&&p.hp>0)feedMember(p.id,raw.uid);
      }
    }
    function healingRead(){
      const {foodHeal=0,...rest}=state.battleStats;
      const actors=Object.fromEntries(Object.entries(rest).map(([k,v])=>[k,{...v}]));
      return {foodHeal,actors,visible:el.dpsRows.innerHTML.includes("음식 회복"),raw:el.dpsRows.innerHTML};
    }
    function foodOption(){
      const living=state.party.filter(p=>p.hp>0);
      const hurt=living.filter(p=>p.hp/p.maxHp<=.36).sort((a,b)=>a.hp/a.maxHp-b.hp/b.maxHp);
      for(const p of hurt){
        const dish=state.bag.find(x=>x.isDish&&!x.isSpoiled&&x.healPct>0);
        if(dish&&p.fullness===0)return [p,dish];
        const party=state.bag.find(x=>x.isDish&&!x.isSpoiled&&x.partyHealPct>0);
        if(party){
          const eater=living.find(x=>x.id==="mina"&&x.fullness===0)||living.find(x=>x.fullness===0);
          if(eater)return [eater,party];
        }
        const chef=living.find(x=>x.id==="mina"&&x.fullness===0);
        const safeDish=state.bag.find(x=>x.isDish&&!x.isSpoiled);
        if(chef&&safeDish)return [chef,safeDish];
      }
      return null;
    }
    function combat(seed,canFeed,settle=true){
      setSeed(seed);el.btnStartBattle.click();
      let ticks=0, observed=0, fed=[];
      while(state.phase==="battle"&&ticks<6400){
        if(ticks>=30&&ticks%10===0&&canFeed){
          const op=foodOption();
          if(op){
            const [member,dish]=op;
            const hp0=Object.fromEntries(state.party.map(p=>[p.id,p.hp]));
            const beforeRead=healingRead();
            const actorBefore=beforeRead.actors;
            nativeFeed(member.id,dish.uid);
            const hp1=Object.fromEntries(state.party.map(p=>[p.id,p.hp]));
            const delta=state.party.reduce((t,p)=>t+Math.max(0,hp1[p.id]-hp0[p.id]),0);
            observed+=delta;
            const afterRead=healingRead();
            fed.push({ticks,who:member.id,name:dish.name,before:hp0,after:hp1,delta,
              foodBefore:beforeRead.foodHeal,foodAfter:afterRead.foodHeal,actorBefore,actorAfter:afterRead.actors,row:afterRead.visible});
          }
        }
        stepCombat(1/30);ticks++;
        if(canvas.width!==1060||canvas.height!==340||![...state.party,...state.enemies].every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)))throw Error("invalid 1060x340 combat shape");
        state.hitSparks.length=state.projectiles.length=state.slashEffects.length=state.floatTexts.length=0;
      }
      const phase=state.phase,snap=snapshot(),stats=healingRead(), party=readParty();
      const drops=state.groundDrops.map(d=>[d.ingId,!!d.isPrime,d.uid,d.x,d.y,d.vx,d.vy,d.groundY]);
      if(phase==="transition"&&settle){
        testSettle();state.groundDrops=state.groundDrops.filter(p=>!p.collected);
      }
      return {phase,ticks,snap,stats,party,drops,after:snapshot(),fed,observed,rng:Math.random()};
    }
    function nativePath(zone,seed,goal,style,feed){
      initialize(zone,seed);
      const out=[];
      const priority=style==="chef"?["mina","kain","serin","arin","bram","marco","luna"]:["serin","kain","bram","mina","arin","marco","luna"];
      for(let floor=1;floor<=goal;floor++){
        if(floor>1){ optionalRecruit(priority); prepMeal(); }
        const has=state.bag.some(x=>x.isDish&&!x.isSpoiled&&(x.healPct||x.partyHealPct||style==="chef"));
        if(floor>1)careBeforeStart(has);
        const b=combat((seed+Math.imul(3431857,floor))>>>0,feed);
        out.push({floor,b});
        if(b.phase!=="transition")break;
      }
      return out;
    }
    function exactFixture(kind="broth",phase="battle",zone="caldera",room=true){
      camp(3,zone);
      state.gold=70;state.shopCandidates=["mina","serin"];shopAction("mina");shopAction("serin");
      camp(4,zone);
      const [b,m,h]=state.party;
      const chosen=kind==="broth"?["onsen_yolk","ferment_tongue"]:
        kind==="self"?["ferment_tongue","salt_scallop"]:
        kind==="chef"?["smoked_eel","ember_husk"]:
        kind==="raw"?["smoked_eel"]:["salt_scallop","onsen_yolk"];
      const x=gain(chosen[0]);
      if(chosen[1]){
        const y=gain(chosen[1]);
        addToPot(x.uid);addToPot(y.uid);
        el.btnCookNow.click();
      }
      const meal=chosen[1]?state.bag.find(x=>x.isDish):x;
      if(!meal)throw Error("missing recipe");
      b.hp=room?34:b.maxHp;m.hp=room?100:m.maxHp;h.hp=0;
      if(phase==="battle"||phase==="transition"){
        // Exercise the normal battle start, then deliberately enter the staged after-victory guard if requested.
        el.btnStartBattle.click();
      }
      if(phase==="transition"){
        state.enemies.forEach(e=>{e.hp=0;});
        stepCombat(1/30);if(state.phase!=="transition")throw Error("settlement did not begin");
      }
      const before=state.party.map(p=>[p.id,p.hp,p.maxHp,p.fullness]);
      const receiver=kind==="chef"?"mina":"bardo";
      nativeFeed(receiver,meal.uid);
      return {kind,phase:state.phase,food:meal.name,before,after:state.party.map(p=>[p.id,p.hp,p.maxHp,p.fullness]),stats:healingRead()};
    }
    function stagedCombat(zone,seed,floor,kind,feed){
      setSeed(seed);
      camp(1,zone);
      state.gold=70;state.shopCandidates=["mina","serin"];shopAction("mina");shopAction("serin");
      const pair=BIOMES[zone].monsters.map(m=>m.dropTable.common);
      for(let f=2;f<floor;f+=2){
        camp(f,zone);
        for(let i=0;i<state.party.length;i++)serve(state.party[i].id,pair[i%2]);
      }
      state.groundDrops=[];state.bag=[];
      camp(floor,zone);
      state.visitedEvents.add(floor+1);state.biomeTransitionDone.add(floor+1);
      const ids=kind==="broth"?["onsen_yolk","ferment_tongue"]:kind==="chef"?["smoked_eel","ember_husk"]:["ferment_tongue","salt_scallop"];
      const [a,b]=ids.map(id=>gain(id));
      addToPot(a.uid);addToPot(b.uid);el.btnCookNow.click();
      state.party.forEach((m,i)=>m.hp=Math.round(m.maxHp*([.32,.58,.85][i])));
      return combat((seed^0x31d20d1)>>>0,feed);
    }
  `);
  const result=(expr)=>JSON.parse(run(`JSON.stringify((${expr}))`));
  return {result,run,storage};
}

const applied=(t)=>t.after.reduce((n,p,i)=>n+Math.max(0,p[1]-t.before[i][1]),0);
if (require.main === module) {
  test("actual direct party meal heals living targets only, independent of hunter meter values",()=>{
    const t=boot().result('exactFixture("broth")');
    assert.equal(t.food.includes("백년 숙성 사골곰탕"),true);
    assert.equal(t.after[2][1],0);
    assert.equal(t.stats.foodHeal,applied(t));assert.ok(t.stats.foodHeal>40);
    assert.ok(Object.values(t.stats.actors).every(x=>x.heal===0&&x.dmg===0));
    assert.match(t.stats.raw,new RegExp("음식 회복[\\s\\S]+\\+"+t.stats.foodHeal+" HP"));
  });
  test("single-target recovery is capped and only actually increased HP appears",()=>{
    const t=boot().result('exactFixture("self","battle","sporemire",false)');
    assert.equal(t.stats.foodHeal,applied(t));assert.equal(t.after[0][1],t.after[0][2]);
    assert.equal(t.after[1][1],t.before[1][1]);
    assert.ok(t.stats.foodHeal>0);
  });
  test("Mina meal-triggered healing counts as food, clamps others, leaves raw/maxHP out",()=>{
    const t=boot().result('exactFixture("chef","battle","sapforest")');
    assert.equal(t.stats.foodHeal,applied(t));assert.equal(t.stats.foodHeal,62);
    const raw=boot().result('exactFixture("raw")');
    assert.equal(raw.stats.foodHeal,0);assert.equal(raw.stats.visible,false);
  });
  test("no prep or settlement food, no fake heal at full early from chef-only meal",()=>{
    for(const env of ["prep","transition"]){
      const t=boot().result(`exactFixture("broth",${JSON.stringify(env)})`);
      assert.ok(applied(t)>0);assert.equal(t.stats.foodHeal,0);assert.equal(t.stats.visible,false);
    }
    const t=boot().result('exactFixture("chef","battle","sapforest",false)');
    assert.equal(t.stats.foodHeal,0);assert.equal(t.stats.visible,false);
  });
  test("next battle resets food subtotal with other meters; active accrual survives in same battle",()=>{
    const t=boot().result(`(function(){
      const old=exactFixture("broth");
      camp(5,"caldera");el.btnStartBattle.click();
      return [old.stats.foodHeal,healingRead().foodHeal,healingRead().visible];
    })()`);
    assert.ok(t[0]>0);assert.deepEqual(t.slice(1),[0,false]);
  });

  test("two legal meals accrue to one subtotal, preserving each hunter's own meter",()=>{
    const t=boot().result(`(function(){
      camp(3,"caldera");state.gold=25;state.shopCandidates=["mina"];shopAction("mina");
      const a=gain("ferment_tongue"),b=gain("salt_scallop");
      addToPot(a.uid);addToPot(b.uid);el.btnCookNow.click();
      const self=state.bag.find(i=>i.isDish);
      camp(4,"caldera");
      const c=gain("onsen_yolk"),d=gain("glow_liver");
      addToPot(c.uid);addToPot(d.uid);el.btnCookNow.click();
      const soup=state.bag.find(i=>i.isDish&&i.uid!==self.uid);
      state.party[0].hp=38;state.party[1].hp=47;
      el.btnStartBattle.click();
      const before=state.party.map(p=>p.hp);
      nativeFeed("bardo",self.uid);
      const one={hp:state.party.map(p=>p.hp),read:healingRead()};
      nativeFeed("mina",soup.uid);
      return {before,one,two:{hp:state.party.map(p=>p.hp),read:healingRead()},full:state.party.map(p=>p.fullness)};
    })()`);
    const gain=(a,b)=>b.reduce((n,x,i)=>n+Math.max(0,x-a[i]),0);
    assert.deepEqual(t.full,[2,2]);assert.equal(t.one.read.foodHeal,gain(t.before,t.one.hp));
    assert.equal(t.two.read.foodHeal,t.one.read.foodHeal+gain(t.one.hp,t.two.hp));
    assert.deepEqual(t.one.read.actors,t.two.read.actors);
    assert.equal(t.two.read.visible,true);
  });
}
module.exports={boot,applied};
