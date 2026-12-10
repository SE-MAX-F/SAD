const fontControl = document.getElementById('maintenance-font-size');
const preferenceKey = 'jigo-maintenance-font-size';
const fontSizes = new Set(Array.from(fontControl.options, (option) => option.value));

function applyFontSize(value) {
  const fontSize = fontSizes.has(value) ? value : 'standard';
  document.documentElement.dataset.maintenanceFont = fontSize;
  fontControl.value = fontSize;
}

try {
  applyFontSize(localStorage.getItem(preferenceKey));
} catch {
  applyFontSize('standard');
}

fontControl.addEventListener('change', () => {
  applyFontSize(fontControl.value);
  try {
    localStorage.setItem(preferenceKey, fontControl.value);
  } catch {
    // Keep the current selection usable when browser storage is unavailable.
  }
});

window.addEventListener('storage', (event) => {
  if (event.key === preferenceKey) applyFontSize(event.newValue);
});
