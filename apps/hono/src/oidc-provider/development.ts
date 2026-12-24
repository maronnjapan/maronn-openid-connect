import type { UserClaims } from './core/index.js';
import { createProviderStores, registerUser, type Database } from './db/index.js';

export const developmentUsers: readonly (UserClaims & { password: string })[] = [
  {
    sub: 'testuser',
    name: 'Test User',
    family_name: 'User',
    given_name: 'Test',
    middle_name: 'Q',
    nickname: 'testy',
    preferred_username: 'testuser',
    profile: 'https://op.example.com/users/testuser',
    picture: 'https://op.example.com/users/testuser/avatar.png',
    website: 'https://testuser.example.com',
    gender: 'unspecified',
    birthdate: '1990-01-01',
    zoneinfo: 'Asia/Tokyo',
    locale: 'en-US',
    updated_at: 1700000000,
    email: 'test@example.com',
    email_verified: true,
    address: {
      formatted: '100 Test Street, Test City, TS 10000, JP',
      street_address: '100 Test Street',
      locality: 'Test City',
      region: 'TS',
      postal_code: '10000',
      country: 'JP',
    },
    phone_number: '+81-3-0000-0000',
    phone_number_verified: true,
    password: 'password',
  },
  {
    sub: 'otheruser',
    name: 'Other User',
    preferred_username: 'otheruser',
    email: 'other@example.com',
    email_verified: true,
    password: 'password',
  },
];

export async function registerDevelopmentUsers(db: Database): Promise<void> {
  const { userStore } = createProviderStores(db);
  for (const user of developmentUsers) {
    if (await userStore.getClaims(user.sub)) continue;
    await registerUser(db, user);
  }
}
