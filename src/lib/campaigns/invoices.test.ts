import { describe, expect, it } from "vitest";
import { financeSummary, hypermarketSummary, paymentHistory } from "./invoices";
import type { InvoiceView } from "./schemas";
import { invoiceStatusOf, paymentTotals } from "./types";

const pay = (amount: number, status?: "declared" | "confirmed" | "disputed") => ({ amount, status });

describe("invoiceStatusOf", () => {
  it("is paid once fully paid, whatever the day", () => {
    expect(invoiceStatusOf(100, 100, "2026-10-01", "2026-12-01")).toBe("paid");
  });
  it("is overdue after the due day with something left, partial or unpaid before", () => {
    expect(invoiceStatusOf(100, 40, "2026-10-01", "2026-10-02")).toBe("overdue");
    expect(invoiceStatusOf(100, 40, "2026-10-01", "2026-10-01")).toBe("partial");
    expect(invoiceStatusOf(100, 0, "2026-10-01", "2026-09-30")).toBe("unpaid");
  });
  it("is only paid once the hypermarket confirmed it all: declared stays declared", () => {
    expect(invoiceStatusOf(100, [pay(100, "declared")], "2026-10-16", "2026-10-02")).toBe("declared");
    expect(invoiceStatusOf(100, [pay(60, "confirmed"), pay(40, "declared")], "2026-10-16", "2026-10-02")).toBe("declared");
    expect(invoiceStatusOf(100, [pay(60, "confirmed"), pay(40, "confirmed")], "2026-10-16", "2026-10-02")).toBe("paid");
  });
  it("is declared, not overdue, when the brand declared everything and waits on the hypermarket", () => {
    expect(invoiceStatusOf(100, [pay(100, "declared")], "2026-10-01", "2026-10-20")).toBe("declared");
  });
  it("is disputed while a contested payment leaves something to settle, paid once settled", () => {
    expect(invoiceStatusOf(100, [pay(100, "disputed")], "2026-10-16", "2026-10-02")).toBe("disputed");
    expect(invoiceStatusOf(100, [pay(100, "disputed"), pay(100, "confirmed")], "2026-10-16", "2026-10-02")).toBe("paid");
  });
  it("counts a payment without a status (recorded before confirmations existed) as confirmed", () => {
    expect(invoiceStatusOf(100, [pay(100)], "2026-10-16", "2026-10-02")).toBe("paid");
  });
});

describe("paymentTotals", () => {
  it("splits confirmed, declared and disputed, in millimes", () => {
    expect(paymentTotals([pay(0.1, "confirmed"), pay(0.2, "confirmed"), pay(5, "declared"), pay(7, "disputed")])).toEqual({ confirmed: 0.3, declared: 5, disputed: 7, hasDispute: true });
  });
});

const payment = (over: Partial<InvoiceView["payments"][number]>): InvoiceView["payments"][number] => ({
  id: "p", amount: 10, paidOn: "2026-10-20", method: "virement", reference: null, status: "confirmed", confirmedAt: null, disputedAt: null, disputeReason: null, ...over,
});

const invoice = (over: Partial<InvoiceView>): InvoiceView => ({
  id: "i1", campaignId: "c1", contractId: "k1", number: "FAC-2026-0001", amount: 100, paid: 0, confirmed: 0, awaiting: 0, remaining: 100, status: "unpaid",
  issuedOn: "2026-10-01", dueOn: "2026-10-16",
  terms: { campaignName: "Rentrée", client: "Client", standName: "Allée", storeName: "Magasin", city: "Tunis", from: "2026-10-01", to: "2026-10-07" },
  payments: [], ...over,
});

describe("financeSummary", () => {
  it("sums what is left, what is late and what was paid this month", () => {
    const s = financeSummary([
      invoice({ id: "a", remaining: 60.5, status: "partial", payments: [payment({ id: "p1", amount: 39.5 })] }),
      invoice({ id: "b", remaining: 100, status: "overdue" }),
      invoice({ id: "c", remaining: 0, status: "paid", payments: [payment({ id: "p2", amount: 100, paidOn: "2026-09-30", method: "cheque", reference: "123" })] }),
    ], "2026-10-25");
    expect(s).toEqual({ toPay: 160.5, openCount: 2, overdue: 100, overdueCount: 1, paidThisMonth: 39.5 });
  });
  it("doesn't count a disputed payment as paid", () => {
    const s = financeSummary([invoice({ status: "disputed", payments: [payment({ amount: 100, status: "disputed" })] })], "2026-10-25");
    expect(s.paidThisMonth).toBe(0);
    expect(s.toPay).toBe(100);
  });
});

describe("hypermarketSummary", () => {
  it("sums what waits for confirmation, what is late and what was received this month", () => {
    const s = hypermarketSummary([
      invoice({ id: "a", status: "declared", payments: [payment({ id: "p1", amount: 70, status: "declared" }), payment({ id: "p2", amount: 30 })] }),
      invoice({ id: "b", remaining: 100, status: "overdue", payments: [payment({ id: "p3", amount: 50, status: "disputed" })] }),
    ], "2026-10-25");
    expect(s).toEqual({ toConfirm: 70, toConfirmCount: 1, overdue: 100, overdueCount: 1, receivedThisMonth: 30 });
  });
});

describe("paymentHistory", () => {
  it("lists every payment, newest first, with its invoice", () => {
    const h = paymentHistory([
      invoice({ id: "a", number: "FAC-2026-0001", payments: [payment({ id: "p1", amount: 10, paidOn: "2026-10-02", method: "carte" })] }),
      invoice({ id: "b", number: "FAC-2026-0002", payments: [payment({ id: "p2", amount: 20, paidOn: "2026-10-05" })] }),
    ]);
    expect(h.map((p) => [p.number, p.amount])).toEqual([["FAC-2026-0002", 20], ["FAC-2026-0001", 10]]);
  });
});
