// JSX view. Served directly (/views/hello.jsx?name=World) by the cgi-node
// handler, or from a script with response.render('hello', { name }).
// The JSX runtime is automatic, so `import React` is not needed.

function Greeting({ name }) {
  return <h1>Hello, {name}!</h1>;
}

export default function Hello({ name = 'World', request }) {
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <title>Hello JSX</title>
      </head>
      <body>
        <Greeting name={name} />
        {request && <p>Requested {request.pathname} with {request.method}</p>}
      </body>
    </html>
  );
}
