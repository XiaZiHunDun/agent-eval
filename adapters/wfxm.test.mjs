import assert from "node:assert/strict"
import test from "node:test"
import { wfxmDriverExpect } from "./wfxm.mjs"

test("wfxm driver 透传自动审批所需的完整 decision 契约", () => {
  assert.deepEqual(
    wfxmDriverExpect({
      expect: {
        finalDecision: "Respond",
        decisionObservation: "last",
        requireApprovalObserved: true,
      },
    }),
    {
      finalDecision: "Respond",
      requireApprovalObserved: true,
      decisionObservation: "last",
    },
  )
})

test("wfxm driver 不为普通任务附加审批行为", () => {
  assert.equal(wfxmDriverExpect({ expect: { finalDecision: "WaitForApproval" } }), undefined)
  assert.equal(wfxmDriverExpect({}), undefined)
})
