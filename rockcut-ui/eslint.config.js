import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import tseslint from 'typescript-eslint'
import playwright from 'eslint-plugin-playwright'
import { defineConfig, globalIgnores } from 'eslint/config'

export default defineConfig([
  globalIgnores(['dist', 'vendor']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      js.configs.recommended,
      tseslint.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
    },
  },
  {
    // D70 (spec §3.8): Playwright smells in tests/ only. Fixed waits are an error (Stop 4 left none);
    // .nth()/.first()/.last() and raw locator() stay warnings until tests/SELECTOR_LOG.md is cleared.
    // The plugin's other recommended rules are off for now (D70 COMPLETE doc lists what they'd flag).
    files: ['tests/**/*.ts'],
    plugins: { playwright },
    rules: {
      'playwright/no-wait-for-timeout': 'error',
      'playwright/no-nth-methods': 'warn',
      'playwright/no-raw-locators': 'warn',
    },
  },
  {
    // D38: the shared drag layer stays generic; no page or Brewery code in it.
    files: ['src/components/dnd/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['**/pages', '**/pages/**', '**/*brewery*', '**/*Brewery*'],
              message: 'components/dnd must not depend on pages or Brewery code.',
            },
          ],
        },
      ],
    },
  },
])
