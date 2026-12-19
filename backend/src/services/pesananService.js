import XLSX from 'xlsx';
import {
    ambilDaftarOrders,
    ambilOrderById,
    tambahOrder,
    ubahOrder,
    hapusOrder,
    ambilOpsiOrders,
    simpanBanyakOrders,
} from '../repositories/pesananRepository.js';
import {
    normalisasiTeks,
    hariIniJakarta,
    validasiTanggalKalender,
} from '../validators/pesananValidator.js';
import { KontrakError } from '../middlewares/errorHandler.js';
import {
    jadwalkanRefreshForecastDebounce,
    picuRefreshForecastSetelahImpor,
} from './forecastService.js';

const MAX_IMPORT_ROWS = 5000;
const MAX_IMPORT_ERRORS = 100;
const KOLOM_WAJIB = ['tanggal', 'motif', 'jumlah', 'asal_pelanggan'];

const CSV_TEMPLATE = [
    'tanggal,motif,warna,jumlah,asal_pelanggan,no_nota',
    '2026-06-08,Ondel,Oren Gold,100,Jakarta,N-20260608-01',
].join('\n') + '\n';

export const ambilTemplateImporCsv = () => CSV_TEMPLATE;

export const ambilPesanan = async (query) => {
    const { items, totalItems } = await ambilDaftarOrders(query);
    const totalPages = totalItems === 0 ? 0 : Math.ceil(totalItems / query.limit);

    return {
        data: items,
        meta: {
            page: query.page,
            limit: query.limit,
            totalItems,
            totalPages,
        },
    };
};

export const ambilPesananById = async (id) => {
    const order = await ambilOrderById(id);
    if (!order) {
        throw new KontrakError(404, 'ORDER_NOT_FOUND', 'Pesanan tidak ditemukan.');
    }
    return order;
};

export const simpanPesanan = async (data) => {
    const order = await tambahOrder(data);
    jadwalkanRefreshForecastDebounce();
    return order;
};

export const perbaruiPesanan = async (id, data) => {
    const order = await ubahOrder(id, data);
    if (!order) {
        throw new KontrakError(404, 'ORDER_NOT_FOUND', 'Pesanan tidak ditemukan.');
    }
    jadwalkanRefreshForecastDebounce();
    return order;
};

export const hapusPesananById = async (id) => {
    const deleted = await hapusOrder(id);
    if (!deleted) {
        throw new KontrakError(404, 'ORDER_NOT_FOUND', 'Pesanan tidak ditemukan.');
    }
    jadwalkanRefreshForecastDebounce();
    return deleted;
};

export const ambilOpsiPesanan = async () => ambilOpsiOrders();

const parseTanggalImpor = (raw) => {
    if (raw === undefined || raw === null) return { ok: false, message: 'Tanggal wajib diisi.' };

    if (typeof raw === 'number' && Number.isFinite(raw)) {
        const parsed = XLSX.SSF.parse_date_code(raw);
        if (!parsed || !parsed.y || !parsed.m || !parsed.d) {
            return { ok: false, message: 'Format tanggal harus YYYY-MM-DD.' };
        }
        const iso = `${String(parsed.y).padStart(4, '0')}-${String(parsed.m).padStart(2, '0')}-${String(parsed.d).padStart(2, '0')}`;
        if (!validasiTanggalKalender(iso)) {
            return { ok: false, message: 'Format tanggal harus YYYY-MM-DD.' };
        }
        if (iso > hariIniJakarta()) {
            return { ok: false, message: 'Tanggal pesanan tidak boleh melewati hari ini.' };
        }
        return { ok: true, value: iso };
    }

    const str = String(raw).trim();
    if (!str) return { ok: false, message: 'Tanggal wajib diisi.' };

    let iso = null;
    if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
        iso = str;
    } else if (/^\d{2}[-/]\d{2}[-/]\d{4}$/.test(str)) {
        const [d, m, y] = str.split(/[-/]/);
        iso = `${y}-${m}-${d}`;
    }

    if (!iso || !validasiTanggalKalender(iso)) {
        return { ok: false, message: 'Format tanggal harus YYYY-MM-DD.' };
    }
    if (iso > hariIniJakarta()) {
        return { ok: false, message: 'Tanggal pesanan tidak boleh melewati hari ini.' };
    }
    return { ok: true, value: iso };
};

