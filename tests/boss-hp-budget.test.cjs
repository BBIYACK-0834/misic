const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const game = fs.readFileSync(path.join(__dirname, "../game.js"), "utf8");
const context = vm.createContext({
  document: { getElementById: () => ({ getContext: () => ({}), addEventListener: () => {} }) },
  localStorage: { getItem: () => null },
  console,
});
vm.runInContext(game.slice(0, game.indexOf("// Listeners")), context);
const api = vm.runInContext(`({
  biomes: BIOMES,
  boss: BOSS_MONSTER,
  chooseBiome: (id) => { state.biomeId = id; },
  spawn: spawnEnemiesForSubWave,
})`, context);
const plain = (x) => JSON.parse(JSON.stringify(x));

function oldBudget(biome, floor) {
  const major = floor % 50 === 0;
  const scale = (1 + (floor - 1) * 0.12) * Math.pow(1.012, Math.max(0, floor - 10));
  const boss = Math.round(api.boss.hp * (0.45 + floor * 0.045) * (major ? 1.5 : 1));
  const guards = Array.from({ length: major ? 4 : 2 }, (_, i) => {
    const tpl = biome.monsters[i % biome.monsters.length];
    return { hp: Math.round(tpl.hp * scale * 1.15), atk: Math.round(tpl.atk * scale) };
  });
  return { boss, guards, sum: boss + guards.reduce((sum, g) => sum + g.hp, 0) };
}

test("boss-wave HP budget holds across all biomes and Classic plus early Endless floors", () => {
  let changed = 0, unchanged = 0;
  for (const [id, biome] of Object.entries(api.biomes)) {
    api.chooseBiome(id);
    for (let floor = 10; floor <= 250; floor += 10) {
      const old = oldBudget(biome, floor);
      const [boss, ...guards] = plain(api.spawn(floor, 2));
      assert.equal(guards.length, old.guards.length);
      assert.equal(boss.hp + guards.reduce((sum, guard) => sum + guard.hp, 0), old.sum);
      assert.ok(boss.hp >= Math.ceil(Math.max(...guards.map((g) => g.hp)) * 1.5));
      assert.equal(boss.atk, Math.round(api.boss.atk * (0.55 + floor * 0.025)));
      for (const unit of [boss, ...guards]) {
        assert.ok(Number.isInteger(unit.hp) && unit.hp >= 1);
        assert.equal(unit.hp, unit.maxHp);
      }
      assert.deepEqual(guards.map((g) => g.atk), old.guards.map((g) => g.atk));
      if (old.boss >= Math.ceil(Math.max(...old.guards.map((g) => g.hp)) * 1.5)) {
        unchanged++;
        assert.equal(boss.hp, old.boss);
        assert.deepEqual(guards.map((g) => g.hp), old.guards.map((g) => g.hp));
      } else {
        changed++;
        assert.ok(boss.hp > old.boss);
      }
    }
  }
  assert.ok(changed > 0 && unchanged > 0);
});

test("ordinary waves and the first wave on a boss floor have no boss or guards", () => {
  api.chooseBiome(Object.keys(api.biomes)[0]);
  for (const floor of [1, 9, 10, 149, 200]) {
    const wave = plain(api.spawn(floor, 1));
    assert.equal(wave.length, Math.min(6, 2 + Math.floor(floor / 6)));
    assert.ok(wave.every((unit) => unit.id.startsWith("e-") && !unit.isBoss));
  }
});
