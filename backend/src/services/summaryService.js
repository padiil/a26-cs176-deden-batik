import { panggilAiService } from '../config/aiClient.js';
import { KontrakError } from '../middlewares/errorHandler.js';
import { ambilDataDashboard } from './dashboardService.js';
import { susunDeretWaktuAktual } from './forecastService.js';
import {
    ambilForecastRunTerbaru,
    ambilDetailForecastRun,
} from '../repositories/forecastRepository.js';
import {
    simpanSummary,
    ambilDaftarSummary,
    ambilSummaryById,
} from '../repositories/summaryRepository.js';

const AI_SUMMARY_TIMEOUT_MS = 20000;

const NAMA_BULAN_ID = [
    'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
];

const buatLabelBulan = (yyyyMm) => {
    const [y, m] = yyyyMm.split('-').map(Number);
    return `${NAMA_BULAN_ID[m - 1] ?? yyyyMm} ${y}`;
};

const buatLabelPeriode = (from, to) => {
    const ymFrom = from.slice(0, 7);
    const ymTo = to.slice(0, 7);
    if (ymFrom === ymTo) {
        return buatLabelBulan(ymFrom);
    }
    return `${buatLabelBulan(ymFrom)} – ${buatLabelBulan(ymTo)}`;
};

const hitungArahTren = (value, lastActualQuantity) => {
    const rasio = (value - lastActualQuantity) / Math.max(lastActualQuantity, 1);
    if (rasio > 0.05) return 'naik';
    if (rasio < -0.05) return 'turun';
    return 'stabil';
};

const buatTeksTemplateLokal = (periodLabel, facts) => {
    const bagian = [];
    const topMotif = facts.topMotifs[0];
    const topCity = facts.topCities[0];
    const forecastUtama = facts.forecasts[0];

    if (topMotif) {
        const persenMotif = Math.round(topMotif.share * 1000) / 10;
        bagian.push(
            `${periodLabel}: motif paling banyak dipesan adalah ${topMotif.motif} (${topMotif.quantity} potong, ${persenMotif}%).`
        );
    } else {
        bagian.push(`${periodLabel}: total pesanan tercatat ${facts.totalQuantity} potong.`);
    }

    if (topCity) {
        const persenKota = Math.round(topCity.share * 1000) / 10;
        bagian.push(`Asal pelanggan terbanyak dari ${topCity.customerCity} (${persenKota}%).`);
    }

    if (forecastUtama) {
        const arah = hitungArahTren(forecastUtama.value, forecastUtama.lastActualQuantity);
        const labelBulanDepan = buatLabelBulan(forecastUtama.nextMonth);
        bagian.push(
            `Perkiraan ${forecastUtama.label} pada ${labelBulanDepan}: sekitar ${forecastUtama.lower}–${forecastUtama.upper} potong (cenderung ${arah}).`
        );
    }

    if (facts.dataSource !== 'real') {
        bagian.push('Catatan: ringkasan ini menggunakan data yang mengandung data dummy.');
    }

    return bagian.join(' ');
};

