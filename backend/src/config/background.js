import { waitUntil } from '@vercel/functions';

/**
 * Jalankan pekerjaan setelah respons terkirim.
 *
 * Di Vercel Functions, proses bisa dihentikan begitu respons selesai, sehingga refresh prediksi
 * di background tidak pernah selesai. waitUntil() memperpanjang umur function sampai promise
 * selesai (batasnya sama dengan timeout function). Di luar Vercel (npm run dev) waitUntil()
 * tidak melakukan apa-apa dan promise tetap berjalan seperti biasa.
 *
 * @param {Promise<unknown>} promise
 * @returns {Promise<unknown>}
 */
export const jalankanDiBackground = (promise) => {
    waitUntil(promise);
    return promise;
};
