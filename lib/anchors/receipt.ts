import { explorerTxUrl } from "../stellar/config";
import { safeAnchorText } from "./auth";

/**
 * Redacted anchor receipt (issue #127).
 *
 * A receipt is derived from a local anchor record. It contains enough for an
 * anchor to locate the transaction and nothing that endangers the wallet:
 * account addresses are truncated, memos are never echoed (only their
 * presence), and secret-shaped values are redacted.
 */

export type AnchorReceiptNetwork = "testnet" | "mainnet" | string;

export interface AnchorRecordLike {
  // Anchor identity
  anchorDomain?: string;
  domain?: string;
  anchorName?: string;
  anchorId?: string;
  anchor?: string;
  // Transaction identity
  id?: string;
  transactionId?: string;
  txId?: string;
  // Payment details
  direction?: "deposit" | "withdraw" | string;
  assetCode?: string;
  asset?: string;
  assetIssuer?: string;
  issuer?: string;
  amount?: string | null;
  // Status
  status?: string;
  state?: string;
  statusHistory?:
    | Array<{ status: string; at?: string; timestamp?: string; time?: string }>
    | Record<string, string>;
  // On-chain
  txHash?: string;
  transactionHash?: string;
  hash?: string;
  onChainTxHash?: string;
  onChainTx?: string;
  explorerUrl?: string;
  // Network / timing
  network?: string;
  createdAt?: string;
  updatedAt?: string;
  // Sensitive (must never be echoed verbatim)
  memo?: string | null;
  account?: string;
  accountId?: string;
}

export interface AnchorReceiptStatusEntry {
  status: string;
  at: string;
}

export interface AnchorReceipt {
  anchorDomain: string;
  transactionId: string;
  transactionIdDisplay: string;
  direction: string;
  assetCode: string;
  assetIssuer: string | null;
  assetIssuerDisplay: string | null;
  amount: string;
  status: string;
  statusHistory: AnchorReceiptStatusEntry[];
  txHash: string | null;
  explorerUrl: string | null;
  network: string;
  testnet: boolean;
  createdAt: string | null;
  updatedAt: string | null;
  memoPresent: boolean;
  memoLine: string;
  included: string[];
  neverIncluded: string[];
}

export const ANCHOR_RECEIPT_INCLUDED = [
  "anchor domain",
  "transaction id",
  "direction",
  "asset code + truncated issuer",
  "amount",
  "status + status history timestamps",
  "on-chain tx hash / explorer link when known",
  "network (testnet labelled)",
];

export const ANCHOR_RECEIPT_NEVER_INCLUDED = [
  "full account addresses (truncated only)",
  "memo contents (presence only)",
  "secret keys / tokens",
  "KYC or bank details",
];

/** Truncate an account address to first/last few chars. */
export function truncateAddress(value: string, head = 6, tail = 6): string {
  const v = String(value ?? "").trim();
  if (v.length <= head + tail + 1) return v;
  return `${v.slice(0, head)}…${v.slice(-tail)}`;
}

/** Detect secret-shaped values: S-strkeys and JWT-shaped strings. */
export function isSecretShaped(value: unknown): boolean {
  if (typeof value !== "string") return false;
  const v = value.trim();
  // Stellar secret key strkey: starts with S, 56 chars.
  if (/^S[A-Z2-7]{55}$/.test(v)) return true;
  // JWT-shaped: three base64url segments.
  if (
    /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(v) &&
    v.split(".").length === 3
  ) {
    return true;
  }
  return false;
}

/** Redact a value if it is secret-shaped; otherwise truncate addresses. */
export function redactReceiptValue(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (isSecretShaped(value)) return "[redacted]";
  const s = String(value);
  // Truncate anything that looks like a full G/M account address.
  if (/^[GM][A-Z2-7]{55}$/.test(s.trim())) return truncateAddress(s.trim());
  return s;
}

function pickString(
  record: AnchorRecordLike,
  ...keys: (keyof AnchorRecordLike)[]
): string | undefined {
  for (const k of keys) {
    const v = record[k];
    if (typeof v === "string" && v.trim() !== "") return v.trim();
  }
  return undefined;
}

function pickAmount(record: AnchorRecordLike): string {
  const v = record.amount;
  if (v === null || v === undefined) return "not specified";
  const s = String(v).trim();
  return s === "" ? "not specified" : s;
}

function normalizeStatusHistory(record: AnchorRecordLike): AnchorReceiptStatusEntry[] {
  const raw = record.statusHistory;
  const out: AnchorReceiptStatusEntry[] = [];
  if (Array.isArray(raw)) {
    for (const e of raw) {
      if (typeof e !== "object" || e === null) continue;
      const r = e as Record<string, unknown>;
      const status = typeof r.status === "string" ? safeAnchorText(r.status, 64) : "";
      const at =
        typeof r.at === "string"
          ? r.at
          : typeof r.timestamp === "string"
            ? r.timestamp
            : typeof r.time === "string"
              ? r.time
              : "";
      if (status) out.push({ status, at });
    }
  } else if (raw && typeof raw === "object") {
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      if (typeof v === "string") out.push({ status: safeAnchorText(k, 64), at: v });
    }
  }
  if (out.length === 0) {
    const status = record.status ?? record.state;
    if (typeof status === "string" && status.trim()) {
      out.push({ status: safeAnchorText(status, 64), at: record.createdAt ?? "" });
    }
  }
  return out;
}

export interface BuildAnchorReceiptOptions {
  network?: string;
  explorerBaseUrl?: string;
}

