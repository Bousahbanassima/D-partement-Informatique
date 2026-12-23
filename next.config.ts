import type { NextConfig } from 'next';

const https = (process.env.URL_PUBLIQUE ?? '').startsWith('https://');
const config: NextConfig = {
  // Le paquet autonome sert à l'image Docker ; « npm start » utilise la compilation ordinaire.
  output: process.env.PAQUET_AUTONOME ? 'standalone' : undefined,
  poweredByHeader: false,
  serverExternalPackages: ['pdfkit', 'exceljs', 'pg', 'docxtemplater', 'pizzip', 'nodemailer'],
  outputFileTracingIncludes: { '/api/**': ['./modeles/**/*', './drizzle/**/*'] },
  outputFileTracingExcludes: { '/**': ['./.donnees/**/*', './sauvegardes/**/*'] },
  headers: async () => [{
    source: '/:path*',
    headers: [
      { key: 'X-Content-Type-Options', value: 'nosniff' }, { key: 'Referrer-Policy', value: 'same-origin' }, { key: 'X-Frame-Options', value: 'DENY' },
      { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' }, ...(https ? [{ key: 'Strict-Transport-Security', value: 'max-age=31536000' }] : []),
    ],
  }],
};
export default config;
