import { describe, it, expect, afterAll } from "vitest";
import { demoCustomerWithOrders } from "./setup";

afterAll(() => {
  delete process.env.DEMO_MODE;
});

const ITEMS = [
  { name: "baly hidrate melancia", unit: "UN", qty: 2, unitCents: 599 },
  { name: "AGUA CRYSTAL 500 ML", unit: "UN", qty: 1, unitCents: 349, missing: true },
];

describe("order status mentions an out-of-stock item and its refund", () => {
  it("says which item was missing and that its value was already refunded", async () => {
    const { ask } = await demoCustomerWithOrders("miss", [
      { orderNumber: "8201", status: "DELIVERED", totalCents: 1547, refundedCents: 349, items: ITEMS },
    ]);
    const { result } = await ask("Where is order #8201?");
    expect(result.assistantContent).toMatch(/Order 8201 is currently delivered/);
    expect(result.assistantContent).toMatch(/AGUA CRYSTAL 500 ML was out of stock/);
    expect(result.assistantContent).toMatch(/R\$3\.49 has already been refunded/);
  });

  it("does not claim a refund that has not happened", async () => {
    const { ask } = await demoCustomerWithOrders("miss2", [
      { orderNumber: "8202", status: "DELIVERED", totalCents: 1547, refundedCents: 0, items: ITEMS },
    ]);
    const { result } = await ask("Where is order #8202?");
    expect(result.assistantContent).toMatch(/AGUA CRYSTAL 500 ML was out of stock/);
    expect(result.assistantContent).not.toMatch(/already been refunded/);
  });

  it("orders without missing items read as before", async () => {
    const { ask } = await demoCustomerWithOrders("miss3", [
      { orderNumber: "8203", status: "SHIPPED", totalCents: 1198, items: [ITEMS[0]] },
    ]);
    const { result } = await ask("Where is order #8203?");
    expect(result.assistantContent).not.toMatch(/out of stock/);
  });
});
