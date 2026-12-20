import express from 'express';
import { login, logout, me, refresh, register } from '../../controllers/authController.js';
import protect from '../../middleware/authMiddleware.js';
import { authLimiter } from '../../middleware/rateLimiters.js';
import { validateBody } from '../../middleware/validate.js';
import { loginSchema, registerSchema } from '../../validation/schemas.js';

const router = express.Router();

router.post('/register', authLimiter, validateBody(registerSchema), register);
router.post('/login', authLimiter, validateBody(loginSchema), login);
router.post('/refresh', refresh);
router.post('/logout', logout);
router.get('/me', protect, me);

export default router;
