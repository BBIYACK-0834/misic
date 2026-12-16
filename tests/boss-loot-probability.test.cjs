const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const scripts = [...html.matchAll(/<script src="([^"]+)">/g)].map(([, file]) =>
  [file, fs.readFileSync(path.join(root, file), "utf8")]
);

function boot() {
  const elements = new Map();
  const storage = new Map();
  function element() {
    return {
      setAttribute() {}, classList: { add() {}, remove() {}, toggle() {} }, style: {},
      addEventListener() {}, getContext: () => ({}), querySelector: () => element(),
      querySelectorAll: () => [], appendChild() {},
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
    setTimeout() {}, clearTimeout() {}, requestAnimationFrame() {}, window: {},
  });
  const run = (code, filename) => vm.runInContext(code, ctx, { filename });
  run("Math.random = () => 0.9");
  for (const [file, code] of scripts) run(code, file);
  run(`
    let lastVictim;
    function rollGroundDrop({ stage = 1, wave = getSubWaveCount(stage), boss = false,
                              priorDrops = 1, alone = true, biome = "saltflats", roll }) {
      state.stage = stage;
      state.mode = stage > 200 ? "endless" : "classic";
      state.biomeId = biome;
      state.subWave = wave;
      state.maxSubWaves = getSubWaveCount(stage);
      state.dropsThisStage = priorDrops;
      state.groundDrops = [];
      state.floatTexts = [];
      state.enemies = spawnEnemiesForSubWave(stage, wave);
      lastVictim = state.enemies.find((e) => boss ? e.isBoss : !e.isBoss);
      if (alone) state.enemies = [lastVictim];
      lastVictim.hp = 0;
      Math.random = () => roll;
      checkMonsterDeath(lastVictim);
      return state.groundDrops.map((d) => ({ id: d.ingId, prime: d.isPrime }));
    }
  `);
  return run;
}

function drop(run, opts) {
  return JSON.parse(run(`JSON.stringify(rollGroundDrop(${JSON.stringify(opts)}))`));
}

const sample = [
  [10, "glow_liver", "aged_loin"],
  [50, "chitin_marrow", "aged_loin"],
  [100, "frost_nerve", "onsen_yolk"],
  [150, "pearl_claw", "glow_liver"],
  [200, "glow_liver", "pearl_claw"],
  [250, "glow_liver", "aged_loin"],
];

for (const [stage, rare, common] of sample) {
  test(`${stage}F boss ground drops follow authored 50/50 weights after the floor minimum was already met`, () => {
    const run = boot();
    const tally = { rare: 0, common: 0, none: 0, unexpected: 0 };
    // One sample from each 1% bucket, independent of the stage's minimum-drop fallback.
    for (let i = 0; i < 100; i++) {
      const result = drop(run, { stage, boss: true, roll: (i + 0.5) / 100 });
      if (!result.length) tally.none++;
      else if (result.length !== 1 || result[0].prime) tally.unexpected++;
      else if (result[0].id === rare) tally.rare++;
      else if (result[0].id === common) tally.common++;
      else tally.unexpected++;
    }
    assert.deepEqual(tally, { rare: 50, common: 50, none: 0, unexpected: 0 });
  });
}

test("Waterfall's prime bonus does not shift or upgrade 50F boss loot, including cutoffs", () => {
  const run = boot();
  const options = { stage: 50, boss: true, biome: "crimsonfalls", alone: false };
  assert.deepEqual(drop(run, { ...options, roll: 0.4999 }), [{ id: "chitin_marrow", prime: false }]);
  assert.deepEqual(drop(run, { ...options, roll: 0.5000 }), [{ id: "aged_loin", prime: false }]);
  assert.deepEqual(drop(run, { ...options, roll: 0.99 }), [{ id: "aged_loin", prime: false }]);
  run("checkMonsterDeath(lastVictim)");
  assert.equal(run("state.groundDrops.length"), 1);
  assert.equal(run("state.bag.length"), 0, "ground drops are not automatic inventory collection");
});

test("ordinary prime drops still honor the regional +12 percentage points", () => {
  const run = boot();
  assert.deepEqual(drop(run, { roll: 0.1499 }), [{ id: "salt_scallop", prime: true }]);
  assert.deepEqual(drop(run, { roll: 0.15 }), [{ id: "salt_scallop", prime: false }]);
  assert.deepEqual(drop(run, { roll: 0.65 }), []);
  const options = { biome: "crimsonfalls" };
  assert.deepEqual(drop(run, { ...options, roll: 0.2699 }), [{ id: "upstream_belly", prime: true }]);
  assert.deepEqual(drop(run, { ...options, roll: 0.27 }), [{ id: "upstream_belly", prime: false }]);
  assert.deepEqual(drop(run, { ...options, roll: 0.77 }), []);
});

test("an extreme synthetic biome bonus still cannot exceed the existing 45% prime cap", () => {
  const run = boot();
  run('BIOMES.crimsonfalls.trait.primeBonus = 0.60');
  const options = { biome: "crimsonfalls" };
  assert.deepEqual(drop(run, { ...options, roll: 0.4499 }), [{ id: "upstream_belly", prime: true }]);
  assert.deepEqual(drop(run, { ...options, roll: 0.45 }), [{ id: "upstream_belly", prime: false }]);
  assert.deepEqual(drop(run, { ...options, roll: 0.95 }), []);
});

test("minimum-drop fallback still applies on the last kill only if this floor has no prior drop", () => {
  const run = boot();
  const roll = 0.99;
  assert.deepEqual(drop(run, { roll, priorDrops: 0 }), [{ id: "salt_scallop", prime: false }]);
  assert.deepEqual(drop(run, { roll, priorDrops: 1 }), []);
  assert.deepEqual(drop(run, { roll, priorDrops: 0, alone: false }), []);
  assert.deepEqual(drop(run, { roll, priorDrops: 0, stage: 10, wave: 1 }), []);
});
