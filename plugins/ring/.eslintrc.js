module.exports = require('@backstage/cli/config/eslint-factory')(__dirname, {
  rules: {
    '@backstage/no-mixed-plugin-imports': [
      'warn',
      {
        // For useMediaImportDialog, which is made for other plugins.
        excludedTargetPackages: ['@beverts312/backstage-plugin-media'],
      },
    ],
  },
});
