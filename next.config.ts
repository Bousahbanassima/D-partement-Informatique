import type { NextConfig } from 'next';

const config: NextConfig = {
  output: 'standalone',
  poweredByHeader: false,
  serverExternalPackages: ['pdfkit', 'exceljs', 'pg', 'docxtemplater', 'pizzip', 'nodemailer'],
  outputFileTracingIncludes: { '/api/**': ['./modeles/**/*', './drizzle/**/*'] },
  outputFileTracingExcludes: { '/**': ['./.donnees/**/*', './sauvegardes/**/*'] },
};
export default config;
