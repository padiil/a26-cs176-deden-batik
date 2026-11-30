# Data Science — Deden Batik (A26-CS176)

Owners: Fadil Darmawan, Insiroh Amaliana.

Notebooks for data wrangling (gathering → assessing → cleaning), demand-pattern analysis, the data dictionary, and the monthly time-series dataset used by the forecasting model.

## Layout

```
notebooks/
  01_gathering.ipynb      transcribe nota photos + generate labelled dummy data
  02_assessing.ipynb      quality, structure, fit for the business questions
  03_cleaning.ipynb       standard motif/city names, duplicates, missing values
  04_analysis.ipynb       answer the business questions + recommendations
  05_timeseries.ipynb     build monthly_series.csv for the AI team
data/
  processed/              clean data only (no prices, no customer names)
```

## Data sources

| Source | What | Status |
|---|---|---|
| Real | Handwritten notes (nota) from the UMKM admin, sent via WhatsApp. Transcribed by hand. | June 2026 only so far (5 notes, 40 lines). More months requested. |
| Dummy | Generated orders, 36 months, with seasonality, same columns as `orders`. | To be built. Must be labelled `data_source = dummy`. |

Every row in every output keeps a `data_source` column. Dummy data is never presented as the UMKM's real data (playbook rule).

## Privacy

- Raw note photos and raw transcriptions (customer names, prices, bank account, phone numbers) are **not committed**. `data/raw/` and `data/interim/` are git-ignored. Keep them in the team's private Drive.
- `data/processed/` and the database contain only: date, motif, colour, quantity, customer city, note reference, data source.

## Reading from the shared database

Use the read-only role (`ds_readonly`). It can `SELECT` but cannot change anything.

```bash
cp .env.example .env    # paste the ds_readonly connection string you were given
```

```python
import os
import pandas as pd
from sqlalchemy import create_engine   # pip install sqlalchemy psycopg[binary] python-dotenv
from dotenv import load_dotenv

load_dotenv()
engine = create_engine(os.environ["DATABASE_URL_READONLY"].replace("postgresql://", "postgresql+psycopg://", 1))
orders = pd.read_sql("SELECT * FROM orders ORDER BY order_date", engine)
```

On Colab/Kaggle, store the connection string as a notebook **secret**, never in a cell. Clear outputs that print it before committing.

## Contracts with other teams

- **Order columns** follow `Order` in [`../docs/api/backend.openapi.yaml`](../docs/api/backend.openapi.yaml).
- **Dashboard metrics** (what "jumlah pesanan", "motif terbanyak", `share` mean): [`../docs/api/api-notes.md`](../docs/api/api-notes.md) §4. The dashboard numbers must match the notebook for the same period.
- **Time-series dataset** `monthly_series.csv` (columns, slug rule, top-5 + `lainnya` + `total`, 6-month test split): api-notes §7.
- **Import format** (to load cleaned data into the app): [`../docs/templates/template-impor-pesanan.csv`](../docs/templates/template-impor-pesanan.csv).

## Open questions for the UMKM admin

1. City of each customer on the June notes (notes do not show it).
2. Meaning of "sample", "paket", "2x cap" lines.
3. Are "garis besar", "garis biasa", "garis titik" separate motifs?
4. Notes from earlier months (at least 6–12).