export function buildAnchorReceipt(
  record: AnchorRecordLike,
  options: BuildAnchorReceiptOptions = {}
): AnchorReceipt {
  // Refuse (throw) if any field is secret-shaped in a way we cannot safely
  // redact? We redact instead; but ensure no secret echoes by scanning.
  const anchorDomain =
    pickString(record, "anchorDomain", "domain", "anchorName", "anchor", "anchorId") ??
    "unknown";

  const transactionId = pickString(record, "id", "transactionId", "txId") ?? "";

  const directionRaw = pickString(record, "direction") ?? "unknown";
  const direction =
    directionRaw === "deposit" || directionRaw === "withdraw"
      ? directionRaw
      : safeAnchorText(directionRaw, 32);

  const assetCode = pickString(record, "assetCode", "asset") ?? "unknown";
  const assetIssuerRaw = pickString(record, "assetIssuer", "issuer");
  const assetIssuer = assetIssuerRaw ? redactReceiptValue(assetIssuerRaw) : null;
  // truncated display for issuer
  const assetIssuerDisplay = assetIssuerRaw
    ? isSecretShaped(assetIssuerRaw)
      ? "[redacted]"
      : truncateAddress(assetIssuerRaw, 8, 8)
    : null;

  const amount = pickAmount(record);

  const status = (() => {
    const s = pickString(record, "status", "state");
    return s ? safeAnchorText(s, 64) : "unknown";
  })();

  const statusHistory = normalizeStatusHistory(record);

  const txHashRaw = pickString(
    record,
    "txHash",
    "transactionHash",
    "hash",
    "onChainTxHash",
    "onChainTx"
  );
  const txHash = txHashRaw && !isSecretShaped(txHashRaw) ? txHashRaw : null;

  const network = options.network ?? pickString(record, "network") ?? "testnet";
  const testnet = /test/i.test(network);

  const explorerBase = options.explorerBaseUrl;
  let explorerUrl: string | null = null;
  if (txHash) {
    if (record.explorerUrl) explorerUrl = record.explorerUrl;
    else if (explorerBase)
      explorerUrl = `${explorerBase.replace(/\/$/, "")}/tx/${txHash}`;
    else {
      try {
        explorerUrl = explorerTxUrl(txHash);
      } catch {
        explorerUrl = null;
      }
    }
  }

  const createdAt = pickString(record, "createdAt") ?? null;
  const updatedAt = pickString(record, "updatedAt") ?? null;

  const memoRaw = record.memo;
  const memoPresent =
    typeof memoRaw === "string"
      ? memoRaw.trim() !== ""
      : memoRaw !== null && memoRaw !== undefined;
  const memoLine = memoPresent ? "memo: present (hidden)" : "memo: none";

  // Redact any secret-shaped values in anchorDomain/transactionId by refusing to echo? We redact.
  const safeDomain = isSecretShaped(anchorDomain) ? "[redacted]" : anchorDomain;
  const safeTxId = isSecretShaped(transactionId) ? "[redacted]" : transactionId;

  const displayTxId =
    safeTxId.length > 16 ? `${safeTxId.slice(0, 8)}…${safeTxId.slice(-6)}` : safeTxId;

  return {
    anchorDomain: safeDomain,
    transactionId: safeTxId,
    transactionIdDisplay: displayTxId,
    direction,
    assetCode,
    assetIssuer: assetIssuer,
    assetIssuerDisplay,
    amount,
    status,
    statusHistory,
    txHash,
    explorerUrl,
    network,
    testnet,
    createdAt,
    updatedAt,
    memoPresent,
    memoLine,
    included: [...ANCHOR_RECEIPT_INCLUDED],
    neverIncluded: [...ANCHOR_RECEIPT_NEVER_INCLUDED],
  };
}

export function renderAnchorReceiptText(receipt: AnchorReceipt): string {
  const lines: string[] = [];
  lines.push("Nyx anchor receipt");
  lines.push(
    `Network: ${receipt.network}${receipt.testnet ? " (testnet — no monetary value)" : ""}`
  );
  lines.push(`Anchor: ${receipt.anchorDomain}`);
  lines.push(`Transaction id: ${receipt.transactionId}`);
  lines.push(`Direction: ${receipt.direction}`);
  lines.push(
    `Asset: ${receipt.assetCode}${receipt.assetIssuerDisplay ? ` (${receipt.assetIssuerDisplay})` : ""}`
  );
  lines.push(`Amount: ${receipt.amount}`);
  lines.push(`Status: ${receipt.status}`);
  for (const h of receipt.statusHistory) {
    lines.push(`  - ${h.status}${h.at ? ` @ ${h.at}` : ""}`);
  }
  lines.push(`Memo: ${receipt.memoLine}`);
  if (receipt.txHash) {
    lines.push(`On-chain tx: ${receipt.txHash}`);
    if (receipt.explorerUrl) lines.push(`Explorer: ${receipt.explorerUrl}`);
  } else {
    lines.push("On-chain tx: not yet known (pending)");
  }
  if (receipt.createdAt) lines.push(`Created: ${receipt.createdAt}`);
  lines.push("");
  lines.push("Included: " + receipt.included.join(", "));
  lines.push("Never included: " + receipt.neverIncluded.join(", "));
  lines.push("Finality is determined by the explorer and history, not by this receipt.");
  return lines.join("\n");
}

export function renderAnchorReceiptJson(receipt: AnchorReceipt): string {
  return JSON.stringify(receipt, null, 2);
}

// Alias
export const createAnchorReceipt = buildAnchorReceipt;
