import { db, type CustomerPassportRecord, type PrintHubDatabase } from './db';

const DEFAULT_PROFILE_ID = 'default';

export interface PassportInput {
  name: string;
  phone: string;
  email?: string;
}

export const getCustomerPassport = async (
  database: PrintHubDatabase = db
): Promise<CustomerPassportRecord | null> => {
  try {
    const record = await database.customerProfiles.get(DEFAULT_PROFILE_ID);
    return record ?? null;
  } catch {
    return null;
  }
};

export const saveCustomerPassport = async (
  input: PassportInput,
  database: PrintHubDatabase = db
): Promise<CustomerPassportRecord | null> => {
  const existing = await getCustomerPassport(database);
  if (existing && existing.enabled === false) {
    return existing;
  }

  const now = Date.now();
  const next: CustomerPassportRecord = {
    id: DEFAULT_PROFILE_ID,
    name: input.name.trim(),
    phone: input.phone.trim(),
    email: (input.email || '').trim(),
    enabled: true,
    createdAt: existing?.createdAt || now,
    lastUsedAt: now,
  };

  await database.customerProfiles.put(next);
  return next;
};

export const setPassportEnabled = async (
  enabled: boolean,
  database: PrintHubDatabase = db
): Promise<CustomerPassportRecord> => {
  const existing = await getCustomerPassport(database);
  const now = Date.now();

  if (!enabled) {
    // Wipe personal details from local storage when user disables Passport
    const disabledRecord: CustomerPassportRecord = {
      id: DEFAULT_PROFILE_ID,
      name: '',
      phone: '',
      email: '',
      enabled: false,
      createdAt: existing?.createdAt || now,
      lastUsedAt: now,
    };
    await database.customerProfiles.put(disabledRecord);
    return disabledRecord;
  }

  const enabledRecord: CustomerPassportRecord = {
    id: DEFAULT_PROFILE_ID,
    name: existing?.name || '',
    phone: existing?.phone || '',
    email: existing?.email || '',
    enabled: true,
    createdAt: existing?.createdAt || now,
    lastUsedAt: now,
  };
  await database.customerProfiles.put(enabledRecord);
  return enabledRecord;
};

export const clearCustomerPassport = async (database: PrintHubDatabase = db): Promise<void> => {
  const existing = await getCustomerPassport(database);
  if (existing && existing.enabled === false) {
    await database.customerProfiles.put({
      ...existing,
      name: '',
      phone: '',
      email: '',
      lastUsedAt: Date.now(),
    });
    return;
  }
  await database.customerProfiles.delete(DEFAULT_PROFILE_ID);
};
