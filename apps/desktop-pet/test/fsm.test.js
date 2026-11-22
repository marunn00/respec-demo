const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { createFsm } = require('../fsm.js');

function mulberry32(seed) {
  let s = seed >>> 0;
  return function() {
    let t = (s += 0x6D2B79F5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('Desktop Pet FSM', () => {
  it('walks at 30-50 px/s for 2-5 s', () => {
    let currentTime = 0;
    const now = () => currentTime;
    const randomVals = [0.5, 0.1, 0.5, 0.5, 0.8];
    let rIdx = 0;
    const random = () => (rIdx < randomVals.length ? randomVals[rIdx++] : 0.5);

    const fsm = createFsm({ now, random, bounds: { minX: 0, maxX: 1000, x: 500 } });
    assert.equal(fsm.tick(100).state, 'IDLE');

    currentTime = 12000;
    const walkStart = fsm.tick(100);
    assert.equal(walkStart.state, 'WALK');

    let totalDx = 0;
    let walkDuration = 0;
    while (true) {
      currentTime += 100;
      const res = fsm.tick(100);
      if (res.state !== 'WALK') break;
      totalDx += Math.abs(res.dx);
      walkDuration += 100;
    }

    assert.ok(walkDuration >= 2000 && walkDuration <= 5000, `duration ${walkDuration} should be between 2000 and 5000ms`);
    const speed = (totalDx / walkDuration) * 1000;
    assert.ok(speed >= 30 && speed <= 50.1, `speed ${speed} should be between 30 and 50 px/s`);
  });

  it('at most 3 moves per minute', () => {
    let currentTime = 0;
    const now = () => currentTime;
    const random = () => 0.0;

    const fsm = createFsm({ now, random, bounds: { minX: 0, maxX: 1000, x: 500 } });
    let moves = 0;
    let lastState = 'IDLE';

    for (let t = 0; t <= 60000; t += 100) {
      currentTime = t;
      const res = fsm.tick(100);
      if (res.state === 'WALK' && lastState !== 'WALK') {
        moves++;
      }
      lastState = res.state;
    }

    assert.ok(moves <= 3, `moves in one minute was ${moves}, must be <= 3`);
  });

  it('one move at most 200 px', () => {
    for (let s = 0; s < 20; s++) {
      let currentTime = 0;
      const now = () => currentTime;
      const rng = mulberry32(s * 777 + 1);
      let callCount = 0;
      const random = () => {
        callCount++;
        if (callCount === 2) return 0.1; // trigger WALK
        return rng();
      };

      const fsm = createFsm({ now, random, bounds: { minX: 0, maxX: 10000, x: 5000 } });
      currentTime = 20000;
      let totalDx = 0;
      let inWalk = false;

      for (let t = 0; t < 200; t++) {
        currentTime += 100;
        const res = fsm.tick(100);
        if (res.state === 'WALK') {
          inWalk = true;
          totalDx += Math.abs(res.dx);
        } else if (inWalk) {
          break;
        }
      }

      assert.ok(totalDx <= 200.01, `move distance ${totalDx} exceeds 200 px limit`);
    }
  });

  it('reverses at bounds', () => {
    let currentTime = 0;
    const now = () => currentTime;
    const randomVals = [0, 0.1, 0.5, 1.0, 0.9];
    let rIdx = 0;
    const random = () => (rIdx < randomVals.length ? randomVals[rIdx++] : 0.5);

    const fsm = createFsm({ now, random, bounds: { minX: 0, maxX: 100, x: 90 } });
    currentTime = 10000;
    let res = fsm.tick(100);
    assert.equal(res.state, 'WALK');
    assert.equal(res.flip, false);

    for (let i = 0; i < 20; i++) {
      currentTime += 100;
      res = fsm.tick(100);
      if (res.state !== 'WALK') break;
      if (res.flip === true) {
        break;
      }
    }
    assert.equal(res.flip, true, 'flip should be true (reversed to left) after reaching bounds');
    assert.ok(res.dx <= 0, 'dx should be non-positive after reversing at right bound');
  });

  it('freezes on mouseenter and in DIALOG', () => {
    let currentTime = 0;
    const now = () => currentTime;
    const randomVals = [0, 0.1, 0.5, 0.5, 0.9];
    let rIdx = 0;
    const random = () => (rIdx < randomVals.length ? randomVals[rIdx++] : 0.5);

    const fsm = createFsm({ now, random, bounds: { minX: 0, maxX: 1000, x: 500 } });
    currentTime = 10000;
    let res = fsm.tick(100);
    assert.equal(res.state, 'WALK');
    assert.notEqual(res.dx, 0);

    fsm.on('mouseenter');
    currentTime += 100;
    res = fsm.tick(100);
    assert.equal(res.dx, 0, 'dx must be 0 while mouse is over pet');

    fsm.on('mouseleave');
    currentTime += 100;
    res = fsm.tick(100);
    assert.ok(res.state === 'WALK' || res.state === 'IDLE');

    fsm.on('dialogopen');
    currentTime += 100;
    res = fsm.tick(100);
    assert.equal(res.state, 'DIALOG');
    assert.equal(res.dx, 0, 'dx must be 0 in DIALOG');

    fsm.on('dialogclose');
    currentTime += 100;
    res = fsm.tick(100);
    assert.equal(res.state, 'IDLE');
  });

  it('CELEBRATE lasts 3 s then returns to IDLE', () => {
    let currentTime = 0;
    const now = () => currentTime;
    const fsm = createFsm({ now, random: () => 0.5, bounds: { minX: 0, maxX: 1000, x: 500 } });

    fsm.on('taskcompleted');
    let res = fsm.tick(100);
    assert.equal(res.state, 'CELEBRATE');
    assert.equal(res.dx, 0);

    currentTime += 2900;
    res = fsm.tick(100);
    assert.equal(res.state, 'CELEBRATE');

    currentTime += 200;
    res = fsm.tick(100);
    assert.equal(res.state, 'IDLE');
  });

  it('REST after 3 minutes without input', () => {
    let currentTime = 0;
    const now = () => currentTime;
    const fsm = createFsm({ now, random: () => 0.8, bounds: { minX: 0, maxX: 1000, x: 500 } });

    currentTime = 150000;
    let res = fsm.tick(100);
    assert.notEqual(res.state, 'REST');

    currentTime = 180001;
    res = fsm.tick(100);
    assert.equal(res.state, 'REST');
    assert.equal(res.dx, 0);

    fsm.on('userinput');
    res = fsm.tick(100);
    assert.equal(res.state, 'IDLE');
  });

  it('never leaves the work area by more than 32 px for any random sequence (property-style loop of 1000 seeds)', () => {
    for (let seed = 1; seed <= 1000; seed++) {
      let currentTime = 0;
      const now = () => currentTime;
      const rng = mulberry32(seed);
      const minX = 100;
      const maxX = 900;
      const initialX = minX + Math.floor(rng() * (maxX - minX));

      const fsm = createFsm({
        now,
        random: rng,
        bounds: { minX, maxX, x: initialX },
      });

      let currentX = initialX;
      for (let step = 0; step < 120; step++) {
        currentTime += 100;
        const evRoll = rng();
        if (evRoll < 0.02) fsm.on('mouseenter');
        else if (evRoll < 0.04) fsm.on('mouseleave');
        else if (evRoll < 0.05) fsm.on('taskcompleted');
        else if (evRoll < 0.07) fsm.on('userinput');

        const res = fsm.tick(100);
        currentX += res.dx;

        assert.ok(
          currentX >= minX - 32 && currentX <= maxX + 32,
          `Seed ${seed} step ${step}: x=${currentX} left bounds [${minX - 32}, ${maxX + 32}]`
        );
      }
    }
  });
});