const buatRekomendasiTemplateLokal = (facts) => {
    const rekomendasi = [];
    const forecastUtama = facts.forecasts?.[0];
    const topMotif = facts.topMotifs?.[0];
    const topCity = facts.topCities?.[0];

    if (forecastUtama) {
        const arah = hitungArahTren(forecastUtama.value, forecastUtama.lastActualQuantity);
        const labelBulanDepan = buatLabelBulan(forecastUtama.nextMonth);
        if (arah === 'naik') {
            rekomendasi.push(
                `Siapkan stok dan jadwal produksi lebih awal untuk ${forecastUtama.label} menjelang ${labelBulanDepan} karena permintaan diperkirakan naik (${forecastUtama.lower}–${forecastUtama.upper} potong).`
            );
        } else if (arah === 'turun') {
            rekomendasi.push(
                `Kendalikan produksi ${forecastUtama.label} untuk ${labelBulanDepan} (perkiraan ${forecastUtama.lower}–${forecastUtama.upper} potong, cenderung turun) agar stok tidak menumpuk.`
            );
        } else {
            rekomendasi.push(
                `Pertahankan kapasitas produksi ${forecastUtama.label} untuk ${labelBulanDepan} di kisaran ${forecastUtama.lower}–${forecastUtama.upper} potong sesuai tren stabil.`
            );
        }
    }

    if (topMotif) {
        const persenMotif = Math.round(topMotif.share * 1000) / 10;
        rekomendasi.push(
            `Prioritaskan ketersediaan bahan baku untuk motif ${topMotif.motif} yang menjadi penyumbang permintaan tertinggi (${topMotif.quantity} potong, ${persenMotif}%).`
        );
    }

    if (topCity) {
        const persenKota = Math.round(topCity.share * 1000) / 10;
        rekomendasi.push(
            `Fokuskan koordinasi pengiriman dan stok ke ${topCity.customerCity} sebagai asal pesanan terbanyak (${persenKota}%).`
        );
    }

    if (facts.dataSource !== 'real') {
        const catatanDummy =
            'Gunakan data pesanan asli secara penuh sebelum mengambil keputusan produksi karena ringkasan ini masih memuat data dummy.';
        if (rekomendasi.length >= 3) {
            rekomendasi[2] = catatanDummy;
        } else {
            rekomendasi.push(catatanDummy);
        }
    }

    return rekomendasi.slice(0, 3);
};

const formatSummaryRow = (row) => ({
    id: row.id,
    period: {
        from: row.period_from,
        to: row.period_to,
        label: row.period_label,
    },
    text: row.text,
    source: row.source,
    fallbackReason: row.fallback_reason,
    facts: row.facts,
    recommendations: Array.isArray(row.recommendations) ? row.recommendations : [],
    createdAt: new Date(row.created_at).toISOString(),
});

const ambilFactsForecastOk = async () => {
    const run = await ambilForecastRunTerbaru('month');
    if (!run) {
        return { forecastRunId: null, forecasts: [] };
    }

    const [detailSeries, aktualData] = await Promise.all([
        ambilDetailForecastRun(run.id),
        susunDeretWaktuAktual('month'),
    ]);

    const aktualMap = new Map(aktualData.seriesList.map((s) => [s.seriesId, s.history]));
    const forecasts = [];

    for (const s of detailSeries) {
        if (s.status !== 'ok' || s.forecast.length === 0) continue;
        const history = aktualMap.get(s.seriesId) ?? [];
        const lastActualQuantity = history.length > 0 ? history[history.length - 1].quantity : 0;
        const nextPt = s.forecast[0];

        forecasts.push({
            seriesId: s.seriesId,
            label: s.label,
            lastActualQuantity,
            nextMonth: nextPt.period,
            value: nextPt.value,
            lower: nextPt.lower,
            upper: nextPt.upper,
        });

        if (forecasts.length >= 7) break;
    }

    return { forecastRunId: run.id, forecasts };
};

/**
 * Membuat ringkasan insight untuk periode tertentu (dengan fallback template lokal).
 */
