import crypto from 'node:crypto';
import { Router } from 'express';
import { createUserRecord, findUserByUsername } from '../config/db.ts';
import {
  hashPassword,
  issueSessionToken,
  requireAuth,
  verifyPassword,
  type AuthenticatedRequest,
} from '../middleware/auth.ts';
import { createDefaultProfile } from '../models/User.ts';

const authRouter = Router();

const USERNAME_RE = /^[a-zA-Z0-9_-]{3,24}$/;

authRouter.post('/register', async (req, res) => {
  try {
    const { username, password, displayName } = req.body || {};
    if (typeof username !== 'string' || typeof password !== 'string') {
      return res.status(400).json({ error: 'Username and password are required.' });
    }
    const trimmedUsername = username.trim().toLowerCase();
    if (!USERNAME_RE.test(trimmedUsername)) {
      return res.status(400).json({
        error: 'Username must be 3–24 characters using letters, numbers, dashes, or underscores.',
      });
    }
    if (password.length < 6 || password.length > 100) {
      return res.status(400).json({ error: 'Password must be between 6 and 100 characters.' });
    }

    const existing = await findUserByUsername(trimmedUsername);
    if (existing) {
      return res.status(409).json({ error: 'That hero handle is already taken.' });
    }

    const cleanDisplay =
      typeof displayName === 'string' && displayName.trim().length > 0
        ? displayName.trim().slice(0, 32)
        : username.trim();

    const id = crypto.randomUUID();
    const profile = createDefaultProfile(id, trimmedUsername, cleanDisplay);
    const created = await createUserRecord({
      id,
      username: trimmedUsername,
      displayName: cleanDisplay,
      passwordHash: hashPassword(password),
      profile,
    });

    const token = issueSessionToken(created.id, created.username);
    return res.status(201).json({ token, profile: created.profile });
  } catch (err) {
    console.error('Register error:', err);
    return res.status(500).json({ error: 'Could not complete registration.' });
  }
});

authRouter.post('/login', async (req, res) => {
  try {
    const { username, password } = req.body || {};
    if (typeof username !== 'string' || typeof password !== 'string') {
      return res.status(400).json({ error: 'Username and password are required.' });
    }
    const trimmed = username.trim().toLowerCase();
    const user = await findUserByUsername(trimmed);
    if (!user || !verifyPassword(password, user.passwordHash)) {
      return res.status(401).json({ error: 'Invalid username or password.' });
    }

    const token = issueSessionToken(user.id, user.username);
    return res.status(200).json({ token, profile: user.profile });
  } catch (err) {
    console.error('Login error:', err);
    return res.status(500).json({ error: 'Could not sign in right now.' });
  }
});

authRouter.get('/me', requireAuth, (req: AuthenticatedRequest, res) => {
  return res.status(200).json({ profile: req.user!.profile });
});

export default authRouter;
