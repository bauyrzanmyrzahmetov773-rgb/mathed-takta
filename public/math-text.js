/* Render Gemini's mathematical expressions with native, accessible MathML. */
function showMath(parent, value) {
  const text = String(value ?? '');
  const marked = /\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)|\$([^\n$]+?)\$/g;
  let end = 0;

  function formula(source, display) {
    const span = document.createElement('span');
    span.className = display ? 'formula-block' : 'formula-inline';
    try {
      katex.render(source.trim().replace(/^\\=/, '='), span, {
        output: 'mathml', displayMode: display, trust: false, throwOnError: true
      });
    } catch {
      span.textContent = source;
    }
    parent.append(span);
  }

  function plain(fragment) {
    // Earlier boards saved undelimited, whole-line LaTeX.
    for (const line of fragment.split(/(\r?\n)/)) {
      if (/\\(?:[a-zA-Z]+|=)/.test(line) && !/[\u0400-\u04ff]/.test(line)) {
        formula(line, true);
      } else {
        parent.append(document.createTextNode(line));
      }
    }
  }

  parent.replaceChildren();
  for (const match of text.matchAll(marked)) {
    plain(text.slice(end, match.index));
    formula(match[1] ?? match[2] ?? match[3] ?? match[4], !!(match[1] || match[2]));
    end = match.index + match[0].length;
  }
  plain(text.slice(end));
}
