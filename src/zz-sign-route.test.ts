import { expect, it } from "vitest";
import { GUARDED } from "@/lib/http/route";
import * as mod from "@/app/api/campaigns/[id]/contracts/[contractId]/sign/route";
it("has params", () => {
  const opts = (mod.POST as unknown as Record<symbol, { params?: { parse: (v: unknown) => unknown } }>)[GUARDED];
  expect(opts.params).toBeDefined();
  expect(opts.params!.parse({ id: "6ade2b4eae4a112897b680fc", contractId: "6ade2f32ae4a112897b68108" })).toEqual({ id: "6ade2b4eae4a112897b680fc", contractId: "6ade2f32ae4a112897b68108" });
});
