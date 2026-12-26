import 'dotenv/config';
import mongoose from 'mongoose';
import User from '../models/User.js';

try {
  const {
    MONGODB_URI,
    OWNER_NAME,
    OWNER_EMAIL,
    OWNER_PASSWORD,
  } = process.env;

  if (!MONGODB_URI || !OWNER_NAME || !OWNER_EMAIL || !OWNER_PASSWORD) {
    throw new Error(
      'Set MONGODB_URI, OWNER_NAME, OWNER_EMAIL, and OWNER_PASSWORD.'
    );
  }

  if (OWNER_PASSWORD.length < 16) {
    throw new Error('Use a unique owner password of at least 16 characters.');
  }

  await mongoose.connect(MONGODB_URI);

  if (await User.exists({ role: 'OWNER' })) {
    throw new Error('An OWNER already exists. Nothing changed.');
  }

  const email = OWNER_EMAIL.trim().toLowerCase();

  if (await User.exists({ email })) {
    throw new Error('That email already exists. Nothing changed.');
  }

  await User.create({
    name: OWNER_NAME.trim(),
    email,
    password: OWNER_PASSWORD,
    role: 'OWNER',
    status: 'active',
    organizationId: null,
  });

  console.log('First platform owner created successfully.');
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}