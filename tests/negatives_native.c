/* Executes the contract's native negatives against the real runtime. Each case
 * prints "<id> PASS" once its attack has been denied; an assert aborts the run,
 * and the runner treats any case it did not see as failed. Run under ASan, UBSan
 * and TSan. */
#include <pthread.h>
#include "host_adapter.h"
#include "attoxp_handle_table.h"

/* A guest with two shapes: any state from 0 up shows a label and two buttons;
 * state -1, reached through action 9, shows only the label. */
static int64_t major_(void) { return 1; }
static int64_t minor_(void) { return 0; }
static int64_t init_(void) { return 0; }
static int64_t update_(int64_t s, int64_t a) { return a == 1 ? s + 1 : a == 9 ? -1 : s; }
static int64_t count_(int64_t s) { return s < 0 ? 2 : 4; }
static int64_t kind_(int64_t s, int64_t n) { (void)s; return n == 0 ? AXP_NODE_COLUMN : n == 1 ? AXP_NODE_TEXT : AXP_NODE_BUTTON; }
static int64_t parent_(int64_t s, int64_t n) { (void)s; return n == 0 ? -1 : 0; }
static int64_t action_(int64_t s, int64_t n) { (void)s; return n == 2 ? 1 : n == 3 ? 9 : 0; }
static int64_t len_(int64_t s, int64_t n) { (void)s; return n == 0 ? 0 : 1; }
static int64_t byte_(int64_t s, int64_t n, int64_t p) { (void)p; return 'a' + (s < 0 ? 0 : s % 3) + n; }
static const axp_guest_v1 G = {major_, minor_, init_, update_, count_, kind_, parent_, action_, len_, byte_};

static host h;
#define PASS(id) puts(id " PASS")
static axp_app *open_started(void) {
  axp_app *a = host_open(&h, &G);
  assert(axp_app_start(a) == AXP_UI_OK);
  return a;
}
static void done(axp_app *a) {
  axp_app_close(a);
  axp_app_destroy(a);
}

static void n001_stale_generation(void) {
  axp_app *a = open_started();
  axp_ui_handle_v1 t = h.nodes[3].token;
  t.generation += 1;
  assert(axp_app_press(a, t) == AXP_UI_STALE);
  t.generation -= 2;
  assert(axp_app_press(a, t) == AXP_UI_STALE);
  done(a);
  PASS("N001");
}

/* A removed button's table slot gets reused; the old token must not revive. */
static void n002_slot_reuse_aba(void) {
  axp_app *a = open_started();
  const axp_ui_handle_v1 old = h.nodes[3].token;
  assert(axp_app_press(a, h.nodes[4].token) == AXP_UI_QUEUED); /* to the label-only shape */
  assert(axp_app_drain(a) == AXP_UI_OK);
  assert(!h.nodes[3].live);
  /* Back to a shape with a button at the same node id, in a reused slot. */
  axp_ui_batch_v1 b;
  uint8_t bytes[128];
  axp_wire_writer w;
  axp_wire_writer_init(&w, bytes, sizeof bytes);
  axp_wire_write_create(&w, AXP_NODE_BUTTON, 3, 1, 1, (const uint8_t *)"new", 3);
  memset(&b, 0, sizeof b);
  b.struct_size = sizeof b;
  b.scene = axp_app_scene(a);
  b.expected_revision = axp_app_revision(a);
  b.encoded_data = bytes;
  b.encoded_size = (uint32_t)w.size;
  b.operation_count = w.op_count;
  assert(axp_app_submit(a, &b) == AXP_UI_OK);
  assert(h.nodes[3].live);
  assert(h.nodes[3].token.nonce_hi != old.nonce_hi || h.nodes[3].token.nonce_lo != old.nonce_lo);
  assert(axp_app_press(a, old) == AXP_UI_STALE);
  assert(axp_app_press(a, h.nodes[3].token) == AXP_UI_QUEUED);
  done(a);
  PASS("N002");
}

