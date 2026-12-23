/* Linked committed IR guest -> ABI glue -> native runtime -> host adapter.
 * This is NOT proof of official compiler provenance or platform device E2E. */
#include "host_adapter.h"
#include <stdint.h>
#include <stdio.h>

enum { ROUNDS = 128, INTERLEAVED_PRESSES = 8 };
static host scenes[2];

static axp_ui_handle_v1 live_button(const host *h) {
  for (uint32_t id = 1; id <= AXP_UI_MAX_NODES; ++id)
    if (h->nodes[id].live && h->nodes[id].kind == AXP_NODE_BUTTON)
      return h->nodes[id].token;
  assert(0 && "linked guest has no live button");
  return (axp_ui_handle_v1){0};
}

static axp_app *start_guest(host *h) {
  axp_app *app = host_open(h, axp_guest_linked());
  assert(axp_app_start(app) == AXP_UI_OK);
  assert(axp_app_revision(app) == 1);
  assert(h->commits == 1 && h->quarantines == 0);
  return app;
}

static void run_round(unsigned round) {
  axp_app *first = start_guest(&scenes[0]);
  axp_app *second = start_guest(&scenes[1]);
  const axp_ui_handle_v1 first_ticket = live_button(&scenes[0]);
  const axp_ui_handle_v1 second_ticket = live_button(&scenes[1]);

  /* A ticket for another scene cannot authorize the same linked guest. */
  assert(axp_app_press(first, second_ticket) == AXP_UI_STALE);
  assert(axp_app_press(second, first_ticket) == AXP_UI_STALE);
  assert(axp_app_pending_events(first) == 0);
  assert(axp_app_pending_events(second) == 0);

  const int64_t old_state = axp_app_state(first);
  const uint64_t old_revision = axp_app_revision(first);
  const uint64_t old_trace = axp_app_trace(first);
  assert(axp_app_press(first, first_ticket) == AXP_UI_QUEUED);
  assert(axp_app_pending_events(first) == 1);
  if ((round & 1u) == 0u) {
    const int commits = scenes[0].commits;
    scenes[0].on_ui = 0;
    assert(axp_app_drain(first) == AXP_UI_WRONG_THREAD);
    scenes[0].on_ui = 1;
    assert(scenes[0].commits == commits);
    assert(axp_app_pending_events(first) == 1);
  }
  assert(axp_app_drain(first) == AXP_UI_OK);
  assert(axp_app_pending_events(first) == 0);
  assert(axp_app_state(first) != old_state);
  assert(axp_app_revision(first) > old_revision);
  assert(axp_app_trace(first) != old_trace);

  /* Exercise real guest transitions and native diff/commit cycles. */
  for (unsigned i = 0; i < INTERLEAVED_PRESSES; ++i) {
    const axp_ui_handle_v1 token = live_button(&scenes[0]);
    assert(axp_app_press(first, token) == AXP_UI_QUEUED);
    assert(axp_app_drain(first) == AXP_UI_OK);
    assert(axp_app_pending_events(first) == 0);
    assert(!axp_app_quarantined(first));
    assert(scenes[0].quarantines == 0);
  }

  /* Pending native callbacks are cancelled by close before destruction. */
  assert(axp_app_press(second, second_ticket) == AXP_UI_QUEUED);
  assert(axp_app_pending_events(second) == 1);
  assert(axp_app_close(second) == AXP_UI_OK);
  assert(axp_app_pending_events(second) == 0);
  assert(axp_app_press(second, second_ticket) == AXP_UI_CLOSED_SCENE);
  assert(axp_app_press(first, second_ticket) == AXP_UI_STALE);
  axp_app_destroy(second);
  /* Never dereference the freed app. Platform callbacks need an independent
   * address/origin quiescence fence and separate simulator/device tests. */

  const axp_ui_handle_v1 pending_ticket = live_button(&scenes[0]);
  assert(axp_app_press(first, pending_ticket) == AXP_UI_QUEUED);
  assert(axp_app_close(first) == AXP_UI_OK);
  assert(axp_app_pending_events(first) == 0);
  assert(axp_app_press(first, pending_ticket) == AXP_UI_CLOSED_SCENE);
  axp_app_destroy(first);

  /* Reject old ticket after reopening, including allocator address reuse. */
  axp_app *reopened = start_guest(&scenes[0]);
  assert(axp_app_press(reopened, first_ticket) == AXP_UI_STALE);
  assert(axp_app_press(reopened, second_ticket) == AXP_UI_STALE);
  assert(axp_app_pending_events(reopened) == 0);
  assert(axp_app_press(reopened, live_button(&scenes[0])) == AXP_UI_QUEUED);
  assert(axp_app_drain(reopened) == AXP_UI_OK);
  assert(!axp_app_quarantined(reopened));
  assert(axp_app_close(reopened) == AXP_UI_OK);
  axp_app_destroy(reopened);
}

int main(void) {
  for (unsigned round = 0; round < ROUNDS; ++round) run_round(round);
  puts("ATTOXP_LINKED_GUEST_CROSS_SCENE_DENIED");
  puts("ATTOXP_LINKED_GUEST_WRONG_THREAD_DENIED");
  puts("ATTOXP_LINKED_GUEST_CLOSE_CANCELLED");
  puts("ATTOXP_LINKED_GUEST_REOPEN_STALE_DENIED");
  printf("ATTOXP_LINKED_COMMITTED_IR_E2E_HOST_PASS rounds=%u\n", ROUNDS);
  return 0;
}
