// Runs before the app loads. Makes Spectrum Noir the default theme, and applies
// the color scheme of the stored theme so that the browser paints its default
// background correctly.
(function applyStoredTheme() {
  try {
    const storage = window.localStorage;

    // Only once per browser: choosing "Auto" in Settings clears the stored
    // theme, and that choice must survive a reload.
    if (!storage.getItem('default-theme-applied')) {
      if (!storage.getItem('theme')) {
        storage.setItem('theme', 'spectrum-noir');
      }
      storage.setItem('default-theme-applied', 'true');
    }

    const theme = storage.getItem('theme');
    if (theme === 'light' || theme === 'dark') {
      document.documentElement.style.colorScheme = theme;
    } else if (theme === 'spectrum-noir') {
      document.documentElement.style.colorScheme = 'dark';
    }
  } catch {
    // localStorage can be unavailable, for example when storage is blocked
  }
})();