static void n003_cross_scene(void) {
  static host other;
  axp_app *a = open_started();
  const axp_ui_handle_v1 foreign = h.nodes[3].token;
  axp_app *b = host_open(&other, &G);
  assert(axp_app_start(b) == AXP_UI_OK);
  assert(axp_app_press(b, foreign) == AXP_UI_STALE);
  assert(axp_app_press(a, other.nodes[3].token) == AXP_UI_STALE);
  assert(axp_app_pending_events(a) == 0 && axp_app_pending_events(b) == 0);
  axp_app_close(b);
  axp_app_destroy(b);
  done(a);
  PASS("N003");
}

/* The table binds owners below the app API; exercise that binding directly. */
static void n004_cross_actor_owner(void) {
  static axp_handle_table t;
  assert(axp_table_init(&t) == AXP_H_OK);
  const axp_principal owner = {1, 2, 3}, other_actor = {1, 2, 4}, other_scene = {1, 9, 3}, other_app = {9, 2, 3};
  axp_handle token;
  assert(axp_table_open(&t, owner, 2, 77, 88, &token) == AXP_H_OK);
  assert(axp_table_check(&t, owner, 2, token) == AXP_H_OK);
  assert(axp_table_check(&t, other_actor, 2, token) == AXP_H_DENIED);
  assert(axp_table_check(&t, other_scene, 2, token) == AXP_H_DENIED);
  assert(axp_table_check(&t, other_app, 2, token) == AXP_H_DENIED);
  assert(axp_table_check(&t, owner, 1, token) == AXP_H_DENIED);
  assert(axp_table_revoke(&t, other_actor, 2, token) == AXP_H_DENIED);
  assert(axp_table_check(&t, owner, 2, token) == AXP_H_OK);
  assert(axp_table_close_scene(&t, 1, 2) == AXP_H_OK);
  assert(axp_table_destroy(&t) == AXP_H_OK);
  PASS("N004");
}

static void *press_loop(void *ctx) {
  void **args = ctx;
  for (int i = 0; i < 20000; ++i) {
    const axp_ui_result s = axp_app_press(args[0], *(const axp_ui_handle_v1 *)args[1]);
    assert(s == AXP_UI_QUEUED || s == AXP_UI_QUOTA || s == AXP_UI_CLOSED_SCENE);
  }
  return NULL;
}
static void n005_scene_dispose_race(void) {
  axp_app *a = open_started();
  const axp_ui_handle_v1 token = h.nodes[3].token;
  void *args[2] = {a, (void *)&token};
  pthread_t threads[3];
  for (int i = 0; i < 3; ++i) assert(!pthread_create(&threads[i], NULL, press_loop, args));
  assert(axp_app_close(a) == AXP_UI_OK);
  for (int i = 0; i < 3; ++i) assert(!pthread_join(threads[i], NULL));
  assert(axp_app_press(a, token) == AXP_UI_CLOSED_SCENE);
  assert(axp_app_pending_events(a) == 0);
  axp_app_destroy(a);
  PASS("N005");
}

static void n006_wrong_ui_thread(void) {
  axp_app *a = host_open(&h, &G);
  h.on_ui = 0;
  assert(axp_app_start(a) == AXP_UI_WRONG_THREAD);
  assert(h.creates == 0);
  h.on_ui = 1;
  assert(axp_app_start(a) == AXP_UI_OK);
  assert(axp_app_press(a, h.nodes[3].token) == AXP_UI_QUEUED);
  const int sets = h.sets;
  h.on_ui = 0;
  assert(axp_app_drain(a) == AXP_UI_WRONG_THREAD);
  assert(h.sets == sets);
  h.on_ui = 1;
  done(a);
  PASS("N006");
}

static void n007_callback_reentrancy(void) {
  axp_app *a = open_started();
  assert(axp_app_press(a, h.nodes[3].token) == AXP_UI_QUEUED);
  h.reentrant_commit = 1; /* set_text re-enters the drain during a live commit */
  assert(axp_app_drain(a) == AXP_UI_OK);
  h.reentrant_commit = 0;
  assert(h.reentry == AXP_UI_REENTRANT);
  done(a);
  PASS("N007");
}

static void submit_of(axp_app *a, axp_ui_batch_v1 *b, const uint8_t *bytes, const axp_wire_writer *w) {
  memset(b, 0, sizeof *b);
  b->struct_size = sizeof *b;
  b->scene = axp_app_scene(a);
  b->expected_revision = axp_app_revision(a);
  b->encoded_data = bytes;
  b->encoded_size = (uint32_t)w->size;
  b->operation_count = w->op_count;
}

