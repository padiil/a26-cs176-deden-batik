import nodemailer from 'nodemailer';
import 'dotenv/config';

// ─────────────────────────────────────────────────────────────────────────────
// KONFIGURASI: Transport SMTP untuk pengiriman email
// ─────────────────────────────────────────────────────────────────────────────

const smtpPort = Number(process.env.SMTP_PORT) || 587;

export const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: smtpPort,
    secure: smtpPort === 465,
    auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS,
    },
});
