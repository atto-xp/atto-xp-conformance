/* Executed vendored production C runtime + synthetic C scalar guest.
 * This is HOST_NATIVE_REFERENCE, never official AttoLang compiler evidence.
 * Two fresh scenes yield byte-identical event/revision/fingerprint traces,
 * despite different random native capability tokens. */
#include "host_adapter.h"
#include <inttypes.h>

static int64_t major_(void) { return AXP_GUEST_ABI_MAJOR; }
static int64_t minor_(void) { return AXP_GUEST_ABI_MINOR; }
static int64_t init_(void) { return 0; }
static int64_t update_(int64_t s, int64_t a) { return a==1 ? s+1 : s; }
static int64_t count_(int64_t s) { (void)s; return 3; }
static int64_t kind_(int64_t s,int64_t n) {
  (void)s;
  return n==0 ? AXP_NODE_COLUMN : n==1 ? AXP_NODE_TEXT : AXP_NODE_BUTTON;
}
static int64_t parent_(int64_t s,int64_t n) {
  (void)s; return n==0 ? -1 : 0;
}
static int64_t action_(int64_t s,int64_t n) {
  (void)s; return n==2 ? 1 : 0;
}
static const char *text_(int64_t s,int64_t n) {
  static char label[64];
  if(n==0) return "";
  if(n==2) return "press";
  const int written=snprintf(label,sizeof label,"n=%" PRId64,s);
  assert(written>0 && (size_t)written<sizeof label);
  return label;
}
static int64_t len_(int64_t s,int64_t n) {
  return (int64_t)strlen(text_(s,n));
}
static int64_t byte_(int64_t s,int64_t n,int64_t p) {
  return (uint8_t)text_(s,n)[p];
}
static const axp_guest_v1 G={
  major_,minor_,init_,update_,count_,kind_,parent_,action_,len_,byte_
};
static void emit(unsigned run,const char *step,const char *result,
                 const host *h,const axp_app *app) {
  assert(h->nodes[2].live);
  const char *label=h->nodes[2].text;
  assert(strlen(label)<16);
  printf("HOST_TRACE|run=%u|step=%s|result=%s|state=%" PRId64
         "|revision=%" PRIu64 "|pending=%" PRIu32
         "|view=%s|fingerprint=%016" PRIx64 "\n",
         run,step,result,axp_app_state(app),axp_app_revision(app),
         axp_app_pending_events((axp_app *)app),label,axp_app_trace(app));
}
static void one(unsigned run) {
  static host h,other;
  axp_app *a=host_open(&h,&G);
  assert(axp_app_start(a)==AXP_UI_OK);
  emit(run,"start","OK",&h,a);
  const axp_ui_handle_v1 token=h.nodes[3].token;
  assert(token.generation!=0);
  assert(axp_app_press(a,token)==AXP_UI_QUEUED);
  emit(run,"queued_one","QUEUED",&h,a);
  assert(axp_app_press(a,token)==AXP_UI_QUEUED);
  emit(run,"queued_two","QUEUED",&h,a);
  assert(axp_app_drain(a)==AXP_UI_OK);
  assert(!strcmp(h.nodes[2].text,"n=2"));
  emit(run,"drain","OK",&h,a);
  axp_app *b=host_open(&other,&G);
  assert(axp_app_start(b)==AXP_UI_OK);
  assert(axp_app_press(b,token)==AXP_UI_STALE);
  assert(axp_app_pending_events(b)==0 && axp_app_state(b)==0);
  emit(run,"foreign_denied","STALE",&h,a);
  assert(axp_app_close(b)==AXP_UI_OK);
  axp_app_destroy(b);
  assert(axp_app_press(a,token)==AXP_UI_QUEUED);
  emit(run,"queued_before_close","QUEUED",&h,a);
  assert(axp_app_close(a)==AXP_UI_OK);
  emit(run,"closed","OK",&h,a);
  assert(axp_app_press(a,token)==AXP_UI_CLOSED_SCENE);
  emit(run,"late_denied","CLOSED_SCENE",&h,a);
  assert(axp_app_drain(a)==AXP_UI_OK);
  emit(run,"drain_after_close","OK",&h,a);
  assert(axp_app_revision(a)==3 && axp_app_state(a)==2 &&
         axp_app_pending_events(a)==0);
  axp_app_destroy(a);
}
int main(void) {
  one(1);
  one(2);
  puts("EVIDENCE_CLASS=HOST_C_GUEST_RUNTIME_ONLY");
  puts("OFFICIAL_ATTO_COMPILER=NOT_EXECUTED");
  return 0;
}
