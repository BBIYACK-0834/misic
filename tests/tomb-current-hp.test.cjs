const assert=require("node:assert/strict"),{test}=require("node:test");
const {boot}=require("./tomb-current-hp-runtime.cjs");
function exercise(kind,roll,hp=80){
  return boot().read(`(()=>{
    camp(3,"saltflats");state.gold=14;state.party[0].hp=${hp};
    return uncover("${kind}",12345,${roll});
  })()`);
}

test("actual failed Tomb dialog removes one quarter of current HP, not maximum HP",()=>{
  const r=exercise("risk",.8);
  assert.deepEqual(r.after.party[0].slice(1,3),[60,195]);
  assert.equal(r.after.wallet,14);
  assert.match(r.phrase,/현재 HP -25%/);
  assert.equal(r.seenEvent,true);
});

test("the displayed success boundary, loot, and guaranteed path payout stay unchanged",()=>{
  const yes=exercise("risk",.59999),no=exercise("risk",.60),safe=exercise("safe",.60);
  assert.deepEqual([yes.after.wallet,no.after.wallet,safe.after.wallet],[44,14,29]);
  assert.deepEqual([yes.after.party[0][1],no.after.party[0][1],safe.after.party[0][1]],[80,60,80]);
  assert.equal(yes.after.bag.reduce((s,p)=>s+p[1],0),2);
  assert.equal(no.after.bag.length,0);
  assert.equal(safe.after.bag.length,0);
});

test("full health and the existing low-health floor are unchanged",()=>{
  assert.equal(exercise("risk",.8,195).after.party[0][1],146);
  assert.equal(exercise("risk",.8,10).after.party[0][1],10);
});

test("failed Tomb poison changes HP, not costs or already-available recruitment",()=>{
  const q=`attempt("caldera",5,387276917,"buy","risk",.8)`;
  const r=boot().read(q);
  assert.ok(r.reached&&r.failed);
  assert.deepEqual(r.before.party.map(p=>p.slice(0,3)),[["bardo",80,257],["bram",89,170]]);
  assert.deepEqual(r.event.after.party.map(p=>p.slice(0,3)),[["bardo",60,257],["bram",67,170]]);
  assert.equal(r.event.after.wallet,24);
  assert.equal(r.recruited,null);
  assert.equal(r.battle.phase,"transition");
});

test("other event damage still uses its authored max-HP and current-HP rules",()=>{
  for(const [which,idx,expected] of [[.01,1,41],[.31,1,45],[.9,0,66],[.9,1,80]]){
    const r=boot().read(`(()=>{
      camp(3,"saltflats");state.party[0].hp=80;
      Math.random=()=>${which};openSurvivalEvent(3);
      Math.random=()=>.92;el.eventChoices.children[${idx}].click();
      return snapshot();
    })()`);
    assert.equal(r.party[0][1],expected);
  }
});
