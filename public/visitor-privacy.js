(() => {
 const key = 'lsi-datamoon-choice';
 const gpc = navigator.globalPrivacyControl === true;
 const settings = document.getElementById('visitor-privacy-settings');
 let choice;
 try { choice = localStorage.getItem(key); } catch {}

 function save(value) {
  try { localStorage.setItem(key, value); } catch {}
  choice = value;
 }

 function load() {
  if (gpc || location.hash || document.getElementById('datamoon-pixel')) return;
  const source = document.getElementById('datamoon-installation')?.content.querySelector('script[src]')?.src;
  if (!source) return;
  const url = new URL(source);
  url.searchParams.set('t', Date.now());
  const pixel = document.createElement('script');
  pixel.id = 'datamoon-pixel';
  pixel.async = true;
  pixel.src = url.href;
  document.head.append(pixel);
 }

 if (settings) {
  const status = settings.querySelector('[role="status"]');
  const showStatus = () => { status.textContent = gpc ? 'Global Privacy Control is on. Visitor identification is off.' :
   choice === 'allow' ? 'Visitor identification is on for this browser.' : 'Visitor identification is off for this browser.'; };
  showStatus();
  settings.addEventListener('click', event => {
   const value = event.target.dataset.visitorChoice;
   if (!value) return;
   save(value);
   showStatus();
   if (value === 'deny' && document.getElementById('datamoon-pixel')) location.reload();
  });
  return;
 }

 if (gpc || choice === 'deny') return;
 if (choice === 'allow') { load(); return; }

 const panel = document.createElement('aside');
 panel.className = 'visitor-privacy';
 panel.setAttribute('aria-label', 'Visitor privacy');
 panel.innerHTML = '<p>Allow DataMoon to recognize your visit for marketing? <a href="/privacy#visitor-privacy-settings">Privacy choices</a></p>' +
  '<div><button type="button" data-visitor-choice="deny">Decline</button><button type="button" data-visitor-choice="allow">Allow</button></div>';
 panel.addEventListener('click', event => {
  const value = event.target.dataset.visitorChoice;
  if (!value) return;
  save(value);
  panel.remove();
  if (value === 'allow') load();
 });
 document.body.append(panel);
})();
