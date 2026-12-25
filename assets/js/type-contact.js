// Contact page: types out each detail, one after another, with a cursor.
// The full text stays in place (the untyped part is invisible), so nothing
// on the page moves while it types.
(function () {
  var SPEED = 28;    // milliseconds per letter
  var PAUSE = 250;   // pause between lines

  var links = document.querySelectorAll('.contact-list dd a');
  if (!links.length) return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  var cursor = document.createElement('span');
  cursor.className = 'type-cursor';
  cursor.setAttribute('aria-hidden', 'true');

  // split each link into a typed part and an invisible, not-yet-typed part
  var lines = [];
  for (var i = 0; i < links.length; i++) {
    var a = links[i], text = a.textContent;
    a.setAttribute('aria-label', text);              // screen readers get it all
    a.textContent = '';
    var done = document.createElement('span');
    var rest = document.createElement('span');
    rest.className = 'type-rest';
    rest.textContent = text;
    a.appendChild(done);
    a.appendChild(rest);
    a.classList.add('typing');
    lines.push({ a: a, done: done, rest: rest, text: text });
  }
  document.documentElement.classList.remove('type-wait');   // ready: stop hiding them

  var line = 0, letter = 0;
  function step() {
    var l = lines[line];
    l.a.insertBefore(cursor, l.rest);
    if (letter < l.text.length) {
      letter++;
      l.done.textContent = l.text.slice(0, letter);
      l.rest.textContent = l.text.slice(letter);
      setTimeout(step, SPEED);
      return;
    }
    l.a.classList.remove('typing');                  // show its underline
    if (line < lines.length - 1) {
      line++; letter = 0;
      setTimeout(step, PAUSE);
    }
    // after the last line the cursor stays, blinking
  }
  setTimeout(step, PAUSE);
})();
