import { defineConfig } from 'drizzle-kit'

if (process.argv[2] === 'migrate') {
  throw new Error('Use npm run db:migrate so the desktop OAuth retirement hold is enforced.')
}

if (process.env.NODE_ENV !== 'production' && !process.env.TURSO_DATABASE_URL) {
  process.loadEnvFile('.env')
}

export default defineConfig({
  schema: ['./lib/auth-schema.ts', './lib/customer-schema.ts'],
  out: './drizzle',
  dialect: 'turso',
  dbCredentials: {
    url: process.env.TURSO_DATABASE_URL!,
    authToken: process.env.TURSO_AUTH_TOKEN!,
  },
})
