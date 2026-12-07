import { describe, it, expect } from "vitest";
import { seedLeads, seedTickets, ticketOrderStatus, demoLeadEmail } from "./admin-records";
import { storeOrders, storeCustomers } from "./store-orders";

const money = (c: number) => `R$${(c / 100).toFixed(2)}`;

describe("seed admin records (synthetic leads and tickets)", () => {
  it("at least 8 leads, spread across the pipeline", () => {
    expect(seedLeads.length).toBeGreaterThanOrEqual(8);
    const stages = new Set(seedLeads.map((l) => l.status));
    for (const s of ["NEW", "UNQUALIFIED", "NEEDS_MORE_INFO", "QUALIFIED", "MEETING_SCHEDULED"]) expect(stages, s).toContain(s);
  });

  it("at least 6 tickets with varied priority and status", () => {
    expect(seedTickets.length).toBeGreaterThanOrEqual(6);
    expect(new Set(seedTickets.map((t) => t.priority)).size).toBe(4);
    expect(new Set(seedTickets.map((t) => t.status)).size).toBeGreaterThanOrEqual(4);
  });

  it("every record belongs to a known synthetic customer", () => {
    for (const r of [...seedLeads, ...seedTickets]) expect(storeCustomers).toContain(r.customer);
  });

  it("each ticket's order exists, belongs to that customer and is in the state the ticket describes", () => {
    for (const t of seedTickets.filter((x) => x.orderNumber)) {
      const o = storeOrders.find((x) => x.orderNumber === t.orderNumber);
      expect(o, t.subject).toBeDefined();
      expect(o!.customer, t.subject).toBe(t.customer);
      expect(o!.status, t.subject).toBe(ticketOrderStatus[t.orderNumber!]);
      expect(t.subject).toContain(`#${t.orderNumber}`);
      // Amounts in the text come from the order record.
      const text = t.description(o!, money);
      expect(text.length).toBeGreaterThan(0);
      expect(text).not.toContain("undefined");
    }
  });

  it("tickets about a refund quote the refund actually recorded on the order", () => {
    for (const n of ["4781", "4606"]) {
      const t = seedTickets.find((x) => x.orderNumber === n)!;
      const o = storeOrders.find((x) => x.orderNumber === n)!;
      expect(o.refundedCents).toBeGreaterThan(0);
      expect(t.description(o, money)).toContain(money(o.refundedCents));
    }
  });

  it("the walkthrough cases are covered: A3 #4703 approval and A10 #4781 missing item", () => {
    expect(seedTickets.find((t) => t.orderNumber === "4703")).toMatchObject({ customer: "A3", conversation: "c3" });
    expect(seedTickets.find((t) => t.orderNumber === "4781")).toMatchObject({ customer: "A10", conversation: "c6", status: "RESOLVED" });
  });

  it("no personal data: fictional companies, reserved example.com addresses", () => {
    for (const l of seedLeads) {
      if (l.company) expect(l.company).toMatch(/^Demo /);
      expect(demoLeadEmail(l.customer)).toMatch(/^customer\.a\d+@example\.com$/);
    }
    const all = JSON.stringify([seedLeads, seedTickets.map((t) => [t.subject, t.description(storeOrders.find((o) => o.orderNumber === t.orderNumber) ?? null, money)])]);
    expect(all).not.toMatch(/\(?\d{2}\)?\s?9?\d{4}-?\d{4}/); // BR phone
    expect(all).not.toMatch(/\d{3}\.\d{3}\.\d{3}-\d{2}/); // CPF
  });
});
