// Finite policy model. Not AttoLang compiler, native host or physical-device evidence.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

function admitted(p) {
  return p.scene_alive && p.live_generation > 0 &&
    p.claimed_generation === p.live_generation &&
    p.owning_scene > 0 && p.active_scene === p.owning_scene &&
    p.on_ui_thread && !p.callback_active && p.capability_granted;
}

function denied(p) {
  return !p.scene_alive || p.live_generation <= 0 ||
    p.claimed_generation !== p.live_generation ||
    p.owning_scene <= 0 || p.active_scene !== p.owning_scene ||
    !p.on_ui_thread || p.callback_active || !p.capability_granted;
}

const bits = [false, true];
test('exhaustive policy lattice: every denied authority cannot mutate', () => {
  let count = 0, successes = 0;
  for (const live_generation of [0, 1, 2, 3])
    for (const claimed_generation of [0, 1, 2, 3])
      for (const owning_scene of [0, 1, 2])
        for (const active_scene of [0, 1, 2])
          for (const scene_alive of bits)
            for (const on_ui_thread of bits)
              for (const callback_active of bits)
                for (const capability_granted of bits) {
                  const p = { live_generation, claimed_generation, owning_scene,
                    active_scene, scene_alive, on_ui_thread, callback_active,
                    capability_granted };
                  assert.equal(denied(p), !admitted(p));
                  if (admitted(p)) successes++;
                  count++;
                }
  assert.equal(count, 4 * 4 * 3 * 3 * 16);
  assert.equal(successes, 3 * 2);
});

const initial = Object.freeze({ generation: 1, scene: 1, alive: true,
  handle_generation: 0, handle_scene: 0, has_handle: false,
  on_ui_thread: true, callback_active: false, capability_granted: true,
  accepted: 0, rejected: 0 });
const events = ['issue', 'restart', 'destroy', 'switch_scene', 'toggle_thread',
  'toggle_callback', 'revoke', 'grant', 'mutate'];
function policy(s) {
  return !denied({ live_generation: s.generation,
    claimed_generation: s.handle_generation, owning_scene: s.handle_scene,
    active_scene: s.scene, scene_alive: s.alive && s.has_handle,
    on_ui_thread: s.on_ui_thread, callback_active: s.callback_active,
    capability_granted: s.capability_granted });
}
function transition(s, event) {
  switch (event) {
    case 'issue': return s.alive ? { ...s, has_handle: true,
      handle_generation: s.generation, handle_scene: s.scene } : s;
    case 'restart': return s.generation < 3 ? { ...s, generation: s.generation + 1,
      alive: true, callback_active: false } : s;
    case 'destroy': return { ...s, alive: false };
    case 'switch_scene': return { ...s, scene: 3 - s.scene };
    case 'toggle_thread': return { ...s, on_ui_thread: !s.on_ui_thread };
    case 'toggle_callback': return { ...s, callback_active: !s.callback_active };
    case 'revoke': return { ...s, capability_granted: false };
    case 'grant': return { ...s, capability_granted: true };
    case 'mutate': return policy(s)
      ? { ...s, accepted: Math.min(s.accepted + 1, 2) }
      : { ...s, rejected: Math.min(s.rejected + 1, 2) };
    default: throw new Error('unknown event ' + event);
  }
}

test('bounded interleavings preserve incarnation and mutation admission', () => {
  let frontier = [initial];
  const visited = new Set([JSON.stringify(initial)]);
  let staleDenied = false, permissionDenied = false, wrongThreadDenied = false;
  let callbackDenied = false, crossSceneDenied = false, normalAdmitted = false;
  for (let depth = 0; depth < 8 && frontier.length; depth++) {
    const next = [];
    for (const s of frontier) for (const event of events) {
      const t = transition(s, event);
      if (event === 'mutate') {
        const allowed = policy(s);
        assert.equal(t.accepted - s.accepted, allowed && s.accepted < 2 ? 1 : 0);
        assert.equal(t.rejected - s.rejected, !allowed && s.rejected < 2 ? 1 : 0);
        if (!allowed && s.has_handle && s.handle_generation !== s.generation) staleDenied = true;
        if (!allowed && !s.capability_granted && s.has_handle) permissionDenied = true;
        if (!allowed && !s.on_ui_thread && s.has_handle) wrongThreadDenied = true;
        if (!allowed && s.callback_active && s.has_handle) callbackDenied = true;
        if (!allowed && s.has_handle && s.handle_scene !== s.scene) crossSceneDenied = true;
        if (allowed) normalAdmitted = true;
      } else {
        assert.equal(t.accepted, s.accepted);
        assert.equal(t.rejected, s.rejected);
      }
      assert.ok(t.generation >= s.generation && t.generation <= 3);
      if (event === 'restart' && s.generation < 3 && s.has_handle)
        assert.equal(policy(t), false, 'old handles must stay fenced');
      const key = JSON.stringify(t);
      if (!visited.has(key)) { visited.add(key); next.push(t); }
    }
    frontier = next;
  }
  assert.ok(visited.size > 150, 'non-vacuous state count');
  assert.ok([staleDenied, permissionDenied, wrongThreadDenied, callbackDenied,
    crossSceneDenied, normalAdmitted].every(Boolean), 'risk witnesses exercised');
});

test('AttoLang pure policy reference exists without claiming execution', () => {
  const source = readFileSync(new URL('../src/authority_oracles.atto', import.meta.url), 'utf8');
  for (const token of ['define module authority_oracles', 'mutation_denied(',
    'self_check()', 'claimed_generation != live_generation',
    'active_scene != owning_scene', '!on_ui_thread', 'callback_active',
    '!capability_granted']) assert.ok(source.includes(token), token);
});
