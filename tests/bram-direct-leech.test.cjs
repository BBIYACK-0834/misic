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
    function gainRaw(id,prime=false){
      spawnGroundDrop(id,620,235,prime);
      collectDrop(state.groundDrops.at(-1));
      const x=state.bag.findLast(x=>x.baseId===id&&!x.isSpoiled&&!!x.isPrime===prime);
      if(!x)throw Error("needed raw item not stored");
      return x;
    }
    function feedRaw(id,item,prime=false){feedMember(id,gainRaw(item,prime).uid);}
    function buy(id){
      switchTab("shop");
      const i=state.shopCandidates.indexOf(id);
      if(i<0||state.gold<getNextRecruitCost())return false;
      el.shopCards.children[i].querySelector(".shop-buy-btn").click();
      return state.party.some(p=>p.id===id);
    }
    function cookAndFeed(id,a,b){
      switchTab("cook");
      addToPot(a.uid);addToPot(b.uid);el.btnCookNow.click();
      const x=state.bag.find(x=>x.uid===state.selectedBagUid);
      if(!x?.isDish)throw Error("planned recipe absent");
      const name=x.baseDishName;
      feedMember(id,x.uid);
      return name;
    }
    function stew(id){
      const name=cookAndFeed(id,gainRaw("chitin_marrow"),gainRaw("ferment_tongue"));
      if(name!=="삭힌 발효 찜")throw Error("wrong food");
    }
    function acquire(id,withSupport=false){
      camp(1,"sporemire");
      sellItem(gainRaw("ferment_tongue").uid);
      state.shopCandidates=[id];
      if(!buy(id))throw Error("paid test hunter not enlisted");
      const p=state.party[1],b=state.party[0];
      selectFormationCell(p.gridCol,p.gridRow);selectFormationCell(b.gridCol,b.gridRow);
      if(withSupport){
        while(state.gold<getNextRecruitCost())sellItem(gainRaw("ferment_tongue").uid);
        state.shopCandidates=["serin"];
        if(!buy("serin"))throw Error("paid Serin not enlisted");
      }
    }
    function prepare({floor=10,biome="sporemire",rounds=6,stacks=2,reserve=.74,support=false,id="bram"}={}){
      acquire(id,support);
      for(let i=0;i<rounds;i++){
        camp(floor-rounds+i,i%2?"sporemire":"saltflats");
        if(i<stacks)stew(id);
        else{
          feedRaw(id,"salt_scallop"); feedRaw(id,i%2?"smoked_eel":"ember_husk",i%3===0);
        }
        if(i%2===0){feedRaw("bardo","salt_scallop");feedRaw("bardo","pearl_claw");}
      }
      camp(floor,biome);
      for(const p of state.party)p.hp=Math.max(1,Math.round(p.maxHp*reserve));
    }
    function fixedHit({id="bram",second=500,third=false,stacks=1,splash=false,shock=false,missing=50}={}){
      acquire(id);
      for(let f=2;f<2+stacks;f++){camp(f,"sporemire");stew(id);}
      camp(Math.max(10,2+stacks),"saltflats");
      const p=state.party[1];
      if(splash)addOrStackPassive(p,{id:"aug_splash",label:"fixture",stacks:3});
      if(shock)addOrStackPassive(p,{id:"aug_shock",label:"fixture",stacks:2});
      beginBattle();
      const [a,q,t]=state.enemies;
      state.enemies=[a,...(second===null?[]:[q]),...(third?[t]:[])];
      Object.assign(state.party[0],{x:100,y:190,atb:0});
      Object.assign(p,{x:450,y:240,atb:100,hp:p.maxHp-missing,hitCount:shock?3:0});
      Object.assign(a,{x:500,y:240,hp:500,maxHp:500,atb:0,def:0});
      Object.assign(q,{x:510,y:240,hp:second??0,maxHp:500,atb:0,def:0});
      if(t)Object.assign(t,{x:610,y:240,hp:500,maxHp:500,atb:0,def:0});
      Math.random=()=>.5;
      const initial=p.hp;
      stepCombat(1/30);
      const direct=state.floatTexts.find(t=>t.text[0]==="-"&&t.y===188);
      return {primary:500-a.hp,secondary:second===null?0:second-q.hp,third:third?500-t.hp:0,actualHeal:p.hp-initial,nominalHeal:state.battleStats[id].heal,direct:Number(direct?.text.slice(1)||0),aHp:a.hp,qHp:q.hp,active:p.passives.map(x=>[x.id,x.stacks||1])};
    }
    function roster(){return state.party.map(p=>[p.id,p.hp,p.maxHp,p.atk,p.def,p.spd,p.eaten,p.fullness,getPassiveStacks(p,"aug_ferment")]);}
    function liveBattle(){
      let rounds=0,healed=0,controlledHealed=0;
      const deaths=[], original=partyAct;
      partyAct=p=>{
        const hp=p.hp;
        original(p);
        if(p.humanType==="bram"&&hasPassive(p,"aug_ferment")){
          healed+=Math.max(0,p.hp-hp);controlledHealed++;
        }
      };
      beginBattle();
      while(state.phase==="battle"&&rounds++<10000){
        const before=state.party.map(p=>p.hp);
        stepCombat(1/30);
        if(canvas.width!==1060||canvas.height!==340||![...state.party,...state.enemies].every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)))throw Error("invalid arena geometry");
        state.party.forEach((p,i)=>{if(before[i]>0&&p.hp===0)deaths.push([p.id,rounds,state.subWave]);});
        state.hitSparks.length=state.projectiles.length=state.floatTexts.length=state.slashEffects.length=0;
      }
      partyAct=original;
      const phase=state.phase;
      const drops=state.groundDrops.filter(d=>!d.collected).map(d=>[d.ingId,d.isPrime]);
      const r={phase,win:phase==="transition",timedOut:phase==="battle",rounds,deaths,roster:roster(),healed,controlledHealed,drops,gold:state.gold,stats:state.battleStats};
      if(phase==="transition"){
        state.visitedEvents.add(state.stage+1);state.biomeTransitionDone.add(state.stage+1);testSettle();
      }
      return {...r,after:roster(),next:Math.random()};
    }
    function native(biome,seed,policy,n=10){
      const bi=Object.keys(BIOMES).indexOf(biome);
      if(bi<0)throw Error("unknown biome");
      setSeed(seed);
      const rng=Math.random;let first=true;
      Math.random=()=>{if(first){first=false;return (bi+.25)/Object.keys(BIOMES).length;}return rng();};
      startNewRun();
      for(let f=2;f<=11;f++)state.visitedEvents.add(f);
      state.biomeTransitionDone.add(11);
      const rows=[];
      const raw=()=>state.bag.filter(x=>!x.isDish&&!x.isSpoiled);
      for(let f=1;f<=n;f++){
        if(state.phase!=="prep"||state.stage!==f)throw Error("native stage missing");
        const names=state.party.map(p=>p.id);
        const toBuy=!names.includes("bram")&&policy!=="noBram"?"bram":
          policy==="support"&&!names.includes("serin")?"serin":
          policy==="noBram"&&!names.includes("kain")?"kain":null;
        let purchase=null;
        if(toBuy&&state.shopCandidates.includes(toBuy)&&state.party.length<3){
          const cash=getNextRecruitCost();
          const sale=raw().slice().sort((x,y)=>getSellPrice(y)-getSellPrice(x))[0];
          if(sale&&state.gold<cash&&state.gold+getSellPrice(sale)>=cash)sellItem(sale.uid);
          if(buy(toBuy)){
            purchase=toBuy;
            if(toBuy==="bram"){
              const p=state.party.find(q=>q.id==="bram"), b=state.party.find(q=>q.id==="bardo");
              if(b){selectFormationCell(p.gridCol,p.gridRow);selectFormationCell(b.gridCol,b.gridRow);}
            }
          }
        }
        const first=state.party.find(p=>p.id==="bram")||state.party[0];
        const ingredientA=raw().filter(q=>q.cat==="rich").sort((x,y)=>y.freshness-x.freshness)[0];
        const ingredientB=raw().filter(q=>q.cat==="ferment").sort((x,y)=>(isFermentPeak(y)?4:y.freshness)-(isFermentPeak(x)?4:x.freshness))[0];
        let served=null;
        if(first.id==="bram"&&ingredientA&&ingredientB&&(!hasPassive(first,"aug_ferment")||first.hp/first.maxHp<.88)){
          served=cookAndFeed(first.id,ingredientA,ingredientB);
        }else if(first.hp/first.maxHp<.61){
          const pair=raw().flatMap((a,i,z)=>z.slice(i+(a.qty>1?0:1)).map(b=>[a,b,getRecipeResult(a,b)])).find(([,,r])=>r.healPct||r.partyHealPct);
          if(pair)served=cookAndFeed(first.id,pair[0],pair[1]);
        }
        for(let i=0;i<2;i++){
          const e=state.party.filter(q=>q.fullness<2).sort((u,v)=>u.hp/u.maxHp-v.hp/v.maxHp)[0];
          const value=x=>x.atk*2+x.def*3+x.hp*.17;
          const x=raw().sort((u,v)=>value(v)-value(u))[0];
          if(!e||!x)break;
          feedMember(e.id,x.uid);
        }
        const before=roster();
        setSeed((seed+Math.imul(f,2654435761))>>>0);
        const battle=liveBattle();
        rows.push({f,purchase,served,before,...battle});
        if(!battle.win)break;
      }
      return rows;
    }
  `);
  return {run,storage,read:(expr)=>JSON.parse(run("JSON.stringify("+expr+")")),fire};
}
module.exports={boot};

if(require.main===module){
  const hit=opt=>boot().read("fixedHit("+JSON.stringify(opt)+")");
  test("Bram's real cooked leech adds his second direct strike once",()=>{
    const x=hit({stacks:2});
    assert.ok(x.primary>0&&x.secondary>0);
    assert.equal(x.actualHeal,Math.max(2,Math.round((x.primary+x.secondary)*.16)));
    assert.ok(x.actualHeal>Math.round(x.primary*.16));
    assert.equal(x.nominalHeal,x.actualHeal);
  });
  test("the added contribution cannot exceed the second foe's remaining HP",()=>{
    const x=hit({stacks:3,second:2});
    assert.equal(x.secondary,2);
    assert.equal(x.actualHeal,Math.max(2,Math.round((x.primary+2)*.24)));
  });
  test("a lone foe and another hunter with identical stew keep one existing heal application",()=>{
    for(const opt of [{second:null,stacks:1},{id:"arin",second:500,stacks:1}]){
      const x=hit(opt);
      assert.equal(x.secondary,0);
      assert.equal(x.actualHeal,Math.max(2,Math.round(x.primary*.08)));
    }
  });
  test("a fourth-hit shock that already killed Bram's second target cannot be added as direct leech",()=>{
    const x=hit({stacks:3,second:2,shock:true,third:false,missing:120});
    const one=hit({stacks:3,second:null,shock:true,third:false,missing:120});
    assert.equal(x.qHp,0);
    assert.equal(x.actualHeal,one.actualHeal);
  });
  test("cooked splash still cannot contribute to leech, and 45 percent plus max HP cap still apply once",()=>{
    const baseline=hit({stacks:7,third:true,missing:120});
    const withSplash=hit({stacks:7,third:true,splash:true,missing:120});
    assert.ok(withSplash.third>0);
    assert.equal(withSplash.actualHeal,baseline.actualHeal);
    assert.equal(baseline.actualHeal,Math.round((baseline.primary+baseline.secondary)*.45));
    assert.equal(hit({stacks:7,missing:1}).actualHeal,1);
  });
}
