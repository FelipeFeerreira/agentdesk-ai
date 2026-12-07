import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { storeOrders, storeCustomers, lineCents, demoCustomerName } from "./store-orders";
import { defaultSettings } from "@/lib/settings";

const RAW = readFileSync(resolve(__dirname, "store-orders.json"), "utf8");

describe("store-orders seed data (real baskets, anonymised)", () => {
  it("has unique order numbers and the walkthrough orders", () => {
    const numbers = storeOrders.map((o) => o.orderNumber);
    expect(new Set(numbers).size).toBe(numbers.length);
    for (const n of ["4582", "4610", "4621", "4627", "4701", "4530", "4703", "4781"]) {
      expect(numbers).toContain(n);
    }
    expect(storeOrders.length).toBeGreaterThanOrEqual(40);
  });

  it("customers A1..A10 each have 2 to 5 orders", () => {
    expect(storeCustomers).toEqual(["A1", "A2", "A3", "A4", "A5", "A6", "A7", "A8", "A9", "A10"]);
    for (const c of storeCustomers) {
      const n = storeOrders.filter((o) => o.customer === c).length;
      expect(n, c).toBeGreaterThanOrEqual(2);
      expect(n, c).toBeLessThanOrEqual(5);
    }
  });

  it("covers the order states the demo talks about", () => {
    const statuses = new Set(storeOrders.map((o) => o.status));
    for (const s of ["PENDING", "PROCESSING", "SHIPPED", "DELIVERED", "CANCELLED", "REFUNDED"]) {
      expect(statuses, s).toContain(s);
    }
    // Partial refund already done on an order that is not fully refunded.
    expect(storeOrders.some((o) => o.refundedCents > 0 && o.refundedCents < o.totalCents)).toBe(true);
    // At least one missing item, refunded for exactly its line value.
    const withMissing = storeOrders.filter((o) => o.items.some((i) => i.missing));
    expect(withMissing.length).toBeGreaterThanOrEqual(1);
    for (const o of withMissing) {
      const missingValue = o.items.filter((i) => i.missing).reduce((s, i) => s + lineCents(i), 0);
      expect(o.refundedCents, o.orderNumber).toBe(missingValue);
    }
  });

  it("refunds are consistent with status", () => {
    for (const o of storeOrders) {
      expect(o.refundedCents).toBeGreaterThanOrEqual(0);
      expect(o.refundedCents).toBeLessThanOrEqual(o.totalCents);
      if (o.status === "REFUNDED") expect(o.refundedCents).toBe(o.totalCents);
      if (o.status === "CANCELLED") expect(o.refundedCents).toBe(0);
      if (o.refundedCents > 0) expect(o.refundNote).toBeTruthy();
    }
  });

  it("the demo shopper (A1) has varied orders for the walkthrough", () => {
    const a1 = new Set(storeOrders.filter((o) => o.customer === "A1").map((o) => o.status));
    for (const s of ["SHIPPED", "PROCESSING", "DELIVERED", "CANCELLED"]) expect(a1, s).toContain(s);
  });

  it("every total equals the sum of its real line items", () => {
    for (const o of storeOrders) {
      expect(o.items.length).toBeGreaterThan(0);
      const sum = o.items.reduce((s, i) => s + lineCents(i), 0);
      expect(sum).toBe(o.totalCents);
      for (const i of o.items) {
        expect(i.name.trim().length).toBeGreaterThan(0);
        expect(i.unitCents).toBeGreaterThan(0);
        expect(i.qty).toBeGreaterThan(0);
        expect(["UN", "KG"]).toContain(i.unit);
      }
    }
  });

  it("keeps the high-value demo orders above the refund approval threshold", () => {
    const threshold = defaultSettings.business.refundApprovalThresholdUsd * 100;
    for (const n of ["4701", "4703"]) {
      const o = storeOrders.find((x) => x.orderNumber === n)!;
      expect(o.totalCents).toBeGreaterThan(threshold);
    }
  });

  it("customers are synthetic labels only", () => {
    for (const c of storeCustomers) {
      expect(c).toMatch(/^A\d{1,2}$/);
      expect(demoCustomerName(c)).toMatch(/^Customer A\d+$/);
    }
  });

  it("contains no personal data (email, phone, CPF/CNPJ, POS customer/cashier fields)", () => {
    expect(RAW).not.toMatch(/[\w.+-]+@[\w-]+\.[\w.]+/); // e-mail
    expect(RAW).not.toMatch(/\(?\d{2}\)?\s?9?\d{4}-?\d{4}/); // BR phone
    expect(RAW).not.toMatch(/\d{3}\.\d{3}\.\d{3}-\d{2}/); // CPF
    expect(RAW).not.toMatch(/\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}/); // CNPJ
    for (const field of ["cliente", "telefone", "documento", "endereco", "usuario", "forma_pagamento", "chave", "data_hora", "venda_id"]) {
      expect(RAW).not.toContain(`"${field}"`);
    }
  });
});
