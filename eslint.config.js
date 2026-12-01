const js = require('@eslint/js');
const tseslint = require('@typescript-eslint/eslint-plugin');
const prettier = require('eslint-config-prettier');
const globals = require('globals');

// Same rules as komodo-auth and komodo-backend
module.exports = [
    { ignores: ['build/', 'coverage/', 'docs/', 'test/Gen/'] },
    js.configs.recommended,
    ...tseslint.configs['flat/recommended'],
    prettier,
    {
        languageOptions: {
            globals: { ...globals.node, ...globals.jest },
            ecmaVersion: 2020,
            sourceType: 'module',
        },
        rules: {
            '@typescript-eslint/no-non-null-assertion': 'off',
            '@typescript-eslint/no-inferrable-types': 'warn',
            '@typescript-eslint/ban-ts-comment': 'warn',
            '@typescript-eslint/no-empty-function': 'warn',
            'prefer-const': 'warn',
            '@typescript-eslint/no-explicit-any': 'warn',
            '@typescript-eslint/no-unused-vars': ['error', { ignoreRestSiblings: true }],
            // knex 3's types need 'declare module' with a namespace to add query builder methods
            '@typescript-eslint/no-namespace': ['error', { allowDeclarations: true }],
        },
    },
    {
        files: ['**/*.js'],
        rules: { '@typescript-eslint/no-require-imports': 'off' },
    },
];