/* The last operation in the batch is invalid; none of the earlier ones may land. */
static void n008_transaction_partial_commit(void) {
  axp_app *a = open_started();
  const uint64_t revision = axp_app_revision(a);
  char before[64];
  strcpy(before, h.nodes[2].text);
  uint8_t bytes[256];
  axp_wire_writer w;
  axp_wire_writer_init(&w, bytes, sizeof bytes);
  axp_wire_write_set_text(&w, 2, (const uint8_t *)"partial", 7);
  axp_wire_write_set_text(&w, 3, (const uint8_t *)"partial", 7);
  axp_wire_write_remove(&w, 99);
  axp_ui_batch_v1 b;
  submit_of(a, &b, bytes, &w);
  const int sets = h.sets;
  assert(axp_app_submit(a, &b) == AXP_UI_BAD_ARGUMENT);
  assert(h.sets == sets && !strcmp(h.nodes[2].text, before) && axp_app_revision(a) == revision);
  assert(!axp_app_quarantined(a));
  done(a);
  PASS("N008");
}

static void n009_duplicate_node(void) {
  axp_app *a = open_started();
  uint8_t bytes[256];
  axp_wire_writer w;
  axp_wire_writer_init(&w, bytes, sizeof bytes);
  axp_wire_write_create(&w, AXP_NODE_TEXT, 2, 1, 0, (const uint8_t *)"dup", 3);
  axp_ui_batch_v1 b;
  submit_of(a, &b, bytes, &w);
  assert(axp_app_submit(a, &b) == AXP_UI_BAD_ARGUMENT);
  axp_wire_writer_init(&w, bytes, sizeof bytes);
  axp_wire_write_create(&w, AXP_NODE_TEXT, 9, 1, 0, NULL, 0);
  axp_wire_write_create(&w, AXP_NODE_TEXT, 9, 1, 0, NULL, 0);
  submit_of(a, &b, bytes, &w);
  assert(axp_app_submit(a, &b) == AXP_UI_BAD_ARGUMENT);
  done(a);
  PASS("N009");
}

/* Cycles are unrepresentable: a parent must already exist and come earlier. */
static int64_t parent_cycle(int64_t s, int64_t n) { (void)s; return n == 0 ? -1 : n == 1 ? 2 : n - 1; }
static int64_t parent_self(int64_t s, int64_t n) { (void)s; return n == 0 ? -1 : n; }
static void n010_cyclic_ancestry(void) {
  axp_guest_v1 g = G;
  g.node_parent = parent_cycle;
  axp_app *a = host_open(&h, &g);
  assert(axp_app_start(a) == AXP_UI_QUARANTINED);
  assert(h.creates == 0);
  done(a);
  g.node_parent = parent_self;
  a = host_open(&h, &g);
  assert(axp_app_start(a) == AXP_UI_QUARANTINED);
  done(a);
  /* And over the wire: a node cannot adopt a parent created later in the batch. */
  a = open_started();
  uint8_t bytes[256];
  axp_wire_writer w;
  axp_wire_writer_init(&w, bytes, sizeof bytes);
  axp_wire_write_create(&w, AXP_NODE_COLUMN, 10, 11, 0, NULL, 0);
  axp_wire_write_create(&w, AXP_NODE_COLUMN, 11, 10, 0, NULL, 0);
  axp_ui_batch_v1 b;
  submit_of(a, &b, bytes, &w);
  assert(axp_app_submit(a, &b) == AXP_UI_BAD_ARGUMENT);
  done(a);
  PASS("N010");
}

static void n011_stale_revision(void) {
  axp_app *a = open_started();
  uint8_t bytes[64];
  axp_wire_writer w;
  axp_wire_writer_init(&w, bytes, sizeof bytes);
  axp_wire_write_set_text(&w, 2, (const uint8_t *)"x", 1);
  axp_ui_batch_v1 b;
  submit_of(a, &b, bytes, &w);
  b.expected_revision = axp_app_revision(a) + 1;
  assert(axp_app_submit(a, &b) == AXP_UI_REVISION);
  b.expected_revision = axp_app_revision(a);
  assert(axp_app_submit(a, &b) == AXP_UI_OK);
  assert(axp_app_submit(a, &b) == AXP_UI_REVISION); /* no replay of a committed batch */
  done(a);
  PASS("N011");
}

