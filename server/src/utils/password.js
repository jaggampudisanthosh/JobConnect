import bcrypt from 'bcrypt';
import { AppError } from './AppError.js';

const BCRYPT_SALT_ROUNDS = 12;

export const validatePasswordStrength = (password) => {
  if (typeof password !== 'string' || password.length < 8) {
    return 'Password must be at least 8 characters long.';
  }
  if (password.length > 128) {
    return 'Password must not exceed 128 characters.';
  }
  if (!/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/\d/.test(password)) {
    return 'Password must include uppercase, lowercase, and at least one number.';
  }
  return '';
};

export const assertPasswordStrength = (password) => {
  const errorMessage = validatePasswordStrength(password);
  if (errorMessage) {
    throw new AppError(errorMessage, 400, 'WEAK_PASSWORD');
  }
};

export const hashPassword = async (plainPassword) => {
  assertPasswordStrength(plainPassword);
  return bcrypt.hash(plainPassword, BCRYPT_SALT_ROUNDS);
};

export const verifyPassword = async (plainPassword, passwordHash) => {
  if (!plainPassword || !passwordHash) return false;
  return bcrypt.compare(plainPassword, passwordHash);
};
