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
  Object.assign(ctx,{ testSettle:()=>fire(750), testAuto:()=>fire(350), testHasAuto:()=>[...timers.values()].some(t=>t.delay===350) });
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
    function quoteParty(){
      const added=typeof getPrepHitRanges==="function";
      return state.party.map((m,i)=>({id:m.id,hp:m.hp,full:m.fullness,def:m.def,grid:[m.gridCol,m.gridRow],
        quote:added?getPrepHitRanges(m):[],html:added?el.partyGrid.children[i]?.innerHTML.match(/<div[^>]+>첫 웨이브 1회 피격:[^<]*(?:(?:<strong[^>]+>[^<]+<\/strong>)?[^<]*)*/)?.[0]||null:null}));
    }
    function play(seed){
      setSeed(seed);
      const before=quoteParty();
      const actual=[];
      const defaultEnemyAct=enemyAct;
      const env=getBiomeTrait();
      const wave=state.enemies.map(e=>[e.id,e.atk,e.hp,e.def,e.rangeType,e.x,e.y]);
      enemyAct=(enemy)=>{
        const target=findClosestTarget(enemy,state.party.filter(p=>p.hp>0));
        if (!target) return defaultEnemyAct(enemy);
        const pre=target.hp;
        defaultEnemyAct(enemy);
        const mark=state.floatTexts.at(-1)?.text;
        if(!/^-[0-9]+$/.test(mark))throw Error("expected hit label: "+mark);
        const damage=-Number(mark);
        if(target.hp!==Math.max(0,pre-damage))throw Error("HP and native hit disagree");
        const kind=enemy.rangeType==="melee"?"근접":"원거리";
        const q=before.find(m=>m.id===target.id)?.quote.find(m=>m.type===kind);
        if(q&&state.subWave===1&&(damage<q.min||damage>q.max))throw Error("native hit out of forecast");
        if(actual.length<300)actual.push([enemy.id,target.id,damage,pre,target.hp,kind,state.subWave]);
      };
      el.btnStartBattle.click();
      const previewHidden=!el.partyGrid.innerHTML.includes("첫 웨이브 1회 피격")&&!el.partyGrid.children.some(c=>c.innerHTML.includes("첫 웨이브 1회 피격"));
      let ticks=0;
      while(state.phase==="battle"&&ticks++<4000){
        stepCombat(1/30);
        if(canvas.width!==1060||canvas.height!==340||![...state.party,...state.enemies].every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)))throw Error("invalid 1060x340 positions");
        state.hitSparks.length=state.projectiles.length=state.slashEffects.length=state.floatTexts.length=0;
      }
      enemyAct=defaultEnemyAct;
      const phase=state.phase, results=readParty(), drops=state.groundDrops.map(d=>[d.ingId,!!d.isPrime,d.x,d.y,d.vx,d.vy]);
      if(phase==="transition"){
        testSettle();
        state.groundDrops=state.groundDrops.filter(d=>!d.collected);
      }
      return {before,actual,phase,results,drops,after:snapshot(),rng:Math.random(),ticks,wave,previewHidden};
    }
    function affordableRecruit(){
      const cost=getNextRecruitCost();
      const id=["serin","kain","arin","bram","mina","marco","luna"].find(id=>state.shopCandidates.includes(id));
      if(cost==null||!id)return;
      const x=state.bag.filter(x=>!x.isDish&&!x.isSpoiled).sort((a,b)=>getSellPrice(a)-getSellPrice(b))[0];
      if(state.gold<cost&&x&&state.gold+getSellPrice(x)>=cost)sellItem(x.uid);
      if(state.gold>=cost)shopAction(id);
    }
    function feedPrep(){
      for(const m of state.party){
        if(state.stage%2!==0)continue;
        const x=state.bag.filter(x=>!x.isDish&&!x.isSpoiled).sort((a,b)=>{
          const score=(i)=>(i.atk||0)+(m.rangeType==="melee"?2.5:0.75)*(i.def||0)+15*(i.spdDelta||0);
          return score(b)-score(a);
        })[0];
        if(x)feedMember(m.id,x.uid);
      }
    }
    function matchNative(zone,seed,floor,recruit,guardFood=false,swap=null){
      initialize(zone,seed);
      const prefix=[];
      for(let f=1;f<floor;f++){
        if(f>1){if(recruit&&state.party.length<2)affordableRecruit();feedPrep();}
        const b=play((seed+3431857*f)>>>0);
        prefix.push(b);
        if(b.phase!=="transition")return {prefix};
      }
      if(recruit&&state.party.length<2)affordableRecruit();
      const m=state.party[0];
      const positive=state.bag.filter(x=>!x.isDish&&!x.isSpoiled&&x.def>0).sort((a,b)=>b.def-a.def)[0];
      const ingredient=positive?[positive.baseId,positive.def,getSellPrice(positive)]:null;
      if(guardFood&&positive)feedMember(m.id,positive.uid);
      if(swap){
        const a=state.party.find(x=>x.id===swap[0]),b=state.party.find(x=>x.id===swap[1]);
        state.selectedHunterId=null;
        selectFormationCell(a.gridCol,a.gridRow);selectFormationCell(b.gridCol,b.gridRow);
      }
      return {prefix,ingredient,target:play((seed^0x831cb)>>>0)};
    }
    function setupStaged(zone,seed,floor,front,gear){
      setSeed(seed);camp(floor,zone);
      const p=state.party[0];p.hp=Math.min(p.maxHp,42);
      if(!front){
        selectFormationCell(p.gridCol,p.gridRow);selectFormationCell(0,1);
      }
      if(gear){
        addOrStackPassive(p,{id:"aug_fortify",stacks:2,label:"fixture"});
        addOrStackPassive(p,{id:"res_fortress",label:"fixture"});
      }
      renderPartyTab();
      return play((seed^0x881fb)>>>0);
    }
    function verifyAllRolls(floor,zone,gear){
      camp(floor,zone);
      const p=state.party[0];
      if(gear){
        addOrStackPassive(p,{id:"aug_fortify",stacks:2,label:"fixture"});
        addOrStackPassive(p,{id:"res_fortress",label:"fixture"});
      }
      const out=[];
      for(const c of [0,1]){
        p.gridCol=c;
        renderPartyTab();
        const quotes=quoteParty()[0];
        for(const e of state.enemies){
          const rolls=[];
          for(const r of [0,.25,.5,.75]){
            p.hp=p.maxHp=9000;e.hp=600;Math.random=()=>r;
            enemyAct(e);rolls.push(9000-p.hp);
          }
          out.push({c,e:e.rangeType,rolls,quote:quotes.quote.find(q=>q.type===(e.rangeType==="melee"?"근접":"원거리"))||null});
        }
      }
      return out;
    }
  `);
  const result=(expr)=>JSON.parse(run(`JSON.stringify(${expr})`));
  return {run,result};
}

if (require.main === module) {
  test("formation previews exactly bound the real hit, with and without damage reduction in six terrains",()=>{
    for(const zone of ["saltflats","caldera","redwoodcanopy","geysermarsh","prismcavern","meteorcrater"]){
      for(const gear of [false,true]){
        const rows=boot().result(`verifyAllRolls(10,${JSON.stringify(zone)},${gear})`);
        assert.ok(rows.length>=4,zone);
        for(const row of rows){
          assert.ok(row.quote,zone);
          for(const dmg of row.rolls)assert.ok(row.quote.min<=dmg&&row.quote.max>=dmg,zone);
        }
        for(const c of [0,1])for(const e of new Set(rows.map(r=>r.e))){
          const kind=rows.filter(r=>r.c===c&&r.e===e);
          const actual=kind.flatMap(r=>r.rolls);
          assert.equal(kind[0].quote.min,Math.min(...actual));
          assert.equal(kind[0].quote.max,Math.max(...actual));
        }
      }
    }
  });

  test("native formation change updates current forecast; same terrain effect rounded like combat",()=>{
    const r=boot().result(`(()=>{
      camp(10,"redwoodcanopy");const p=state.party[0];p.hp=25;
      renderPartyTab();const old=quoteParty()[0];
      selectFormationCell(1,1);selectFormationCell(0,1);
      return [old,quoteParty()[0]];
    })()`);
    assert.deepEqual(r.map(x=>x.grid),[[1,1],[0,1]]);
    for(let i=0;i<r[0].quote.length;i++){
      assert.equal(r[0].quote[i].max,Math.max(2,Math.round(r[1].quote[i].max*.85)));
    }
    assert.notEqual(r[0].html,r[1].html);
  });

  test("exact HP lethality, missing type, no prep preview after start",()=>{
    const g=boot().result(`(()=>{
      camp(5,"saltflats");state.enemies=state.enemies.filter(e=>e.rangeType==="melee");
      const p=state.party[0];const max=getPrepHitRanges(p)[0].max;
      p.hp=max;renderPartyTab();const exact=quoteParty()[0].html;
      p.hp=max+1;renderPartyTab();const safe=quoteParty()[0].html;
      el.btnStartBattle.click();return [exact,safe,quoteParty()[0].html];
    })()`);
    assert.match(g[0],/위험/);assert.doesNotMatch(g[1],/위험|원거리/);assert.equal(g[2],null);
  });

  test("legal raw DEF feeding re-renders before starting; no forecast RNG consumption",()=>{
    const r=boot().result(`(()=>{
      camp(6,"saltflats");
      const p=state.party[0];const x=gain("salt_scallop");let draws=0;Math.random=()=>{draws++;return .25;};
      const before=quoteParty()[0];
      feedMember(p.id,x.uid);
      const after=quoteParty()[0];
      return [before,after,draws];
    })()`);
    assert.ok(r[1].def>r[0].def);
    assert.ok(r[1].quote.some((q,i)=>q.max<r[0].quote[i].max));
    assert.equal(r[2],0);
  });

  test("actual 5F Abyssreef earned ingredients can turn a verified one-hit defeat into survival",()=>{
    const cmd='matchNative("abyssreef",3284902686,5,true).target';
    const dry=boot().result(cmd);
    const g=boot();
    g.run(`
      const beforePlay=play;
      play=(seed)=>{
        if(state.stage===5){
          const bardo=state.party[0];
          const claw=state.bag.find(f=>f.baseId==="pearl_claw"&&!f.isSpoiled);
          const liver=state.bag.find(f=>f.baseId==="glow_liver"&&!f.isSpoiled);
          addToPot(claw.uid);addToPot(liver.uid);el.btnCookNow.click();
          const meal=state.bag.find(x=>x.baseDishName==="백년 숙성 사골곰탕");
          feedMember(bardo.id,meal.uid);
        }
        return beforePlay(seed);
      };
    `);
    const fed=g.result(cmd);
    assert.deepEqual(dry.before[0].quote.find(x=>x.type==="원거리"),{type:"원거리",min:15,max:18});
    assert.equal(dry.before[0].hp,13);assert.deepEqual(dry.actual[0].slice(2,5),[16,13,0]);
    assert.equal(dry.phase,"ended");assert.equal(fed.before[0].hp,83);
    assert.deepEqual(fed.actual[0].slice(2,5),[14,100,86]);
    assert.equal(fed.phase,"transition");assert.deepEqual(fed.results.map(p=>[p[0],p[1]]),[["bardo",30],["kain",110]]);
  });
}
module.exports={boot};
