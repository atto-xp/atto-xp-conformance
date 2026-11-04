/* An in-memory stand-in for a platform toolkit, used by the parity and negative
 * harnesses. It keeps the adapter contract but draws nothing. */
#ifndef HOST_ADAPTER_H
#define HOST_ADAPTER_H
#include <assert.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "attoxp_app.h"
#include "attoxp_smoke.h"
#include "attoxp_wire_v1.h"

typedef struct host_node {
  int live;
  uint32_t kind, parent;
  char text[1024];
  axp_ui_handle_v1 token;
} host_node;

typedef struct host {
  host_node nodes[AXP_UI_MAX_NODES + 1];
  int on_ui, posted, commits, creates, sets, removes, quarantines;
  axp_ui_result last_quarantine;
  int fail_on_create;
  axp_app *app;
  axp_ui_result reentry;
  int reentrant_commit;
} host;

static int host_is_ui(void *c) { return ((host *)c)->on_ui; }
static void host_post(void *c, axp_app *a) { (void)a; ((host *)c)->posted++; }
static axp_ui_result host_create(void *c, uint32_t id, uint32_t kind, uint32_t parent, const char *text,
                                 const axp_ui_handle_v1 *token) {
  host *h = c;
  h->creates++;
  if (h->fail_on_create && h->creates == h->fail_on_create) return AXP_UI_UNSUPPORTED;
  host_node *n = &h->nodes[id];
  assert(!n->live);
  n->live = 1;
  n->kind = kind;
  n->parent = parent;
  strcpy(n->text, text);
  if (token) n->token = *token;
  return AXP_UI_OK;
}
static axp_ui_result host_set(void *c, uint32_t id, const char *text) {
  host *h = c;
  h->sets++;
  if (h->reentrant_commit) h->reentry = axp_app_drain(h->app);
  strcpy(h->nodes[id].text, text);
  return AXP_UI_OK;
}
static axp_ui_result host_remove(void *c, uint32_t id) {
  host *h = c;
  h->removes++;
  memset(&h->nodes[id], 0, sizeof h->nodes[id]);
  return AXP_UI_OK;
}
static void host_commit(void *c, uint64_t r) { (void)r; ((host *)c)->commits++; }
static void host_quarantine(void *c, axp_ui_result why) {
  host *h = c;
  h->quarantines++;
  h->last_quarantine = why;
}
static axp_adapter_v1 host_adapter(host *h) {
  axp_adapter_v1 a = {sizeof a, 0, h, host_is_ui, host_post, host_create, host_set, host_remove, host_commit, host_quarantine};
  return a;
}
static axp_app *host_open(host *h, const axp_guest_v1 *guest) {
  memset(h, 0, sizeof *h);
  h->on_ui = 1;
  axp_adapter_v1 ad = host_adapter(h);
  axp_app *a = NULL;
  assert(axp_app_create(guest, &ad, &a) == AXP_UI_OK);
  h->app = a;
  return a;
}
#endif