export const buatSummaryPeriode = async ({ from, to, dataSource = 'all' }) => {
    const periodLabel = buatLabelPeriode(from, to);
    const dashboard = await ambilDataDashboard({ from, to, dataSource, limit: 5 });
    const { data: dashData, meta: dashMeta } = dashboard;

    if (dashData.isEmpty) {
        return {
            statusCode: 200,
            summary: {
                id: null,
                period: { from, to, label: periodLabel },
                text: `Tidak ada data pesanan pada periode ${periodLabel}.`,
                source: 'template',
                fallbackReason: 'NO_DATA',
                facts: {
                    dataSource: dataSource === 'dummy' ? 'dummy' : 'real',
                    totalQuantity: 0,
                    totalOrderLines: 0,
                    topMotifs: [],
                    topCities: [],
                    monthlyTrend: dashData.monthlyTrend.slice(-36).map((m) => ({
                        month: m.month,
                        quantity: m.quantity,
                    })),
                    forecasts: [],
                },
                recommendations: [],
                createdAt: new Date().toISOString(),
            },
        };
    }

    const { real, dummy } = dashMeta.dataSourceMix;
    const resolvedDataSource = dummy === 0 ? 'real' : real === 0 ? 'dummy' : 'mixed';
    const { forecastRunId, forecasts } = await ambilFactsForecastOk();

    const factsCamel = {
        dataSource: resolvedDataSource,
        totalQuantity: dashData.cards.totalQuantity,
        totalOrderLines: dashData.cards.totalOrderLines,
        topMotifs: dashData.topMotifs
            .filter((m) => !m.isOther)
            .slice(0, 5)
            .map((m) => ({ motif: m.motif, quantity: m.quantity, share: m.share })),
        topCities: dashData.customerCities
            .filter((c) => !c.isOther)
            .slice(0, 5)
            .map((c) => ({ customerCity: c.customerCity, quantity: c.quantity, share: c.share })),
        monthlyTrend: dashData.monthlyTrend.slice(-36).map((m) => ({
            month: m.month,
            quantity: m.quantity,
        })),
        forecasts,
    };

    const aiPayload = {
        language: 'id',
        period: { from, to, label: periodLabel },
        facts: {
            data_source: factsCamel.dataSource,
            total_quantity: factsCamel.totalQuantity,
            total_order_lines: factsCamel.totalOrderLines,
            top_motifs: factsCamel.topMotifs.map((m) => ({
                motif: m.motif,
                quantity: m.quantity,
                share: m.share,
            })),
            top_cities: factsCamel.topCities.map((c) => ({
                customer_city: c.customerCity,
                quantity: c.quantity,
                share: c.share,
            })),
            monthly_trend: factsCamel.monthlyTrend.map((m) => ({
                month: m.month,
                quantity: m.quantity,
            })),
            forecasts: factsCamel.forecasts.map((f) => ({
                series_id: f.seriesId,
                label: f.label,
                granularity: 'month',
                last_actual_quantity: f.lastActualQuantity,
                next_period: f.nextMonth,
                value: f.value,
                lower: f.lower,
                upper: f.upper,
            })),
        },
    };

    let text;
    let source;
    let fallbackReason = null;
    let recommendations = [];

    try {
        const aiRes = await panggilAiService('/summary', aiPayload, AI_SUMMARY_TIMEOUT_MS);
        text = aiRes.summary;
        source = aiRes.source === 'gemini' ? 'gemini' : 'template';
        fallbackReason = source === 'gemini' ? null : (aiRes.fallback_reason ?? 'GEMINI_ERROR');
        const aiRecommendations = Array.isArray(aiRes.recommendations)
            ? aiRes.recommendations.filter((r) => typeof r === 'string' && r.trim()).slice(0, 3)
            : [];
        if (aiRecommendations.length > 0) {
            recommendations = aiRecommendations;
        } else if (source === 'template') {
            recommendations = buatRekomendasiTemplateLokal(factsCamel);
        }
    } catch {
        text = buatTeksTemplateLokal(periodLabel, factsCamel);
        source = 'template';
        fallbackReason = 'AI_SERVICE_UNAVAILABLE';
        recommendations = buatRekomendasiTemplateLokal(factsCamel);
    }

    const saved = await simpanSummary({
        periodFrom: from,
        periodTo: to,
        periodLabel,
        dataSourceFilter: dataSource,
        text,
        source,
        fallbackReason,
        facts: factsCamel,
        recommendations,
        forecastRunId,
    });

    return {
        statusCode: 201,
        summary: formatSummaryRow(saved),
    };
};

export const ambilRiwayatSummary = async ({ page = 1, limit = 20 }) => {
    const { items, totalItems } = await ambilDaftarSummary({ page, limit });
    return {
        data: items.map(formatSummaryRow),
        meta: {
            page,
            limit,
            totalItems,
            totalPages: Math.ceil(totalItems / limit),
        },
    };
};

export const ambilDetailSummary = async (id) => {
    const row = await ambilSummaryById(id);
    if (!row) {
        throw new KontrakError(404, 'SUMMARY_NOT_FOUND', 'Ringkasan tidak ditemukan.');
    }
    return formatSummaryRow(row);
};
