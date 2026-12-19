import { panggilAiService } from '../config/aiClient.js';
import { jalankanDiBackground } from '../config/background.js';
import { KontrakError } from '../middlewares/errorHandler.js';
import {
    ambilDatasetVersion,
    ambilRankingMotifSepanjangRiwayat,
    ambilHistoriPesananPerMotif,
    ambilForecastRunTerbaru,
    cekForecastSedangBerjalan,
    buatForecastRun,
    selesaikanForecastRunSukses,
    tandaiForecastRunGagal,
    ambilDetailForecastRun,
} from '../repositories/forecastRepository.js';

const MIN_POINTS_REQUIRED = 6;
// Kontrak AI v0.2: minimal riwayat 6 bulan atau 12 minggu.
const minPointsUntuk = (granularity) => (granularity === 'week' ? 12 : MIN_POINTS_REQUIRED);
const DEBOUNCE_MS = 10000;
const AI_FORECAST_TIMEOUT_MS = 30000;

const resolveForecastDataSource = (rawValue) => {
    const normalized = String(rawValue ?? '').trim().toLowerCase();
    return normalized === 'all' || normalized === 'real' ? normalized : 'real';
};

export const FORECAST_DATA_SOURCE = resolveForecastDataSource(process.env.FORECAST_DATA_SOURCE);

let debounceTimer = null;
let debounceSelesai = null;

/**
 * Fungsi slug standar untuk seriesId (sama dengan konvensi AI service).
 */
export const buatSeriesSlug = (nama) =>
    String(nama)
        .trim()
        .toLowerCase()
        .replace(/\s+/g, '-')
        .replace(/[^a-z0-9-]/g, '')
        .replace(/-+/g, '-')
        .replace(/^-|-$/g, '') || 'lainnya';

const keTitleCase = (str) =>
    String(str)
        .trim()
        .split(/\s+/)
        .filter(Boolean)
        .map((kata) => kata.charAt(0).toUpperCase() + kata.slice(1).toLowerCase())
        .join(' ');

const daftarBulanBerurutan = (startYm, endYm) => {
    const [y1, m1] = startYm.split('-').map(Number);
    const [y2, m2] = endYm.split('-').map(Number);
    const list = [];
    let y = y1;
    let m = m1;
    while (y < y2 || (y === y2 && m <= m2)) {
        list.push(`${y}-${String(m).padStart(2, '0')}`);
        m += 1;
        if (m > 12) {
            m = 1;
            y += 1;
        }
    }
    return list;
};

const isoWeekToMondayUtc = (isoWeekStr) => {
    const match = /^(\d{4})-W(\d{2})$/.exec(isoWeekStr);
    if (!match) return null;
    const year = Number(match[1]);
    const week = Number(match[2]);
    const jan4 = new Date(Date.UTC(year, 0, 4));
    const jan4Day = jan4.getUTCDay() || 7;
    const mondayWeek1 = new Date(jan4.getTime() - (jan4Day - 1) * 86400000);
    return new Date(mondayWeek1.getTime() + (week - 1) * 7 * 86400000);
};

