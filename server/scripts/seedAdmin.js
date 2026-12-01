import readline from 'node:readline';
import { pathToFileURL } from 'node:url';
import { connectDatabase, disconnectDatabase } from '../src/config/database.js';
import { env } from '../src/config/env.js';
import { EMAIL_REGEX } from '../src/models/shared/constants.js';
import { User } from '../src/models/User.js';
import { logSecurityEvent } from '../src/services/securityEventService.js';
import { AppError } from '../src/utils/AppError.js';
import { hashPassword } from '../src/utils/password.js';

const promptText = (rl, question) =>
  new Promise((resolve) => {
    rl.question(question, (answer) => resolve(answer.trim()));
  });

const promptMaskedPassword = (question) =>
  new Promise((resolve) => {
    if (!process.stdin.isTTY) {
      const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
      rl.question(question, (answer) => {
        rl.close();
        resolve(answer);
      });
      return;
    }

    process.stdout.write(question);
    const stdin = process.stdin;
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding('utf8');

    let password = '';
    const onData = (ch) => {
      if (ch === '\n' || ch === '\r' || ch === '\u0004') {
        stdin.setRawMode(false);
        stdin.pause();
        stdin.removeListener('data', onData);
        process.stdout.write('\n');
        resolve(password);
      } else if (ch === '\u0003') {
        process.exit(1);
      } else if (ch === '\u007f' || ch === '\b') {
        if (password.length > 0) {
          password = password.slice(0, -1);
          process.stdout.write('\b \b');
        }
      } else {
        password += ch;
        process.stdout.write('*');
      }
    };
    stdin.on('data', onData);
  });

const resolveAdminCredentials = async ({ name, email, password } = {}) => {
  let resolvedName = name || env.adminName;
  let resolvedEmail = email || env.adminEmail;
  let resolvedPassword = password || env.adminPassword;

  if (!resolvedEmail || !resolvedPassword) {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    try {
      if (!resolvedName) {
        resolvedName = (await promptText(rl, 'Admin Name [Platform Admin]: ')) || 'Platform Admin';
      }
      if (!resolvedEmail) {
        resolvedEmail = await promptText(rl, 'Admin Email: ');
      }
    } finally {
      rl.close();
    }

    if (!resolvedPassword) {
      resolvedPassword = await promptMaskedPassword('Admin Password: ');
    }
  }

  const cleanName = String(resolvedName || 'Platform Admin').trim();
  const cleanEmail = String(resolvedEmail || '').trim().toLowerCase();

  if (cleanName.length < 2) {
    throw new AppError('Admin name must be at least 2 characters.', 400, 'VALIDATION_ERROR');
  }
  if (!EMAIL_REGEX.test(cleanEmail)) {
    throw new AppError('Valid ADMIN_EMAIL is required.', 400, 'VALIDATION_ERROR');
  }
  if (!resolvedPassword) {
    throw new AppError('ADMIN_PASSWORD is required.', 400, 'VALIDATION_ERROR');
  }

  return {
    name: cleanName,
    email: cleanEmail,
    password: resolvedPassword,
  };
};

export const seedAdmin = async ({
  name,
  email,
  password,
  UserModel = User,
  logEvent = logSecurityEvent,
} = {}) => {
  const credentials = await resolveAdminCredentials({ name, email, password });

  const existingAdmin = await UserModel.findOne({ role: 'admin' });
  if (existingAdmin) {
    throw new AppError(
      'An Admin account already exists. Duplicate Admin seeding is blocked.',
      409,
      'ADMIN_ALREADY_EXISTS',
    );
  }

  const existingEmailUser = await UserModel.findOne({ email: credentials.email });
  if (existingEmailUser) {
    throw new AppError(
      'An account with this email already exists with a non-admin role.',
      409,
      'EMAIL_CONFLICT',
    );
  }

  const passwordHash = await hashPassword(credentials.password);

  const createdAdmin = await UserModel.create({
    name: credentials.name,
    email: credentials.email,
    passwordHash,
    role: 'admin',
    accountStatus: 'active',
    isEmailVerified: true,
  });

  if (createdAdmin.role !== 'admin') {
    throw new AppError('Seeded account failed Admin role verification.', 500, 'SEED_VERIFY_FAILED');
  }

  await logEvent({
    eventType: 'admin_seed_execution',
    severity: 'high',
    userId: createdAdmin._id,
    details: { email: createdAdmin.email, role: createdAdmin.role },
  });

  return {
    id: String(createdAdmin._id),
    name: createdAdmin.name,
    email: createdAdmin.email,
    role: createdAdmin.role,
  };
};

const runCli = async () => {
  try {
    await connectDatabase();
    const result = await seedAdmin();
    console.log(
      `Admin seeded successfully: id=${result.id} email=${result.email} role=${result.role}`,
    );
  } catch (error) {
    console.error(`Admin seed aborted: ${error.message}`);
    process.exitCode = 1;
  } finally {
    await disconnectDatabase();
  }
};

const isDirectExecution =
  process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url;

if (isDirectExecution) {
  void runCli();
}
