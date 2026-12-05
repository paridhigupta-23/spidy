import fs from 'node:fs';
import path from 'node:path';
import mongoose from 'mongoose';
import { UserModel, type PlayerProfile, type StoredUserRecord } from '../models/User.ts';

interface LocalStoreFile {
  users: StoredUserRecord[];
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.resolve(DATA_DIR, 'spidy-store.json');

let usingMongo = false;
let memoryUsers = new Map<string, StoredUserRecord>();

function ensureLocalStoreLoaded() {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (fs.existsSync(STORE_PATH)) {
      const raw = fs.readFileSync(STORE_PATH, 'utf8');
      const parsed = JSON.parse(raw) as LocalStoreFile;
      if (Array.isArray(parsed.users)) {
        memoryUsers = new Map(parsed.users.map((u) => [u.username.toLowerCase(), u]));
      }
    }
  } catch {
    memoryUsers = new Map();
  }
}

function flushLocalStore() {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const payload: LocalStoreFile = { users: Array.from(memoryUsers.values()) };
    fs.writeFileSync(STORE_PATH, JSON.stringify(payload, null, 2), 'utf8');
  } catch (err) {
    console.warn('Local JSON persistence write skipped:', (err as Error).message);
  }
}

export async function connectDatabase(): Promise<{ mode: 'mongodb' | 'local-json' }> {
  const uri = process.env.MONGODB_URI?.trim();
  if (uri) {
    try {
      await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
      usingMongo = true;
      return { mode: 'mongodb' };
    } catch (err) {
      console.warn('MongoDB Atlas unavailable, falling back to local JSON store:', (err as Error).message);
    }
  }
  usingMongo = false;
  ensureLocalStoreLoaded();
  return { mode: 'local-json' };
}

export function getDatabaseMode(): 'mongodb' | 'local-json' {
  return usingMongo ? 'mongodb' : 'local-json';
}

export async function findUserByUsername(username: string): Promise<StoredUserRecord | null> {
  const normalized = username.toLowerCase().trim();
  if (usingMongo) {
    const doc = await UserModel.findOne({ username: { $eq: normalized } }).lean<{
      _id: { toString(): string };
      username: string;
      displayName: string;
      passwordHash: string;
      profile: PlayerProfile;
    }>();
    if (!doc) return null;
    return {
      id: doc._id.toString(),
      username: doc.username,
      displayName: doc.displayName,
      passwordHash: doc.passwordHash,
      profile: { ...doc.profile, id: doc._id.toString() },
    };
  }
  return memoryUsers.get(normalized) || null;
}

export async function findUserById(id: string): Promise<StoredUserRecord | null> {
  if (usingMongo) {
    if (!mongoose.Types.ObjectId.isValid(id)) return null;
    const doc = await UserModel.findById(id).lean<{
      _id: { toString(): string };
      username: string;
      displayName: string;
      passwordHash: string;
      profile: PlayerProfile;
    }>();
    if (!doc) return null;
    return {
      id: doc._id.toString(),
      username: doc.username,
      displayName: doc.displayName,
      passwordHash: doc.passwordHash,
      profile: { ...doc.profile, id: doc._id.toString() },
    };
  }
  for (const user of memoryUsers.values()) {
    if (user.id === id) return user;
  }
  return null;
}

export async function createUserRecord(record: StoredUserRecord): Promise<StoredUserRecord> {
  const normalized = record.username.toLowerCase().trim();
  if (usingMongo) {
    const created = await UserModel.create({
      username: normalized,
      displayName: record.displayName,
      passwordHash: record.passwordHash,
      profile: record.profile,
    });
    const id = created._id.toString();
    const savedProfile: PlayerProfile = { ...record.profile, id };
    created.profile = savedProfile;
    await created.save();
    return {
      id,
      username: normalized,
      displayName: record.displayName,
      passwordHash: record.passwordHash,
      profile: savedProfile,
    };
  }
  const stored: StoredUserRecord = { ...record, username: normalized };
  memoryUsers.set(normalized, stored);
  flushLocalStore();
  return stored;
}

export async function updateUserProfile(userId: string, profile: PlayerProfile): Promise<PlayerProfile> {
  const updated: PlayerProfile = {
    ...profile,
    updatedAt: new Date().toISOString(),
  };
  if (usingMongo) {
    await UserModel.findByIdAndUpdate(userId, { $set: { profile: updated } });
    return updated;
  }
  for (const [key, user] of memoryUsers.entries()) {
    if (user.id === userId) {
      memoryUsers.set(key, { ...user, profile: updated });
      flushLocalStore();
      return updated;
    }
  }
  return updated;
}
