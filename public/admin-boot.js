try {
  document.documentElement.dataset.theme = localStorage.getItem('admin-theme') === 'light' ? 'light' : 'dark'
} catch (e) {}
