import {
    loginAdmin,
    logoutAdmin,
    ambilProfilAdmin,
    ubahSandiAdmin,
    // [DINONAKTIFKAN v0.2.0]
    // requestLupaSandi,
    // aturUlangSandi,
} from '../services/authService.js';

/**
 * POST /api/v1/auth/login
 */
export const handleLogin = async (req, res, next) => {
    const { username, password } = req.dataLogin;

    try {
        const { accessToken, expiresAt, user } = await loginAdmin(username, password);

        return res.status(200).json({
            success: true,
            data: {
                accessToken,
                expiresAt,
                user,
            },
        });
    } catch (err) {
        return next(err);
    }
};

/**
 * POST /api/v1/auth/logout
 */
export const handleLogout = (req, res) => {
    logoutAdmin(req.accessToken, req.penggunaLogin?.exp);
    return res.status(200).json({
        success: true,
        data: {
            message: 'Logout berhasil.',
        },
    });
};

/**
 * GET /api/v1/auth/me
 */
export const handleGetMe = async (req, res, next) => {
    try {
        const user = await ambilProfilAdmin(req.penggunaLogin.id);
        return res.status(200).json({
            success: true,
            data: user,
        });
    } catch (err) {
        return next(err);
    }
};

/**
 * PUT /api/v1/auth/password
 */
export const handleUbahSandi = async (req, res, next) => {
    const { currentPassword, newPassword } = req.dataUbahSandi;

    try {
        const { accessToken, expiresAt, user } = await ubahSandiAdmin(
            req.penggunaLogin.id,
            currentPassword,
            newPassword
        );
        return res.status(200).json({
            success: true,
            data: {
                accessToken,
                expiresAt,
                user,
            },
        });
    } catch (err) {
        return next(err);
    }
};

// [DINONAKTIFKAN v0.2.0] Lupa kata sandi diganti menjadi npm run reset-password oleh pengelola
// /**
//  * POST /api/v1/auth/lupa-sandi
//  */
// export const handleLupaSandi = async (req, res, next) => {
//     const { email } = req.dataLupaSandi;
//
//     try {
//         await requestLupaSandi(email);
//         return res.status(200).json({
//             success: true,
//             data: {
//                 message: 'Jika email terdaftar, tautan atur ulang kata sandi telah dikirim ke email Anda.',
//             },
//         });
//     } catch (err) {
//         return next(err);
//     }
// };
//
// /**
//  * POST /api/v1/auth/atur-ulang-sandi
//  */
// export const handleAturUlangSandi = async (req, res, next) => {
//     const { token, password } = req.dataAturUlangSandi;
//
//     try {
//         await aturUlangSandi(token, password);
//         return res.status(200).json({
//             success: true,
//             data: {
//                 message: 'Kata sandi berhasil diperbarui. Silakan login kembali.',
//             },
//         });
//     } catch (err) {
//         return next(err);
//     }
// };