const dateUtcToIsoWeek = (dt) => {
    const target = new Date(Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth(), dt.getUTCDate()));
    const dayNr = (target.getUTCDay() + 6) % 7;
    target.setUTCDate(target.getUTCDate() - dayNr + 3);
    const firstThursday = new Date(Date.UTC(target.getUTCFullYear(), 0, 4));
    const firstDayNr = (firstThursday.getUTCDay() + 6) % 7;
    firstThursday.setUTCDate(firstThursday.getUTCDate() - firstDayNr + 3);
    const week = 1 + Math.round((target - firstThursday) / (7 * 86400000));
    return `${target.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
};

const daftarMingguBerurutan = (startWeek, endWeek) => {
    const startDt = isoWeekToMondayUtc(startWeek);
    const endDt = isoWeekToMondayUtc(endWeek);
    if (!startDt || !endDt || startDt > endDt) return [];
    const list = [];
    for (let t = startDt.getTime(); t <= endDt.getTime(); t += 7 * 86400000) {
        list.push(dateUtcToIsoWeek(new Date(t)));
    }
    return list;
};

const daftarPeriodeBerurutan = (startPeriod, endPeriod, granularity) =>
    granularity === 'week'
        ? daftarMingguBerurutan(startPeriod, endPeriod)
        : daftarBulanBerurutan(startPeriod, endPeriod);

/**
 * Menyusun deret waktu aktual per series (top 5 motif + lainnya + total) tanpa celah.
 */
export const susunDeretWaktuAktual = async (granularity = 'month', dataSource = FORECAST_DATA_SOURCE) => {
    const [ranking, historiRows] = await Promise.all([
        ambilRankingMotifSepanjangRiwayat(dataSource),
        ambilHistoriPesananPerMotif(granularity, dataSource),
    ]);

    if (historiRows.length === 0) {
        return { lastActualPeriod: null, seriesList: [] };
    }

    const top5Motifs = ranking.slice(0, 5).map((r) => r.motif);
    const top5Set = new Set(top5Motifs);
    const semuaPeriode = historiRows.map((r) => r.period).sort();
    const lastActualPeriod = semuaPeriode[semuaPeriode.length - 1];

    const perMotifMap = new Map();
    const lainnyaMap = new Map();
    const totalMap = new Map();

    for (const row of historiRows) {
        totalMap.set(row.period, (totalMap.get(row.period) ?? 0) + row.quantity);
        if (top5Set.has(row.motif)) {
            if (!perMotifMap.has(row.motif)) {
                perMotifMap.set(row.motif, new Map());
            }
            const m = perMotifMap.get(row.motif);
            m.set(row.period, (m.get(row.period) ?? 0) + row.quantity);
        } else {
            lainnyaMap.set(row.period, (lainnyaMap.get(row.period) ?? 0) + row.quantity);
        }
    }

    const susunHistoryLengkap = (periodMap) => {
        const keys = [...periodMap.keys()].sort();
        if (keys.length === 0) return [];
        const range = daftarPeriodeBerurutan(keys[0], lastActualPeriod, granularity);
        return range.map((period) => ({
            period,
            quantity: periodMap.get(period) ?? 0,
        }));
    };

    const seriesList = [];
    for (const motifName of top5Motifs) {
        const history = susunHistoryLengkap(perMotifMap.get(motifName) ?? new Map());
        if (history.length > 0) {
            seriesList.push({
                seriesId: buatSeriesSlug(motifName),
                label: keTitleCase(motifName),
                type: 'motif',
                history,
            });
        }
    }

    if (lainnyaMap.size > 0) {
        seriesList.push({
            seriesId: 'lainnya',
            label: 'Lainnya',
            type: 'other',
            history: susunHistoryLengkap(lainnyaMap),
        });
    }

    seriesList.push({
        seriesId: 'total',
        label: 'Total',
        type: 'total',
        history: susunHistoryLengkap(totalMap),
    });

    return { lastActualPeriod, seriesList };
};

const jalankanProsesForecastDiBackground = async (runId, granularity, horizon) => {
    try {
        const { lastActualPeriod, seriesList } = await susunDeretWaktuAktual(granularity);
        if (seriesList.length === 0) {
            await tandaiForecastRunGagal(runId, 'NO_DATA');
            return false;
        }

        const aiPayload = {
            granularity,
            horizon,
            series: seriesList.map((s) => ({
                series_id: s.seriesId,
                history: s.history.map((pt) => ({
                    period: pt.period,
                    quantity: pt.quantity,
                })),
            })),
        };

        const aiResponse = await panggilAiService('/forecast', aiPayload, AI_FORECAST_TIMEOUT_MS);
        const resultMap = new Map((aiResponse.results ?? []).map((r) => [r.series_id, r]));

        const seriesUntukDisimpan = seriesList.map((s) => {
            const resItem = resultMap.get(s.seriesId);
            return {
                seriesId: s.seriesId,
                label: s.label,
                type: s.type,
                status: resItem?.status ?? (s.history.length >= minPointsUntuk(granularity) ? 'ok' : 'insufficient_data'),
                pointsAvailable: resItem?.points_available ?? s.history.length,
                forecast: (resItem?.forecast ?? []).map((pt) => ({
                    period: pt.period,
                    value: pt.value,
                    lower: pt.lower,
                    upper: pt.upper,
                })),
            };
        });

        await selesaikanForecastRunSukses({
            runId,
            modelName: aiResponse.model?.name ?? 'unknown',
            modelVersion: aiResponse.model?.version ?? 'unknown',
            intervalMethod: aiResponse.model?.interval_method ?? 'unknown',
            lastActualPeriod,
            seriesList: seriesUntukDisimpan,
        });
        return true;
    } catch (err) {
        console.error('Background forecast refresh gagal:', err.message);
        await tandaiForecastRunGagal(runId, err.code || 'INTERNAL_ERROR').catch(() => {});
        return false;
    }
};

/**
 * Memulai refresh prediksi di background (maksimal 1 run berjalan bersamaan).
 * Jika nextGranularities diisi dan run ini sukses, run berikutnya dipicu berurutan.
 */
export const mulaiRefreshForecast = async (granularity = 'month', nextGranularities = []) => {
    const sedangJalan = await cekForecastSedangBerjalan();
    if (sedangJalan) {
        return { status: 'already_running' };
    }

    const horizon = granularity === 'week' ? 4 : 3;
    const sourceDataVersion = await ambilDatasetVersion();

    let runId;
    try {
        runId = await buatForecastRun({ granularity, sourceDataVersion, horizon });
    } catch (err) {
        // Unique index forecast_runs_one_running_idx menolak insert paralel
        if (err.code === '23505') {
            return { status: 'already_running' };
        }
        throw err;
    }

    jalankanDiBackground((async () => {
        const sukses = await jalankanProsesForecastDiBackground(runId, granularity, horizon);
        if (sukses && nextGranularities.length > 0) {
            const [berikutnya, ...sisa] = nextGranularities;
            await mulaiRefreshForecast(berikutnya, sisa).catch((err) => {
                console.error(`Gagal memicu forecast lanjutan (${berikutnya}):`, err.message);
            });
        }
    })());

    return { status: 'queued' };
};

/**
 * Menjalankan dua run refresh berurutan: bulanan ('month') lalu mingguan ('week').
 */
export const mulaiRefreshDuaRun = () => mulaiRefreshForecast('month', ['week']);

/**
 * Dipanggil setelah impor pesanan berhasil.
 */
export const picuRefreshForecastSetelahImpor = () => {
    jalankanDiBackground(mulaiRefreshDuaRun().catch((err) => {
        console.error('Gagal memicu forecast pasca-impor:', err.message);
    }));
};

/**
 * Dipanggil setelah tambah/ubah/hapus pesanan dengan debounce 10 detik.
 */
export const jadwalkanRefreshForecastDebounce = () => {
    if (debounceTimer) {
        clearTimeout(debounceTimer);
        debounceSelesai?.();
    }
    // Promise ini selesai saat timer dibatalkan atau refresh selesai, supaya waitUntil() di Vercel
    // menjaga function tetap hidup selama jeda debounce.
    const selesai = new Promise((resolve) => {
        debounceSelesai = resolve;
        debounceTimer = setTimeout(() => {
            debounceTimer = null;
            debounceSelesai = null;
            mulaiRefreshDuaRun()
                .catch((err) => {
                    console.error('Gagal memicu forecast debounce:', err.message);
                })
                .finally(resolve);
        }, DEBOUNCE_MS);
        if (typeof debounceTimer.unref === 'function') {
            debounceTimer.unref();
        }
    });
    jalankanDiBackground(selesai);
};

/**
 * Membaca hasil forecast tersimpan terbaru dan menggabungkannya dengan data aktual.
 */
export const ambilForecastTersimpan = async ({
    seriesId,
    granularity = 'month',
    horizon = 3,
    historyMonths = 12,
}) => {
    const run = await ambilForecastRunTerbaru(granularity);
    if (!run) {
        throw new KontrakError(
            503,
            'AI_SERVICE_UNAVAILABLE',
            'Layanan prediksi sedang tidak tersedia. Coba lagi beberapa saat.'
        );
    }

    const [currentVersion, detailSeries, aktualData] = await Promise.all([
        ambilDatasetVersion(),
        ambilDetailForecastRun(run.id, seriesId),
        susunDeretWaktuAktual(granularity),
    ]);

    if (seriesId && detailSeries.length === 0) {
        throw new KontrakError(
            404,
            'SERIES_NOT_FOUND',
            'Motif tidak ditemukan atau tidak termasuk motif yang diprediksi.'
        );
    }

    const aktualMap = new Map(aktualData.seriesList.map((s) => [s.seriesId, s.history]));

    const series = detailSeries.map((s) => {
        const rawActual = aktualMap.get(s.seriesId) ?? [];
        const slicedActual = rawActual.slice(-historyMonths).map((pt) => ({
            month: pt.period,
            quantity: pt.quantity,
        }));

        return {
            seriesId: s.seriesId,
            label: s.label,
            type: s.type,
            status: s.status,
            monthsAvailable: s.pointsAvailable,
            minMonthsRequired: minPointsUntuk(granularity),
            actual: slicedActual,
            forecast: s.forecast.slice(0, horizon).map((pt) => ({
                month: pt.period,
                value: pt.value,
                lower: pt.lower,
                upper: pt.upper,
            })),
        };
    });

    return {
        generatedAt: new Date(run.finished_at || run.created_at).toISOString(),
        stale: Number(run.source_data_version) < currentVersion,
        model: {
            name: run.model_name ?? 'unknown',
            version: run.model_version ?? 'unknown',
            intervalMethod: run.interval_method ?? 'unknown',
        },
        lastActualMonth: run.last_actual_period ?? aktualData.lastActualPeriod ?? '',
        series,
    };
};
