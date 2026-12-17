import { describe, expect, it } from "vitest";

import {
  buildAnchorReceipt,
  renderAnchorReceiptText,
  isSecretShaped,
  truncateAddress,
} from "../lib/anchors/receipt";

describe("secret detection", () => {
  it("detects S-strkey and JWT", () => {
    const sk = "S" + "A".repeat(55);
    expect(isSecretShaped(sk)).toBe(true);
    expect(isSecretShaped("aaa.bbb.ccc")).toBe(true);
    expect(isSecretShaped("hello")).toBe(false);
  });
});

describe("redaction", () => {
  it("never echoes memo or secret", () => {
    const secret = "S" + "A".repeat(55);
    const receipt = buildAnchorReceipt({
      anchorDomain: "example.com",
      id: "tx-123",
      direction: "deposit",
      assetCode: "SRT",
      assetIssuer: "GCDNJUBQSX7AJWLJACMJ7I4BC3Z47BQUTMHEICZLE6MU4KQBRYG5JY6B",
      amount: "10",
      status: "completed",
      memo: "top secret memo",
      account: secret,
    });
    const text = renderAnchorReceiptText(receipt);
    expect(text).not.toContain("top secret memo");
    expect(text).toContain("memo: present (hidden)");
    expect(text).not.toContain(secret);
    expect(text).toContain("example.com");
  });

  it("handles missing tx hash", () => {
    const receipt = buildAnchorReceipt({
      anchorDomain: "example.com",
      id: "tx-1",
      direction: "withdraw",
      assetCode: "XLM",
      amount: "5",
      status: "pending",
    });
    expect(receipt.txHash).toBeNull();
    expect(receipt.explorerUrl).toBeNull();
  });

  it("truncates address", () => {
    expect(truncateAddress("G" + "A".repeat(55))).toContain("…");
  });
});
