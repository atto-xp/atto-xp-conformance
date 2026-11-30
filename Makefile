# Parity and negative conformance from vendored sources and committed guest IR.
V := vendor/attoxp
INC := -I$(V)/atto-xp-abi/include -I$(V)/atto-xp-runtime/include
WARN := -std=c11 -Wall -Wextra -Werror -pedantic -UNDEBUG
RUNTIME := $(V)/atto-xp-abi/native/attoxp_wire.c $(V)/atto-xp-runtime/native/attoxp_app.c \
           $(V)/atto-xp-runtime/native/attoxp_handle_table.c $(V)/atto-xp-runtime/native/attoxp_smoke.c
GLUE := $(V)/atto-xp-abi/native/attoxp_guest_glue.c
SAN_ASAN := -O1 -g -fsanitize=address,undefined -fno-sanitize-recover=all -fno-omit-frame-pointer
SAN_TSAN := -O1 -g -fsanitize=thread
.PHONY: test parity asan tsan clean
.build:
	mkdir -p $@

test: | .build
	$(MAKE) parity APP=counter
	$(MAKE) parity APP=navigation
	clang $(WARN) -O1 -g $(INC) -pthread $(RUNTIME) tests/negatives_native.c -o .build/negatives_native
	node --test tests/*.test.mjs tests/native/*.test.mjs
parity: | .build
	$(if $(and $(filter counter navigation,$(APP)),$(filter 1,$(words $(APP)))),,$(error APP must be counter or navigation))
	clang -O2 -Wno-override-module -x ir $(V)/atto-xp-examples/guest/$(APP).ll -c -o .build/$(APP).o
	clang $(WARN) -O1 -g $(INC) -pthread $(RUNTIME) $(GLUE) $(V)/atto-xp-examples/apps/$(APP)/smoke.c tests/parity_host.c .build/$(APP).o -o .build/parity_$(APP)
	.build/parity_$(APP)
asan: | .build
	clang $(WARN) $(SAN_ASAN) $(INC) -pthread $(RUNTIME) tests/negatives_native.c -o .build/negatives_asan
	.build/negatives_asan
tsan: | .build
	clang $(WARN) $(SAN_TSAN) $(INC) -pthread $(RUNTIME) tests/negatives_native.c -o .build/negatives_tsan
	.build/negatives_tsan
clean:
	rm -rf .build