const parseJumlahImpor = (raw) => {
    if (raw === undefined || raw === null || String(raw).trim() === '') {
        return { ok: false, message: 'Jumlah wajib diisi.' };
    }

    if (typeof raw === 'number') {
        if (!Number.isInteger(raw) || raw < 1 || raw > 100000) {
            return { ok: false, message: 'Jumlah harus bilangan bulat lebih dari 0.' };
        }
        return { ok: true, value: raw };
    }

    const cleaned = String(raw)
        .trim()
        .replace(/\s*(potong|pt)\s*$/i, '')
        .trim();

    if (!/^\d+$/.test(cleaned)) {
        return { ok: false, message: 'Jumlah harus bilangan bulat lebih dari 0.' };
    }
    const num = Number(cleaned);
    if (!Number.isSafeInteger(num) || num < 1 || num > 100000) {
        return { ok: false, message: 'Jumlah harus bilangan bulat lebih dari 0.' };
    }
    return { ok: true, value: num };
};

const selKosong = (v) => v === undefined || v === null || String(v).trim() === '';

/**
 * Impor banyak pesanan dari file CSV atau XLSX.
 */
export const imporPesananDariFile = async (fileBuffer, fileName, dataSource = 'real') => {
    const workbook = XLSX.read(fileBuffer, { type: 'buffer', cellDates: false, raw: true });
    const firstSheetName = workbook.SheetNames[0];
    if (!firstSheetName) {
        throw new KontrakError(400, 'IMPORT_EMPTY_FILE', 'File tidak berisi baris data.');
    }

    const sheet = workbook.Sheets[firstSheetName];
    const matrix = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '', raw: true });

    if (!matrix || matrix.length === 0) {
        throw new KontrakError(400, 'IMPORT_EMPTY_FILE', 'File tidak berisi baris data.');
    }

    const rawHeaders = matrix[0].map((h) => String(h ?? '').trim());
    const headerIndex = new Map();
    rawHeaders.forEach((h, idx) => {
        const lower = h.toLowerCase();
        if (lower && !headerIndex.has(lower)) {
            headerIndex.set(lower, { idx, original: h });
        }
    });

    const missingColumns = KOLOM_WAJIB.filter((col) => !headerIndex.has(col));
    if (missingColumns.length > 0) {
        throw new KontrakError(
            400,
            'IMPORT_MISSING_COLUMNS',
            'Kolom wajib tidak ditemukan di file.',
            missingColumns.map((col) => ({ field: col, message: 'Kolom tidak ditemukan.' }))
        );
    }

    const idxTanggal = headerIndex.get('tanggal').idx;
    const idxMotif = headerIndex.get('motif').idx;
    const idxWarna = headerIndex.get('warna')?.idx ?? -1;
    const idxJumlah = headerIndex.get('jumlah').idx;
    const idxAsal = headerIndex.get('asal_pelanggan').idx;
    const idxNota = headerIndex.get('no_nota')?.idx ?? -1;

    const fieldLabel = {
        tanggal: headerIndex.get('tanggal').original,
        motif: headerIndex.get('motif').original,
        warna: headerIndex.get('warna')?.original ?? 'warna',
        jumlah: headerIndex.get('jumlah').original,
        asal_pelanggan: headerIndex.get('asal_pelanggan').original,
        no_nota: headerIndex.get('no_nota')?.original ?? 'no_nota',
    };

    const validRows = [];
    const errors = [];
    let totalRows = 0;
    let skipped = 0;

    for (let i = 1; i < matrix.length; i += 1) {
        const rowArr = matrix[i] || [];
        const isCompletelyEmpty = rowArr.every((cell) => selKosong(cell));
        if (isCompletelyEmpty) {
            continue;
        }

        totalRows += 1;
        if (totalRows > MAX_IMPORT_ROWS) {
            throw new KontrakError(
                400,
                'IMPORT_TOO_MANY_ROWS',
                'File berisi lebih dari 5.000 baris data. Pecah file menjadi beberapa bagian.',
                [{ field: 'file', message: 'Maksimal 5.000 baris data per impor.' }]
            );
        }

        const fileRowNumber = i + 1; // Header = baris 1, data pertama = baris 2
        const rawTanggal = rowArr[idxTanggal];
        const rawMotif = rowArr[idxMotif];
        const rawWarna = idxWarna >= 0 ? rowArr[idxWarna] : '';
        const rawJumlah = rowArr[idxJumlah];
        const rawAsal = rowArr[idxAsal];
        const rawNota = idxNota >= 0 ? rowArr[idxNota] : '';

        let rowHasError = false;
        const pushRowError = (field, rawVal, message) => {
            rowHasError = true;
            if (errors.length < MAX_IMPORT_ERRORS) {
                errors.push({
                    row: fileRowNumber,
                    field,
                    value: rawVal === undefined || rawVal === null ? null : String(rawVal),
                    message,
                });
            }
        };

        const tanggalRes = parseTanggalImpor(rawTanggal);
        if (!tanggalRes.ok) {
            pushRowError(fieldLabel.tanggal, rawTanggal, tanggalRes.message);
        }

        const motifNorm = normalisasiTeks(String(rawMotif ?? ''));
        if (!motifNorm) {
            pushRowError(fieldLabel.motif, rawMotif, 'Motif wajib diisi.');
        } else if (motifNorm.length > 60) {
            pushRowError(fieldLabel.motif, rawMotif, 'Motif maksimal 60 karakter.');
        }

        const jumlahRes = parseJumlahImpor(rawJumlah);
        if (!jumlahRes.ok) {
            pushRowError(fieldLabel.jumlah, rawJumlah, jumlahRes.message);
        }

        const asalNorm = normalisasiTeks(String(rawAsal ?? ''));
        if (!asalNorm) {
            pushRowError(fieldLabel.asal_pelanggan, rawAsal, 'Asal pelanggan wajib diisi.');
        } else if (asalNorm.length > 60) {
            pushRowError(fieldLabel.asal_pelanggan, rawAsal, 'Asal pelanggan maksimal 60 karakter.');
        }

        const warnaClean = selKosong(rawWarna)
            ? null
            : String(rawWarna).trim().replace(/\s+/g, ' ');
        if (warnaClean && warnaClean.length > 60) {
            pushRowError(fieldLabel.warna, rawWarna, 'Warna maksimal 60 karakter.');
        }

        const notaClean = selKosong(rawNota)
            ? null
            : String(rawNota).trim().replace(/\s+/g, ' ');
        if (notaClean && notaClean.length > 40) {
            pushRowError(fieldLabel.no_nota, rawNota, 'Nomor nota maksimal 40 karakter.');
        }

        if (rowHasError) {
            skipped += 1;
            continue;
        }

        validRows.push({
            orderDate: tanggalRes.value,
            motif: motifNorm,
            color: warnaClean,
            quantity: jumlahRes.value,
            customerCity: asalNorm,
            noteRef: notaClean,
            dataSource,
        });
    }

    if (totalRows === 0) {
        throw new KontrakError(400, 'IMPORT_EMPTY_FILE', 'File tidak berisi baris data.');
    }

    const imported = await simpanBanyakOrders(validRows);
    let forecastRefresh = 'skipped';
    if (imported > 0) {
        picuRefreshForecastSetelahImpor();
        forecastRefresh = 'queued';
    }

    return {
        fileName,
        totalRows,
        imported,
        skipped,
        errors,
        forecastRefresh,
    };
};
