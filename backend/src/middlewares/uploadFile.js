import XLSX from 'xlsx';
import { kirimErrorKontrak } from './errorHandler.js';

const ZIP_MAGIC = [0x50, 0x4b, 0x03, 0x04];
const PDF_MAGIC = [0x25, 0x50, 0x44, 0x46, 0x2d]; // %PDF-

const startsWithBytes = (buf, bytes) =>
    buf.length >= bytes.length && bytes.every((b, idx) => buf[idx] === b);

/**
 * Middleware validasi file unggahan impor (.csv atau .xlsx) berdasarkan ekstensi dan magic bytes/isi.
 */
export const validasiTipeFile = (req, res, next) => {
    if (!req.file) {
        return kirimErrorKontrak(
            res,
            400,
            'VALIDATION_ERROR',
            'File wajib diunggah.',
            [{ field: 'file', message: 'File tidak ditemukan. Harap unggah file .csv atau .xlsx.' }]
        );
    }

    const namaFile = (req.file.originalname || '').toLowerCase();
    const dotIdx = namaFile.lastIndexOf('.');
    const ekstensi = dotIdx >= 0 ? namaFile.slice(dotIdx) : '';
    const buf = req.file.buffer;

    if (ekstensi !== '.csv' && ekstensi !== '.xlsx') {
        return kirimErrorKontrak(
            res,
            415,
            'UNSUPPORTED_FILE_TYPE',
            'Format file tidak didukung. Gunakan .csv atau .xlsx.'
        );
    }

    if (!buf || buf.length === 0) {
        return kirimErrorKontrak(res, 400, 'IMPORT_EMPTY_FILE', 'File tidak berisi baris data.');
    }

    if (ekstensi === '.xlsx') {
        if (!startsWithBytes(buf, ZIP_MAGIC)) {
            return kirimErrorKontrak(
                res,
                415,
                'UNSUPPORTED_FILE_TYPE',
                'Format file tidak didukung. Gunakan .csv atau .xlsx.'
            );
        }
        try {
            XLSX.read(buf, { type: 'buffer' });
        } catch {
            return kirimErrorKontrak(
                res,
                415,
                'UNSUPPORTED_FILE_TYPE',
                'Format file tidak didukung. Gunakan .csv atau .xlsx.'
            );
        }
    } else {
        // .csv: tolak file biner (PDF, ZIP, gambar, atau null byte)
        if (startsWithBytes(buf, PDF_MAGIC) || startsWithBytes(buf, ZIP_MAGIC) || buf.includes(0x00)) {
            return kirimErrorKontrak(
                res,
                415,
                'UNSUPPORTED_FILE_TYPE',
                'Format file tidak didukung. Gunakan .csv atau .xlsx.'
            );
        }
    }

    return next();
};
