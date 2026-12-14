import js from '@eslint/js';
import globals from 'globals';

const coreBoundary = {
  patterns: [
    {
      group: ['express', 'mysql2', 'mysql2/*', 'openai', 'openai/*', '@qdrant/*', 'pino', 'pino-http', 'helmet', 'express-rate-limit', '**/adapters/**', '**/composition/**', '**/main/**'],
      message: 'Las capas de dominio y aplicación no pueden depender de infraestructura.'
    }
  ]
};

export default [
  { ignores: ['node_modules/**', 'coverage/**', 'docs/**', 'public/**'] },
  js.configs.recommended,
  {
    files: ['**/*.js'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: { ...globals.node }
    },
    rules: {
      'no-unused-vars': ['error', { argsIgnorePattern: '^_', caughtErrors: 'none' }],
      'prefer-const': 'error',
      'no-var': 'error',
      eqeqeq: ['error', 'always', { null: 'ignore' }]
    }
  },
  {
    files: ['src/**/domain/**/*.js', 'src/**/application/**/*.js'],
    rules: { 'no-restricted-imports': ['error', coreBoundary] }
  }
];
