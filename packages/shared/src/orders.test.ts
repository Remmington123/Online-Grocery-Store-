import { describe, expect, it } from "vitest";
import { autoAcceptSub, createOrderSchema, reconcile, receiptLooksWrong } from "./orders";

describe("reconcile", () => {
  it("credits unspent money", () => {
    expect(reconcile(4600, 4300)).toEqual({ changeMinor: 300, topUpMinor: 0 });
  });
  it("asks for a top-up when the receipt is over what was held", () => {
    expect(reconcile(4600, 5000)).toEqual({ changeMinor: 0, topUpMinor: 400 });
  });
  it("exact spend leaves nothing either way", () => {
    expect(reconcile(4600, 4600)).toEqual({ changeMinor: 0, topUpMinor: 0 });
  });
  it("rejects fractional or negative money", () => {
    expect(() => reconcile(46.5, 10)).toThrow();
    expect(() => reconcile(100, -1)).toThrow();
  });
});

describe("substitutions & receipts", () => {
  it("auto-accepts similar swaps within 10% only", () => {
    expect(autoAcceptSub("AUTO_SIMILAR", 1000, 1100)).toBe(true);
    expect(autoAcceptSub("AUTO_SIMILAR", 1000, 1101)).toBe(false);
    expect(autoAcceptSub("CONTACT_ME", 1000, 900)).toBe(false);
    expect(autoAcceptSub("NEVER", 1000, 900)).toBe(false);
  });
  it("flags receipts that don't match item prices", () => {
    expect(receiptLooksWrong(4300, 4250)).toBe(false);
    expect(receiptLooksWrong(4300, 4000)).toBe(true);
  });
});

describe("order input", () => {
  const addressId = "8d6f1c1e-1c1e-4c1e-8c1e-1c1e1c1e1c1e";
  it("accepts a Shop Anywhere list", () => {
    const r = createOrderSchema.safeParse({
      service: "ANYWHERE", storeName: "Bon Marché", storeArea: "Borrowdale", addressId,
      budgetMinor: 4000, items: [{ name: "Bread", quantity: "" }],
    });
    expect(r.success).toBe(true);
    if (r.success && r.data.service === "ANYWHERE") expect(r.data.items[0].quantity).toBe("1");
  });
  it("needs at least one item", () => {
    const r = createOrderSchema.safeParse({ service: "ANYWHERE", storeName: "X", storeArea: "Y", addressId, budgetMinor: 4000, items: [] });
    expect(r.success).toBe(false);
  });
  it("accepts a Deliver for Me request", () => {
    const r = createOrderSchema.safeParse({ service: "DELIVER", pickupName: "Mum", pickupAddress: "12 Rd, Avondale", packageDesc: "2 boxes", addressId });
    expect(r.success).toBe(true);
  });
});

import { normaliseStoreName, splitCommission } from "./stores";

describe("stores", () => {
  it("treats near-identical store names as the same store", () => {
    expect(normaliseStoreName("The Bon Marché Supermarket")).toBe(normaliseStoreName("bon march"));
    expect(normaliseStoreName("TM Pick n Pay")).toBe("tm pick n pay");
  });
  it("splits goods into store share and commission that add up", () => {
    expect(splitCommission(10_00, 1000)).toEqual({ commissionMinor: 1_00, storeMinor: 9_00 });
    const s = splitCommission(333, 1250);
    expect(s.commissionMinor + s.storeMinor).toBe(333);
  });
});
