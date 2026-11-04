/* Runs a real compiled guest through the real runtime and pins its trace: the
 * same value every native platform's smoke run must also produce. */
#include "host_adapter.h"

static int drive_press(void *ctx, uint32_t node) {
  host *h = ctx;
  if (node > AXP_UI_MAX_NODES || !h->nodes[node].live || h->nodes[node].kind != AXP_NODE_BUTTON) return 0;
  assert(axp_app_press(h->app, h->nodes[node].token) == AXP_UI_QUEUED);
  assert(axp_app_drain(h->app) == AXP_UI_OK);
  return 1;
}
static int drive_read(void *ctx, uint32_t node, char *out, size_t capacity) {
  host *h = ctx;
  if (node > AXP_UI_MAX_NODES || !h->nodes[node].live || strlen(h->nodes[node].text) >= capacity) return 0;
  strcpy(out, h->nodes[node].text);
  return 1;
}

int main(void) {
  static host h;
  axp_app *a = host_open(&h, axp_guest_linked());
  assert(axp_app_start(a) == AXP_UI_OK);
  const axp_smoke_driver driver = {&h, drive_press, drive_read, NULL};
  axp_smoke smoke;
  axp_smoke_begin(&smoke, axp_smoke_linked());
  axp_smoke_status status;
  while ((status = axp_smoke_tick(&smoke, a, &driver)) == AXP_SMOKE_RUNNING) {}
  char line[512];
  axp_smoke_report(&smoke, a, "host", line, sizeof line);
  puts(line);
  assert(axp_app_stale_presses(a) == 0);
  axp_app_close(a);
  axp_app_destroy(a);
  return status == AXP_SMOKE_PASS ? 0 : 1;
}
