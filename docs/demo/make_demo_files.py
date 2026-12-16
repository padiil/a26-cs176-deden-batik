"""Generate the DUMMY import files used in demos and tests (#23, #24).

DATA CONTOH (DUMMY), BUKAN PENJUALAN ASLI. Only for the dev/demo database, never production
(api-notes §7 rule 5). Every row carries `keterangan = DATA CONTOH (DUMMY)` and a `DUMMY-` note
number; the import ignores extra columns, so the label stays visible when the file is opened.

Pattern taken from the real notes of 8-12 June 2026 (aggregates only, no customer data): motif
mix, colours and quantity per line. Invented: dates, customer cities (the notes have none),
volume, trend and seasonal lifts (July, late September-October, December).

Run from the repo root:  python docs/demo/make_demo_files.py
Writes docs/demo/contoh-impor-dummy-12-bulan.csv (June 2025 - May 2026, under the 5,000-row limit)
and docs/demo/contoh-impor-dengan-kesalahan.csv (rows that must be rejected, for test #7).
"""

from __future__ import annotations

import csv
import random
from datetime import date, timedelta
from pathlib import Path

OUT = Path(__file__).parent
SEED = 2026
START, END = date(2025, 6, 2), date(2026, 5, 30)
LABEL = "DATA CONTOH (DUMMY)"

MOTIFS = {
    "Ondel": 4, "Garis": 4, "Garis Besar": 3, "Garis Titik": 3, "Truntum Kotak": 3,
    "Sasiko Kotak Titik": 2, "Siku": 2, "Pagar": 2, "Bilik": 1, "Bintik": 1, "Kotak Isi": 1,
    "Melati Kotak": 1, "Melati": 1, "Kotak": 1, "Merak": 1, "Jumputan": 1, "Kawung": 1, "Sasiko": 1,
}
COLOURS = ["Biru Pink", "Biru", "Hitam Gold", "Biru Toska", "Hijau", "Krem", "Ungu", "Toska", "Oren Gold", "Merah Gold"]
QUANTITIES = [2, 2, 6, 7, 9, 9, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 15, 18, 20, 20, 20, 20, 20, 20, 20, 20,
              20, 25, 45, 48, 50, 50, 50, 60, 60, 60, 100, 100, 100, 100]
# Invented: the real notes do not record the customer's city yet.
CITIES = {"Tasikmalaya": 40, "Bandung": 15, "Jakarta": 12, "Garut": 8, "Ciamis": 7, "Bekasi": 5,
          "Bogor": 5, "Surabaya": 4, "Yogyakarta": 4}
LINES_PER_WEEK = 18
LIFT = {7: 1.5, 10: 1.6, 12: 1.35}


def lift(day: date) -> float:
    if day.month == 9 and day.day >= 11:  # orders for Hari Batik (2 Oct) come in before it
        return 1.6
    return LIFT.get(day.month, 1.0)


def order_rows(rng: random.Random) -> list[dict[str, object]]:
    rows, nota = [], 0
    monday = START
    while monday <= END:
        n_lines = max(1, round(rng.gauss(LINES_PER_WEEK * lift(monday), 4)))
        lines_left = n_lines
        while lines_left > 0:
            nota += 1
            day = monday + timedelta(days=rng.randrange(6))
            size = min(lines_left, rng.choice([1, 1, 2, 3, 5, 10]))
            for _ in range(size):
                rows.append({
                    "tanggal": day.isoformat(),
                    "motif": rng.choices(list(MOTIFS), weights=list(MOTIFS.values()))[0],
                    "warna": rng.choice(COLOURS),
                    "jumlah": rng.choice(QUANTITIES),
                    "asal_pelanggan": rng.choices(list(CITIES), weights=list(CITIES.values()))[0],
                    "no_nota": f"DUMMY-{nota:04d}",
                    "keterangan": LABEL,
                })
            lines_left -= size
        monday += timedelta(weeks=1)
    return rows


# Header = row 1, so the first data row is row 2 (api-notes §3).
BAD_ROWS = [
    {"tanggal": "2026-06-01", "motif": "Ondel", "warna": "Biru", "jumlah": "20", "asal_pelanggan": "Tasikmalaya",
     "no_nota": "DUMMY-UJI-01", "keterangan": "baris 2: valid"},
    {"tanggal": "31-02-2026", "motif": "Garis", "warna": "Hijau", "jumlah": "10", "asal_pelanggan": "Bandung",
     "no_nota": "DUMMY-UJI-02", "keterangan": "baris 3: tanggal tidak ada (31 Februari) -> ditolak"},
    {"tanggal": "2026-06-02", "motif": "Kawung", "warna": "Krem", "jumlah": "0", "asal_pelanggan": "Garut",
     "no_nota": "DUMMY-UJI-03", "keterangan": "baris 4: jumlah 0 -> ditolak"},
    {"tanggal": "2026-06-02", "motif": "", "warna": "Ungu", "jumlah": "15", "asal_pelanggan": "Jakarta",
     "no_nota": "DUMMY-UJI-04", "keterangan": "baris 5: motif kosong -> ditolak"},
    {"tanggal": "02/06/2026", "motif": "Truntum Kotak", "warna": "Biru Toska", "jumlah": "100 pt", "asal_pelanggan": "Ciamis",
     "no_nota": "DUMMY-UJI-05", "keterangan": "baris 6: valid (format DD/MM/YYYY, akhiran pt dibuang)"},
    {"tanggal": "2026-06-03", "motif": "Merak", "warna": "Biru", "jumlah": "-5", "asal_pelanggan": "Bogor",
     "no_nota": "DUMMY-UJI-06", "keterangan": "baris 7: jumlah negatif -> ditolak"},
    {"tanggal": "2026-06-03", "motif": "Siku", "warna": "Hitam Gold", "jumlah": "12", "asal_pelanggan": "",
     "no_nota": "DUMMY-UJI-07", "keterangan": "baris 8: asal pelanggan kosong -> ditolak"},
]


def write(path: Path, rows: list[dict[str, object]]) -> None:
    with path.open("w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=["tanggal", "motif", "warna", "jumlah", "asal_pelanggan", "no_nota", "keterangan"])
        writer.writeheader()
        writer.writerows(rows)


def main() -> None:
    rows = order_rows(random.Random(SEED))
    write(OUT / "contoh-impor-dummy-12-bulan.csv", rows)
    write(OUT / "contoh-impor-dengan-kesalahan.csv", BAD_ROWS)
    print(f"{len(rows)} dummy rows, {sum(int(r['jumlah']) for r in rows)} pieces -> {OUT}")


if __name__ == "__main__":
    main()
