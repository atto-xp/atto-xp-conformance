# Mobile actor -> UI admission negative contract

`contracts/mobile-intent-negatives-v1.json` and `lib/mobile_intent_reference.mjs` provide a **host reference model** for C11/iOS Swift and Android Kotlin parity. All of the following must fail closed at execution time: wrong UI thread, owner/generation mismatch, background/destroyed scene, refreshed OS permission/entitlement/actor-grant revocation, excess batch limits and stale revision. A serialized actor intent must be value-only; guest-supplied IDs do not confer authority.

Run `node --test tests/mobile_intent_reference.test.mjs`. This is **NOT** an Atto compiler, iOS simulator, Android emulator or physical-device run. Target-level passes require separately executed tests against the actual adapters and pinned source SHAs. Do not promote this reference pass into guest conformance. Companion work: atto-lang/atto-platform.mobile#3, atto-xp/atto-xp-ios#16, atto-xp/atto-xp-android#15.
