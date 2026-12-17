import js from '@eslint/js';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['dist', 'node_modules', 'public'] },
  {
    files: ['**/*.{ts,tsx}'],
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    languageOptions: { ecmaVersion: 2022, globals: globals.browser },
    plugins: { 'react-hooks': reactHooks, 'react-refresh': reactRefresh },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_', destructuredArrayIgnorePattern: '^_' }],
      // Browser dialogs ignore the theme and show passphrases in clear text.
      'no-restricted-globals': ['error', ...['alert', 'confirm', 'prompt'].map((name) => ({
        name, message: 'Use useConfirm()/usePrompt() from @/shared/ui (or toast()) instead of the browser dialog.',
      }))],
      'no-restricted-properties': ['error', ...['alert', 'confirm', 'prompt'].flatMap((property) => ['window', 'globalThis', 'self'].map((object) => ({
        object, property, message: 'Use useConfirm()/usePrompt() from @/shared/ui (or toast()) instead of the browser dialog.',
      })))],
    },
  },
  // Layering: core/ (pure, host-tested) <- store/ <- features/ <- app/.
  {
    files: ['src/core/**/*.ts'],
    rules: {
      'no-restricted-imports': ['error', {
        patterns: [
          { group: ['react', 'react-dom', '@/store*', '@/features/*', '@/app/*', '@/shared/*', '@/theme*'], message: 'src/core is framework-free (host-tested); keep React/UI out.' },
        ],
      }],
    },
  },
  // Form controls come from @/shared/ui (TextField, Select, Checkbox, ...).
  {
    files: ['src/features/**/*.tsx', 'src/app/**/*.tsx'],
    rules: {
      'no-restricted-syntax': ['error', {
        selector: 'JSXOpeningElement[name.name=/^(input|select|textarea)$/]',
        message: 'Use the form components from @/shared/ui (TextField, PasswordField, Select, Checkbox, Switch, FileButton, ...).',
      }],
    },
  },
  {
    files: ['src/shared/**/*.{ts,tsx}', 'src/theme/**/*.ts'],
    rules: {
      'no-restricted-imports': ['error', {
        patterns: [{ group: ['@/features/*', '@/app/*', '@/store*'], message: 'shared/ and theme/ must not depend on features, app or the store.' }],
      }],
    },
  },
);
