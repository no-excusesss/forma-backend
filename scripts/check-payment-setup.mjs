import 'dotenv/config';
const database = process.env.DATABASE_URL;
let databaseHost = 'not configured';
try { databaseHost = new URL(database).hostname; } catch { /* Keep the value private. */ }
console.log(JSON.stringify({
  databaseHost,
  directUrlConfigured: !!process.env.DIRECT_URL,
  authenticationSecretConfigured: (process.env.BETTER_AUTH_SECRET?.length ?? 0) >= 32,
  paystackTestKeyConfigured: !!process.env.PAYSTACK_SECRET_KEY?.startsWith('sk_test_'),
  webhookSigningSecretConfigured: !!process.env.PAYSTACK_WEBHOOK_SECRET,
}, null, 2));
