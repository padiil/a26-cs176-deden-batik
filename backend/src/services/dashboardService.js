import {
    ambilRentangTanggalPesanan,
    ambilAgregasiDashboard,
} from '../repositories/dashboardRepository.js';

const hitungShare = (qty, total) => (total > 0 ? Math.round((qty / total) * 1000) / 1000 : 0);

const keTitleCase = (str) =>
    String(str)
        .trim()
        .split(/\s+/)
        .filter(Boolean)
        .map((kata) => kata.charAt(0).toUpperCase() + kata.slice(1).toLowerCase())
        .join(' ');

const tanggalHariIniJakarta = () =>
    new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());

const kurangiBulan = (yyyyMmDd, jumlahBulan) => {
    const [y, m] = yyyyMmDd.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1 - jumlahBulan, 1));
    const yy = dt.getUTCFullYear();
    const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
    return `${yy}-${mm}-01`;
};

const buatDaftarBulan = (from, to) => {
    const [y1, m1] = from.slice(0, 7).split('-').map(Number);
    const [y2, m2] = to.slice(0, 7).split('-').map(Number);
    const hasil = [];
    let y = y1;
    let m = m1;
    while (y < y2 || (y === y2 && m <= m2)) {
        hasil.push(`${y}-${String(m).padStart(2, '0')}`);
        m += 1;
        if (m > 12) {
            m = 1;
            y += 1;
        }
    }
    return hasil;
};

const tentukanPeriodeDefault = async ({ from, to, dataSource }) => {
    if (from && to) {
        return { from, to };
    }

    const { max_date: maxDate } = await ambilRentangTanggalPesanan(dataSource);
    const acuanAkhir = to ?? maxDate ?? tanggalHariIniJakarta();
    const acuanAwal = from ?? kurangiBulan(acuanAkhir, 11);

    if (acuanAwal > acuanAkhir) {
        return { from: acuanAwal, to: acuanAwal };
    }
    return { from: acuanAwal, to: acuanAkhir };
};

const kelompokkanTopDenganLainnya = (rows, limit, totalQuantity, mapNama) => {
    const teratas = rows.slice(0, limit).map((row) => ({
        ...mapNama(row),
        quantity: row.quantity,
        orderLines: row.order_lines,
        share: hitungShare(row.quantity, totalQuantity),
        isOther: false,
    }));

    const sisa = rows.slice(limit);
    if (sisa.length > 0) {
        const sisaQty = sisa.reduce((acc, r) => acc + r.quantity, 0);
        const sisaLines = sisa.reduce((acc, r) => acc + r.order_lines, 0);
        teratas.push({
            ...mapNama({ motif: 'Lainnya', customer_city: 'Lainnya' }),
            quantity: sisaQty,
            orderLines: sisaLines,
            share: hitungShare(sisaQty, totalQuantity),
            isOther: true,
        });
    }

    return teratas;
};

/**
 * Mengambil seluruh angka analitik dashboard dalam satu pemanggilan.
 */
export const ambilDataDashboard = async ({ from, to, dataSource = 'all', limit = 10 }) => {
    const periode = await tentukanPeriodeDefault({ from, to, dataSource });
    const raw = await ambilAgregasiDashboard({ ...periode, dataSource });

    const { total_quantity: totalQuantity, total_order_lines: totalOrderLines, total_notes: totalNotes, real_count: realCount, dummy_count: dummyCount } = raw.ringkasan;
    const isEmpty = totalOrderLines === 0;

    const topMotifs = isEmpty
        ? []
        : kelompokkanTopDenganLainnya(raw.motifs, limit, totalQuantity, (r) => ({
              motif: keTitleCase(r.motif),
          }));

    const customerCities = isEmpty
        ? []
        : kelompokkanTopDenganLainnya(raw.cities, limit, totalQuantity, (r) => ({
              customerCity: keTitleCase(r.customer_city),
          }));

    const trenMap = new Map(raw.monthlyTrend.map((t) => [t.month, t]));
    const monthlyTrend = buatDaftarBulan(periode.from, periode.to).map((month) => {
        const item = trenMap.get(month);
        return {
            month,
            quantity: item?.quantity ?? 0,
            orderLines: item?.order_lines ?? 0,
        };
    });

    const topMotifPertama = topMotifs.find((item) => !item.isOther) ?? topMotifs[0] ?? null;
    const topCityPertama = customerCities.find((item) => !item.isOther) ?? customerCities[0] ?? null;

    return {
        data: {
            period: periode,
            isEmpty,
            cards: {
                totalQuantity,
                totalOrderLines,
                totalNotes,
                topMotif: topMotifPertama
                    ? {
                          motif: topMotifPertama.motif,
                          quantity: topMotifPertama.quantity,
                          share: topMotifPertama.share,
                      }
                    : null,
                topCity: topCityPertama
                    ? {
                          customerCity: topCityPertama.customerCity,
                          quantity: topCityPertama.quantity,
                          share: topCityPertama.share,
                      }
                    : null,
            },
            topMotifs,
            customerCities,
            monthlyTrend,
        },
        meta: {
            dataSourceMix: {
                real: realCount,
                dummy: dummyCount,
            },
            generatedAt: new Date().toISOString(),
        },
    };
};
