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
    for (const n of ["4582", "4610", "4621", "4701", "4530", "4703"]) {
      expect(numbers).toContain(n);
    }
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
      expect(c).toMatch(/^A\d+$/);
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
