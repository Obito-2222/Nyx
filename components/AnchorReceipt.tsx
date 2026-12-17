"use client";

import { useState } from "react";

import { Card, CardTitle } from "./ui/Card";
import { Button } from "./ui/Button";
import {
  buildAnchorReceipt,
  renderAnchorReceiptText,
  renderAnchorReceiptJson,
  type AnchorRecordLike,
} from "../lib/anchors/receipt";
import { friendlyErrorMessage } from "../lib/errors";

export interface AnchorReceiptProps {
  record: AnchorRecordLike;
  network?: string;
  explorerBaseUrl?: string;
}

export function AnchorReceipt({ record, network, explorerBaseUrl }: AnchorReceiptProps) {
  const receipt = buildAnchorReceipt(record, { network, explorerBaseUrl });
  const [copied, setCopied] = useState(false);
  const [showJson, setShowJson] = useState(false);
  const [copyError, setCopyError] = useState<string | null>(null);

  const text = renderAnchorReceiptText(receipt);
  const json = renderAnchorReceiptJson(receipt);

  const copy = async (value: string) => {
    setCopyError(null);
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (e) {
      setCopyError(friendlyErrorMessage(e));
    }
  };

  return (
    <Card>
      <CardTitle>Anchor receipt</CardTitle>
      <p className="mb-3 text-xs text-dim">
        {receipt.network}
        {receipt.testnet ? " — testnet receipts have no monetary value." : ""}
      </p>
      <dl className="space-y-2 text-sm">
        <div className="flex justify-between gap-4">
          <dt className="text-dim">Anchor</dt>
          <dd className="text-ink">{receipt.anchorDomain}</dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt className="text-dim">Transaction id</dt>
          <dd className="break-all font-mono text-xs text-ink">
            {receipt.transactionIdDisplay}
          </dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt className="text-dim">Direction</dt>
          <dd className="text-ink">{receipt.direction}</dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt className="text-dim">Asset</dt>
          <dd className="text-ink">
            {receipt.assetCode}
            {receipt.assetIssuerDisplay ? ` (${receipt.assetIssuerDisplay})` : ""}
          </dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt className="text-dim">Amount</dt>
          <dd className="text-ink">{receipt.amount}</dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt className="text-dim">Status</dt>
          <dd className="text-ink">{receipt.status}</dd>
        </div>
        {receipt.statusHistory.length > 0 && (
          <div>
            <dt className="text-dim">Status history</dt>
            <dd className="mt-1 space-y-1 text-xs text-ink">
              {receipt.statusHistory.map((h, i) => (
                <div key={i}>
                  {h.status}
                  {h.at ? ` @ ${h.at}` : ""}
                </div>
              ))}
            </dd>
          </div>
        )}
        <div className="flex justify-between gap-4">
          <dt className="text-dim">Memo</dt>
          <dd className="text-ink">{receipt.memoLine}</dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt className="text-dim">On-chain tx</dt>
          <dd className="break-all font-mono text-xs text-ink">
            {receipt.txHash ?? "not yet known (pending)"}
          </dd>
        </div>
        {receipt.explorerUrl && (
          <div className="flex justify-between gap-4">
            <dt className="text-dim">Explorer</dt>
            <dd>
              <a
                href={receipt.explorerUrl}
                target="_blank"
                rel="noreferrer"
                className="text-sm font-medium text-blush-500 hover:text-blush-600"
              >
                View →
              </a>
            </dd>
          </div>
        )}
      </dl>

      <div className="mt-4 flex gap-3">
        <Button variant="secondary" onClick={() => void copy(text)}>
          {copied ? "Copied!" : "Copy receipt"}
        </Button>
        <Button variant="ghost" onClick={() => setShowJson((v) => !v)}>
          {showJson ? "Hide JSON" : "JSON variant"}
        </Button>
      </div>
      {copyError && (
        <div className="mt-3">
          <p className="text-xs text-danger">{copyError}</p>
          <textarea
            readOnly
            value={text}
            className="mt-2 w-full rounded-xl border border-blush-200 p-2 text-xs"
          />
        </div>
      )}
      {showJson && (
        <pre className="mt-3 max-h-64 overflow-auto rounded-xl border border-blush-200 bg-blush-50 p-3 text-xs">
          {json}
        </pre>
      )}

      <div className="mt-4 text-xs text-dim">
        <p className="font-medium text-ink">Included:</p>
        <ul className="list-disc pl-4">
          {receipt.included.map((x) => (
            <li key={x}>{x}</li>
          ))}
        </ul>
        <p className="mt-2 font-medium text-ink">Never included:</p>
        <ul className="list-disc pl-4">
          {receipt.neverIncluded.map((x) => (
            <li key={x}>{x}</li>
          ))}
        </ul>
        <p className="mt-2">
          Finality is determined by the explorer and history, not by this receipt. No
          receipt data is stored or added to the URL.
        </p>
      </div>
    </Card>
  );
}
