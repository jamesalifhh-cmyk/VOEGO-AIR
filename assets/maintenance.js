(() => {
  'use strict';

  const script = document.currentScript;
  const scriptUrl = script && script.src ? new URL(script.src, window.location.href) : null;
  const assetsMarker = '/assets/maintenance.js';
  const scriptPath = scriptUrl ? scriptUrl.pathname : '';
  const markerIndex = scriptPath.lastIndexOf(assetsMarker);
  const siteBasePath = markerIndex >= 0 ? scriptPath.slice(0, markerIndex + 1) : '/';
  const normalizedPath = window.location.pathname.replace(/\/+$/, '');
  const homePath = siteBasePath + 'index.html';
  const isHome = normalizedPath === siteBasePath.replace(/\/+$/, '') ||
    normalizedPath === homePath.replace(/\/+$/, '');

  if (!isHome) {
    window.location.replace(homePath);
    return;
  }

  const message = 'Estamos realizando melhorias para oferecer uma experiência ainda melhor. Em breve, estaremos de volta.';

  const style = document.createElement('style');
  style.id = 'voego-maintenance-global-style';
  style.textContent = `
    .voego-maintenance-global {
      display:flex; align-items:center; gap:12px; position:relative;
      width:min(1160px,calc(100% - 32px)); margin:14px auto;
      padding:14px 18px; border:1px solid #efc18f; border-left:5px solid #e58a32;
      border-radius:12px; background:linear-gradient(100deg,#fff5e9,#fffaf4);
      color:#713d12; font:500 14px/1.5 system-ui,-apple-system,Segoe UI,Roboto,Arial,sans-serif;
    }
    .voego-maintenance-global__icon {
      display:grid; place-items:center; flex:none; width:36px; height:36px;
      border-radius:10px; background:#ffe5c7; color:#9a4d08; font-size:19px;
    }
    .voego-maintenance-global strong {
      display:block; margin-bottom:2px; color:#9a4d08;
      font-size:11px; font-weight:900; letter-spacing:.09em;
    }
    .voego-maintenance-nav {
      display:inline-flex!important; align-items:center; gap:7px;
      padding:8px 12px!important; border:1px solid #f0b36f!important;
      border-radius:999px!important; background:#fff3e5!important;
      color:#9a4d08!important; font-size:11px!important; font-weight:900!important;
      letter-spacing:.045em; white-space:nowrap;
    }
    .voego-maintenance-nav:hover { background:#ffe5c7!important; color:#783900!important; }
    @media(max-width:600px) {
      .voego-maintenance-global { width:calc(100% - 24px); margin:12px auto; padding:12px; font-size:13px; }
    }
  `;
  document.head.appendChild(style);

  const existingBanner = document.getElementById('aviso-manutencao') ||
    document.querySelector('.maintenance-banner, .voego-maintenance-global');

  if (!existingBanner) {
    const banner = document.createElement('aside');
    banner.className = 'voego-maintenance-global';
    banner.id = 'aviso-manutencao';
    banner.setAttribute('role', 'status');
    banner.setAttribute('aria-live', 'polite');
    banner.innerHTML = '<span class="voego-maintenance-global__icon" aria-hidden="true">⚠</span><div><strong>EM MANUTENÇÃO</strong><span></span></div>';
    banner.querySelector('span:last-child').textContent = message;

    const body = document.body;
    const skipLink = body.querySelector('.skip-link');
    if (skipLink && skipLink.parentElement === body) skipLink.insertAdjacentElement('afterend', banner);
    else body.insertBefore(banner, body.firstChild);
  }

  const nav = document.querySelector('#siteNav, nav.links, nav[aria-label="Navegação principal"]');
  if (nav && !nav.querySelector('.maintenance-nav, .voego-maintenance-nav')) {
    const link = document.createElement('a');
    link.className = 'voego-maintenance-nav';
    link.href = '#aviso-manutencao';
    link.innerHTML = '<span aria-hidden="true">⚠</span> EM MANUTENÇÃO';
    nav.insertBefore(link, nav.firstChild);
  }
})();
