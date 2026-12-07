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
  - customers are synthetic labels "Customer A1".."A6".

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

# (orderNumber, customer, status, daysAgo, size bucket)
PLAN = [
    ("4582", "A1", "SHIPPED", 1, "small"),
    ("4610", "A1", "PROCESSING", 0, "small"),
    ("4621", "A1", "DELIVERED", 6, "small"),
    ("4701", "A1", "PROCESSING", 0, "large"),
    ("4530", "A2", "DELIVERED", 12, "small"),
    ("4544", "A2", "DELIVERED", 9, "small"),
    ("4703", "A3", "PROCESSING", 0, "large"),
    ("4588", "A3", "DELIVERED", 4, "small"),
    ("4593", "A3", "SHIPPED", 1, "small"),
    ("4602", "A4", "DELIVERED", 3, "small"),
    ("4615", "A4", "DELIVERED", 2, "small"),
    ("4633", "A5", "SHIPPED", 1, "small"),
    ("4640", "A5", "DELIVERED", 5, "small"),
    ("4652", "A6", "PROCESSING", 0, "small"),
    ("4660", "A6", "DELIVERED", 8, "small"),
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
            items.append(
                {
                    "name": re.sub(r"\s+", " ", name),
                    "category": (r["categoria"] or "").strip() or None,
                    "unit": r["unidade"],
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
    for number, customer, status, days_ago, bucket in PLAN:
        pick = eligible[bucket][taken[bucket]]
        taken[bucket] += 1
        orders.append(
            {
                "orderNumber": number,
                "customer": customer,
                "status": status,
                "daysAgo": days_ago,
                "currency": "BRL",
                "totalCents": pick["totalCents"],
                "items": pick["items"],
            }
        )

    payload = {
        "source": "Empório Ferreira point-of-sale (anonymous counter sales, read-only extract)",
        "extractedFrom": {"eligibleSmall": len(eligible["small"]), "eligibleLarge": len(eligible["large"])},
        "customers": sorted({o["customer"] for o in orders}),
        "orders": orders,
    }
    OUT.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"wrote {len(orders)} orders to {OUT}")
    print(f"eligible baskets: small={len(eligible['small'])} large={len(eligible['large'])}")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit("usage: extract-store-orders.py /path/to/mercadinho.db")
    main(sys.argv[1])
