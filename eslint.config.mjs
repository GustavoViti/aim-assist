import js from '@eslint/js'
import globals from 'globals'
import tseslint from 'typescript-eslint'

export default tseslint.config(
  { ignores: ['out/**', 'dist/**', 'node_modules/**', 'gravacoes/**'] },
  js.configs.recommended,
  ...tseslint.configs.strict,
  ...tseslint.configs.stylistic,
  {
    rules: {
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      // Regra fixa do projeto: nada de estilo inline. Visual vai para o CSS, via classes.
      'no-restricted-syntax': [
        'error',
        {
          selector: "AssignmentExpression > MemberExpression.left[object.property.name='style']",
          message: 'Sem estilo inline: use classes no estilo.css.',
        },
        {
          selector:
            "CallExpression[callee.property.name='setAttribute'][arguments.0.value='style']",
          message: 'Sem estilo inline: use classes no estilo.css.',
        },
      ],
    },
  },
  {
    files: [
      'src/main/**/*.ts',
      'src/preload/**/*.ts',
      '*.config.*',
      'tests/**/*.ts',
      'tools/**/*.ts',
    ],
    languageOptions: { globals: globals.node },
  },
  {
    files: ['src/renderer/**/*.ts'],
    languageOptions: { globals: globals.browser },
  },
  {
    files: ['src/renderer/worker/**/*.ts'],
    languageOptions: { globals: globals.worker },
  },
  {
    // O nucleo roda no worker, no main e nos testes: nao pode depender de nenhum ambiente.
    files: ['src/nucleo/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['electron', 'node:*', 'fs', 'path', '**/renderer/**', '**/main/**'],
              message: 'O nucleo e TypeScript puro: sem Electron, Node ou DOM.',
            },
          ],
        },
      ],
    },
  },
)
