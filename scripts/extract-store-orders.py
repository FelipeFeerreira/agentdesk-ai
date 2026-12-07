#!/usr/bin/env python3
"""
Extract a small, anonymised set of REAL shopping baskets from the family
store's point-of-sale database and write them as AgentDesk demo orders.

Source  : the retail-pos-python SQLite database, opened READ-ONLY (mode=ro).
Output  : src/lib/seed/store-orders.json (committed; the seed reads it, so the
          demo never needs access to the POS database).

Privacy rules (enforced here AND re-checked by store-orders.test.ts):
  - only anonymous counter sales are used: cliente_id IS NULL and payment is
    not store credit ("fiado"), so no basket is linked to a known person;
  - no customer, cashier, payment, timestamp or operation-key field is exported;
  - exported fields per item: product name, category, unit, quantity, unit price;
  - customers are synthetic labels "Customer A1".."A10".

Usage:
  python3 -I scripts/extract-store-orders.py /path/to/mercadinho.db
"""
from __future__ import annotations

import hashlib
from decimal import Decimal, ROUND_HALF_UP
import json
import re
import sqlite3
import sys
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "src" / "lib" / "seed" / "store-orders.json"

# Product names that could carry a person's identity or contact are skipped.
SUSPICIOUS = re.compile(r"(\d{4,}[-\s]?\d{4})|@|fiado|cliente|cpf|cnpj|tel\b|whats", re.I)

# (orderNumber, customer, status, daysAgo, size bucket, event)
# event: None | "partial_refund" (last item refunded, e.g. damaged)
#        | "missing_item" (last item was out of stock: flagged and refunded)
#        | "full_refund" (status REFUNDED)
# ORDER MATTERS: baskets are assigned in sequence per bucket, so new rows are
# appended at the end to keep the earlier orders' baskets stable.
PLAN = [
    ("4582", "A1", "SHIPPED", 1, "small", None),
    ("4610", "A1", "PROCESSING", 0, "small", None),
    ("4621", "A1", "DELIVERED", 6, "small", "missing_item"),
    ("4701", "A1", "PROCESSING", 0, "large", None),
    ("4530", "A2", "DELIVERED", 12, "small", None),
    ("4544", "A2", "DELIVERED", 9, "small", None),
    ("4703", "A3", "PROCESSING", 0, "large", None),
    ("4588", "A3", "DELIVERED", 4, "small", None),
    ("4593", "A3", "SHIPPED", 1, "small", None),
    ("4602", "A4", "DELIVERED", 3, "small", None),
    ("4615", "A4", "DELIVERED", 2, "small", None),
    ("4633", "A5", "SHIPPED", 1, "small", None),
    ("4640", "A5", "DELIVERED", 5, "small", None),
    ("4652", "A6", "PROCESSING", 0, "small", None),
    ("4660", "A6", "DELIVERED", 8, "small", None),
    # --- added 2026-12-07: more customers, history and order states ---
    ("4627", "A1", "CANCELLED", 3, "small", None),
    ("4671", "A2", "REFUNDED", 15, "small", "full_refund"),
    ("4689", "A2", "SHIPPED", 1, "small", None),
    ("4695", "A3", "PENDING", 0, "small", None),
    ("4606", "A4", "DELIVERED", 7, "small", "partial_refund"),
    ("4712", "A4", "CANCELLED", 2, "small", None),
    ("4648", "A5", "PROCESSING", 0, "small", None),
    ("4666", "A6", "DELIVERED", 4, "small", "missing_item"),
    ("4718", "A6", "SHIPPED", 1, "small", None),
    ("4721", "A7", "DELIVERED", 10, "small", None),
    ("4729", "A7", "DELIVERED", 6, "small", "partial_refund"),
    ("4734", "A7", "SHIPPED", 1, "small", None),
    ("4740", "A7", "PENDING", 0, "small", None),
    ("4745", "A8", "DELIVERED", 14, "small", None),
    ("4751", "A8", "CANCELLED", 5, "small", None),
    ("4756", "A8", "PROCESSING", 0, "small", None),
    ("4760", "A8", "PROCESSING", 0, "large", None),
    ("4763", "A9", "DELIVERED", 9, "small", None),
    ("4768", "A9", "REFUNDED", 11, "small", "full_refund"),
    ("4772", "A9", "SHIPPED", 2, "small", None),
    ("4777", "A10", "DELIVERED", 13, "small", None),
    ("4781", "A10", "DELIVERED", 3, "small", "missing_item"),
    ("4785", "A10", "DELIVERED", 7, "small", None),
    ("4789", "A10", "SHIPPED", 1, "small", None),
    ("4793", "A10", "PENDING", 0, "small", None),
]

