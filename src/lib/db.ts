import mongoose from 'mongoose';
import { env } from './env';

// Reused across hot reloads and warm serverless invocations.
const g = globalThis as typeof globalThis & { _mongoose?: Promise<typeof mongoose> };

export function connectDb(): Promise<typeof mongoose> {
  g._mongoose ??= mongoose.connect(env().mongoUri, { bufferCommands: false }).catch((e) => {
    g._mongoose = undefined; // let the next request retry
    throw e;
  });
  return g._mongoose;
}
