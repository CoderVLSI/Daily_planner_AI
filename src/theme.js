export function createTheme(mode) {
  if (mode === "dark") {
    return {
      background: "#12171d",
      surface: "#17202a",
      card: "#1f2b36",
      hero: "#203444",
      tabActive: "#2b4354",
      textPrimary: "#f8f5ed",
      textSecondary: "#d8d2c3",
      textMuted: "#9eb0bb",
      accent: "#ff8a5b",
      border: "#2a3742",
      borderStrong: "#466174",
      shadow: "#02070b",
      dangerSoft: "#3a2520",
      dangerBorder: "#754238",
      dangerText: "#ffb39b",
      statusBar: "light-content",
      expoStatusBar: "light",
    };
  }

  return {
    background: "#f4efe4",
    surface: "#fffaf0",
    card: "#f6ead8",
    hero: "#efe0bf",
    tabActive: "#f1dfc0",
    textPrimary: "#1d2832",
    textSecondary: "#465665",
    textMuted: "#6c7b86",
    accent: "#ba5a31",
    border: "#dccfb8",
    borderStrong: "#b98d65",
    shadow: "#403224",
    dangerSoft: "#f8ddd5",
    dangerBorder: "#e2a491",
    dangerText: "#8f3b21",
    statusBar: "dark-content",
    expoStatusBar: "dark",
  };
}
