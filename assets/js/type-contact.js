// Contact page: types out each detail, one after another, with a cursor.
(function () {
  var SPEED = 28;    // milliseconds per letter
  var PAUSE = 250;   // pause between lines

  var links = document.querySelectorAll('.contact-list dd a');
  if (!links.length) return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  var cursor = document.createElement('span');
  cursor.className = 'type-cursor';
  cursor.setAttribute('aria-hidden', 'true');

  // remember the full text, then empty each link
  var texts = [];
  for (var i = 0; i < links.length; i++) {
    texts.push(links[i].textContent);
    links[i].setAttribute('aria-label', links[i].textContent);   // screen readers get it all
    links[i].textContent = '';
  }

  var line = 0, letter = 0;
  function step() {
    var a = links[line];
    a.parentNode.appendChild(cursor);
    if (letter < texts[line].length) {
      a.textContent = texts[line].slice(0, ++letter);
      setTimeout(step, SPEED);
    } else if (line < links.length - 1) {
      line++; letter = 0;
      setTimeout(step, PAUSE);
    }
    // after the last line the cursor stays, blinking
  }
  setTimeout(step, PAUSE);
})();
