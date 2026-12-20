import jwt from 'jsonwebtoken';
import User from '../models/user.js';
import env from '../config/env.js';

const protect = async (req, res, next) => {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'NO_TOKEN', message: 'Authorization token required' });
  }

  const token = header.slice(7).trim();
  if (!token) {
    return res.status(401).json({ error: 'NO_TOKEN', message: 'Authorization token required' });
  }

  try {
    const decoded = jwt.verify(token, env.jwtSecret);
    const userId = decoded.sub || decoded._id;
    const user = await User.findById(userId).select('-passwordHash -password -refreshTokens');

    if (!user) {
      return res.status(401).json({ error: 'USER_NOT_FOUND', message: 'User no longer exists' });
    }

    req.user = user;
    return next();
  } catch (error) {
    const isExpired = error?.name === 'TokenExpiredError';
    return res.status(401).json({
      error: isExpired ? 'TOKEN_EXPIRED' : 'INVALID_TOKEN',
      message: isExpired ? 'Access token expired' : 'Not authorized',
    });
  }
};

export default protect;
