// Relative times ("5 min ago") and the pilot search box.
(function () {
  const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' });
  const units = [['year', 31536e6], ['month', 2592e6], ['week', 6048e5], ['day', 864e5], ['hour', 36e5], ['minute', 6e4]];
  function rel(iso) {
    const diff = new Date(iso).getTime() - Date.now();
    for (const [unit, ms] of units) if (Math.abs(diff) >= ms) return rtf.format(Math.round(diff / ms), unit);
    return 'just now';
  }
  for (const el of document.querySelectorAll('time[data-rel]')) {
    const iso = el.getAttribute('datetime');
    if (!iso) continue;
    el.title = new Date(iso).toLocaleString();
    el.textContent = rel(iso);
  }
  for (const input of document.querySelectorAll('input[data-filter]')) {
    const rows = document.querySelectorAll(input.dataset.filter + ' tbody tr');
    input.addEventListener('input', () => {
      const q = input.value.trim().toLowerCase();
      for (const r of rows) r.hidden = q && !r.cells[1].textContent.toLowerCase().includes(q);
    });
  }
})();
