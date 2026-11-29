export const docsHtml = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Biblioteca API docs</title>
  <style>
    :root { color-scheme: light; font-family: system-ui, sans-serif; }
    body { margin: 0 auto; padding: 2rem; max-width: 62rem; color: #1f2937; }
    header { border-bottom: 1px solid #d1d5db; padding-bottom: 1rem; }
    h1 { margin: 0 0 .25rem; font-size: 1.75rem; }
    a { color: #1d4ed8; }
    #auth-note { background: #f3f4f6; border-left: 4px solid #1d4ed8; padding: .75rem 1rem; }
    article { border: 1px solid #e5e7eb; border-radius: .5rem; margin: 1rem 0; padding: 1rem; }
    article h2 { font-size: 1.05rem; margin: .5rem 0; }
    code { background: #f3f4f6; border-radius: .25rem; padding: .15rem .35rem; }
    .method { border-radius: .25rem; color: #fff; font-weight: 700; padding: .2rem .45rem; }
    .method.get { background: #047857; }
    .method.post { background: #1d4ed8; }
    .method.put { background: #b45309; }
    .method.patch { background: #7c3aed; }
    .method.delete { background: #b91c1c; }
    .codes span { border: 1px solid #d1d5db; border-radius: 999px; display: inline-block; margin: .25rem .25rem 0 0; padding: .1rem .45rem; }
  </style>
</head>
<body>
  <header>
    <h1>Biblioteca API docs</h1>
    <p>Swagger 2.0 · <a href="/api/docs/swagger.json">Open the specification</a></p>
  </header>
  <p id="auth-note">Loading specification…</p>
  <main id="operations">Loading operations…</main>
  <script>
    (function () {
      var note = document.getElementById('auth-note');
      var operations = document.getElementById('operations');
      var methods = ['get', 'post', 'put', 'patch', 'delete', 'options', 'head'];

      fetch('/api/docs/swagger.json').then(function (response) {
        if (!response.ok) throw new Error('HTTP ' + response.status);
        return response.json();
      }).then(function (spec) {
        note.textContent = spec.info && spec.info.description ? spec.info.description : '';
        operations.textContent = '';
        Object.keys(spec.paths || {}).sort().forEach(function (path) {
          methods.forEach(function (method) {
            var operation = spec.paths[path][method];
            if (!operation) return;

            var article = document.createElement('article');
            var badge = document.createElement('span');
            badge.className = 'method ' + method;
            badge.textContent = method.toUpperCase();

            var pathCode = document.createElement('code');
            pathCode.textContent = path;

            var title = document.createElement('h2');
            title.textContent = operation.summary || path;

            var description = document.createElement('p');
            description.textContent = operation.description || '';

            var codes = document.createElement('p');
            codes.className = 'codes';
            Object.keys(operation.responses || {}).forEach(function (status) {
              var chip = document.createElement('span');
              chip.textContent = status;
              codes.appendChild(chip);
            });

            article.appendChild(badge);
            article.appendChild(pathCode);
            article.appendChild(title);
            article.appendChild(description);
            article.appendChild(codes);
            operations.appendChild(article);
          });
        });
      }).catch(function (error) {
        operations.textContent = 'Could not load specification: ' + error.message;
      });
    })();
  </script>
</body>
</html>`;