LARGE_MIN_CENTS = 12_000  # comfortably above the default 100.00 refund-approval threshold
MAX_ITEMS = {"small": 6, "large": 16}


def cents(v: float) -> int:
    return int((Decimal(str(v)) * 100).quantize(Decimal(1), rounding=ROUND_HALF_UP))


def line_cents(qty: float, unit_cents: int) -> int:
    # Half-up, same as lineCents() in src/lib/seed/store-orders.ts.
    return int((Decimal(str(qty)) * unit_cents).quantize(Decimal(1), rounding=ROUND_HALF_UP))


def main(db_path: str) -> None:
    con = sqlite3.connect(f"file:{db_path}?mode=ro", uri=True)
    con.row_factory = sqlite3.Row

    sales = con.execute(
        """
        SELECT v.id, v.valor_total
        FROM vendas v
        WHERE v.cancelada = 0
          AND v.cliente_id IS NULL
          AND v.forma_pagamento <> 'fiado'
          AND v.desconto = 0
        """
    ).fetchall()

    eligible: dict[str, list[dict]] = {"small": [], "large": []}
    for s in sales:
        rows = con.execute(
            """
            SELECT p.nome, p.categoria, p.unidade, i.quantidade, i.preco_unitario
            FROM itens_venda i JOIN produtos p ON p.id = i.produto_id
            WHERE i.venda_id = ?
            ORDER BY i.id
            """,
            (s["id"],),
        ).fetchall()
        if len(rows) < 2 or len(rows) > MAX_ITEMS["large"]:
            continue
        items = []
        ok = True
        for r in rows:
            name = (r["nome"] or "").strip()
            if not name or SUSPICIOUS.search(name) or r["preco_unitario"] <= 0 or r["quantidade"] <= 0:
                ok = False
                break
            qty = round(float(r["quantidade"]), 3)
            # Some by-weight products are registered as "UN" in the POS but
            # sold in fractions of a kilo (e.g. bread at 0.37): call them KG.
            unit = "KG" if r["unidade"] == "UN" and qty != int(qty) else r["unidade"]
            items.append(
                {
                    "name": re.sub(r"\s+", " ", name),
                    "category": (r["categoria"] or "").strip() or None,
                    "unit": unit,
                    "qty": qty,
                    "unitCents": cents(r["preco_unitario"]),
                }
            )
        if not ok:
            continue
        line_total = sum(line_cents(i["qty"], i["unitCents"]) for i in items)
        if abs(line_total - cents(s["valor_total"])) > 1:
            continue  # itemisation does not reconcile with the recorded total
        bucket = "large" if line_total >= LARGE_MIN_CENTS else "small"
        if len(items) > MAX_ITEMS[bucket]:
            continue
        if bucket == "small" and line_total < 1_000:
            continue
        # Stable, non-sequential ordering: the POS sale id is NOT exported.
        key = hashlib.sha256(f"agentdesk-demo:{s['id']}".encode()).hexdigest()
        eligible[bucket].append({"key": key, "items": items, "totalCents": line_total})

    for b in eligible.values():
        b.sort(key=lambda x: x["key"])

    taken = {"small": 0, "large": 0}
    orders = []
    for number, customer, status, days_ago, bucket, event in PLAN:
        pick = eligible[bucket][taken[bucket]]
        taken[bucket] += 1
        items = [dict(i) for i in pick["items"]]
        refunded = 0
        refund_note = None
        if event == "full_refund":
            refunded = pick["totalCents"]
            refund_note = "Refunded in full"
        elif event in ("partial_refund", "missing_item"):
            last = items[-1]
            refunded = line_cents(last["qty"], last["unitCents"])
            if event == "missing_item":
                last["missing"] = True
                refund_note = f"{last['name']} was out of stock; its value was refunded"
            else:
                refund_note = f"{last['name']} arrived damaged; its value was refunded"
        orders.append(
            {
                "orderNumber": number,
                "customer": customer,
                "status": status,
                "daysAgo": days_ago,
                "currency": "BRL",
                "totalCents": pick["totalCents"],
                "refundedCents": refunded,
                "refundNote": refund_note,
                "items": items,
            }
        )

    payload = {
        "source": "Empório Ferreira point-of-sale (anonymous counter sales, read-only extract)",
        "extractedFrom": {"eligibleSmall": len(eligible["small"]), "eligibleLarge": len(eligible["large"])},
        "customers": sorted({o["customer"] for o in orders}, key=lambda c: int(c[1:])),
        "orders": orders,
    }
    OUT.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"wrote {len(orders)} orders to {OUT}")
    print(f"eligible baskets: small={len(eligible['small'])} large={len(eligible['large'])}")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit("usage: extract-store-orders.py /path/to/mercadinho.db")
    main(sys.argv[1])