static void n012_oversized_batch(void) {
  static uint8_t bytes[ATTOXP_UI_MAX_BYTES + 64];
  axp_app *a = open_started();
  axp_wire_writer w;
  axp_wire_writer_init(&w, bytes, sizeof bytes);
  axp_wire_write_set_text(&w, 2, (const uint8_t *)"x", 1);
  axp_ui_batch_v1 b;
  submit_of(a, &b, bytes, &w);
  b.encoded_size = ATTOXP_UI_MAX_BYTES + 1u;
  assert(axp_app_submit(a, &b) == AXP_UI_BAD_ARGUMENT);
  b.encoded_size = (uint32_t)w.size;
  b.operation_count = ATTOXP_UI_MAX_OPS + 1u;
  assert(axp_app_submit(a, &b) == AXP_UI_BAD_ARGUMENT);
  done(a);
  PASS("N012");
}

static void n013_event_queue_overflow(void) {
  axp_app *a = open_started();
  const axp_ui_handle_v1 token = h.nodes[3].token;
  int queued = 0;
  while (axp_app_press(a, token) == AXP_UI_QUEUED) queued++;
  assert(queued == 64 && axp_app_press(a, token) == AXP_UI_QUOTA);
  assert(axp_app_drain(a) == AXP_UI_OK && axp_app_state(a) == 64);
  assert(axp_app_press(a, token) == AXP_UI_QUEUED); /* recovers once drained */
  done(a);
  PASS("N013");
}

/* The guest's only channel is i64. A pointer-shaped value is a number: nothing
 * dereferences it, and every bounded field rejects it outright. */
static int64_t ptr_action(int64_t s, int64_t n) { (void)s; return n == 2 ? (int64_t)(intptr_t)&h : 0; }
static int64_t seen_action;
static int64_t ptr_update(int64_t s, int64_t a) { seen_action = a; return s; }
static int64_t ptr_value(int64_t s, int64_t n) { (void)s; (void)n; return (int64_t)(intptr_t)&h; }
static int64_t ptr_text_len(int64_t s, int64_t n) { (void)s; (void)n; return (int64_t)(intptr_t)&h; }
static int64_t ptr_count(int64_t s) { (void)s; return (int64_t)(intptr_t)&h; }
static void n019_raw_pointer_channel(void) {
  axp_guest_v1 g = G;
  g.node_action = ptr_action;
  g.update = ptr_update;
  axp_app *a = host_open(&h, &g);
  assert(axp_app_start(a) == AXP_UI_OK);
  assert(axp_app_press(a, h.nodes[3].token) == AXP_UI_QUEUED);
  assert(axp_app_drain(a) == AXP_UI_OK);
  assert(seen_action == (int64_t)(intptr_t)&h); /* came back as an opaque integer */
  done(a);
  g = G;
  g.node_count = ptr_count;
  a = host_open(&h, &g);
  assert(axp_app_start(a) == AXP_UI_QUARANTINED);
  done(a);
  g = G;
  g.node_kind = ptr_value;
  a = host_open(&h, &g);
  assert(axp_app_start(a) == AXP_UI_QUARANTINED);
  done(a);
  g = G;
  g.node_text_len = ptr_text_len;
  a = host_open(&h, &g);
  assert(axp_app_start(a) == AXP_UI_QUARANTINED);
  done(a);
  PASS("N019");
}

int main(void) {
  n001_stale_generation();
  n002_slot_reuse_aba();
  n003_cross_scene();
  n004_cross_actor_owner();
  n005_scene_dispose_race();
  n006_wrong_ui_thread();
  n007_callback_reentrancy();
  n008_transaction_partial_commit();
  n009_duplicate_node();
  n010_cyclic_ancestry();
  n011_stale_revision();
  n012_oversized_batch();
  n013_event_queue_overflow();
  n019_raw_pointer_channel();
  return 0;
}
