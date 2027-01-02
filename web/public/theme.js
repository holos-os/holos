// Applies the theme of the last visit, which lib/appearance.tsx remembers, until the
// server says what it is. This is a file of its own because the app's modules run
// after the first paint, and the content security policy forbids inline scripts.
{
  const theme = localStorage.getItem("holos-theme");
  if (theme === "light" || theme === "dark") document.documentElement.classList.add(theme);
}
