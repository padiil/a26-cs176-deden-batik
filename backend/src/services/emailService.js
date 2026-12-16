import { transporter } from '../config/email.js';

// ─────────────────────────────────────────────────────────────────────────────
// SERVICE: Pengiriman email
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Mengirim email berisi tautan untuk mengatur ulang kata sandi admin.
 * @param {{ to: string, username: string, resetLink: string, expiresMinutes: number }} params
 * @returns {Promise<void>}
 */
export const kirimEmailResetSandi = async ({ to, username, resetLink, expiresMinutes }) => {
    const subject = 'Atur Ulang Kata Sandi - Batik Deden';
    const text = [
        `Halo ${username},`,
        '',
        'Kami menerima permintaan untuk mengatur ulang kata sandi akun admin Batik Deden Anda.',
        `Silakan buka tautan berikut untuk membuat kata sandi baru (berlaku selama ${expiresMinutes} menit):`,
        resetLink,
        '',
        'Jika Anda tidak merasa mengajukan permintaan ini, abaikan email ini.',
    ].join('\n');

    const html = `
        <p>Halo <strong>${username}</strong>,</p>
        <p>Kami menerima permintaan untuk mengatur ulang kata sandi akun admin Batik Deden Anda.</p>
        <p>Silakan klik tautan di bawah ini untuk membuat kata sandi baru (berlaku selama <strong>${expiresMinutes} menit</strong>):</p>
        <p><a href="${resetLink}">${resetLink}</a></p>
        <p>Jika Anda tidak merasa mengajukan permintaan ini, abaikan email ini.</p>
    `;

    await transporter.sendMail({
        from: process.env.EMAIL_FROM,
        to,
        subject,
        text,
        html,
    });
};
