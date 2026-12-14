/* Tema claro u oscuro: se aplica antes de pintar la página. La elección queda en este navegador. */
(function () {
  var t = null;
  try { t = localStorage.getItem('sg_tema'); } catch (e) { t = null; }
  if (t === 'oscuro') document.documentElement.setAttribute('data-tema', 'oscuro');
})();
