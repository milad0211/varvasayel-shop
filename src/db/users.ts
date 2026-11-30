import { eq } from 'drizzle-orm';
import { db } from './index.ts';
import { users } from './schema.ts';

export async function getOrCreateUser(
  uid: string,
  email: string,
  phone = '',
  fullName = 'کاربر وروسایل'
) {
  try {
    const safePhone = phone || `uid_${uid.slice(0, 12)}`;
    const result = await db
      .insert(users)
      .values({
        uid,
        email,
        phone: safePhone,
        fullName,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email,
        },
      })
      .returning();

    return result[0];
  } catch (error) {
    console.error('Database user upsert failed:', error);
    throw new Error('Failed to synchronize user account.', { cause: error });
  }
}

export async function getUsers() {
  try {
    return await db.select().from(users);
  } catch (error) {
    console.error('Database query failed:', error);
    throw new Error('Database query failed. Please try again later.', {
      cause: error,
    });
  }
}
