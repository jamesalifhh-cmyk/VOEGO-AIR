(() => {
  'use strict';

  const script = document.currentScript;
  const scriptPath = script && script.src ? new URL(script.src, window.location.href).pathname : '';
  const marker = '/assets/maintenance.js';
  const markerIndex = scriptPath.lastIndexOf(marker);
  const siteBasePath = markerIndex >= 0 ? scriptPath.slice(0, markerIndex + 1) : '/';
  const maintenancePath = siteBasePath + 'maintenance.html';
  const currentPath = window.location.pathname.replace(/\/+$/, '') || '/';
  const targetPath = maintenancePath.replace(/\/+$/, '');

  if (currentPath !== targetPath) {
    window.location.replace(maintenancePath);
  }
})();
