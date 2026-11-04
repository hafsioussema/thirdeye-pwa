import { describe, expect, it } from "vitest";
import { financeSummary, paymentHistory } from "./invoices";
import type { InvoiceView } from "./schemas";
import { invoiceStatusOf } from "./types";

describe("invoiceStatusOf", () => {
  it("is paid once fully paid, whatever the day", () => {
    expect(invoiceStatusOf(100, 100, "2026-10-01", "2026-12-01")).toBe("paid");
  });
  it("is overdue after the due day with something left, partial or unpaid before", () => {
    expect(invoiceStatusOf(100, 40, "2026-10-01", "2026-10-02")).toBe("overdue");
    expect(invoiceStatusOf(100, 40, "2026-10-01", "2026-10-01")).toBe("partial");
    expect(invoiceStatusOf(100, 0, "2026-10-01", "2026-09-30")).toBe("unpaid");
  });
});

const invoice = (over: Partial<InvoiceView>): InvoiceView => ({
  id: "i1", campaignId: "c1", contractId: "k1", number: "FAC-2026-0001", amount: 100, paid: 0, remaining: 100, status: "unpaid",
  issuedOn: "2026-10-01", dueOn: "2026-10-16",
  terms: { campaignName: "Rentrée", client: "Client", standName: "Allée", storeName: "Magasin", city: "Tunis", from: "2026-10-01", to: "2026-10-07" },
  payments: [], ...over,
});

describe("financeSummary", () => {
  it("sums what is left, what is late and what was paid this month", () => {
    const s = financeSummary([
      invoice({ id: "a", remaining: 60.5, status: "partial", payments: [{ id: "p1", amount: 39.5, paidOn: "2026-10-20", method: "virement", reference: null, status: "confirmed", confirmedAt: null, disputedAt: null, disputeReason: null }] }),
      invoice({ id: "b", remaining: 100, status: "overdue" }),
      invoice({ id: "c", remaining: 0, status: "paid", payments: [{ id: "p2", amount: 100, paidOn: "2026-09-30", method: "cheque", reference: "123", status: "confirmed", confirmedAt: null, disputedAt: null, disputeReason: null }] }),
    ], "2026-10-25");
    expect(s).toEqual({ toPay: 160.5, openCount: 2, overdue: 100, overdueCount: 1, paidThisMonth: 39.5 });
  });
});

describe("paymentHistory", () => {
  it("lists every payment, newest first, with its invoice", () => {
    const h = paymentHistory([
      invoice({ id: "a", number: "FAC-2026-0001", payments: [{ id: "p1", amount: 10, paidOn: "2026-10-02", method: "carte", reference: null, status: "confirmed", confirmedAt: null, disputedAt: null, disputeReason: null }] }),
      invoice({ id: "b", number: "FAC-2026-0002", payments: [{ id: "p2", amount: 20, paidOn: "2026-10-05", method: "virement", reference: null, status: "confirmed", confirmedAt: null, disputedAt: null, disputeReason: null }] }),
    ]);
    expect(h.map((p) => [p.number, p.amount])).toEqual([["FAC-2026-0002", 20], ["FAC-2026-0001", 10]]);
  });
});
