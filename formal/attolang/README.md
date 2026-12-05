# AttoXP compilation/execution evidence promotion

Run `node formal/attolang/model_check.mjs`. Its bounded state graph must include positive/adversarial witnesses and the mutation negative control must fail. No third-party Node packages are required.

`evidence_policy.atto` is a pure **source-level** AttoLang reference oracle. This model checker does not compile or execute it and does not call production software.

This models evidence bookkeeping only; actual guest compilation, ABI linking, UI-thread mutation, native handles, independent review and execution remain separate proof obligations.

No implementation refinement or Java/LLVM/Wasm/Forge/.NET AttoLang guest conformance can be claimed until exact-head compiled guest executions, nonzero test steps, and independently reviewed product-trace adapters exist.
